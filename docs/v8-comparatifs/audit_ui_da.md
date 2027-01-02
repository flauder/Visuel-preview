# Audit UI et direction artistique — Studio Exécutif (Agent 5)

Date : 02/01/2027. Aucun fichier du dépôt modifié.

Matériel examiné : captures `/home/claude/mission/avant/` (PC et mobile, 7 slides de la démo « Agent IA ») et captures produites pour cet audit dans `/home/claude/mission/audits/ui/` :

| Fichier | Contenu |
|---|---|
| `planche_16x9.png`, `planche_4x5.png` | Brief saisi « Rappeler les leads plus vite », 6 slides × 3 directions (Métaphore, Réel, Typographique), sans clé |
| `slide_{16x9,4x5}_d{0,1,2}_{1..6}.png` | Chaque slide en pleine définition (canvas 1600×900 et 1080×1350) |
| `studio_16x9.png`, `studio_direction_16x9.png`, `brief_note_16x9.png` (et 4x5) | Studio, onglet Direction, note du DA |
| `mobile_brief_top.png`, `mobile_apres_demo.png` | Mobile 390 px, brief et Studio |

Scripts de capture : `/home/claude/mission/audits/tools/cap_ui.py`, `mob.py`.

## Ce qui est réussi (à ne pas toucher)

1. Le couple titre serif condensé + seconde ligne champagne (« Un chatbot répond. / Un agent agit. », pc_slide_1 ; « Vous fixez l’objectif. / Il choisit le chemin. », pc_slide_2) : c’est la signature, elle fonctionne.
2. L’en-tête filet + compteur champagne en haut à droite : discret, éditorial, cohérent sur toutes les slides.
3. La direction Typographique en 4:5 (planche_4x5, ligne 3) : le mot monumental en contour avec initiale pleine champagne est la meilleure idée graphique du moteur, réellement magazine.
4. La grille 4 piliers (pc_slide_3) : numérotation champagne, filets fins, beaucoup d’air, lisible.
5. Interface claire ivoire / encre / champagne du Brief et du Coach (pc_01, pc_04) : hiérarchie nette, typographie soignée, le Coach est la page la plus aboutie.
6. Le principe « chiffre en image » (cadran, pc slide 2 du brief leads) est le bon : son exécution est à corriger (D-06), pas son idée.

## Synthèse des constats (classés par impact)

| ID | Constat | Impact |
|---|---|---|
| D-01 | Contenu de la démo contraire à la DA (bleu électrique, pastel, post-it jaune) | Élevé |
| D-02 | Radar de la démo avec chiffres inventés présentés comme données utilisateur | Élevé |
| D-03 | Tailles minimales illisibles sur téléphone (en-tête, pied, légendes) | Élevé |
| D-04 | Pictogrammes clichés comme « image » (robot, bulles, document, calendrier) | Élevé |
| D-05 | Chiffre en image mal choisi : le gros chiffre montre le problème, pas la promesse | Élevé |
| D-06 | Mot coupé au milieu (« rendez-vou / s ») | Élevé |
| D-07 | Fil continu cassé : fonds, couleurs d’en-tête et pieds différents d’une slide à l’autre | Élevé |
| D-08 | Direction Réel : titres Inter 800 et même décor filaire répété | Élevé |
| I-01 | Brief mobile rogné à droite, boutons superposés | Élevé |
| I-02 | Barre du bas du Studio : toast superposé et tronqué, doublon « Clés IA » | Élevé |
| I-03 | Barre d’outils du Studio trop dense, 6 icônes sans libellé | Élevé |
| D-09 | Couverture : triple redondance titre / sous-titre / colonnes | Moyen |
| D-10 | Typographique 16:9 : chiffre contour en collision avec le titre, bas vide | Moyen |
| D-11 | Veuves et lignes déséquilibrées dans les titres | Moyen |
| D-12 | Radar encadré dans une carte, hors marges, libellés en sans gras | Moyen |
| D-13 | Pictogrammes arbitraires dans schémas et listes (cycle, leviers) | Moyen |
| I-04 | Libellés de champs faux dans l’inspecteur (« Conclusion », « Chiffre ») | Moyen |
| I-05 | Cartes de direction : promesse fausse sans clé, miniatures indiscernables | Moyen |
| I-06 | Cinq styles de boutons concurrents, état sélectionné peu visible | Moyen |
| I-07 | Mobile Studio et Coach : exports hors écran, slide absente du Coach | Moyen |
| I-08 | Bloc confidentialité du Brief en « petites lignes » empilées | Moyen |
| D-14 | Apostrophes droites et typographie française incomplète dans les titres | Faible |
| I-09 | En-tête : « Voix du DA » et « Clés IA » sur deux lignes, pastille d’état muette | Faible |
| I-10 | Storyboard : poignées de redimensionnement partout, champ vide visible | Faible |
| I-11 | Coach : aides entre parenthèses en colonne, guillemets séparés | Faible |

