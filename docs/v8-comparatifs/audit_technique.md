# Audit technique indépendant — Studio Exécutif (Agent 2)

Périmètre : branche `feat/studio-v8-autonomie`, commit audité `d25758c` (V8 lot 1b, qui a déjà remplacé la création de deux canvas par appel de `drawGenerativeVisual` par une réserve de deux toiles réutilisées). Aucun fichier du dépôt n'a été modifié. Méthode : relecture du code, `node --test tests/*.test.mjs` (313/313 passent), scripts Playwright jetables dans `/tmp/audit/` (Chrome sans interface, réseau externe coupé, service worker bloqué). Les temps sont mesurés avec `performance.now()` dans la page, en rendu logiciel sans GPU : ils sont pessimistes en valeur absolue, mais les rapports entre eux sont fiables.

## Synthèse par gravité

| ID | Gravité | Constat |
|---|---|---|
| T-01 | Majeur | Détourage : le résultat est peint sur la slide affichée, même si l'utilisateur a changé de slide entre-temps |
| T-02 | Majeur | Deux onglets ouverts (ou PWA + onglet) : le projet est écrasé sans avertissement, alors que l'indicateur affiche « Enregistré » |
| T-03 | Majeur | Service worker : mélange de versions de modules possible après une mise en ligne (cache HTTP, délai de 3,5 s par fichier) |
| T-04 | Majeur | Cache d'images limité à 15 entrées : au-delà, rendu du rail 30 fois plus lent en bichromie |
| T-05 | Majeur | Stockage local plein : clés API et option « Analyse locale uniquement » non enregistrées, sans aucun message (écart à A14) |
| T-06 | Mineur | Bichromie des visuels génératifs : composition sur toute la toile, 23 à 40 ms par slide (x1), 115 à 230 ms (x2) ; 46 Mo gardés en mémoire après un export x2 |
| T-07 | Mineur | Module de détourage : un premier échec (délai de 20 s) bloque la fonction jusqu'au rechargement de la page |
| T-08 | Mineur | Masques de détourage et logo gardés dans le JSON de localStorage (hors IndexedDB) |
| T-09 | Mineur | Service worker : bibliothèques lourdes et MediaPipe (6 Mo) téléchargées à nouveau après chaque changement de VERSION ; `OPTIONAL` déclaré mais jamais utilisé |
| T-10 | Mineur | Annuler pendant une génération arrête la génération sans aucun message |
| T-11 | Mineur | Clé d'image du rendu : hachage FNV de toute la data URL à chaque rendu (1,5 ms pour 500 Ko, 6 ms pour 3 Mo) |
| T-12 | Mineur | Démarrage : 58 modules chargés d'avance (1,15 Mo de JS), dont le coach, l'import Excel/PDF et le compte rendu |
| T-13 | Mineur | Hachage de stockage échantillonné (256 caractères) : une collision reste théoriquement possible |
| T-14 | Mineur | Repli silencieux vers Pollinations (tiers) quand Gemini ou OpenAI échouent sur « Créer » |

## Constats détaillés

### T-01 — Détourage peint sur la mauvaise slide (majeur)
- **Preuve** : `app/main.js:1108-1128`. Après `await detectSubject(s.image)`, le code vérifie seulement `state.slides[idx] !== s`, jamais `state.active === idx`. Il appelle ensuite `syncDepthPanel(s)` et `paintMain(s, idx, …)`, et `paintMain` (`main.js:1295`) dessine toujours dans `#slide-canvas`.
- **Reproduction** (`/tmp/audit/e2e.py depth`, avec une page de détourage simulée qui répond en 2,5 s) : on clique sur « Détourer » sur la slide 1, puis sur la miniature 4. Résultat : le compteur affiche `04 / 12`, mais le canvas principal et ses zones d'édition contiennent « Un agent ne répond pas. Il agit. », qui est la slide 1.
- **Impact** : la slide affichée ne correspond plus au rail ni au panneau. Les zones d'édition directe appartiennent à l'autre slide, donc l'utilisateur peut modifier le mauvais texte.
- **Correction** : après l'`await`, garder la mutation de `s` (masque et mot), puis ne lancer `syncDepthPanel` et `paintMain` que si `state.active === idx`. Dans tous les cas, appeler `queueThumbs([idx])` et `saveLocal()`. Autre solution : passer par `renderStudio()`.
- **Risque** : faible.

