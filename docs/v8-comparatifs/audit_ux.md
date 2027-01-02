# Audit UX — Studio Exécutif (Agent 4, Expert UX)

Date : 02/01/2027. Version testée : dépôt /home/claude/visuel servi en local (http://localhost:8772/index.html), sans clé IA, réseau externe bloqué (donc pas de banque de photos : visuels génératifs dessinés).
Méthode : parcours pilotés réellement avec Playwright (Chrome), en PC 1440x900 et smartphone 390x844 (mode tactile). Aucun fichier du dépôt modifié.
Preuves : /home/claude/mission/audits/ux/ (captures p1_… à p5_…, export PDF export_pc.pdf). Scripts de test : /home/claude/uxscripts/.
Persona : dirigeant pressé, non technique, Chrome PC, parfois smartphone.

## 1. Synthèse

Le parcours nominal PC est rapide et convaincant : du brief au Studio en 3 clics et environ 4 secondes, export PDF en 1,7 s, annulation et glisser-déposer fiables, interface sobre et lisible. Les vrais problèmes sont ailleurs :

1. La qualité du découpage du brief s'effondre dès que le brief est un paragraphe continu (cas le plus fréquent) : 3 slides au lieu de 6, titre tronqué par « … », même texte sur deux slides, leviers et chiffres perdus.
2. Le smartphone est cassé sur l'écran Brief (page plus large que l'écran, texte coupé, chevauchements) et peu praticable en Studio (exports cachés dans une barre à défilement invisible, édition loin de la slide).
3. Plusieurs textes non demandés finissent dans le livrable (« IA et transformation » en pied de la dernière slide, « Nouvelle slide » exportée sans alerte, ancien titre recasé en sous-titre barré par un filet).

## 2. Comptage des parcours

