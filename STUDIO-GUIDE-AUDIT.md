# Correctifs de l'audit — 15 décembre 2026

Les modifications de cette section ont été appliquées exclusivement à `studio-guide-audit`. Aucune fusion dans `main`.

## Correctifs réalisés

1. **Réponses libres et navigation** : enregistrement dès chaque saisie, en quittant la question par Retour ou Continuer et lors d'une modification depuis le récapitulatif. Le choix d'une carte prédéfinie écrase volontairement la réponse libre, sans collision avec le champ masqué. Passer supprime volontairement la réponse à la question correspondante. `saveDraft` est appelé à chaque étape.
2. **Dictée** : vérification du contexte sécurisé, indication explicite en l'absence de réseau sans empêcher une éventuelle reconnaissance locale, reconstruction des segments de `event.results` avec espaces (une seule fois par événement), arrêt avant navigation, protection contre un résultat tardif après saisie manuelle. L'audio est géré par le navigateur, et peut être transmis au service vocal du navigateur.
3. **Projets** : `save(notify, strict)` donne un échec exploitable. L'ouverture d'un autre projet attend l'écriture complète de l'état courant, bloque temporairement l'interface et reste sur l'ancien projet si IndexedDB refuse l'écriture. Même protection pour Nouveau, Import et Storyboard. L'identifiant du projet ouvert est mémorisé une fois l'opération réussie.
4. **Transmission guidée** : bridge tolérant à un `sessionStorage` indisponible. Le brouillon transmis n'est retiré du stockage qu'après génération des propositions. Si le stockage est bloqué, le parcours reste affiché et propose un export JSON du texte et du contexte.
5. **PWA** : cache réduit à 14 ressources indispensables ; 16 ressources secondaires non bloquantes, dont V1, polices et bibliothèques d'exports. Priorité au réseau pour HTML, JS et CSS afin de limiter les ressources périmées, avec repli hors ligne. Navigation hors ligne avec paramètres `?guided=1` prise en charge.
6. **Accessibilité et mobile** : focus de l'étape courante, progression annoncée par `aria-live`, texte intégral dans le récapitulatif, ajustement de la barre d'actions avec `visualViewport` lorsque le clavier apparaît. Les comportements réels iOS/Android restent à contrôler.

## Nuances sur le rapport initial

- L'ancienne sélection d'une carte masquait déjà le champ personnalisé avant `next()`. Le conflit était donc **déjà évité dans ce chemin précis** ; la synchronisation générale des réponses libres a néanmoins été fiabilisée.
- L'ancien gestionnaire vocal reconstruisait `event.results` à chaque événement, ce qui ne duplique pas automatiquement les segments. Les limites portaient plutôt sur les espaces entre segments, la coexistence avec la saisie manuelle, et la fin de la dictée avant navigation.
- L'ancienne méthode `save(false)` capturait déjà un instantané de `doc` avant la navigation et sérialisait les écritures. En revanche, elle n'exposait pas l'échec réel de l'enregistrement, ce qui rendait une perte de persistance possible. C'est ce risque qui a été corrigé.

## Vérifications réellement effectuées

- 9 tests de logique avec DOM simulé : retour/reprise d'une réponse libre, remplacement par carte, passage volontaire, récapitulatif intégral, stockage bloqué, contenu vide et 16 001 caractères, transcription cumulative, conservation des saisies manuelles pendant une dictée.
- 2 simulations du changement de projet : IndexedDB refuse l'écriture (projet courant conservé) ou l'accepte (nouveau projet ouvert).
- 1 440 générations structurelles avec doubles de fonctions graphiques : valeurs finies, dimensions positives et contenu de test présent.
- Simulation de Service Worker : installation réussie même si une ressource optionnelle échoue, activation et récupération hors ligne de `studio.html?guided=1`.
- Vérification de l'existence des ressources du cache dans le dépôt et compilation syntaxique des scripts classiques.
- Fichier de tests Node sans dépendance ajouté : `tests/studio-guide.test.mjs`, à lancer avec `node --test tests/studio-guide.test.mjs`.

**Non validé dans cette intervention :** tests avec navigateur réel, Safari iPhone, Chrome Android, VoiceOver/TalkBack, exports PDF/PPTX réels, compatibilité du clavier virtuel, performance mesurée. La suite Node déposée n'a pas été exécutée dans le dépôt via un environnement Node connecté ; ses scénarios ont été reproduits dans une simulation JavaScript.

---

# STUDIO GUIDE 1.0 — Contrat d'audit

Dépôt : https://github.com/flauder/Visuel
Branche : studio-guide-audit
Démarrage : ouvrir studio-guide.html depuis un serveur statique (HTTPS pour PWA et reconnaissance vocale, sauf localhost). Cette version ne remplace pas main ni studio-express.

## Objectif fonctionnel
- L'utilisateur dicte ou saisit le CONTENU réel de son support. Ce texte est conservé séparément des réponses aux questions.
- Studio pose ensuite quatre questions facultatives, UNE À LA FOIS : public, objectif, support, ambiance.
- Une réponse à choix se sélectionne d'un appui (passage immédiat à la question suivante). Un bouton « Passer » permet de ne pas répondre. Une réponse libre est possible ; elle est conservée mais les règles locales ne peuvent interpréter toutes les formulations libres.
- Un récapitulatif permet de modifier le texte et chaque réponse.
- Le bouton « Créer 3 propositions » transmet le contexte par sessionStorage à studio.html, puis réutilise le moteur de composition local pour afficher trois propositions.
- Seul le texte original nourrit les objets textuels. Les réponses aux questions influencent des règles de mise en forme, sans être insérées artificiellement comme des affirmations du support.
- Le choix d'une proposition crée un projet, sauvegarde le précédent et conserve les métadonnées creativeBrief dans IndexedDB et dans le JSON d'export.