### T-02 — Plusieurs onglets : dernier écrivain gagnant, perte silencieuse (majeur)
- **Preuve** : une seule clé `studio.pwa.v5.state` (`storage.js:5`), et aucun écouteur `storage`, `BroadcastChannel` ni `navigator.locks` dans `app/`. L'élagage des images orphelines (`storage.js:222-233`) supprime aussi les images de l'autre onglet.
- **Reproduction** (`e2e.py tabs`) : l'onglet A ouvre un projet de 12 pages avec images. L'onglet B charge l'exemple. A continue à travailler et affiche « Enregistré dans ce navigateur ». Un nouvel onglet restaure pourtant l'exemple de B (« Un chatbot répond… »), et le projet de A est perdu au prochain rechargement.
- **Impact** : perte de travail, probable avec une PWA installée ouverte en même temps qu'un onglet.
- **Correction** : une version de révision dans l'état enregistré, plus un écouteur `storage` qui détecte l'écriture d'un autre onglet et affiche « Ce projet a été modifié dans un autre onglet : recharger / garder le mien ». Variante plus simple : `navigator.locks.request('studio-project', {ifAvailable:true})` au démarrage, et le second onglet passe en lecture seule avec un bandeau.
- **Risque** : moyen (le flux de restauration est à tester), mais le code reste isolé dans `storage.js` et au démarrage de `main.js`.