| Parcours | PC 1440x900 | Smartphone 390x844 |
|---|---|---|
| P1 Brief → Studio | 3 clics (zone de saisie, « Analyser avec mon DA », « Générer les visuels et ouvrir le Studio ») ; attente 0,6 s (analyse) + 3,0 s (génération) ; 2 moments de doute | 3 touchers, mêmes temps ; mais écran Brief débordant (texte coupé à droite) ; le bouton Analyser est hors écran sous la saisie (y = 901 px) |
| P3 Studio (8 actions) | 10 clics + 1 glisser : titre 1 double-clic + Entrée (après un premier clic simple inopérant), forme 2 (miniature + « Chiffres »), ajout 1 (+1 facultatif pour la forme), réordonner 1 glisser, annuler 1, direction 2 (onglet + carte), format 1, export PDF 1 (1,7 s) | 12 touchers + environ 6 défilements verticaux (aller-retour slide ↔ panneau) + 1 défilement horizontal non signalé pour trouver « Exporter PDF » ; réordonner non découvrable (bouton « … » invisible au tactile) |
| P4 Coach | 2 clics pour lancer (onglet Coach, « Démarrer ») ; compte rendu accessible après un premier essai | bouton « Démarrer la répétition » sous la ligne de flottaison (slide d'abord) |

## 3. Frustrations classées par impact

### Impact élevé

**U-01 — Brief en un seul paragraphe : découpage pauvre, titre tronqué, doublon, contenu perdu** (P2)
- Voulu : coller un paragraphe tel qu'il sort d'un mail et obtenir 6 à 8 slides.
- Constaté : une phrase longue à virgules donne 3 slides ; les slides 1 et 2 ont le même titre « Nos commerciaux rappellent les leads en moyenne en 4 heures alors que le… » (le « … » est dans le texte et s'affiche sur la slide) ; les trois leviers, « 15 minutes » et « trente secondes » disparaissent ; la note du DA affirme pourtant « Aucun chiffre n'a été inventé : ajoutez vos propres données » alors que le brief en contenait. Avec des phrases séparées par des points : 5 pages, mais la couverture fusionne deux phrases et est tronquée (« …demain en 15… »), « 4 Piliers » proposé pour 3 leviers, le contraste 4 h → 15 min n'est plus une slide chiffre.
- Preuves : p2_pc_02_storyboard.png, p2_pc_03_planche.png, p2_pc_01_note.png, p2b_pc_storyboard_phrases.png.
- Correction : dans le découpage local, si le brief a moins de 3 lignes, découper d'abord en propositions (points, « ; », « : », « donc », « alors que », « grâce à », énumérations « un…, un…, et un… ») avant de construire le plan ; ne jamais tronquer un titre avec « … » mais reformuler en titre court (sujet + verbe, 8 mots maximum) et déplacer le reste en conclusion ; dédoublonner les titres identiques ; réutiliser le détecteur de chiffres existant (celui qui crée le cadran en P1) sur le paragraphe pour produire la slide chiffres ; dans la note du DA, lister ce qui n'a pas été repris (« 2 idées du brief non placées : … ») au lieu de la phrase générique sur les chiffres.

**U-02 — Smartphone : l'écran Brief est plus large que l'écran** (P5)
- Voulu : taper son brief sur téléphone.
- Constaté : la colonne du brief mesure 576 px dans un écran de 390 px ; titre, accroche, zone de saisie et exemples sont coupés à droite ; « Dicter votre brief à la voix » chevauche le bouton « LinkedIn 4:5 » ; après un toucher dans la zone de saisie, la page se décale (marge gauche perdue). Cause mesurée : `.brief-grid` a une colonne calculée à 576 px (contenu non cassable, probablement l'eyebrow en capitales espacées), `html/body` en overflow-x hidden masque le défaut sans le corriger.
- Preuves : p5_mob_01_accueil.png, p5_mob_02_brief_saisi.png, et la capture « avant » mobile_01_brief.png.
- Correction : en dessous de 720 px, `grid-template-columns: minmax(0, 1fr)` sur `.brief-grid`, `min-width: 0` sur `.brief-main`, autoriser le retour à la ligne de l'eyebrow ; passer la barre de composition (dictée + formats + pages) sur deux lignes.

**U-03 — Smartphone Studio : exports introuvables, pas de retour visuel pendant l'édition** (P5)
- Voulu : exporter le PDF et corriger un titre en voyant le résultat.
- Constaté : la barre d'outils `.studio-actions` fait 727 px dans 366 px visibles, elle défile horizontalement sans aucun indice (ni dégradé ni flèche) ; « Exporter PDF » est à x = 601, hors écran. Le panneau Texte est 700 px sous la slide : chaque correction impose un aller-retour de défilement pour voir l'effet. Le « débordement » de la capture avant (mobile_02_studio.png) est ce défilement de la barre d'outils et des miniatures, pas celui de la page (scrollWidth page = 390).
- Preuves : p5_mob_04_studio_haut.png, p5_mob_05_studio_full.png, p5_mob_08_apres_tap_miniature2.png, p5_mob_14_export_visible.png.
- Correction : sur mobile, sortir « Exporter PDF » de la barre (bouton fixe dans la barre d'actions au-dessus des onglets Brief/Plan/Studio/Coach, ou dans le bandeau 01 / 06) ; ajouter un dégradé de bord sur `.studio-actions` ; garder une vignette de la slide active collante (sticky) en haut du panneau d'édition.

**U-04 — Texte non demandé dans le livrable : « IA et transformation »** (P1, P3)
- Voulu : un support sur le rappel des leads.
- Constaté : la dernière slide porte en pied « IA et transformation » (valeur par défaut `tagline` dans app/main.js l.109), sans lien avec le sujet ; présent aussi dans le PDF exporté. Un dirigeant qui publie sur LinkedIn ne le verra pas forcément.
- Preuves : p1_pc_05_planche_slides.png (slide 6, bas droite), p3_pc_15_pdf_pages.png (page 6).
- Correction : tagline vide par défaut ; la remplir uniquement avec la « Signature » saisie au Brief ; sinon rien.

**U-05 — Export sans garde-fou : « Nouvelle slide » et défauts partent dans le PDF** (P3)
- Voulu : exporter un support propre.
- Constaté : une slide ajoutée et laissée avec le titre « Nouvelle slide » est exportée telle quelle (page 7/7 du PDF) ; le compteur « Contrôle » affichait 6 points, l'export ne dit rien.
- Preuves : p3_pc_12_apres_export.png, p3_pc_15_pdf_pages.png.
- Correction : au clic sur Exporter, si le Contrôle signale des points bloquants (texte par défaut, slide vide), afficher une confirmation courte « 1 slide contient encore “Nouvelle slide”. Exporter quand même / Corriger » en réutilisant « Tout corriger ».

### Impact moyen

**U-06 — Modifier le titre fait apparaître l'ancien titre en sous-titre, barré par le filet** (P3)
- Constaté : après double-clic et saisie de « Rappeler chaque lead en 15 minutes », l'ancien titre « Rappeler les leads plus vite » s'affiche sous le nouveau, traversé par le filet horizontal et collé à « GLISSEZ » ; le nom du projet en haut à gauche et le nom du fichier PDF gardent l'ancien titre ; le visuel de couverture change (orbite → horloge) sans que l'utilisateur l'ait demandé.
- Preuves : p3_pc_04_titre_valide.png, p3_pc_04b_zoom_sous_titre.png.
- Correction : ne pas recycler l'ancien titre en sous-titre (ou seulement si le champ conclusion était vide et avec un emplacement au-dessus du filet) ; synchroniser le titre du projet sur le titre de la couverture tant que l'utilisateur ne l'a pas renommé ; ne pas regénérer le visuel sur une simple correction de texte.

**U-07 — Le changement de forme ne suit pas le changement de direction** (P3)
- Constaté : slide 2 passée en « Chiffres » (4 h / 15 min, très réussie) ; en basculant sur Réel ou Typographique, la slide redevient un texte avec les chiffres en petit ou disparus (« Aujourd'hui » seul). L'utilisateur croit avoir perdu sa correction.
- Preuves : p3_pc_05_forme_chiffres.png, p3_pc_09_direction_reel.png, p5_mob_12_direction_typo_haut.png, p3_pc_15_pdf_pages.png (page 2).
- Correction : propager aux trois directions tout changement de forme fait par l'utilisateur (comme c'est déjà fait pour le texte : « 3 directions ») ou, a minima, l'annoncer dans la carte Direction (« votre forme Chiffres de la slide 2 sera conservée / remplacée »).

**U-08 — Annuler juste après « Nouvelle slide » ne marche pas au clavier** (P3)
- Constaté : après « Nouvelle slide », le focus est placé dans l'éditeur de titre de la slide ; Ctrl Z agit dans le champ et la slide reste (7 slides). Seul le bouton « Annuler » du toast ou de la barre fonctionne. Dans une séquence (titre modifié puis ajout puis Ctrl Z), le bouton Annuler du toast n'a pas non plus retiré la slide. Le toast « Nouvelle slide… Annuler » reste affiché après l'annulation.
- Preuves : p3_pc_06_nouvelle_slide.png, p3_pc_13_toast_perime.png, p5_mob_11_direction.png (toasts empilés).
- Correction : si l'éditeur direct n'a reçu aucune frappe, laisser Ctrl Z remonter à l'historique global ; fermer le toast dès qu'une annulation a eu lieu ou qu'une autre action est faite.

**U-09 — Coach sans micro : message trompeur et compte rendu vide présenté comme une répétition** (P4)
- Constaté : sans micro, « Démarrer » affiche « Écoute interrompue par le navigateur : vos mesures sont conservées » et en même temps « Je vous écoute… présentez cette slide » ; le bouton reste « Démarrer ». Le compte rendu annonce « 1 / 6 slides répétée », durée 0 s, et propose « Refaire la slide 1 ».
- Preuves : p4_pc_02_demarrer_sans_micro.png, p4_pc_03_compte_rendu.png.
- Correction : distinguer « micro indisponible ou refusé » (message : « Micro non disponible : autorisez-le dans la barre d'adresse de Chrome », lien d'aide, pas de compte rendu) de « écoute interrompue » ; ne compter une slide comme répétée qu'au-delà de 3 s de parole.

**U-10 — Réordonner et dupliquer invisibles au tactile** (P5)
- Constaté : le bouton « … » des miniatures (Monter, Descendre, Dupliquer, Supprimer) est en opacité 0 hors survol ; sur téléphone, aucun moyen visible de réordonner.
- Preuve : mesure opacity = 0 (script p5b.py), p5_mob_05_studio_full.png.
- Correction : `@media (hover: none) { .thumb .thumb-more { opacity: 1 } }` sur la miniature active.

**U-11 — Notifications tronquées, jargonneuses et hors sujet** (P1, P3)
- Constaté : le toast bas droit est coupé (« Votre support est prêt à… ») et chevauche la barre de navigation ; il affiche ensuite « Approche A (métaphore « autonomie ») en Photographie immersive pour rendr… », texte interne (creative.js l.137) qui parle d'« autonomie » pour un sujet de rappel de leads ; un bandeau « Recherche Banque d'images libres 4 / 4 (Page 5)… » reste affiché longtemps quand le réseau ne répond pas.
- Preuves : p1_pc_04_studio.png, p3_pc_05_forme_chiffres.png, p3_pc_12_apres_export.png.
- Correction : un seul emplacement de message, sur deux lignes sans troncature ; ne jamais afficher le champ `why` interne ; arrêter la recherche de photos au premier échec réseau avec un message simple (« Pas de connexion : visuels dessinés conservés »).

**U-12 — Slide chiffre au titre faible** (P1)
- Constaté : le contraste clé du brief (4 h → 15 min) donne une slide titrée « Aujourd'hui » avec un cadran « 4h, cadran de 12 heures » ; le message est dans le petit texte.
- Preuve : p1_pc_05_planche_slides.png (slide 2).
- Correction : quand une ligne contient « Aujourd'hui : X. Demain : Y », titre = « De X à Y » ; libellé du cadran sans jargon (« délai de rappel »).

**U-13 — Smartphone Coach : le bouton principal n'est pas visible** (P4/P5)
- Constaté : la slide occupe l'écran, « Démarrer la répétition » est sous la ligne de flottaison.
- Preuve : p4_mob_01_coach.png.
- Correction : sur mobile, placer le bouton Démarrer au-dessus de la slide (ou réduire la slide à 50 % de hauteur).

### Impact faible

**U-14 — Clic simple sur le titre puis frappe : rien ne se passe** (P3). L'étiquette « double-clic ou Entrée » apparaît au survol, mais la frappe après un clic simple est perdue sans retour. Correction : un caractère tapé sur une zone sélectionnée ouvre l'édition avec ce caractère. Preuve : p3_pc_02_clic_simple_frappe.png. L'étiquette masque aussi l'eyebrow « 01 — ACCROCHE ».

**U-15 — Panneau Texte de la couverture incohérent** (P1). Sur la couverture : champs « Chiffre · colonne 1/2 » et suggestions « + Mettre un radar », « + Mettre un graphique » ; « 5 éléments à compléter » donne l'impression d'un travail inachevé. Correction : n'afficher que les champs et suggestions pertinents pour la forme. Preuve : p1_pc_04_studio.png.

**U-16 — Mot orphelin et césure** (P1, P3). Couverture « Rappeler les leads plus / vite » ; en direction Réel, « rendez-vou / s » coupé au milieu du mot dans les miniatures. Correction : équilibrage des lignes de titre et interdiction de couper un mot. Preuves : p1_pc_04_studio.png, p3_pc_09_direction_reel.png.

**U-17 — Après « Analyser », le brief disparaît de l'écran** (P1). La page défile jusqu'à la note ; le brief et les réglages (Public, Objectif, Ton) sont hors vue et la note annonce « 3 directions complètes générées » sans les montrer. Correction : rappel du brief en une ligne dans l'en-tête de la note avec « Modifier » ; phrase « Vous choisirez la direction dans le Studio ». Preuve : p1_pc_02_note_da.png. Artefact mineur : l'ombre du bouton Analyser traverse l'en-tête flouté (p1_pc_02c_zoom_entete.png).

**U-18 — Storyboard : ligne « Métaphore visuelle » identique partout** (P2). « Visuel éditorial gratuit (IA ou photothèque) » sur chaque carte, aucune information. Correction : afficher l'idée de visuel réelle ou retirer la ligne. Preuve : p2b_pc_storyboard_phrases.png.

**U-19 — Voix du DA activée par défaut** (P1, constat dans le code : `voiceReadout: true`, app/main.js l.111). L'application parle à voix haute après génération, gênant en open space ou en réunion. Correction : désactivée par défaut, proposée une fois.

## 4. Ce qui fonctionne bien (à préserver)

1. Parcours nominal PC très court : 3 clics, environ 4 s, sans clé, sans compte.
2. Brief à lignes courtes bien compris : 6 slides pertinentes, leviers en piliers, chiffres en cadran, appel à l'action final (p1_pc_05_planche_slides.png).
3. Changement de forme immédiat et réussi (slide Chiffres 4 h / 15 min, p3_pc_05_forme_chiffres.png).
4. Nouvelle slide : menu « Forme » clair placé à côté du rail, toast avec Annuler (p3_pc_06_nouvelle_slide.png).
5. Glisser-déposer des miniatures fiable, menu « … » complet avec raccourcis (Monter Alt↑, Dupliquer Ctrl D), annulation exacte de l'ordre (p3_pc_07d_menu_miniature.png).
6. Carte Direction avec aperçus réels des trois directions, bascule en un clic sur tout le support.
7. Format 4:5 ↔ 16:9 en un clic avec recomposition automatique des mises en page.
8. Export PDF en 1,7 s, nommé d'après le sujet, confirmation « PDF téléchargé (7 pages) ».
9. Compte rendu du Coach lisible : 4 indicateurs, points forts / axes, répétition ciblée, tableau par slide (p4_pc_03_compte_rendu.png).
10. Avertissement clair sur l'envoi à Gemini et option « Analyse locale uniquement » sur le Brief.
11. Aucune erreur JavaScript relevée sur l'ensemble des parcours.

## 5. Priorités proposées (sans refonte)

| Ordre | ID | Effort estimé | Gain |
|---|---|---|---|
| 1 | U-02 | 30 min (CSS) | mobile utilisable dès le premier écran |
| 2 | U-04 | 10 min | plus de texte parasite dans le livrable |
| 3 | U-01 | 1 à 2 j (découpage local) | qualité du support pour le cas le plus fréquent |
| 4 | U-05 | 2 h (réutilise Contrôle) | plus de slide vide exportée |
| 5 | U-03 | 3 h (CSS + déplacement d'un bouton) | export et édition possibles au téléphone |
| 6 | U-06, U-07, U-08 | 1 j | confiance dans l'édition |
| 7 | U-09, U-11, U-13 | 0,5 j | messages justes, moins de doute |
| 8 | U-10, U-12, U-14 à U-19 | 1 j | finitions |

Toutes ces corrections respectent le référentiel des acquis (parcours en 4 étapes, fonctionnement sans clé, aucun chiffre inventé, CSP stricte, aucune fonction supprimée).
