# STUDIO Express — version 2.2 locale
Branche : studio-express, basée sur c97baf3 (correctifs Claude). La V1 et studio-v2 restent intactes.

## Démarrage
Servir les fichiers statiques (python -m http.server 8000), ouvrir http://localhost:8000/studio.html. Déploiement GitHub Pages possible après validation. Aucun serveur Node, compte IA ni clé API ne sont requis.
## Parcours
1. Écrire, coller ou dicter une accroche puis les messages.
2. Choisir un format et une ambiance, ou comparer 3 univers.
3. Générer 3 propositions éditables. Les briefs longs sont répartis sur plusieurs pages (jusqu'à 49). Les règles de découpage préservent les mots, ne comprennent pas sémantiquement les demandes; vérifier le texte et les réglages. Choisir une proposition sauvegarde l'ancien projet avant d'ouvrir un nouveau projet.
4. Retoucher par sélection, glisser-déposer, propriétés, double-clic (correctif Claude), puis PNG HD direct, PDF, PPTX, SVG ou JSON.
Le panneau Direction conserve 8 styles, 8 mises en scène, 6 formats, l'harmonisation, la présentation et la bibliothèque de formes. PowerPoint : textes et formes simples éditables, autres éléments convertis en images; PDF multipage raster. IndexedDB conserve projets et images; historique sans images dupliquées. Les images inutilisées ne sont pas encore purgées.
## Aucun appel API IA dans la V2 Express
Le HTML ne charge plus studio-ai.js; l'ancienne fonction de requête a été supprimée du moteur et une CSP interdit les connexions script vers des origines externes. Le code historique studio-ai.js et studio-server.mjs reste dans le dépôt, mais n'est pas chargé ni utilisé par le parcours Express. La V1 est distincte et peut utiliser ses propres API: ne pas l'utiliser avec une clé facturable si la contrainte zéro dépense s'applique.
Dictée via SpeechRecognition/webkitSpeechRecognition du navigateur : permission micro, HTTPS ou localhost, compatibilité et Internet selon navigateur. Studio ne stocke pas l'audio. Le service de reconnaissance est géré par le navigateur, pas par l'API Gemini.
Les illustrations peuvent être créées dans un outil existant, avec un prompt préparé localement, puis importées. Studio n'appelle pas cet outil. Respecter les quotas/conditions de l'outil externe. Aucune génération d'image IA native dans Express.
Le cache hors ligne inclut les modules locaux et les bibliothèques d'export.
## Contrôles
270 scénarios structurels (5 exemples × 6 formats × 3 choix d'ambiance × 3 propositions) ont été testés avec doubles de mesure de texte : préservation des blocs, dimensions positives et coordonnées finies. Syntaxe JS et références HTML contrôlées. Tests réels navigateur, performance perçue, dictée, export et rendu visuel à faire. Aucune mesure chronométrée réelle. Cette version ne remplace pas main.

## Studio Express Mobile 2.3
Sous 760 px, navigation basse Créer / Atelier / Projets / Plus, un écran à la fois, contrôles tactiles, réglages séparés, accès direct au texte, à la photo et à la présentation. Le bureau conserve son éditeur. Une composition créée ou un projet ouvert bascule dans l'atelier. Le bouton Texte ouvre un dialogue de modification (pas besoin de double-clic). L'export est regroupé dans Exporter. Le manifeste studio-mobile.webmanifest lance studio.html et garde le manifeste historique de la V1 intact. Installer Studio déclenche la proposition native si le navigateur la fournit, sinon explique la procédure iOS/Android. PWA statique, HTTPS requis hors localhost, pas d'APK ni de publication sur un store. Service worker actualisé. Aucune API IA activée dans Express. Tests sur vrais téléphones requis, dont clavier, orientation, dictée, installation, cache et exports.

## Studio One 2.4
Un seul champ obligatoire. Format et ambiance automatiques par règles locales, surcharge facultative. Les indications de format et de style sont détectées par mots-clés, pas par un modèle IA ; le texte du brief peut encore apparaître dans les compositions et doit être relu. Trois propositions en galerie séparée, alternatives sans nouvel appel réseau, bouton retour au brief. Outils avancés de l'atelier mobile repliés par défaut. La qualité est celle des compositions procédurales, pas d'une génération d'images IA. Aucune API payante, aucune modification de main.
