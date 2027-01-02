# Juge (Agent 7) : évaluation du plan V8 et des commits aa736cc, d25758c

Date : 02/01/2027. Aucun fichier du dépôt modifié. Vérifications exécutées : `node --test tests/*.test.mjs` (316/316 sur d25758c, 317/317 sur l'arbre actuel), rendu comparé pixel à pixel 3b7999e / d25758c (Playwright), mesures mobile 390 et 800 px sur 3b7999e, d25758c et e1348ae, tests du découpage du brief et du filtre de couleurs en Node. Scripts et sorties : /tmp/j_scripts, /tmp/j_out.

Constat de procédure : les lots 2, 2b et 3 sont déjà commités (eecebd2, 05b5db1, e1348ae) et un lot 4 est en cours dans l'arbre de travail, avant cet avis. Les conditions ci-dessous s'appliquent donc aussi rétroactivement à ces commits.

## 1. Avis par item

| # | Item | Avis | Condition ou raison |
|---|---|---|---|
| 1 | U-04 pied vide | À MODIFIER | La « Signature » du Brief alimente `author`, pas `tagline` : la formulation du plan est fausse. Les textes par défaut inventés restent dans le moteur : `renderer.js` l.2988 « Présentation exécutive » et l.1211 « Enregistrez ce guide pour vos projets ». Il faut les retirer aussi. Le repli sur `meta.theme` (l.1632) est acceptable, puisque c'est le sujet saisi par l'utilisateur. |
| 2 | D-02 radar inventé | À MODIFIER | La correction est faite dans `main.js`, mais `app/demos.js` l.38 et l.54-60 (page publique demos.html) garde le radar 94/42… avec `dataSource: 'user'`. La slide cadran de la démo (« 45 min → 15 min », mention « exemple à remplacer ») est marquée `dataSource: 'user'` : elle doit passer en `'example'`. |
| 3 | D-01 couleurs de la démo et filtre des prompts | À MODIFIER | La démo est corrigée. En revanche, le filtre `warmPaletteScene` (imagegen.js, lot 2) casse le sens : « Une rose posée… » devient « Une posée… », « Stratégie océan bleu » devient « Stratégie océan », « Blue Origin rocket » devient « Origin rocket » (mesuré). Il s'applique aussi au prompt TAPÉ par l'utilisateur (`main.js` l.2579, `scene: typed`). Le filtrage doit être limité aux métaphores générées par l'outil. Le prompt saisi par l'utilisateur et le titre ne doivent jamais être filtrés. La phrase DUOTONE_STYLE et la bichromie appliquée après coup suffisent. Aucun filtrage si l'univers « Ma marque » est actif (A12). |
| 4 | I-01/U-02 Brief mobile | OK | Fait en lot 2 (`.brief-main` mesure 358 px pour 390). Reste un débordement de 2 px : `top-actions` et `btn-key` à 392. |
| 5 | I-02/U-11 toast | OK, avec condition | « Clés IA » doit être masqué, pas supprimé (id `btn-key` ou équivalent conservé). Il faut ajouter le point U-11 oublié : arrêter la recherche de photos au premier échec réseau, avec un message simple. |
| 6 | U-10 menu « … » au tactile | OK | |
| 7 | U-05 garde à l'export | OK, avec condition | Même garde sur toutes les sorties multi-slides (PDF, PPTX, post, GIF/MP4, plaquette). La garde ne doit jamais bloquer : « Exporter quand même » doit toujours être disponible. |
| 8 | D-03 tailles minimales | OK, avec condition | Aucun chevauchement nouveau entre l'en-tête ou le pied agrandis et le titre, le visuel ou le fil continu. Le contraste est à mesurer, pas à estimer. |
| 9 | D-06/U-16 mot coupé | À MODIFIER | Étendre à la troncature par « … » : `cutAtWord` (commit aa736cc) ajoute encore « … » dans les titres, contraire à U-01 (« ne jamais tronquer un titre avec … »). |
| 10 | D-11 équilibrage | OK | Plancher de taille respecté, 3 essais au maximum. |
| 11 | D-14 typographie française | OK, avec condition | Transformation au rendu seulement : le texte stocké, chartData, les URL et les nombres (« 3.5 ») ne doivent pas changer. |
| 12 | D-07 fil continu | À MODIFIER | Le plan réduit D-07 à l'en-tête et au pied. Le constat principal (fonds et cadre différents d'une slide à l'autre) n'est pas traité. Ne pas créer de second « fil » : le fil continu panoramique 4:5 est un acquis existant, qu'il faut conserver et vérifier visuellement, sans le doubler. |
| 13 | D-05/U-12 cadran | OK, avec condition | « De X à Y » seulement si X et Y figurent mot pour mot dans le brief (A13). Un titre modifié par l'utilisateur n'est jamais écrasé. |
| 14 | D-04 bulles et halo | OK | Ajouter le point 4 de l'audit, peu coûteux : jamais deux slides consécutives avec le même gabarit génératif. |
| 15 | D-09 couverture | OK, avec condition | Test d'inclusion insensible à la casse ET aux accents. `leftCol`/`rightCol` restent conservés dans le modèle (seul l'affichage change), pour survivre à un changement de forme ou de format. |
| 16 | D-08 Réel en serif | À MODIFIER | Risque direct pour A6 (trois directions réellement différentes) : la police était l'un des différenciateurs. La mise en page de remplacement doit être livrée dans le même lot, et la différence entre directions doit être mesurée (voir §4). |
| 17 | U-06 ancien titre | À MODIFIER | Ajouter « ne pas regénérer le visuel sur une simple correction de texte » : le plan génératif, mémoïsé sur la signature des textes, change l'image de couverture quand on édite le titre (constat de l'audit). |
| 18 | U-07 forme propagée | OK, avec condition | Seulement pour les formes choisies explicitement par l'utilisateur (drapeau stocké), annulable en une étape. |
| 19 | U-08 Ctrl Z | OK | |
| 20 | U-09 Coach sans micro | OK, avec condition | Ajouter le seuil de 3 s de parole avant de compter une slide comme répétée. Aucun acquis du Coach (§4 du référentiel) ne doit régresser. |
| 21 | U-15/I-04 inspecteur | OK | Seuls les libellés changent, les ids des champs restent. |
| 22 | I-03 menus Fichier et Exporter | À MODIFIER | Item le plus risqué. Tous les ids restent dans le DOM et sont atteignables (ouvrir le menu, puis cliquer). Les raccourcis clavier restent valides. Les scripts de /home/claude/scripts qui cliquent `#btn-export-pdf`, `#btn-save-json`, etc. doivent être adaptés et rejoués. À traiter en dernier, et à appliquer au mobile : c'est la vraie correction de U-03 (voir §2). |
| — | Écarter U-19 (voix du DA) | OK | Choix produit de Xavier, signalé au rapport. |
| — | Reporter D-10, D-13, I-05 à I-11 | À MODIFIER | Sortir de ce report D-10 (collision visible du chiffre en contour avec le titre : supprimer le contour quand le surtitre porte déjà le numéro) et I-05 (promesse fausse « Photos pleine page » sans clé, simple correction de texte). |