---

## A. Slides

### D-01 · Contenu de la démo contraire à la DA — Élevé
Preuve : pc_03_storyboard.png, zone « Métaphore visuelle » de chaque carte (« coché en bleu », « trajectoire bleu électrique », « Grille 4 piliers pastel », « Schéma cycle bleu électrique »). Source : `app/main.js` l.1788 à 1803 (résumé « 4 piliers pastel, cycle bleu électrique… clôture bleu nuit », `visualMetaphor` et `imagePrompt` : « electric blue checkmarks », « yellow sticky note », « pastel blue and cream », « deep navy stopwatches »).
Impact : c’est l’exemple vitrine. Dès qu’une clé Gemini est saisie, les images générées sortent bleues, jaunes et pastel sur fond crème, à l’opposé de la bichromie noir et champagne. Le storyboard affiche aujourd’hui une DA que l’outil prétend refuser.
Correction : réécrire les 7 `visualMetaphor` et `imagePrompt` de la démo en noir chaud et champagne (ex. « Deux feuilles sur bureau noyer sombre, lumière rasante chaude, coche champagne »), supprimer toute couleur froide du résumé. Dans le constructeur de prompt image, ajouter systématiquement « warm black and champagne palette, no blue, no pastel, no text » quand le traitement « Bichromie » est actif, et filtrer les mots de couleur froide (blue, navy, pastel, yellow) des métaphores avant affichage.

### D-02 · Chiffres inventés dans le radar de la démo — Élevé
Preuve : pc_slide_5.png (94 vs 42, 88 vs 65…). Source : `app/demos.js` l.38 et 59, `app/main.js` l.1801, avec `dataSource: 'user'`.
Impact : la démo contredit l’acquis A13 et la note du DA affichée juste avant (« Aucun chiffre n’a été inventé »). Un dirigeant qui voit ce radar le prendra pour une étude.
Correction : remplacer la slide 5 par une comparaison qualitative (forme « Piliers » ou « Citation ») ou par la seule paire réelle du brief (45 min / 15 min déjà en slide 6). À défaut, `dataSource: 'example'` et mention en pied de slide « Valeurs d’illustration » en 22 px, couleur secondaire.

### D-03 · Tailles minimales illisibles — Élevé
Preuve : pc_slide_1 à 7 (en-tête « STUDIO EXÉCUTIF » et compteur), pc_slide_5 (légende « Cible / Après » environ 9 px à l’écran), slide_16x9_d0_2 (« cadran de 12 heures »). Source : `drawHeaderBar` (`500 18px`), `drawSwipeFooter` (`400 22px`), légendes de graphiques 13 à 15 px.
Impact : un carrousel 4:5 de 1080 px est lu sur un téléphone d’environ 390 pt, soit un facteur 0,36. 18 px devient 6,5 pt, 22 px devient 8 pt : illisible. C’est la différence la plus visible entre « joli à l’écran du PC » et « professionnel sur LinkedIn ».
Correction (règles à centraliser dans une constante `MIN_PX`) :
1. 4:5 (1080) : 26 px minimum pour toute marque fonctionnelle (en-tête, compteur, pied, légende), 30 px pour tout texte à lire (sous-titre, légende de chiffre, libellé d’axe), sous-titre principal 36 à 40 px.
2. 16:9 (1600) : 20 px minimum, 26 px pour texte à lire, sous-titre 32 px.
3. Espacement des lettres de l’en-tête capitales : 0,18 em au lieu d’une espace entre chaque lettre (`split('').join(' ')` produit des espaces irrégulières et casse la recherche de texte dans le PDF).
4. Contraste : texte secondaire au moins #A8A196 sur fond #111 (ratio ≥ 7:1) ; le gris actuel du pied « Glissez pour la suite » est proche de 4,5:1, à 22 px c’est insuffisant.

