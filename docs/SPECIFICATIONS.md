# Studio Exécutif V4 — Spécifications (Agent 1)

Branche `feat/studio-v4`, créée depuis `feat/studio-v3-da` (passe finale incluse, 98 tests verts au départ).
Références de qualité : `docs/reference/` (carrousel « Un chatbot répond. Un agent agit. » et infographie « 4 IA, 4 écosystèmes »).

## 1. Objectifs

1. Chaque slide reçoit une image **créée pour son message**, dans une direction artistique tenue sur tout le support.
2. Studio produit, depuis un même brief : carrousel, présentation, infographie, post LinkedIn, animation (MP4 et GIF) et plaquette A4.
3. L'utilisateur ajuste en langage naturel, à l'écrit ou à la voix.
4. Studio adopte la marque d'un client à partir de son logo.
5. Gratuit sans clé ; nettement meilleur avec Gemini, et en option OpenAI.

## 2. Constat sur l'existant

| Constat | Conséquence |
|---|---|
| Les prompts d'image sont génériques (« refined editorial art direction ») : aucune palette, aucune lumière, aucun texte dans l'image, aucune cohérence entre slides | C'est la cause principale de l'écart avec la référence |
| Liste `IMAGE_MODELS` à aligner sur la documentation officielle (rectifié le 29/12/2026 : `gemini-3.1-flash-lite-image` et `gemini-nano-banana-2.1` sont des modèles documentés, pas des noms inventés) | Replis inutiles sur des modèles éteints |
| Aucun fournisseur OpenAI | Une seule source d'images IA avec clé |
| Pas de texte de post, pas d'animation, pas de plaquette, pas de retouche en langage naturel, pas d'import de marque | Capacités demandées absentes |

## 3. Fonctionnalités

| ID | Fonctionnalité | Module | Priorité |
|---|---|---|---|
| F1 | Bible de style par support : palette du brief ou de l'univers, lumière, matières, cadrage, objets récurrents, interdits | `app/engine/imagegen.js` | P1 |
| F2 | Prompt par slide = scène concrète du concept + texte court intégré (4 mots au plus, en français, entre guillemets) + bible + interdits | `imagegen.js` | P1 |
| F3 | Chaîne de fournisseurs : Gemini (clé) → OpenAI (clé) → Pollinations (sans clé, 1 image / 45 s) ; banque de photos en dernier recours sans clé | `imagegen.js`, `app/openai.js` | P1 |
| F4 | Régénérer l'image d'une slide avec une consigne (« plus chaleureux », « vue de dessus »…) | `imagegen.js`, `main.js` | P1 |
| F5 | Modèles vérifiés le 29/12/2026 dans la documentation officielle. Gemini texte : `gemini-3.6-flash`, `gemini-3.8-flash`, `gemini-3.5-flash-lite` ; Gemini image : `gemini-3.1-flash-image`, `gemini-nano-banana-2.1`, `gemini-3.1-flash-lite-image` (dernier secours `gemini-2.5-flash-image`) ; OpenAI : `gpt-image-2.5-flare`, `gpt-image-2.5-sunburst`, `gpt-image-2` (déprécié). Repli sur 404 ou 400 « modèle » ; erreurs typées (clé, quota, code réel) | `gemini.js`, `openai.js` | P1 |
| F6 | Texte du post LinkedIn (accroche, corps, question, hashtags), local ou Gemini, copiable | `app/engine/post.js` | P1 |
| F7 | Animation d'une slide : apparition, comptage des chiffres, zoom lent ; export MP4 ou WebM (MediaRecorder) et GIF (encodeur local) | `app/engine/animate.js`, `app/animation.js`, `vendor/gifenc.esm.js` | P2 |
| F8 | GIF humoristique en trois temps (situation, rebondissement, chute) | `animate.js`, `animation.js` | P2 |
| F9 | Plaquette A4 recto-verso générée depuis le deck, export PDF | `app/brochure.js` | P2 |
| F10 | Retouche en langage naturel, texte ou voix (changer de slide, de type, de titre, d'image, ajouter, supprimer, plus sobre, direction N) ; repli Gemini si la phrase n'est pas comprise | `app/engine/edit.js`, `main.js` | P2 |
| F11 | Import de marque depuis un logo : couleurs extraites, logo en signature, univers « Ma marque » | `app/engine/brand.js`, `renderer.js` | P2 |

## 4. Parcours utilisateur cible

1. Brief dicté ou écrit → Analyser → Studio avec trois directions.
2. « Générer les images » : une image sur mesure par slide, dans la bible de style.
3. Retouche : « slide 3 plus chaleureuse », « ajoute une slide chiffres », ou consigne sur une image.
4. Sorties : PDF, PPTX, PNG, post LinkedIn, MP4, GIF, plaquette.

## 5. Architecture

Fonctions pures dans `app/engine/` (testées sous Node) ; accès réseau dans `app/gemini.js` et `app/openai.js` ; accès navigateur (canvas, MediaRecorder, téléchargements) dans `app/animation.js` et `app/brochure.js`. `main.js` orchestre.

## 6. Contraintes

Celles du cahier des charges V3 (vanilla, CSP stricte, sans serveur, exports préservés, nom du design system absent de `app/`). Ajouts : `connect-src` autorise `https://api.openai.com` ; aucune dépendance d'exécution externe (l'encodeur GIF est copié dans `vendor/`) ; clés stockées uniquement dans le navigateur.

