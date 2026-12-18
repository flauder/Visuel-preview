# Utiliser Studio sur PC et mobile

## Studio

Ouvrir `studio-guide.html` depuis un hébergement HTTPS du dépôt. Installer la PWA depuis le menu du navigateur. Sur iPhone, utiliser Partager puis Sur l’écran d’accueil. Le premier chargement et l’installation nécessitent une connexion. Les ressources déjà mises en cache restent utilisables hors ligne.

Dans l’atelier, ouvrir **Assistant · Coach** pour discuter des retouches, analyser le document et répéter une présentation. Le bouton de dictée utilise uniquement la reconnaissance locale si elle est disponible. La lecture utilise une voix française locale installée.

## Serveur PC facultatif

Avec Node.js 20 ou ultérieur, depuis la racine :

```sh
node studio-local-server.mjs
```

Ouvrir `http://127.0.0.1:4173`. Le serveur écoute uniquement sur l’ordinateur. Il ne rend pas le micro disponible sur le téléphone à travers le réseau.

Pour les critiques générées par un modèle, installer Ollama et récupérer un modèle compatible avec les sorties structurées, par exemple `qwen2.5:3b`. Le téléchargement initial du modèle nécessite une connexion et de l’espace disque. Une fois Ollama et le modèle disponibles, le serveur échange uniquement avec Ollama sur la boucle locale.

```sh
ollama pull qwen2.5:3b
```

Le modèle se configure par la variable `STUDIO_MODEL` et le port par `STUDIO_PORT`. Dans le panneau de contrôle qualité, demander une critique ou préparer des retouches. Les retouches sont présentées avant application. Le mode conversation permet aussi d’activer l’IA locale.

## Recherche GitHub

Le programme suivant contacte GitHub pour chercher des dépôts publics et écrit un rapport JSON. Il ne lance aucun code téléchargé.

```sh
node studio-research.mjs
```

Un jeton facultatif peut être fourni par la variable d’environnement `GITHUB_TOKEN`. Ne jamais le committer. Les limites de requêtes GitHub peuvent produire un rapport partiel avec des erreurs explicites.
