# Studio Exécutif — Cahier des charges final

Version 3.0 · 18/12/2026 · Statut : validé pour développement · Destinataire : Antigravity
Remplace toutes les versions précédentes. Ce document est la seule référence.

## 1. Mission

Agis comme Lead Developer JavaScript, Product Designer et Directeur Artistique senior.

Fais évoluer l'application existante en directeur artistique virtuel. L'utilisateur dicte son idée, précise son public, et Studio lui présente trois interprétations créatives dignes d'une agence. Il en choisit une, ajuste, exporte.

Priorité absolue, dans cet ordre : pertinence par rapport au message, excellence graphique, simplicité d'utilisation, stabilité, gratuité.

## 2. Règles absolues

1. Ce fichier est placé dans `docs/CAHIER-DES-CHARGES.md`. Lire le code concerné avant de le modifier. Travailler sur une branche dédiée, un commit par lot.
2. HTML, CSS et JavaScript vanilla. Aucun framework, aucun serveur, aucun abonnement obligatoire. Aucune dépendance d'exécution ; `fake-indexeddb` est autorisé uniquement en dépendance de développement pour les tests.
3. Fonctionnement complet sans clé API. Gemini est facultatif et ne fait qu'améliorer le résultat. Toute erreur Gemini (quota 429, réseau, réponse invalide) bascule automatiquement sur le comportement local.
4. Compatible Android, iOS et PC. Formats de rendu : 1080 × 1350 (4:5) et 1600 × 900 (16:9).
5. Conserver toutes les fonctionnalités existantes, les exports PNG, PDF, PPTX et JSON, et la compatibilité des anciens projets sauvegardés et des anciens fichiers JSON.
6. Réutiliser les fonctions existantes. Ne pas réécrire un module qui fonctionne. Toute logique nouvelle va dans `app/engine/*.js` sous forme de fonctions pures, testables sous `node --test` sans navigateur ; les accès réseau et navigateur restent séparés.
7. CSP stricte, à respecter impérativement : aucun attribut `style=""`, aucune balise `<style>` ni `<script>` inline, aucun nouvel hôte réseau. Modifier une propriété via `element.style.x` en JavaScript reste autorisé.
8. Service worker : ajouter chaque nouveau fichier à `CORE` dans `sw.js` et incrémenter `VERSION` à chaque lot.
9. Ne jamais écrire le nom propre du design system ni le nom de l'utilisateur dans `app/` ou `index.html` : un test existant l'interdit. Utiliser le libellé « Exécutif sobre ».
10. Aucun chiffre inventé. Aucun score fictif. Ne jamais prétendre qu'un test non exécuté est réussi.
11. Ne jamais remplacer automatiquement une image ou une composition choisie à la main par l'utilisateur.

## 3. Mode d'exécution

1. Commencer immédiatement par le lot 0, puis enchaîner les lots dans l'ordre du plan (section 4) sans demander de confirmation pour les opérations courantes et réversibles. Prendre seul les petites décisions techniques et les noter.
2. Ne s'arrêter avant le jalon que si une exigence est contradictoire ou impossible ; dans ce cas, poser la question précisément.
3. Après chaque lot : lancer `node --test tests/`, corriger immédiatement toute régression, commit, puis une seule ligne de suivi : « Lot N terminé — tests X réussis / Y échoués — commit abc123 ».
4. **Jalon obligatoire après le lot 4** : produire les 10 démonstrations (section 11) et **s'arrêter**. Les lots 5 et 6 ne démarrent qu'après validation de l'utilisateur.
5. Si plusieurs agents sont disponibles : un architecte (découpage), un développeur (implémentation), un testeur (régressions), un contre-expert (validation finale). Jamais deux agents sur le même fichier en même temps.

## 4. Plan de livraison

L'ordre suit les dépendances : le texte est compris avant d'imaginer les concepts, les concepts existent avant la composition, et la composition définit la zone d'image avant la recherche d'image.