## 7. Cas particuliers

1. Aucune clé : génération IA via Pollinations à la demande (limite 45 s), banque de photos pour le lot.
2. Quota ou facturation Gemini : bascule automatique vers OpenAI si une clé existe, sinon message clair.
3. MediaRecorder absent ou MP4 non supporté : WebM, puis GIF seul.
4. Logo à fond transparent ou monochrome : les couleurs quasi blanches, noires et transparentes sont ignorées ; à défaut, l'univers courant est conservé.
5. Consigne de retouche non comprise sans clé : message listant des exemples.

## 8. Critères d'acceptation

| N° | Critère |
|---|---|
| A1 | Le prompt d'image d'une slide contient la scène du concept, la palette en hexadécimal, la lumière, les matières et la liste d'interdits |
| A2 | Deux slides d'un même deck partagent la même ligne de style |
| A3 | Texte intégré à l'image : 4 mots au plus, jamais de chiffre non fourni |
| A4 | Une consigne de retouche modifie le prompt de façon traçable |
| A5 | Fournisseur indisponible → fournisseur suivant, sans erreur bloquante |
| A6 | Post LinkedIn : accroche = première slide, question finale reprise, 3 à 5 hashtags, aucun chiffre absent du deck |
| A7 | Animation : frames rendues par le vrai moteur ; comptage de 0 à la valeur exacte ; GIF en boucle |
| A8 | Plaquette : 2 pages A4, PDF téléchargeable, aucun texte coupé |
| A9 | Retouche : au moins 12 formulations françaises reconnues, testées |
| A10 | Logo : 1 à 3 couleurs dominantes extraites, contraste du texte au moins 4,5:1 |
| A11 | Les 98 tests existants restent verts |

## 9. Plan de tests

Tests unitaires Node pour `imagegen`, `post`, `animate` (calcul des frames), `edit`, `brand` (palette sur pixels simulés), `openai` (fetch simulé, repli 404). Tests de bout en bout en navigateur sans interface : génération du deck de démonstration, animation, GIF, plaquette, retouche, import de logo, export PDF. Les appels réels à Gemini, OpenAI et Pollinations ne sont pas exécutables dans l'environnement de développement : ils sont marqués NON TESTÉ et vérifiés par l'utilisateur sur la prévisualisation.

## 10. Priorités

F5, F1, F2, F3, F4, F6, puis F10, F7, F8, F9, F11.
