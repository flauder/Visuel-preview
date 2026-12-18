# Studio Exécutif — audit et version 5

## Périmètre

Branche `studio-aurora-mobile` de `flauder/Visuel`. Parcours étudiés : guide, éditeur, moteur de composition, stockage, voix, navigation mobile, exports et service worker. Le site historique `index.html` et le prototype `studio-da.html` restent inchangés. Le prototype DA dépend de Gemini pour la génération. Il contient des appels externes et ne bénéficie pas des garanties locales du parcours Studio décrit ici.

## Constats

| Sujet | État observé | Intervention |
|---|---|---|
| Création | Composition déterministe et calques modifiables | Conservation du moteur et des formats existants |
| Qualité | Contrôle géométrique de la page active | Analyse multipage, rotation, contraste sur fond uni et ajustement des textes |
| Vocal | Dictée dépendante du navigateur | Conversation par dictée locale, répétition, chronomètre et lecture des repères |
| IA | Génération Gemini avec clé dans l’éditeur | Retrait de l’appel de cet éditeur ; critique et propositions facultatives via modèle local |
| Données | IndexedDB, sessionStorage pour le brief | Conservation des sauvegardes et de l’historique, corrections confirmées et annulables |
| Hors ligne | Cache de l’application et ressources facultatives | Ajout des modules et polices au cache, préchargement des bibliothèques d’export si présentes |
| Mobile | Navigation tactile existante | Panneau de conversation et de répétition adapté aux petits écrans |

## Limites et risques

- Le contrôle automatique ne mesure pas la qualité esthétique ou la véracité. Les fonds photographiques et les superpositions demandent une vérification visuelle.
- La reconnaissance vocale locale et les voix de synthèse locales varient selon le système, le navigateur et les langues installées. La saisie au clavier reste disponible.
- La répétition compare des mots de la transcription aux repères. Elle ne mesure pas l’intonation, la prononciation ou la confiance.
- L’IA locale nécessite un ordinateur capable de faire tourner un modèle et Ollama installé. Le fonctionnement de base reste gratuit sans modèle.
- Les changements proposés par l’IA sont limités à des tailles et couleurs de texte validées, avec confirmation. Un modèle peut produire des suggestions peu pertinentes.
- Les tests automatisés couvrent le moteur de contrôle et la syntaxe JavaScript. Le lancement Chromium dans cet environnement a échoué faute de binaire disponible, et le téléchargement a été refusé (HTTP 403). Les exports, le tactile, le microphone et l’installation PWA doivent encore être validés sur un vrai téléphone et sur PC.
- Le navigateur peut évincer le stockage local. Exporter régulièrement les projets JSON.

## Recherche et décisions

| Projet | Usage envisagé | Décision |
|---|---|---|
| [Fabric.js](https://github.com/fabricjs/fabric.js) | Édition de formes et SVG | Garder le moteur SVG actuel pour éviter une migration des documents |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | Transcription locale multiplateforme | Option future avec modèles à installer ; non intégré |
| [Ollama](https://github.com/ollama/ollama) | Modèles locaux et réponses structurées | Adaptateur PC facultatif, sans clé API |
| [WebLLM](https://github.com/mlc-ai/web-llm) | Inférence dans le navigateur | Non intégré, dépend de WebGPU et du téléchargement de modèles |
| [fflate](https://github.com/101arrowz/fflate) | Archives et compression | Non nécessaire aux exports actuels |

Les liens servent à examiner les projets. Toute réutilisation exige une vérification de la licence et des dépendances de la version retenue.

## Vérification

Depuis la racine du dépôt avec Node.js 20 ou ultérieur :

```sh
node --test studio-quality.test.cjs
```

Le contrôle qualité est testé sans navigateur. Les essais réels du micro, des exports et de l’installation sont à réaliser sur les appareils cibles.