### T-03 — Service worker : versions de modules mélangées (majeur)
- **Preuve** : `sw.js` installe avec `cache.addAll(CORE)` sans `{cache:'reload'}`, donc avec le cache HTTP du navigateur (GitHub Pages sert `max-age=600`). `onlineFirst` (`sw.js:101-126`) fait `fetch(request)` à travers le même cache HTTP, et rend la copie en cache si un fichier dépasse 3,5 s. Chacun des 58 modules est décidé séparément.
- **Impact** : dans les 10 minutes qui suivent une mise en ligne, ou sur un réseau mobile lent, `main.js` peut être neuf et `renderer.js` ancien. On obtient alors une `SyntaxError: does not provide an export named …` et un écran vide, ce qui est difficile à diagnostiquer à distance.
- **Correction** : `cache.addAll(CORE.map(u => new Request(u, {cache:'reload'})))`. Pour les JS, CSS et HTML, servir depuis le cache de la VERSION installée (cache d'abord, cohérent), et laisser la mise à jour passer par un nouveau SW, avec un bandeau « Nouvelle version : recharger » sur `controllerchange`. Autre option : `fetch(req, {cache:'no-cache'})` en ligne, sans repli fichier par fichier.
- **Risque** : moyen. C'est le changement de stratégie à tester en priorité (`tests/studio-pwa.test.mjs` plus un passage hors ligne).

### T-04 — Cache d'images de 15 entrées : forte chute au-delà (majeur, performance)
- **Preuve** : `renderer.js` a `IMG_CACHE_MAX = 15` avec éviction LRU. La bichromie (`treatedCache`, une WeakMap indexée par l'image) est perdue avec l'image.
- **Mesure** (`/tmp/audit/lru.py`, photos JPEG de 1400 px et 626 Ko, miniatures x0,3, second passage à chaud) :

| Photos | Naturel | Bichromie |
|---|---|---|
| 12 | 18 ms | 16 ms |
| 20 | 109 ms | **507 ms** |

- **Impact** : avec 3 directions, le rail, les cartes de direction et la slide principale dépassent vite 15 images. Chaque reconstruction du rail décode alors à nouveau les images et recalcule la bichromie, ce qui fait des à-coups à chaque action pour les supports de plus de 15 photos.
- **Correction** : dimensionner le cache par budget de pixels décodés (par exemple 120 Mpx, sans compter les entrées), et garder la version traitée réduite à 1080 px de large (aujourd'hui 1800 px) dans un cache séparé, indexé par la chaîne `src` et la clé de teinte.
- **Risque** : faible à moyen, à cause de la mémoire. Il faut vérifier sur mobile avec `performance.memory`.

### T-05 — localStorage plein : réglages sensibles perdus sans message (majeur, confidentialité)
- **Preuve** : `setGeminiKey` (`gemini.js:146-157`), `setOpenAIKey`, `setPexelsKey` et `setLocalAnalysisOnly` (`main.js:1461`) avalent l'exception. Reproduction (`e2e.py quota`, localStorage rempli à l'octet) : la sauvegarde du projet l'indique bien (« Stockage local saturé… », ce qui est correct), mais `setGeminiKey('AIza…')` renvoie sans erreur et la clé reste absente.
- **Impact** : l'utilisateur coche « Analyse locale uniquement », l'écriture échoue, `localAnalysisOnly()` renvoie `false`, et le brief part vers Gemini alors que la case est cochée. C'est contraire à l'acquis A14. Une clé saisie peut aussi « disparaître ».
- **Correction** : les setters renvoient `true/false`. En cas d'échec, afficher un message, et pour l'option locale garder l'état en mémoire (une variable de module lue en priorité). `localAnalysisOnly()` doit suivre la case cochée même si l'écriture a échoué.
- **Risque** : faible.

### T-06 — Bichromie des visuels génératifs : coût de composition (mineur)
- **Preuve** : `renderer.js:105-130` (après d25758c). On compose 4 `fillRect` en modes de fusion et 3 `drawImage` sur **toute la toile**, quelle que soit la taille de `box`. La réserve garde 2 toiles au format du dernier appel.
- **Mesure** (`bench*.py`, exemple sans photo) : rendu médian 0,4 ms en naturel contre 23,5 ms en bichromie (4:5, x1), et 115 ms (médiane) à 230 ms (pic) à x2. Alterner principal et miniature ajoute environ 6 ms par paire (toiles réallouées). Après un rendu x2, 2 × 2160 × 2700 × 4 = **46 Mo** restent alloués.
- **Correction** : limiter la composition au rectangle de `box` transformé, arrondi aux pixels, et mettre la réserve à la taille du box. Vider la réserve (`width = 0`) à la fin des exports.
- **Risque** : faible (vérification visuelle des bords arrondis et du clip).

### T-07 — Détourage bloqué après un premier échec (mineur)
- **Preuve** : `depth.js:7-23`. `readyP` garde une promesse rejetée (délai de 20 s) pour toujours. De plus, le délai de 30 s (`depth.js:54`) n'est jamais annulé, et `segmentframe.js` écrase `seg.onResults` à chaque message, donc deux demandes simultanées seraient mélangées (aujourd'hui évité par le bouton désactivé).
- **Correction** : `readyP = null; frame?.remove()` en cas d'échec, et une file d'attente d'une demande à la fois dans l'iframe.
- **Risque** : faible.

### T-08 — Masques et logo dans localStorage (mineur)
- **Preuve** : `storage.js` n'externalise vers IndexedDB que `s.image`. `depthMask` (PNG jusqu'à 640 px) et `brandLogo` restent dans le JSON. L'exemple pèse aujourd'hui 75 Ko, mais chaque masque ajoute des dizaines de Ko, sur 3 directions. Cela aggrave T-05. À la restauration, `brandLogo` n'est pas revalidé (`Object.assign(state, saved)`, `main.js:3275`).
- **Correction** : généraliser `keysOf` aux champs `image`, `depthMask` et `brandLogo`, et passer `brandLogo` par `normalizeProject` à la restauration.

### T-09 — Service worker : caches des bibliothèques (mineur)
- `OPTIONAL` (`sw.js:82`) n'est référencé nulle part. pptxgen (477 Ko), jsPDF (364 Ko), AntV (867 Ko), pdf.js et son worker (1,7 Mo) et MediaPipe (6 Mo) sont mis en cache dans le cache `VERSION`, qui est supprimé à chaque incrément (34 versions à ce jour), puis téléchargés de nouveau. Les `.js` de vendor passent par `onlineFirst`, donc ils sont retéléchargés à chaque usage en ligne. `segment.html` et MediaPipe ne sont pas en CORE : le détourage hors ligne ne marche que s'il a déjà servi.
- **Correction** : un cache séparé `studio-vendor-v1` en cache d'abord pour `vendor/` et `fonts/` (fichiers immuables), non purgé par le changement de VERSION.

