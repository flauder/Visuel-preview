# Audit technique V4 (Agent 3)

Périmètre : branche `feat/studio-v4` (moteur d'images, OpenAI, post, retouche, animation, plaquette, marque). Méthode : relecture du code, tests unitaires Node, parcours complet en navigateur sans interface (Chrome) avec appels Gemini interceptés.

| Prio | Anomalie | Statut | Preuve |
|---|---|---|---|
| P1 | `IMAGE_MODELS` contenait deux noms de modèles inexistants (`gemini-3.1-flash-lite-image`, `gemini-nano-banana-2.1`) : deux appels perdus avant le vrai modèle | Corrigé : `gemini-3.1-flash-image`, `gemini-3.1-flash-image-preview`, `gemini-2.5-flash-image` (documentation Google) ; repli aussi sur 400 | test `lot0` mis à jour |
| P1 | Le test `Section 18 Q2` exigeait ce nom inexistant (il validait le défaut) | Corrigé : le test exige le modèle documenté et refuse les noms inventés | `tests/lot0-stabilisation.test.mjs` |
| P1 | Prompts d'image génériques, sans palette, lumière ni cohérence entre slides | Corrigé : bible de style par support + prompt par slide | A1, A2 en navigateur |
| P2 | `encodeVideo` : plantage si aucune frame n'est produite (`recorder` nul) | Corrigé : erreur explicite | relecture |
| P2 | Vidéo : rythme cumulatif (`setTimeout` après chaque rendu) qui allonge la durée | Corrigé : échéancier absolu | MP4 de 120 images, 4 s |
| P2 | Logo SVG protégé : `getImageData` lève une erreur non interceptée | Corrigé : message clair | relecture |
| P2 | Retouche « change l'image » annonçait un succès même si la slide refusait l'image | Corrigé : `regenerateSlideImage` renvoie un booléen | relecture |
| P2 | Plaquette : chiffres clés non détectés après passage en direction 1 (le type `metrics` est remplacé) | Corrigé : détection par la présence de chiffres dans les colonnes | PDF vérifié |
| P2 | Plaquette : grand cadre vide au recto quand le deck n'a pas d'image | Corrigé : bloc typographique | PDF vérifié |
| P3 | GIF drôle : étiquette de contexte du deck (« COMMENT FONCTIONNE… ») sur chaque temps | Corrigé : `hideEyebrow` | GIF vérifié |
| P3 | Bouton « Retirer la marque » invisible après rechargement | Corrigé | relecture |

## Risques résiduels (non corrigeables sans réseau)

| Risque | Impact | Mesure |
|---|---|---|
| Appels réels Gemini Image et OpenAI non exécutés (réseau bloqué dans l'environnement de développement) | Format exact des réponses, quotas, CORS OpenAI | Tests en navigateur avec réponses Gemini simulées ; client OpenAI testé avec `fetch` simulé ; vérification réelle par l'utilisateur sur la prévisualisation |
| `api.openai.com` ajouté au `connect-src` | Surface réseau élargie d'un hôte | Hôte officiel, clé stockée localement uniquement |
| GIF : 8 Mo maximum | Animations longues refusées | Message proposant la vidéo |
| `main.js` dépasse 1 900 lignes | Maintenabilité | Toute la logique V4 est dans des modules testables ; découpage de `main.js` recommandé |