| Lot | Contenu | Dépend de | Taille |
|---|---|---|---|
| 0 | Stabilisation et sauvegarde | Aucun | S |
| 1 | Compréhension du texte, audience, objectif, narration | 0 | M |
| 2 | Trois concepts créatifs et métaphores | 1 | M |
| 3 | Composition adaptative, cadrage et univers | 2 | L |
| 4 | Pertinence des images | 3 | M |
| **Jalon** | **10 démonstrations, arrêt pour validation** | 4 | — |
| 5 | Contrôle qualité avec critères bloquants | Jalon validé | M |
| 6 | Mémoire des préférences et historique | Jalon validé | S |
| P | Prototype CLIP, une journée maximum | Aucun, en parallèle | S |

## 5. Lot 0 — Stabilisation

| ID | Problème confirmé | Fichier / fonction | Correction | Test d'acceptation |
|---|---|---|---|---|
| C-01 | Les références `__idb__:` sont appliquées au clone avant la validation de la transaction ; si localStorage échoue ensuite, les clés `slide_N` réécrites ne correspondent plus ; toutes les images sont réécrites à chaque frappe | `storage.js` saveProjectState | Clés d'image stables et versionnées (`img_<hash du contenu>`). Ordre : écrire uniquement les nouvelles images, puis publier les métadonnées dans localStorage, puis supprimer les clés orphelines. Tout échec laisse la dernière sauvegarde valide intacte et renvoie une erreur explicite | Avec fake-indexeddb : abort IndexedDB, puis échec localStorage simulé ; le projet précédent se recharge à l'identique. Une frappe dans un titre n'écrit aucune image |
| C-02 | Réponses externes non validées : `tips`, `pillars`, `columns[].items` reçus en texte font planter le rendu | `gemini.js` analyzeWithDA, `main.js` | Créer `app/engine/normalize.js` : `normalizeSlide`, `normalizeDiagnostic`, utilisés pour Gemini, l'import JSON et la restauration. Types et tableaux forcés, `kind` invalide remplacé par `photo`, `loading: false`, `JSON.parse` protégé avec message clair. Limites : 15 slides en génération, 50 à l'import ; un dépassement est refusé avec message, jamais tronqué en silence | 6 cas malformés sans plantage ; import de 50 slides conservé entièrement ; import de 51 refusé avec message |
| C-03 | L'app installée démarre sur `./`, absent du cache | `sw.js` | Vérifier que chaque fichier de `CORE` existe ; ajouter `./` ; pour `req.mode === 'navigate'`, repli sur `./index.html` en cache ; servir le cache si le réseau renvoie 5xx | Mode avion, lancement depuis l'icône : l'app s'ouvre |
| C-04 | Deux rendus concurrents sur le même canevas se mélangent | `renderer.js` renderSlideToCanvas | Jeton de version par canevas (`WeakMap`) vérifié après chaque `await` ; `canvas.width` fixé seulement après chargement de l'image | Deux rendus concurrents, le premier lent : seul le second est dessiné |
| C-05 | La génération par lot change la slide active pendant la saisie et peut écrire dans un autre projet | `main.js` generateAllMissingImages | Ne plus modifier `state.active`. Compteur `deckVersion` incrémenté à chaque changement de projet et vérifié avant chaque écriture. Boutons Exemple, Ouvrir .json, Analyser et Affiner désactivés pendant la boucle | Saisie pendant une génération : le texte reste sur la bonne slide ; chargement de l'exemple refusé pendant la génération |
| C-06 | Restauration au démarrage : onglets 2 à 4 désactivés si le projet n'a pas de diagnostic ; une saisie déjà commencée peut être écrasée | `main.js` loadProjectState | Activer les onglets dès que `state.slides.length > 0` ; ignorer la restauration si l'utilisateur a déjà modifié l'état | Import JSON, rechargement : Studio accessible |
| C-07 | Une image ajoutée sur une slide graphique (radar, barres, piliers…) est enregistrée sans effet visible | `main.js` runFreeAiImage, btn-regen-one, ov-grid, file-photo | Proposer la conversion en `photo-round` avant d'appliquer l'image | L'image ajoutée est visible |
| C-08 | Le succès de l'export PNG s'affiche avant la fin de `toBlob` ; un script d'export en échec reste dans la page | `exports.js` exportPng, loadScript | `exportPng` renvoie une promesse rejetée si `blob` est vide ; `main.js` attend la promesse ; `script.remove()` en cas d'erreur | Échec simulé : message d'erreur, pas de succès |