### T-10 — Annuler pendant une génération (mineur)
- `applyHistorySnap` appelle `bumpDeckVersion()` (`main.js:~3500`), ce qui arrête la boucle (`stopped()`, `main.js:1570`). Le bloc `finally` masque la carte de progression, mais aucun message n'est affiché (« Génération arrêtée » n'apparaît que sur AbortError). L'utilisateur se retrouve avec un support à moitié illustré sans explication.
- **Correction** : dans `applyHistorySnap`, si `state.generating`, afficher « Génération interrompue par l'annulation : relancez Générer ».

### T-11 à T-14 (mineurs)
- **T-11** : `loadImg` calcule `fnv1aKey` sur toute la data URL à chaque rendu (image, masque, logo). Utiliser la chaîne elle-même comme clé de `Map` (V8 garde le hachage en mémoire sur la chaîne).
- **T-12** : le démarrage charge 83 requêtes, 1,87 Mo non compressés (main.js 247 Ko, renderer 157 Ko, styles.css 133 Ko) et 58 modules. `coachreport`, `coachexpert`, `tabular`, `xlsx`, `pdftext`, `importui` et `infographic` pourraient être importés au premier usage (`import()`), soit environ 250 Ko de moins. Il faut une vérification particulière sur mobile. Les 5 fichiers Inter latin-ext (180 Ko) sont chargés à cause de U+2000-206F (espace fine insécable, apostrophe).
- **T-13** : `STORAGE_hashContent` n'échantillonne que 256 caractères, longueur comprise. Une collision est très improbable, mais elle ferait afficher une image à la place d'une autre sans erreur. Un hachage complet (ou `crypto.subtle.digest`) ne serait calculé qu'à l'écriture.
- **T-14** : `main.js:2574` appelle `planProviders({allowFree:true})`. Si Gemini ou OpenAI échoue, le prompt (issu du contenu de la slide) part vers image.pollinations.ai. Ce n'est signalé qu'après coup. Il faut demander confirmation avant le repli.

## Ce qui est solide (vérifié)
- **XSS** : tous les `innerHTML` alimentés par le contenu utilisateur, un import ou Gemini passent par `esc` / `escapeHtml` (guillemets compris). Les réponses Gemini sont validées et bornées (`validateGeminiCoachAdvice`, `validateQaEvaluation`). Test d'un projet JSON piégé (`<img src=x onerror>` dans les titres, rôles, métaphores, concepts, directions, thème, auteur) : 0 élément injecté, 0 exécution, 0 violation CSP. La CSP de `index.html` n'a ni `unsafe-inline` ni `unsafe-eval`, et `segment.html` est correctement isolée.
- **Clés API** : elles sont envoyées en en-tête (`x-goog-api-key`, `Authorization`), jamais dans l'URL. `connect-src` est restreint aux hôtes nommés.
- **Sauvegarde** : elle est transactionnelle (IndexedDB d'abord, métadonnées ensuite, élagage après succès), avec une file d'écriture et des images en attente conservées. La saturation est bien signalée pour le projet.
- **Concurrence des générations** : elle est protégée par `deckVersion`, `stillOurs` et `AbortController`. Le rendu est synchrone après les `await` (l'état de module du renderer est cohérent), et les jetons par canvas évitent les rendus périmés.
- **Annuler / rétablir** : l'invariant « objets imbriqués jamais modifiés sur place » est respecté (aucune mutation imbriquée trouvée par recherche). `loading` est exclu des états.
- **Écouteurs** : tous sont posés une seule fois à l'initialisation, aucune fuite trouvée. Les URL d'objet du coach sont bien libérées (3 comptes rendus au plus).
- **CORE du SW** : tous les fichiers existent (l'installation ne peut pas échouer sur un 404), et le graphe d'import statique est entièrement couvert.
- **Import JSON** : plafond de taille, contrôle des en-têtes d'image avant décodage, énumérations validées.

## Ordre de correction recommandé
1. T-01 et T-05 : rapides, sans risque, et touchent à la fiabilité et à A14.
2. T-03 : le changement du SW, à tester hors ligne puis après une mise en ligne.
3. T-02 : verrou ou détection multi-onglets.
4. T-04 et T-06 : performance (budget de cache, composition limitée au box).
5. Les autres constats au fil de l'eau.

Scripts de preuve : `/tmp/audit/probe1.py`, `bench.py`, `bench3.py`, `bench4.py`, `typing.py`, `lru.py`, `e2e.py` (modes xss, quota, depth, tabs).
