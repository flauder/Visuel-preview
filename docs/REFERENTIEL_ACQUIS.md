# Référentiel des acquis — Studio Exécutif

Version de référence : commit 3b7999e (V7.2), branche de travail `feat/studio-v8-autonomie`.
Ce document liste ce qui a été décidé et validé avec Xavier. Toute modification doit le préserver ; un retrait exige une justification et une restauration possible.

## 1. Produit et décisions
| # | Acquis | Origine |
|---|---|---|
| A1 | Une seule application (pas de version séparée), HTML/CSS/JS vanilla en modules ES, sans build, GitHub Pages, installable (PWA) | Décembre 2026 |
| A2 | Cible prioritaire : Chrome sur PC ; le mobile doit rester utilisable | 28/12/2026 |
| A3 | Parcours en 4 étapes : Brief → Storyboard → Studio → Coach oral | V4 |
| A4 | Fonctionne sans clé API ; les clés (Gemini, OpenAI, Pexels) améliorent le résultat | Exigence clé |
| A5 | Images d'abord depuis une banque de photos, passage aux images IA au choix de l'utilisateur | 28/12/2026 |
| A6 | Trois directions créatives réellement différentes (Métaphore, Réel, Typographique) : photos, dispositions, schémas | Décembre 2026 |
| A7 | L'outil choisit la disposition seul et propose des alternatives | Décembre 2026 |
| A8 | Import photos, PDF, Excel, CSV avec extraction 100 % locale (aucun jeton IA) | 29/12/2026 |
| A9 | Choix et réglage des polices ; interface claire, épurée, classe, moins sombre | 29/12/2026 |
| A10 | Direction artistique : noir chaud, serif élégante, filets, accent champagne discret ; classe et sobre, rien de voyant | Préférence durable |
| A11 | Exports : PDF, PPTX, PNG, post LinkedIn, GIF/MP4 animés, plaquette A4 | V4 |
| A12 | Import de la marque du client (logo, couleurs) | 28/12/2026 |
| A13 | Aucun chiffre inventé : seules les données de l'utilisateur alimentent chiffres et graphiques | Constant |
| A14 | Rien n'est envoyé à une IA sans clic explicite ou option activée par l'utilisateur ; option « Analyse locale uniquement » | Constant |

## 2. Studio (édition)
Édition directe sur la slide ; rail de miniatures avec glisser-déposer ; 4:5 et 16:9 ; plein écran / Présenter ; annuler / rétablir (Ctrl Z / Ctrl Y) y compris pour les réglages ; aperçu au survol ; barre de commande Ctrl K ; insertion d'une slide en un clic puis bandeau « Forme » (Alt N) ; Optimiser (Alt O) ; Contrôle du support avec « Tout corriger » ; 19 formes de slide dont piliers, cycle, frise, citation, graphiques (barres, courbe, anneau, radar), chiffres clés, et les formes « chiffre en image » (dots, dial, units) ; infographies AntV ; fil continu panoramique (4:5) ; bichromie noir et champagne (par défaut, photos et visuels génératifs) ; titre derrière le sujet (détourage local MediaPipe dans segment.html isolée) ; univers, palettes, coins, textures.

## 3. Brief
Dictée vocale ; réglages public, objectif, ton, style et traitement des images, signature ; fichiers joints ; note du DA qui annonce le plan du Studio (chiffres en image, photos libres créditées, bichromie, fil continu) ; « Générer les visuels » applique les chiffres en image (annulable) puis cherche les photos.

## 4. Coach oral
Répétition chronométrée avec transcription ; contrôle du message (fond avant la forme : hors-sujet plafonné à 25, message non passé à 50) ; tics et répétitions ; alerte en direct ; analyse de la voix ; réécoute ; répétition ciblée avec avant/après ; fiche orateur ; questions-réponses ; coach expert local avec verdict (Prêt / Presque prêt / Pas prêt) ; Gemini coach principal sur demande ; vérification des citations ; compte rendu de fin de répétition.

## 5. Contraintes techniques
CSP stricte (pas de 'unsafe-inline', 'unsafe-eval', 'wasm-unsafe-eval' dans index.html ; exception isolée segment.html) ; aucun style ni script inline ; ids conservés, aucune fonction supprimée ; VERSION de sw.js incrémentée et nouveaux fichiers ajoutés à CORE ; aucune dépendance payante ; aucun nom de modèle IA sans source officielle ; tests : `node --test tests/*.test.mjs` et scripts Playwright dans /home/claude/scripts.