### D-04 · Pictogrammes clichés comme image principale — Élevé
Preuve : pc_slide_1 (robot), pc_slide_2 (cible), pc_slide_6 (document), pc_slide_7 (bulle), planche_4x5 ligne 1 (soleil en orbite, personnes, calendrier), toujours au centre d’anneaux concentriques avec halo et bulles « … » flottantes.
Impact : c’est exactement le rendu « startup IA générique » à éliminer. Quatre slides sur sept ont la même composition (icône dans des cercles + halo), ce qui tue la progression du récit. Les bulles « … » n’ont aucun sens et sont pure décoration.
Correction :
1. Supprimer les bulles « … » de `genart.js` sans condition.
2. Pictogramme limité à 6 % de la surface de la slide et jamais centré dans des anneaux ; le halo radial est retiré (ou opacité ≤ 0,08).
3. Ordre de priorité du visuel génératif Métaphore : (a) si la légende ou le titre contient un nombre avec unité → chiffre en image (dial / units / dots) ; (b) sinon si le titre contient un mot concret de ≤ 12 lettres → mot monumental façon Typographique 4:5 ; (c) sinon composition de filets (horizon, ligne de fuite, grille fine) sans icône.
4. Jamais deux slides consécutives avec le même gabarit génératif.

### D-05 · Chiffre en image : le mauvais chiffre est en vedette — Élevé
Preuve : slide_16x9_d0_2.png. Le cadran affiche « 4 h » en grand (la situation actuelle), « 15 min » (la promesse) n’est qu’un éclat champagne de quelques pixels en haut de l’anneau intérieur. Légende technique « cadran de 12 heures ». Titre « Aujourd’hui », tiré de la partie avant les deux-points du brief.
Impact : le message de la slide est « on passe de 4 h à 15 min », l’image dit « 4 h ». Incohérence message / image.
Correction :
1. Le chiffre central = valeur cible (Demain, Après, Avec), en champagne, 200 à 260 px en 16:9, 240 à 300 px en 4:5 ; la valeur de départ en dessous en 40 px, couleur secondaire, barrée d’un filet ou précédée de « au lieu de ».
2. Arc de la valeur de départ en gris 35 %, arc de la cible en champagne plein, épaisseur ≥ 14 px pour rester visible même à 15 min sur 12 h (ou passer l’échelle à 4 h quand la cible est < 5 % de l’échelle).
3. Supprimer « cadran de 12 heures » ; remplacer par l’unité métier extraite du brief (« délai de rappel »).
4. Titre : quand une ligne du brief a la forme « X : a. Y : b. », construire « De a à b » (« De 4 h à 15 min ») et mettre « Aujourd’hui / Demain » dans la légende.

### D-06 · Mot coupé au milieu — Élevé
Preuve : slide_4x5_d1_5.png, « rendez-vou / s en atelier ».
Cause : `wrapTextInfo` appelle `splitLongWord` qui découpe caractère par caractère ; `fitTitle` ne voit alors plus de ligne trop large et ne réduit pas la taille.
Correction : dans `fitTitle`, avant d’envelopper, réduire la taille tant qu’un mot isolé dépasse `maxW` ; dans `splitLongWord`, couper d’abord après un trait d’union (« rendez- / vous ») ; n’autoriser la coupe par caractère qu’au plancher de taille, et jamais pour un titre (ajouter un tiret si cela arrive).