## Correspondance des réponses
Audience (public/clients/professionnels/equipe) : modifie la sélection de palettes lorsqu'aucune ambiance n'est spécifiée.
Objectif (informer/convaincre/inspirer/former) : modifie la sélection des mises en scène des trois propositions.
Support : contrôle le ratio de page ; carrousel force la distribution multipage lorsqu'il y a des messages.
Ambiance : influe sur la sélection des styles. Trois styles restent proposés.
Les réponses libres ne déclenchent pas de compréhension sémantique : elles sont conservées dans creativeBrief mais l'algorithme utilise ses valeurs connues et ses défauts.

## Parcours technique
studio-guide.html + studio-guide.css + studio-guide.js : questionnaire mobile responsive, sans API.
studio-guide-bridge.js : valide la transmission en sessionStorage, hydrate studio.html après l'événement studio:ready, sans transférer le contexte dans le texte.
studio-cinema.js : adaptation des palettes, layouts et formats à l'audience, objectif, ambiance et support.
studio.js : événement studio:ready et conservation de creativeBrief.
studio.html / studio-mobile.js : lien vers le parcours guidé, navigation Créer sur mobile.
studio-mobile.webmanifest : start_url ./studio-guide.html.
sw.js : cache des quatre nouveaux fichiers.

## Gratuité et confidentialité
Aucun appel à Gemini, OpenAI, ni autre API de génération n'est requis par le parcours guidé.
Pas de SDK ni de serveur Node ; créations et préparation des layouts réalisées localement.
Le contenu transite entre les deux pages via sessionStorage (même origine), pas via une requête réseau applicative. La dictée Web Speech du navigateur peut dépendre d'un service externe de reconnaissance vocale. Ne pas promettre un traitement vocal local ou hors ligne.
Le projet créé est sauvegardé localement (IndexedDB). Les projets ne se synchronisent pas entre appareils.
Le code historique de Studio V1 ou des modules AI désactivés existe toujours dans le dépôt, mais le nouveau parcours ne les charge pas. Éviter la V1 si l'utilisateur ne souhaite aucun coût d'API.

## Limites à examiner
1. Le moteur génère des compositions procédurales, et non des images IA photoréalistes ; le résultat « extraordinaire » n'est pas garanti.
2. La compréhension du contenu est heuristique : le titre provient du début du texte et les paragraphes sont segmentés localement. Vérifier les contenus courts, oraux et très longs.
3. Le rendu mobile réel, l'affichage clavier, l'accessibilité, les animations, les exports PDF/PPTX et les données image doivent être vérifiés dans un vrai navigateur.
4. Les saisies libres ne sont pas interprétées sémantiquement, bien qu'elles soient enregistrées.
5. Le passage depuis une PWA déjà installée peut nécessiter un rafraîchissement du service worker, voire une nouvelle installation selon l'identité du manifeste.
6. La dictée, dépendante de SpeechRecognition/webkitSpeechRecognition, n'est pas disponible dans tous les navigateurs.

## Contrôles effectués
- Syntaxe JavaScript des scripts : validée.
- Identifiants HTML et références des scripts : 27 IDs de l'assistant, 107 IDs de l'éditeur, zéro doublon, zéro référence manquante selon analyse statique.
- Aucun fetch() dans studio-guide.js ni studio-guide-bridge.js.
- Le manifeste démarre sur studio-guide.html ; les quatre nouveaux fichiers sont dans le cache du service worker.
- 1 440 compositions avec doubles de fonctions graphiques, différentes intentions et ambiances : propriétés géométriques finies, dimensions positives, contenu test préservé.
- Aucun test de rendu réel, aucun test de production ou d'appel vocal réel effectué dans cette intervention.

## Scénarios de test pour Claude et Gemini
1. Android Chrome et iPhone Safari : dictée, retour, passage des questions, saisie personnalisée, reprise d'une session.
2. Récapitulatif : modifier une réponse puis revenir ; garder le texte initial inchangé.
3. Exemples : texte vide, 15 999 caractères, 16 001 caractères, texte dicté avec ponctuation, texte en plusieurs lignes, contenu avec symboles.
4. Vérifier le format « carrousel », les trois styles, le changement de composition et les exports.
5. Tester perte d'accès à IndexedDB et sessionStorage désactivé ; ne jamais détruire un projet déjà créé.
6. Tester la sécurité : import JSON, injection de HTML dans le contenu et dans les réponses libres, politique CSP et clés API.
7. Tester l'ergonomie avec le clavier virtuel, une largeur de 320 px, la rotation de l'écran, VoiceOver/TalkBack et le zoom à 200 %.
8. Mesurer les temps de génération et les performances réelles ; aucun temps mesuré n'est actuellement revendiqué.

## Prompt d'audit proposé
« Audite STUDIO GUIDE 1.0 sur la branche studio-guide-audit. Inspecte en priorité les problèmes réels de fonctionnement, la cohérence entre dictée du contenu et questions de contexte, la simplicité mobile, les risques de pertes de données, l'accessibilité, le coût zéro API et les cas limites. Sépare bugs prouvés, risques à vérifier et propositions UX. N'affirme pas que l'IA crée des images lorsque le moteur est uniquement procédural. Propose un plan correctif priorisé sans écraser les autres branches. »