## 6. Architecture et données

| Module | Rôle | Sans clé | Avec Gemini |
|---|---|---|---|
| `engine/normalize.js` | Validation des données externes | Local | Local |
| `engine/semantic.js` | Intention de chaque slide | Règles section 7 | Analyse contextuelle |
| `engine/narrative.js` | Rôle de chaque slide dans le déroulé | Règles section 7 | Analyse du deck |
| `engine/creative.js` | Trois concepts par slide | Bibliothèque de métaphores | Concepts originaux |
| `engine/layout.js` | Grille, familles, cadrage | Local | Point focal fourni par Gemini |
| `engine/visual.js` | Recherche, classement, génération d'images | Openverse, Wikimedia, Pollinations | Génération et vérification visuelle |
| `engine/quality.js` | Contrôle qualité | Mesures locales | Note d'adéquation |
| `engine/preferences.js` | Préférences et historique | Local | Local |
| `engine/metaphors.json` | Bibliothèque de métaphores | — | — |
| `engine/lexicon.json` | Lexique français-anglais de noms concrets | — | — |

`main.js` orchestre. `renderer.js` dessine à partir d'un objet de composition.

Champs ajoutés à chaque slide, tous facultatifs et rétrocompatibles :

| Champ | Contenu |
|---|---|
| `analysis` | `{ intent, secondaryIntent, confidence, keyMessage, subject, action, visualQuery, scene, numbers, recommendedFamily }` |
| `narrativeRole` | Rôle dans le déroulé (section 7) |
| `concepts` | 3 concepts (section 8) |
| `conceptChosen` | Index du concept retenu ; `chosenBy: "auto" \| "user"` |
| `layout` | Objet de composition (section 9) ; `chosenBy: "auto" \| "user"` |
| `imageMeta` | `{ source, creator, license, sourceUrl, score, verified, textHash, chosenBy }` |
| `dataSource` | `"user"` (chiffre saisi ou dicté par l'utilisateur), `"ai"` (proposé par Gemini) ou `"example"` (valeur par défaut) |
| `why` | Une phrase qui justifie le choix graphique au regard du message, du public et de l'objectif |
| `quality` | Résultat du contrôle (section 12) |

Exigence transversale : chaque slide affiche son `why` sous le canevas. Aucun choix sans justification.

Mise en cache : l'analyse et les concepts sont recalculés seulement si le hachage du texte de la slide change. Gemini n'est jamais rappelé pour un contenu inchangé ; les appels sont regroupés par deck quand c'est possible.

## 7. Lot 1 — Compréhension du texte, audience et narration

**EF-01. `analyzeSlide(slide, context)`**, où `context` contient le sujet global, l'audience, l'objectif, le ton, la position de la slide et ses voisines. Sans clé, règles évaluées dans l'ordre : la première qui s'applique donne `intent`, la deuxième `secondaryIntent`.

| Règle | Signal dans le texte de la slide | Intention | Famille recommandée |
|---|---|---|---|
| R1 | Dernière slide, ou injonction : « à vous », « répondez », « contactez », « essayez », « commentez » | Appel à l'action | Typographie monumentale |
| R2 | Phrase entre guillemets, ou champ `quote` rempli | Citation | Citation |
| R3 | 3 valeurs chiffrées ou plus (numéros d'étapes exclus) | Statistique | Graphique (courbe si les libellés sont temporels, anneau si le total fait environ 100, sinon barres) |
| R4 | 1 ou 2 nombres avec unité (%, €, min, minutes, h, heures, jours, x) | Statistique | Chiffre clé |
| R5 | « vs », « avant », « après », « contre », « au lieu de », « sans… avec » ; ou deux phrases de 8 mots maximum commençant chacune par un déterminant suivi d'un nom différent (« Un chatbot répond. Un agent agit. ») | Comparaison | Comparaison |
| R6 | « étape », « puis », « d'abord », « ensuite », « enfin », numérotation | Processus | Processus |
| R7 | « comment », « pourquoi », « fonctionne », « repose sur » | Explication | Schéma pédagogique |
| R8 | Un nom concret du lexique ET une notion abstraite (objectif, contrôle, confiance, stratégie, autonomie, risque…), ou champ `visualMetaphor` rempli | Métaphore | Photographie immersive |
| R9 | Un nom concret du lexique sans notion abstraite | Démonstration | Image et texte côte à côte |
| R10 | Première slide | Accroche | Photographie immersive ou typographie monumentale |
| R11 | Aucun signal | Accroche si 12 mots ou moins, sinon Explication | Composition éditoriale |

`confidence` : 0,9 pour R1 à R7, 0,6 pour R8 et R9, 0,4 pour R10 et R11.
`visualQuery` : 2 à 3 noms concrets en anglais, pris dans l'ordre dans le titre, la conclusion, puis `visualMetaphor`.
`scene` : une phrase anglaise décrivant précisément ce qu'on doit voir.

**EF-02. Avec Gemini** : le schéma JSON demandé au DA dans `analyzeWithDA` ajoute par slide `intent`, `secondaryIntent`, `keyMessage`, `subject`, `action`, `visualQuery`, `scene`, `narrativeRole` et `why`. Réponse validée par `normalize.js` ; tout champ manquant ou invalide est recalculé par les règles locales.

**EF-03. Audiences.** Sélection facultative, défaut « Dirigeants ».

| Audience | Vocabulaire et exemples | Métaphores | Densité | Visuels privilégiés |
|---|---|---|---|---|
| Dirigeants | Rentabilité, risque, décision | Pilotage, tableau de bord | 1 message, 1 chiffre | Sobres, chiffres, peu de personnes |
| Professionnels | Efficacité, méthode | Outils de travail | Moyenne | Situations de bureau réelles |
| Artisans | Métier, temps, argent | Atelier, chantier, outil | Faible | Situations métier |
| Clients | Bénéfice, simplicité | Vie quotidienne | Faible | Situations d'usage |
| Équipes internes | Rôle, action, étapes | Travail d'équipe | Moyenne | Personnes, processus |
| Étudiants | Comprendre, appliquer | Études, projets | Moyenne | Schémas, exemples |
| Collégiens | Mots simples, aucun jargon | Jeux, école, objets familiers | Très faible | Illustrations claires, métaphores fortes |
| Grand public | Concret, sans jargon | Objets du quotidien | Faible | Métaphores visuelles fortes |
| Personnalisée | Saisie libre par l'utilisateur, transmise à Gemini | — | Moyenne | — |

**EF-04. Objectif et ton**, choix facultatifs à un clic, jamais une étape bloquante : objectif (expliquer, convaincre, vendre, inspirer), ton (sobre, direct, chaleureux, pédagogique).

**EF-05. `analyzeDeck(slides, context)`.** Attribue un rôle à chaque slide, dans cet ordre de base : accroche, problème, explication, illustration, démonstration, preuve, respiration, synthèse, appel à l'action. Moins de 9 pages : retirer d'abord la respiration, puis l'illustration, puis la démonstration. Plus de 9 : répéter explication et démonstration. Règles : identité graphique commune à tout le deck, jamais trois slides consécutives de la même famille, aucune donnée ajoutée artificiellement (une slide « preuve » sans chiffre fourni devient une démonstration).

**Tests obligatoires du lot** (chaque phrase testée comme titre d'une slide en position 3 sur 7, sauf indication) :

| Phrase | Intention attendue |
|---|---|
| Un chatbot répond. Un agent agit. | Comparaison |
| Comment fonctionne un agent IA ? | Explication |
| 30 minutes gagnées par jour | Statistique |
| Vous fixez l'objectif. Il choisit le chemin. | Métaphore |
| À vous de jouer. | Appel à l'action |
| Étape 1 : clarifier, puis déployer. | Processus |
| « La clarté fait la différence. » | Citation |

Plus : déroulé correct pour 1, 5, 7 et 12 pages ; jamais trois familles identiques consécutives.

## 8. Lot 2 — Trois concepts créatifs

**EF-06. `generateConcepts(slide, analysis, context)`** produit trois concepts d'approches différentes. Interdiction de les différencier seulement par la couleur, la police ou la texture.

| | Concept A | Concept B | Concept C |
|---|---|---|---|
| Approche | Métaphore visuelle | Situation réelle ou démonstration | Composition typographique ou pédagogique |
| Exemple : « Un chatbot répond. Un agent agit. » | Un mode d'emploi fermé face à un robot aspirateur en marche | Un conseiller qui parle face à un collaborateur qui exécute | Opposition typographique : RÉPONDRE / AGIR |
| Famille de composition | Photographie immersive ou comparaison | Image et texte côte à côte | Typographie monumentale ou schéma |

Chaque concept contient : `approach`, `scene` (phrase anglaise), `visualQuery` (2 à 3 noms anglais concrets), `imagePrompt` (prompt de génération complet, en anglais), `family`, `hierarchy` (ordre de lecture : chiffre, titre, sous-titre…), `emotion` et `why`.

Le concept recommandé dépend de l'intention, de l'audience et du rôle narratif. L'utilisateur peut choisir un autre concept en un clic ; ce choix passe `conceptChosen.chosenBy` à `"user"`.

**EF-07. Sans clé** : `metaphors.json` contient au moins 40 métaphores indexées par notion (autonomie, contrôle, gain de temps, croissance, risque, simplicité, collaboration, transformation, sécurité, choix, confiance, précision…), chacune avec `scene`, `visualQuery` et l'audience pour laquelle elle convient. `lexicon.json` contient au moins 200 noms concrets français avec leur traduction anglaise, enrichissables. Exemples de métaphores : autonomie → robot aspirateur qui contourne un tapis ; contrôle → main sur un volant ; gain de temps → deux chronomètres ; choix du chemin → GPS affichant plusieurs itinéraires.

**EF-08. Avec Gemini** : un seul appel par deck génère les concepts de toutes les slides ; la bibliothèque sert de repli.

Tests : trois approches différentes pour chaque slide de l'exemple « Agent IA » ; fonctionnement sans clé ; repli correct si Gemini renvoie un concept incomplet.

## 9. Lot 3 — Composition adaptative, cadrage et univers

**EF-09. Grille.** `renderer.js` dessine les slides à image et à texte à partir d'un objet de composition sur une grille de 12 colonnes (gouttière 24 px à l'échelle 1280, proportionnelle aux formats réels) :

| Paramètre | Plage |
|---|---|
| `textBox` | Colonne de départ, nombre de colonnes, position verticale |
| `imageBox` | Position et part de la page : 20 à 100 % quand une image est présente |
| `titleSize`, `titleWeight`, `lineHeight` | Ajustés au texte réel mesuré avec `measureText` |
| `margins`, `spacing` | Serré, normal, aéré |
| `align` | Gauche, centré |
| `focal` | Point focal de l'image `{ fx, fy }` entre 0 et 1 |
| `overlay` | Aucun ou voile pour garantir le contraste du texte sur photo |
| `safeZone` | Zones interdites au texte (bords, éléments du concept) |

**EF-10. Dix familles**, chacune avec au moins un préréglage :

| N° | Famille | Types existants réutilisés |
|---|---|---|
| 1 | Photographie immersive | `photo`, `cover` |
| 2 | Image et texte côte à côte | `photo-round` |
| 3 | Typographie monumentale | `typo` (nouveau) |
| 4 | Comparaison | `split` |
| 5 | Chiffre clé | `metrics` |
| 6 | Graphique | `bar`, `line`, `donut`, `radar` |
| 7 | Processus | `timeline`, `cycle` |
| 8 | Schéma pédagogique | `pillars`, `infographic` |
| 9 | Citation | `quote` |
| 10 | Composition éditoriale | `closing` et mise en page texte dominant |

Les types graphiques existants (6 à 9) gardent leur dessin actuel ; seules les familles 1, 2, 3, 5 et 10 passent sur la grille paramétrable.

**EF-11. Adaptation au contenu réel.** Le texte est mesuré avec `measureText` avant le dessin. Aucune coupure, aucune superposition, aucune déformation d'image. Titre de plus de 60 caractères : la taille baisse et le bloc texte s'élargit avant toute coupure. Paramètre `scale` ajouté à `renderSlideToCanvas` (défaut 1) pour les vignettes ; les exports restent à l'échelle 1.

**EF-12. Cadrage.** `drawCoverImage` utilise le point focal pour préserver le sujet. Avec Gemini, le point focal est fourni pour chaque image. Sans clé : centre, ou tiers supérieur pour une photo de personnes. Réglage manuel du point focal par glisser sur le canevas en mode expert.

**EF-13. Interface.** Sous le canevas, la rangée « Trois propositions » affiche les trois concepts en vignettes, chacun dans sa famille ; un clic applique immédiatement. La phrase `why` s'affiche sous la slide. Les 15 boutons de forme et les réglages actuels passent dans un bloc repliable « Mode expert ».

**EF-14. Univers graphiques.** Ils remplacent les cartes Version A/B/C et préréglent palette, typographie, textures et coins. Défaut : Exécutif sobre.

| Univers | Direction | Réglages |
|---|---|---|
| Exécutif sobre (défaut) | Classe, sobre, haut de gamme | Tokens ci-dessous |
| Minimaliste | Blanc, espaces maîtrisés | Palette `pure`, style `editorial`, texture unie |
| Magazine éditorial | Photo forte, typographie affirmée | Palette `terracotta`, style `magazine` |
| Cinématique | Images immersives, contrastes profonds | Palette `night`, style `editorial`, photo pleine page avec voile |
| Humain | Personnes, situations réelles | Palette `sage`, style `glass` |

Tokens de l'univers Exécutif sobre (à reproduire exactement, nouvelle entrée `executif` dans `THEMES`) :

| Rôle | Valeur | Usage |
|---|---|---|
| Fond | `#0b0b0a` | Fond de toutes les slides, noir chaud, jamais `#000` |
| Texte principal | `#ece8e1` | Titres, chiffres |
| Texte courant | `#b9b5ae` | Texte, contexte, italique des titres |
| Texte secondaire | `#86827b` | Étiquettes, pied de page |
| Filet | `#2b2a27` | Seul élément graphique : cadres et séparateurs, 1 px, jamais plus |
| Accent champagne | `#b9a27a` | Une touche par zone au maximum, jamais en aplat |
| Accent alternatif | `#a9b4c2` | Remplace l'accent, jamais les deux sur un même deck |
| Titres | Instrument Serif, poids 400 | Couverture 84 px, titre 50 px, chiffre clé 76 px (échelle 1280 × 720) |
| Texte | Inter, poids 300 à 500 | Corps 15 px, étiquettes 11 px en capitales espacées de 0,22 em |
| Coins | 0 px | Aucun arrondi |
| Marges | 80 px latérales, 56 px en haut, 44 px en bas | À l'échelle 1280 × 720, proportionnelles aux formats réels |
| Composition | Étiquette « contexte » en haut de slide, cadres en filets, chiffres romains en accent pour les étapes | |

La police Instrument Serif (licence libre OFL) doit être ajoutée en local dans `fonts/` au format woff2, déclarée dans `app/styles.css` et ajoutée à `CORE` : la CSP interdit le chargement de polices externes.

À éviter par défaut dans tous les univers : dégradés néon, décorations inutiles, illustrations génériques, fausses représentations 3D, surcharge graphique. Le style `neon` reste disponible uniquement en mode expert.

Tests : chaque famille rendue en 4:5 et 16:9 avec titre court et titre de 90 caractères, sans débordement ; exports PDF, PPTX et PNG nets ; anciens projets rendus à l'identique.

## 10. Lot 4 — Pertinence des images

**EF-15. `selectBestImage(concept, analysis, layout)`.** La recherche part du `visualQuery` et de la `scene` du concept retenu, jamais du titre brut. Supprimer la sélection selon le numéro de slide (`photos[i % photos.length]`) et les requêtes génériques de secours (`FALLBACK_QUERIES`).

**EF-16. Sans clé.**
1. Interroger Openverse et Wikimedia (jusqu'à 12 candidats par requête) en conservant titre, tags, description, dimensions, auteur, licence et URL source.
2. Score de pertinence estimée = part des mots de `visualQuery`, `subject`, `action` et `scene` présents dans titre, tags et description, avec bonus si la largeur atteint 1 080 px et si l'orientation correspond à `imageBox`.
3. Essayer les trois meilleurs candidats avant d'échouer.
4. Pollinations reste disponible pour une image générée sans clé, avec `imagePrompt` du concept et le style de l'univers ; respecter sa limite d'une image toutes les 45 secondes.

**EF-17. Avec Gemini.** Générer à partir de `imagePrompt`, avec un ratio adapté à `imageBox` (paramètre exact à vérifier dans la documentation officielle de l'API). Puis envoyer l'image et le texte de la slide à Gemini, qui renvoie `{ score: 0-10, reason, correctedPrompt, focal }`. Sous 7/10, relancer avec `correctedPrompt`, deux fois au maximum. Pour les photos réelles, noter les 4 meilleurs candidats et retenir le meilleur. En cas de 429, garder l'image avec `verified: false`.

**EF-18. Règles communes.**
1. Distinguer `score` estimé (métadonnées) et `verified: true` (vérification visuelle réelle). Une image non vérifiée n'est jamais validée automatiquement.
2. Seuil de pertinence estimée : 0,3 au départ, à calibrer au jalon. Sous le seuil, aucune photo : le concept C (typographique ou pédagogique) est appliqué avec le message « Aucune photo assez fidèle à votre texte : composition sans photo proposée ».
3. Attribution : pour toute licence qui l'exige (CC-BY et dérivées), crédit discret en pied de slide (auteur, licence), repris dans tous les exports.
4. Si le texte de la slide change, l'analyse est recalculée et la slide affiche « Image à mettre à jour » avec un bouton. Une image choisie à la main (`chosenBy: "user"`) n'est jamais remplacée automatiquement.

## 11. Jalon — 10 démonstrations, puis arrêt

Produire les 10 projets sans aucune retouche manuelle, chacun en 4:5 et en 16:9, exportés en PDF dans `demos/`. Pour chaque projet : les trois concepts de chaque slide, le concept retenu, la justification `why` de chaque slide et les limites constatées. Mode sans clé obligatoire ; mode Gemini en plus si une clé est configurée.

| N° | Sujet | Audience | Pages | Données à utiliser |
|---|---|---|---|---|
| 1 | Comment fonctionne un agent IA | Dirigeants | 7 | Celles de l'exemple « Agent IA » existant |
| 2 | L'intelligence artificielle expliquée | Collégiens | 6 | Aucune |
| 3 | Rentabilité d'une boulangerie | Artisans | 6 | **Aucune : vérifier qu'aucun chiffre n'est inventé** |
| 4 | Améliorer sa performance commerciale | Équipes internes | 8 | Aucune |
| 5 | Présentation d'un véhicule premium | Clients | 5 | Aucune |
| 6 | Programme de formation professionnelle | Professionnels | 7 | Aucune |
| 7 | Comparer trois solutions logicielles | Dirigeants | 1 (infographie) | Aucune |
| 8 | Un processus en cinq étapes | Étudiants | 7 | Aucune |
| 9 | Publication LinkedIn personnelle sur un retour d'expérience | Grand public | 5 | Aucune |
| 10 | Infographie statistique | Dirigeants | 1 | 45 min sans agent, 15 min avec agent ; radar Vitesse 94/42, Qualité 88/65, Coût 84/50, Autonomie 91/30, Contrôle 95/75 |

Critères de validation : au moins 8 projets sur 10 jugés publiables tels quels par l'utilisateur ; aucun chiffre inventé ; chaque slide a un `why` cohérent ; aucune coupure ni superposition.

**Arrêter le développement ici** et livrer le compte rendu de jalon (section 16).

## 12. Lot 5 — Contrôle qualité (après validation du jalon)

**EF-19. `evaluateSlide(slide, renderedMetrics)`.** Critères bloquants : une slide qui en présente un est marquée « À corriger » et n'est jamais déclarée prête.

| Critère bloquant | Mesure |
|---|---|
| Texte coupé | `wrapTextInfo().truncated` ou mesure hors du bloc |
| Éléments superposés involontairement | Intersection des zones calculées par `layout.js` |
| Contraste insuffisant | Ratio WCAG inférieur à 4,5 (3 pour un texte de 24 px et plus) |
| Image identifiée comme hors sujet | Score estimé sous le seuil ou note Gemini sous 7 |
| Chiffre sans provenance | `dataSource` différent de `"user"` : badge « À vérifier » jusqu'à confirmation |
| Graphique avec données d'exemple | Données par défaut toujours présentes |

**EF-20. Score sur 100**, calculé seulement sur les critères mesurables :

| Critère | Points |
|---|---|
| Pertinence texte-image | 35 |
| Lisibilité | 20 |
| Composition | 15 |
| Qualité de l'image | 10 |
| Cohérence avec le deck | 10 |
| Respect des limites (marges, zones de sécurité) | 10 |

Un critère non mesurable est affiché « non évalué » et exclu du calcul. Afficher la couverture de l'évaluation (« 65 points sur 100 évalués »). Aucun point fictif.

**EF-21.** Proposer une correction automatique quand elle existe (réduire le titre, ajouter un voile, changer de concept), en une phrase et un bouton. Permettre une validation manuelle explicite d'un critère bloquant (« J'ai vérifié ce chiffre »).

## 13. Lot 6 — Mémoire et historique (après validation du jalon)

**EF-22.** `preferences.js` compte localement les choix de l'utilisateur (concept, univers, famille, densité) et augmente progressivement le poids des options récurrentes dans le classement des trois propositions. Bouton « Réinitialiser mes préférences ».

**EF-23.** Historique de 20 états par projet ; Annuler et Rétablir ; l'état précédent est toujours conservé avant une correction automatique ; comparaison avant/après de la slide active.

## 14. Prototype CLIP (en parallèle, une journée maximum)

Prototype indépendant, sur une branche séparée, jamais intégré sans décision. Mesurer : faisabilité dans le navigateur, modèle de 40 Mo au plus, moins d'une seconde par image sur un Pixel 10 Pro XL, consommation mémoire, et gain réel de classement sur 20 slides de référence par rapport au score EF-16. Livrer une conclusion go ou no go en cinq lignes. Ne bloque aucun autre lot.

## 15. Tests de régression obligatoires

Conserver et exécuter les 22 tests existants. Ajouter un test par correction et par exigence quand c'est automatisable. Couvrir au minimum : sauvegarde interrompue, stockage saturé, JSON malformé, réponses Gemini incomplètes, rendus concurrents, navigation rapide entre slides, modification pendant une génération, absence de réseau, import de 50 slides, exports PNG, PDF, PPTX et JSON, anciennes sauvegardes. Les tests manuels (mobile, hors ligne, rendu visuel) sont listés comme « à vérifier » dans le compte rendu, jamais comme réussis.

## 16. Méthode de développement économe

1. Lire uniquement les fichiers nécessaires au lot en cours.
2. Modifier uniquement les fonctions concernées ; ne pas régénérer de fichiers entiers.
3. Mettre en cache les analyses ; ne pas rappeler Gemini si le contenu est inchangé ; regrouper les appels par deck.
4. Tester chaque lot avant de passer au suivant ; corriger immédiatement toute régression.

**Compte rendu de jalon (après le lot 4) et compte rendu final (après le lot 6)**, et rien d'autre en dehors des lignes de suivi :

1. Fonctionnalités réalisées.
2. Fichiers modifiés.
3. Tests réussis et échoués (chiffres exacts), tests manuels restant à faire.
4. Décisions techniques prises seul.
5. Limites restantes et risques de régression.
6. Résultat des démonstrations.
7. Recommandations prioritaires.

## 17. Hors périmètre de cette version

Import d'un visuel de référence (mode inspiration), retouche conversationnelle à la voix (« plus sobre », « moins chargé »), comptes utilisateurs, serveur. À traiter après le lot 6.

## 18. Questions à traiter par l'agent en début de lot 0

1. Les fichiers secondaires listés dans `sw.js` (`studio.html`, `studio-guide.*`, `studio-*.js`, `studio-mobile.*`) existent-ils et sont-ils encore utilisés ? S'ils sont absents, les retirer de `CORE` ; s'ils sont présents mais inutilisés, les signaler sans les supprimer.
2. Quels modèles Gemini de génération d'image sont disponibles sur l'offre gratuite, et quel paramètre fixe le format paysage ? Mettre à jour `IMAGE_MODELS` en conséquence.