### D-07 · Fil continu cassé entre slides — Élevé
Preuve : pc_slide_1, 2, 6 (noir profond, halo, grille, cadre intérieur, en-tête blanc) contre pc_slide_3, 4, 5, 7 (gris dégradé, sans cadre, en-tête gris). Pieds : « GLISSEZ → » en capitales (1), « Glissez pour la suite » (3, 4), rien (2, 5, 6), « IA et transformation » (7).
Impact : en carrousel, chaque glissement change d’univers ; l’acquis « fil continu entre slides » n’est pas visible dans la démo.
Correction :
1. Un seul fond par support (dégradé #0F0E0C → #15130F, identique sur toutes les slides) ; le halo et la grille, s’ils restent, sont ajoutés uniformément ou pas du tout.
2. En-tête : toujours `T.secondary` (jamais `T.ink`) quel que soit le type de slide.
3. Un seul pied : « Glissez pour la suite » en casse phrase + flèche champagne sur toutes les slides sauf la dernière ; la dernière porte la signature.
4. Cadre intérieur en filet : sur toutes les slides ou aucune (recommandation : aucune, le filet d’en-tête suffit).
5. Ajouter un vrai fil visuel en 4:5 : un filet champagne horizontal à hauteur fixe (ex. y = 0,62 H) qui sort à droite de la slide n et rentre à gauche de la slide n + 1.

### D-08 · Direction Réel : sans-serif gras et décor filaire répété — Élevé
Preuve : slide_16x9_d1_1.png, planche_4x5 ligne 2 : titres Inter 800 ; le même décor (cubes filaires, cible, skyline, sol en perspective) sur 4 slides sur 6. slide_4x5_d1_6 : barre d’accent verticale à x = 40, hors marge (M = 68).
Impact : Inter 800 donne un rendu SaaS générique, contraire à « serif élégante » ; le décor répété rend la direction monotone et n’illustre rien (« Le client compare trois concessions » = des cubes).
Correction : garder la serif pour les titres dans les 3 directions ; Réel se distingue par la mise en page (image 50 % alternée, titre serif 400 aligné en haut de colonne) et par de vraies photos. Sans photo disponible : ne pas dessiner de décor filaire, basculer sur une mise en page texte asymétrique (titre 2/3, filet, légende) ou sur le chiffre en image. Aligner toute barre d’accent sur M.

### D-09 · Couverture redondante — Moyen
Preuve : pc_slide_1 : titre « Un chatbot répond. Un agent agit. », puis sous-titre 22 px « Comment fonctionne un agent IA », puis « Le chatbot | L’agent » en serif 40 px, plus grand que le sous-titre.
Impact : l’opposition est dite trois fois ; la hiérarchie s’inverse (les colonnes pèsent plus que le sous-titre).
Correction : le sujet (« Comment fonctionne un agent IA ») monte dans le contexte en haut (surtitre à la place de « 01 — ACCROCHE », 26 px capitales espacées) ; supprimer la rangée de colonnes sur une couverture quand chaque libellé de colonne est déjà contenu dans le titre (test d’inclusion insensible à la casse) ; l’espace gagné va à l’image.

### D-10 · Typographique 16:9 : collision et déséquilibre — Moyen
Preuve : slide_16x9_d2_1.png. Le chiffre contour « 01 » traverse le surtitre « 01 — ACCROCHE » et le titre ; il répète le compteur « 1/6 » et le « 01 » du surtitre ; les 40 % inférieurs sont vides.
Correction : porter en 16:9 le traitement 4:5 du mot monumental (mot clé du titre, 300 à 360 px, aligné à gauche sur M, ligne de base à 0,50 H, initiale pleine champagne) ; titre en dessous à 64 px aligné à gauche ; supprimer le chiffre contour dès que le surtitre affiche déjà le numéro.

### D-11 · Veuves et lignes déséquilibrées — Moyen
Preuve : planche_4x5 : « Rappeler les leads plus / vite » (D1 couverture), « …le même / jour » (slide_4x5_d2_3), « Plus de / rendez-vous en / atelier ».
Correction : après `fitTitle`, si la dernière ligne fait moins de 40 % de la précédente, réduire `maxW` par pas de 6 % (3 essais maximum) pour équilibrer ; à défaut, lier les deux derniers mots par une espace insécable.

### D-12 · Radar encadré et hors grille — Moyen
Preuve : pc_slide_5 : carte de fond plus large que les marges (bord à x ≈ 30 contre 37 pour le texte), libellés d’axes en sans gras blanc, légende minuscule, « vs » répété cinq fois.
Correction : pas de carte de fond (décoration) ; graphique aligné sur M ; libellés d’axe en serif 400, 30 px (4:5) ; valeurs en chiffres tabulaires 24 px, la cible en champagne et la référence en secondaire, sans « vs » ; légende intégrée à la légende de slide.

### D-13 · Pictogrammes arbitraires dans les schémas — Moyen
Preuve : pc_slide_4 (cycle : disques champagne pleins lourds, libellés soulignés de filets dorés, placement asymétrique : « Corriger » au-dessus, « Vérifier » en dessous), slide_16x9_d0_4 (« Trois leviers » : cible, losange pour « script court », œil, dans des carrés encadrés ; identique dans les 3 directions, planche_16x9 colonne 4).
Correction : cycle avec disques en contour 1,5 px, numéros 01 à 04 en serif à la place des icônes, libellés à décalage radial constant, sans soulignement. Listes : pas d’icône sans correspondance sémantique sûre ; numéros 01 à 03 en serif champagne 64 px comme seul ornement. Chaque direction doit donner une mise en forme différente à cette slide (ex. Typographique : trois mots monumentaux empilés).

### D-14 · Typographie française — Faible
Preuve : slide_16x9_d0_2 : « Aujourd'hui » (apostrophe droite) dans le titre, « Aujourd’hui » (courbe) dans la légende.
Correction : dans `wrapTextInfo`, remplacer `'` entre deux lettres par `’`, `...` par `…`, et insérer l’espace fine insécable avant `?!;` (déjà fait pour certains signes, l’étendre aux titres importés).

## B. Interface

### I-01 · Brief mobile rogné — Élevé
Preuve : mobile_brief_top.png et mobile_01_brief.png : titre « Votre directeur artistiqu », texte coupé à droite, pastille « LinkedIn 4:5 » posée sur « Dicter votre brief à la voix ». Mesure : `.brief-main` se termine à 592 px pour un écran de 390 px.
Cause : `.composer-opts{flex:none}` et `.pill-row.seg{flex-wrap:nowrap}` imposent une largeur minimale ; la colonne de grille `1fr` (min auto) s’élargit.
Correction : `@media(max-width:1100px){.brief-grid{grid-template-columns:minmax(0,1fr)}}` ; `.composer-bar{flex-wrap:wrap}` ; `.composer-opts{flex:1 1 100%;flex-wrap:wrap}` sous 600 px ; `.hero-title{font-size:clamp(38px,10vw,84px)}`.

### I-02 · Barre du bas du Studio — Élevé
Preuve : pc_02_studio.png et studio_direction_16x9.png, bas du canevas : toast noir « 3 slides traitées (visuels éditoriaux génératifs) ! Votre support est prêt à… » posé sur la barre (« Optimiser », pagination), tronqué, seconde ligne coupée ; « Visuels éditoriaux d… » tronqué ; bouton « Clés IA » en doublon de l’en-tête ; la slide touche presque la barre.
Correction : toast en haut du canevas (`top:16px`), une ligne courte (« Support prêt · 3 visuels créés »), disparition automatique en 5 s ; retirer « Clés IA » de la barre du bas ; statut en texte complet avec `title` ; marge basse du canevas ≥ 24 px au-dessus de la barre ; point d’exclamation supprimé (ton sobre).

### I-03 · Barre d’outils trop dense — Élevé
Preuve : pc_02_studio.png, seconde barre : 20 contrôles, dont 6 icônes sans libellé (nouveau, enregistrer, ouvrir, post, animation, plaquette) et 3 boutons d’export séparés.
Correction : garder visibles Annuler / Rétablir, 4:5 | 16:9, Présenter, « Exporter PDF » (primaire) ; regrouper nouveau / enregistrer / ouvrir dans un menu « Fichier » et PNG / PPTX / post LinkedIn / GIF-MP4 / plaquette dans la flèche du bouton Exporter. Résultat : 7 contrôles au lieu de 20.

### I-04 · Libellés de champs faux — Moyen
Preuve : pc_02_studio.png, inspecteur : « Conclusion » contient le sous-titre de couverture ; « Chiffre · colonne 1 » contient « Le chatbot ». Storyboard (pc_03) : placeholder « Conclusion » pour le sous-titre.
Correction : libellés dépendants de la forme : couverture = « Sous-titre », « Colonne gauche / droite » ; chiffres clés = « Chiffre · libellé ».

### I-05 · Cartes de direction — Moyen
Preuve : studio_direction_16x9.png : « Photos pleine page » annoncé pour Métaphore alors que, sans clé, aucune photo n’apparaît ; Réel annonce « sans-serif » (voir D-08) ; miniatures de 96 px, noires, indiscernables ; badge « Palette partagée · Exécutif / sobre » coupé sur deux lignes.
Correction : descriptions honnêtes selon l’état des clés (« Visuels dessinés ; photos avec une clé Pexels ») ; 2 miniatures de 150 px au lieu de 3 de 96 px, choisies sur les slides où les directions diffèrent le plus ; badge en `white-space:nowrap`.

### I-06 · Composants non harmonisés — Moyen
Preuve : pc_01_brief : bouton plein encre, « Voir l’exemple » en texte (pc_01) puis en fond gris (pc_05) selon l’état, boutons à filet, pastilles « Essayer » soulignées, zone en pointillés, sélecteur de format dont l’état sélectionné n’est qu’un filet plus sombre ; Studio : pastilles de forme à filet + lien souligné « Toutes les formes » + pastilles « + Choisir une photo » sur fond beige.
Correction : 3 niveaux seulement. Primaire : fond encre, texte ivoire. Secondaire : filet 1 px `--line`, texte encre. Tertiaire : texte + soulignement 1 px champagne au survol. Pastille sélectionnée = fond encre et texte ivoire (pas seulement un filet). Un seul rayon et une seule hauteur (36 px) pour tous les boutons de formulaire.

### I-07 · Mobile Studio et Coach — Moyen
Preuve : mobile_apres_demo.png : exports PDF / PPTX / PNG hors écran (jusqu’à x = 739 pour 390), sans indice de défilement ; titre du projet « Comment … ». mobile_04_coach.png : la slide n’apparaît pas, seul « Slide 1 / 7 » sur bande beige.
Correction : sur mobile, barre réduite à Annuler, format, Présenter, Exporter (menu) ; titre du projet sur sa propre ligne. Coach : afficher la slide (hauteur 40 vh) au-dessus du bouton « Démarrer la répétition ».

### I-08 · Bloc confidentialité du Brief — Moyen
Preuve : pc_01_brief, sous la zone de dépôt : trois lignes 12 px grises empilées, « Gemini. » seul sur sa ligne, case à cocher isolée.
Correction : une ligne unique : bouclier + « Extraction locale, aucun envoi » + interrupteur « Analyse locale uniquement » aligné à droite ; l’avertissement Gemini n’apparaît que si une clé est enregistrée, sous forme d’une phrase courte au-dessus du bouton Analyser.

### I-09 · En-tête — Faible
Preuve : mobile_01_brief : « Voix du / DA », « Clés / IA » sur deux lignes ; pastille grise de « Clés IA » sans explication sur PC.
Correction : `white-space:nowrap` ; sous 480 px, icônes seules avec `aria-label` ; pastille : gris « aucune clé », champagne « clé active », avec `title`.

### I-10 · Storyboard — Faible
Preuve : pc_03_storyboard : 14 poignées de redimensionnement visibles, placeholder « Conclusion » vide sur la carte 3, ombres portées sur chaque carte.
Correction : `resize:none` et hauteur automatique ; champ vide affiché seulement au survol ou au focus ; cartes en filet sans ombre (cohérent avec « cadres en filets »).

### I-11 · Coach, finitions — Faible
Preuve : pc_04_coach et mobile_04_coach : aides « (envoie la transcription à Gemini ; clé requise) » en petite colonne grise à droite qui crée deux colonnes en drapeau ; « « ↵ slide suivante » » coupé après le guillemet.
Correction : aide sous le libellé, même colonne, 12 px secondaire ; espaces insécables dans les guillemets français.

## Ordre de traitement conseillé

1. D-01, D-02, I-01, I-02 (corrections rapides, contradictions visibles de la DA et défauts bloquants).
2. D-03, D-06, D-07, D-11, D-14 (règles typographiques centrales dans `renderer.js`, effet sur toutes les slides).
3. D-04, D-05, D-08, D-10, D-13 (visuels génératifs et directions, le plus gros gain de qualité éditoriale).
4. I-03 à I-11.
