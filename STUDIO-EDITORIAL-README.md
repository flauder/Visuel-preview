# Studio Éditorial Exécutif 4.0

Branche : studio-aurora-mobile. Cette livraison ne modifie pas main ni les autres branches.

## Parcours mobile

L'écran studio-guide.html privilégie trois actions : **écrire/dicter une idée**, choisir l'intention et sélectionner le format. La valeur initiale est **Carrousel LinkedIn 4:5**. L'utilisateur peut lancer directement trois propositions, ou entrer dans les questions guidées facultatives. La signature de l'auteur est facultative et conservée dans la session.

La dictée de Studio est **locale uniquement** : le code exige SpeechRecognition.processLocally et ne déclenche pas de reconnaissance vocale distante. La disponibilité réelle dépend du navigateur et d'un modèle de langue déjà installé. Lorsque ce mode n'est pas disponible, la saisie clavier fonctionne. La dictée propre au clavier système est extérieure à Studio et peut suivre une autre politique réseau.

Les créations sont dessinées localement en SVG et sauvegardées dans IndexedDB. Aucune clé API, aucun appel Gemini/OpenAI et aucune facturation API. Le service worker charge des ressources **de la même origine** (HTML, JS, CSS, polices locales et bibliothèques d'export). Il n'y a pas d'appel aux services externes par l'application.

## Système graphique

Palette principale Éditorial Exécutif (Blanc & Bleu profond) :
- Fond #FFFFFF ou #F9F9FB.
- Texte #0B132B, police Inter, titre 700-800 et letter-spacing -0.03em lorsque compatible.
- Accent #1D5BFF pour repères et actions clés.
- Gris de surface #F2F4F8, gris de signature #64748B.
- Aucun halo, orbe décoratif, fond dégradé ni illustration 3D factice.

Six archétypes, sélectionnables dans Direction artistique :
1. Couverture éditoriale.
2. Comparaison Avant / Après.
3. Grille 4 piliers numérotés.
4. Boucle de décision à quatre étapes.
5. Cadre Photo Éditoriale + Thèse.
6. Clôture & Question ouverte.

Le carrousel automatisé suit la progression **couverture → contenus/photo → piliers/comparaison/cycle → clôture**. L'algorithme applique une alternance déterministe ; ce n'est **pas** une compréhension sémantique par un modèle IA. Il n'invente aucune preuve, photo ou chiffre. Les cas d'usage et explications viennent du brief de l'utilisateur.

Pour un brief de 144 blocs maximum, il crée au plus 50 pages (1 couverture + jusqu'à 48 pages de contenu + 1 clôture). Tous les messages sont conservés dans les pages centrales. Le titre peut être repris dans le pied de page et les messages clés repris dans la clôture.

## Cadre photo éditorial

Dans studio.html, les rectangles marqués photoSlot sont tactiles. Une simple pression ouvre le sélecteur d'images natif du téléphone ou du PC. L'import vérifie le type PNG/JPEG/WebP, 5,5 Mo maximum, et vérifie que le projet et la page n'ont pas changé pendant la lecture. Le cadre devient une image fit:cover, avec coins arrondis conservés sur SVG et PNG. Une nouvelle pression permet de remplacer la photo.

Les images sont conservées dans IndexedDB ; elles ne sont ni transmises à un serveur d'IA, ni sauvegardées dans un cloud. L'import JSON préserve l'association entre le cadre et son indication d'import. L'historique Annuler/Rétablir est maintenu.

## Pagination et auteur

Une signature est facultative ; aucune identité n'est imposée en dur. Chaque carrousel possède une pagination 1 / N, 2 / N, etc. Les numéros s'actualisent lorsque des pages sont ajoutées, copiées ou supprimées. Les métadonnées éditoriales et l'auteur sont préservés dans le JSON du projet.

## Exports

Les exporteurs déjà présents restent utilisés : PNG HD, SVG, JSON, PDF multipage et PowerPoint.
- Le texte et les formes simples restent modifiables dans PowerPoint.
- Les effets complexes et les photographies peuvent être rasterisés individuellement.
- Les polices Inter sont fournies localement ; certaines graisses peuvent être synthétisées par le navigateur.
- Les exports SVG requièrent un accès aux fichiers de polices internes au moment de la sérialisation.

## Exécution locale

Servir la racine du dépôt en local avec Python :
  python -m http.server 8000

Ouvrir http://localhost:8000/studio-guide.html. Une PWA déjà installée peut devoir être relancée pour activer le nouveau service worker studio-editorial-v4.0. Ne pas ouvrir les fichiers directement en file:// pour tester IndexedDB/PWA.

## Tests

  node --test tests/studio-guide.test.mjs tests/studio-aurora.test.mjs tests/studio-editorial.test.mjs

La livraison comporte 27 cas de test. Leur logique a été exécutée dans un harnais JavaScript avec simulations DOM/Node et **27 cas ont passé**. Le dépôt n'a pas été cloné dans un conteneur Node connecté et la commande ci-dessus n'a pas pu être lancée dans cet environnement. Les six layouts ont été générés sous trois ratios, et 72 scénarios de carrousel allant jusqu'à 50 pages ont été validés par doubles de mesures de texte.

**Avant publication, tests obligatoires en navigateur réel** : Chromium Android, Safari iOS, clavier virtuel, VoiceOver/TalkBack, import photo, sauvegardes/annulations, SVG/PNG/PDF/PPTX avec police embarquée, et texte très long. Aucun visuel réel produit dans le navigateur n'a été validé pendant cette livraison.

## Modifications

- studio-cinema.js : six archétypes, palette et carrousels.
- studio-aurora.css : design éditorial sobre responsive.
- studio-guide.html, studio-guide.js, studio-guide-bridge.js : brief, intention, format, signature.
- studio.html, studio.js, studio-mobile.js : photo en un toucher, historique et métadonnées.
- studio-voice.js : refus d'une dictée distante.
- sw.js : cache PWA v4.
- tests/studio-guide.test.mjs, tests/studio-aurora.test.mjs : évolution des assertions d'environnement.
- tests/studio-editorial.test.mjs : couverture dédiée.

Contrainte : cette branche est un **prototype éditorial à auditer** ; elle n'est pas fusionnée en production.
