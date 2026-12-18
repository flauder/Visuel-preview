# STUDIO AURORA 3.0 — expérience mobile

**Branche :** `studio-aurora-mobile` (dérivée de `studio-guide-audit` à `3f2c6e1`). Aucun changement sur `main`, `studio-v2`, `studio-express` ou `studio-guide-audit`.

## Vision

Une application créative **mobile d'abord**, avec une interface ivoire, lavande et pêche, proche d'un produit éditorial premium. L'utilisateur ne remplit aucun formulaire complexe.

1. **Votre idée.** Dicter ou écrire le texte de son contenu. Optionnellement toucher Informer, Convaincre, Former ou Inspirer. Cela pré-remplit l'objectif et évite de le redemander dans l'assistant.
2. **Quelques choix simples.** Une seule question à la fois sur le public, l'objectif (sauf pré-sélection), le format et l'ambiance. Les choix sont illustrés avec des miniatures vectorielles locales, sans images externes. Le bouton Passer permet de laisser le moteur choisir. Les réponses libres sont disponibles.
3. **Vérifier.** Résumé avec texte complet et retour possible sur chaque réponse.
4. **Découvrir.** Trois propositions graphiques locales à faire défiler horizontalement sur mobile. Choisir une proposition ouvre un projet enregistré, avec calques et textes éditables. Variantes complémentaires possibles.
5. **Atelier.** Quatre actions visibles : Modifier (inspecteur), Varier (autres compositions depuis le brief original), Affiner (contrôle géométrique local), Exporter (PNG, SVG, PDF, PPTX et JSON via l'éditeur existant). Texte, image et présentation dans le tiroir Outils.

L'application démarre par `studio-guide.html` dans le manifeste PWA. L'atelier s'ouvre dans `studio.html` et garde le projet actif en IndexedDB. La navigation vers Créer attend une sauvegarde réussie.

## Design

`studio-aurora.css` centralise les couleurs, la typographie, les ombres, le rendu des cartes, les illustrations CSS, le carrousel mobile et les surcharges de l'éditeur. `studio-guide.css` et `studio-mobile.css` restent les bases héritées.

- Fond blanc cassé à nuances lavande / pêche, typo Inter embarquée, titres à dégradé contrasté.
- Entrée vocale circulaire centrale, rubans SVG locaux, états visuels enregistrer/arrêter.
- Six directions visuelles illustrées : Élégant, Moderne, Impactant, Minimaliste, Futuriste, Naturel, plus Surprenez-moi.
- Galerie tactile `scroll-snap` avec contrôles précédent/suivant et compteur.
- Zones tactiles principales au moins 44 px, focus visible, `prefers-reduced-motion`, safe-area iOS et navigation explicite.
- L'interface et les illustrations de choix sont dessinées localement, pas téléchargées.

## Moteur graphique et limites

Le moteur de `studio-cinema.js` dispose de **13 palettes** (dont cinq nouvelles), de huit dispositions et de six formats. L'audience, l'intention et l'ambiance orientent les choix. Les textes restent ceux de l'utilisateur.

**Ce moteur est procédural et déterministe : il ne produit pas de photographies, de personnages réalistes ni une intelligence artistique équivalente à une IA générative.** Les résultats dépendent du contenu et doivent être relus. Il ne faut pas promettre « trois images IA uniques » : ce sont trois mises en page vectorielles distinctes.

Les illustrations fournies par les outils IA déjà utilisés peuvent être importées manuellement dans l'atelier. Le parcours Aurora n'appelle aucune API d'images ni de textes et n'impose aucun coût API. La dictée Web Speech dépend du navigateur et peut utiliser un service vocal en ligne. L'ancienne V1 séparée peut encore utiliser des API selon sa configuration.

**Les projets restent locaux** : IndexedDB n'assure pas de synchronisation automatique entre téléphone et ordinateur. Les exports PDF multipages utilisent un rendu raster; dans PPTX, les textes et formes simples restent modifiables, tandis que certains effets sont des images. Cela n'est pas un APK natif ni une publication Play Store/App Store, mais une PWA installable lorsque le navigateur le permet.

## Fichiers à inspecter

- `studio-guide.html` : interface de création, questions, inspirations et dictée.
- `studio-guide.js` : état, réponses, saut de l'objectif déjà renseigné, reconnaissance vocale.
- `studio-aurora.css` : système visuel, cartes CSS et galerie mobile.
- `studio-cinema.js` : palettes, trois propositions, variantes et exports.
- `studio-mobile.js` : atelier, sauvegarde avant de quitter, quatre actions.
- `studio.html` : éditeur et carrousel.
- `studio-guide-bridge.js` : transmission sans API entre création et atelier.
- `sw.js`, `studio-mobile.webmanifest` : installation/cache hors ligne.

## Démarrer en local

Depuis la racine du dépôt, servir des fichiers statiques :

```bash
python -m http.server 8000
```

Ouvrir `http://localhost:8000/studio-guide.html`. En hébergement public, HTTPS est nécessaire pour la PWA et normalement pour la dictée.

## Vérification

```bash
node --test tests/studio-guide.test.mjs tests/studio-aurora.test.mjs
```

Contrôles déjà réalisés dans l'environnement de développement :

- Syntaxe des scripts JavaScript classiques, références HTML, IDs dupliqués, équilibre global des blocs CSS.
- Six scénarios d'interaction avec DOM simulé : objectif rapide, choix d'ambiance illustrés, inspirations, retour accueil, réponse personnalisée et texte complet dans le récapitulatif.
- Saut automatique de la question objectif après sélection rapide.
- **4 032 scénarios** de composition simulée (objectifs, ambiances, formats, dimensions) : contenu de test présent et géométrie finie.
- Vérification de l'existence des ressources du noyau PWA.

Les tests Node ont été écrits dans le dépôt, mais **leur exécution dans une copie locale du dépôt avec Node n'a pas été vérifiée par un agent disposant des fichiers complets**. Les simulations ne prouvent pas que l'interface s'affiche correctement.

### Tests réels indispensables avant mise en production

- Android Chrome sur un écran de 360–430 px et un écran étroit de 320 px ; iPhone Safari.
- Clavier virtuel, recouvrement par les barres, écrans réduits, orientations, zoom 200 %, VoiceOver et TalkBack.
- Dictée microphone autorisé/refusé, transcription longue, bouton arrêter.
- Installation PWA, démarrage hors ligne, réactivation après mise à jour.
- Galerie au doigt, choix du projet, variants, retouches et exports SVG/PNG/PDF/PPTX.
- Temps réel de génération, contraste, débordements typographiques, régression de la V1.

## Consignes pour l'audit Claude/Gemini

Analyser les **bugs réellement étayés** séparément des risques supposés. Vérifier la robustesse mobile, l'expérience « une idée + choix rapides », la gestion IndexedDB, le coût zéro API, la cohérence visuelle et les animations. Ne pas modifier d'autre branche. La V1 et la production doivent rester intactes.