## 2. Constats importants oubliés par le plan

1. **U-01 n'est pas résolu, il est déclaré « partiel » puis abandonné.** C'est pourtant le constat UX n°1. Mesuré sur d25758c et l'arbre actuel avec le paragraphe exact de l'audit (uxscripts/p2.py) : toujours 3 slides ; S1 et S2 ont le même titre « Nos commerciaux rappellent les leads en moyenne en 4 heures alors que le… » ; les leviers, « 15 minutes » et « trente secondes » sont perdus. Un brief de deux lignes de moins de 110 caractères n'est pas découpé non plus (couverture « …Nous visons… »). À faire : découpage en propositions (« alors que », « donc », « grâce à », énumérations), titres dédoublonnés, aucun « … », détection des chiffres sur le paragraphe, et une note du DA qui liste les idées non placées au lieu d'affirmer « aucun chiffre inventé ».
2. **U-03 reste de l'essentiel.** Sur mobile 390 px, « Exporter PDF » est à x = 601, hors écran, sans indice de défilement (mesuré sur e1348ae). Le panneau d'édition reste loin de la slide (vignette collante absente).
3. **U-13 et I-07 Coach mobile.** Le bouton « Démarrer la répétition » est sous la ligne de flottaison.
4. **U-11, second volet.** Le bandeau de recherche de photos reste affiché longtemps quand le réseau ne répond pas.
5. **U-18.** La ligne « Visuel éditorial gratuit… » est identique sur toutes les cartes du storyboard (information nulle, correction triviale).
6. **demos.html publique.** Le radar y garde des chiffres inventés (voir item 2).
7. **D-12.** Le radar sort des marges, dans une carte décorative. Il sera visible sur les radars des utilisateurs, pas seulement dans la démo.

## 3. Avis sur les deux commits

### aa736cc : ACCEPTÉ AVEC RÉSERVES

- Studio mobile : gain réel et vérifié. Sur 3b7999e, la slide était invisible (canvas 0 × 0 à 390 et 800 px, scrollWidth de la page 1168). Sur d25758c, la slide mesure 366 × 458 et la page 390. Les boutons réduits à une icône ont tous une icône `::before` et un nom accessible (textContent conservé).
- **Régression temporaire :** `html,body{overflow-x:hidden}` sous 880 px masque le débordement du Brief au lieu de le corriger. `.brief-main` restait à 576 px pour 390, et le texte devenait coupé ET impossible à faire défiler (scrollWidth 592 avant, 390 après ; capture /tmp/j_out/mob_new_390_brief.png). C'est corrigé par le lot 2, mais cela prouve que la mesure de scrollWidth ne suffit pas comme critère.
- Découpage du brief : il fonctionne sur le paragraphe du test (5 lignes, 6 slides, titres distincts). Il échoue sur le cas de l'audit (voir §2.1). L'heuristique « au plus 2 lignes et une ligne de plus de 110 caractères » laisse passer les briefs courts. « M. Dupont » n'est conservé que par la règle de fusion des fragments de moins de 35 caractères (par chance).
- **Test sans effet :** `assert.ok(!/\S…$/.test(t) || t.length <= 81)` est toujours vrai, puisque `cutAtWord` rend au plus 80 caractères. Le test ne vérifie pas l'absence de troncature et n'utilise pas le paragraphe de l'audit.
- `cutAtWord` insère encore « … » dans les titres (contraire à U-01).
- sw.js : v7.33 → v8.0 → v7.34 (corrigé par d25758c), correct à cette date.

### d25758c : ACCEPTÉ

- Rendu identique au pixel près à 3b7999e : 66 rendus (4:5 et 16:9, 3 directions, 8 slides, puis retours 0 → 7 → 1 pour détecter une fuite d'état entre appels), empreintes MD5 toutes identiques, aucune erreur JavaScript. save()/restore() équilibrés dans genart.js (10/10) et aucun appel réentrant.
- Risque résiduel faible : l'état du contexte (lineDash, shadow, font) n'est pas réinitialisé quand la taille ne change pas. Sans effet observé.

### Remarque sur les lots déjà commités

sw.js est toujours en `v7.34` après eecebd2, 05b5db1 et e1348ae, alors que main.js, renderer.js, styles.css et imagegen.js ont changé. Le VERSION doit être incrémenté avant la livraison (acquis §5), sinon la PWA installée garde l'ancien code.

## 4. Critères exigés à la validation finale

Communs à tous les lots : `node --test tests/*.test.mjs` entièrement vert ; zéro erreur JavaScript sur les parcours P1 à P5 (PC 1440 et mobile 390 tactile) ; CSP inchangée (grep `unsafe-` dans index.html = 0, aucun style ni script inline) ; diff des ids de index.html = aucun id supprimé ; aucune fonction exportée supprimée ; VERSION de sw.js incrémenté ; nouveaux fichiers présents dans CORE.

| Lot | Preuves exigées |
|---|---|
| 2 | Recherche textuelle dans les 7 slides de la démo et dans le PDF exporté : 0 occurrence de « IA et transformation », « Présentation exécutive », « Enregistrez ce guide ». Aucune slide `dataSource:'user'` dont les valeurs sont absentes du brief (démo et demos.js). Test unitaire de `warmPaletteScene` : « une rose », « océan bleu » et un prompt tapé par l'utilisateur ne sont pas modifiés. Mesure à 390 px : aucun élément visible dont le bord droit dépasse 390 (mesure par élément, pas scrollWidth). Toast : boîte entièrement dans le canevas, aucun chevauchement avec `.stage-foot`, aucune troncature. Export avec « Nouvelle slide » : la confirmation apparaît, et les deux choix fonctionnent. |
| 3 | Test unitaire de `fitTitle` : aucun titre coupé au milieu d'un mot ni terminé par « … » (« rendez-vous en atelier » en 4:5, direction Réel). Dernière ligne ≥ 40 % de la précédente, ou mots liés par une espace insécable. Mesure des tailles réellement dessinées (interception de `ctx.font`) : ≥ 26 px en 4:5 et ≥ 20 px en 16:9 pour les repères. Contraste secondaire ≥ 7:1, calculé. Planche des 6 slides × 3 directions × 2 formats, avant et après : en-tête, pied et fond identiques d'une slide à l'autre ; fil continu 4:5 toujours visible et continu d'une slide à l'autre. |
| 4 | Brief leads : slide cadran titrée « De 4 h à 15 min », 15 min en vedette, sans « cadran de 12 heures ». 0 bulle « … » dans genart (grep et capture). Deux slides consécutives n'utilisent jamais le même gabarit génératif. Couverture sans colonnes redondantes, mais `leftCol`/`rightCol` présents dans le JSON exporté. Pour A6 : sur la planche, les 3 directions diffèrent sur au moins 5 slides sur 6 (écart de pixels mesuré ≥ 15 %), avec des titres en serif dans les 3. |
| 5 | Scénarios Playwright rejoués : titre modifié → aucun ancien titre en sous-titre, nom de projet et nom du PDF synchronisés, visuel de couverture inchangé (hash identique) ; forme « Chiffres » conservée après un passage Réel puis Typographique ; « Nouvelle slide » puis Ctrl Z → nombre de slides revenu au départ, toast fermé ; Coach sans micro → message « Micro non disponible… », aucun compte rendu ; inspecteur de la couverture sans « Chiffre » ni « Conclusion » ; barre d'outils ≤ 9 contrôles visibles à 1440 px, tous les ids d'export atteignables par menu, scripts de /home/claude/scripts adaptés et verts ; mobile 390 : « Exporter PDF » visible sans défilement. |
| U-01 (exigé) | Paragraphe exact de l'audit : ≥ 5 slides, titres distincts, aucun « … », « 15 minutes » et les 3 leviers présents dans le storyboard. Nouveau test unitaire avec ce texte. |
