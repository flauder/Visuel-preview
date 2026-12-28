# Améliorations proposées (Agent 4) et arbitrage (Agent 5)

Regard : directeur artistique d'agence et utilisateur exigeant, rendus comparés aux références `docs/reference/`.

| N° | Problème | Solution | Valeur /10 | Complexité /10 | Risque | Décision Agent 5 |
|---|---|---|---|---|---|---|
| 1 | Images génériques, sans unité | Bible de style + prompt par slide | 10 | 4 | Faible | **Réalisé** |
| 2 | Impossible d'ajuster une image sans réécrire un prompt | Consigne en français (« plus chaleureux ») | 9 | 3 | Faible | **Réalisé** |
| 3 | Le texte du post LinkedIn est à écrire à la main | Post généré, sans chiffre ajouté | 8 | 2 | Faible | **Réalisé** |
| 4 | Chaque retouche demande plusieurs clics | Barre de retouche en langage naturel, écrite ou dictée | 9 | 5 | Moyen | **Réalisé** (12 formulations locales + repli Gemini) |
| 5 | Pas d'animation pour LinkedIn | Comptage des chiffres, apparition, zoom ; MP4 et GIF | 8 | 5 | Faible | **Réalisé** |
| 6 | Pas de format humoristique | GIF en trois temps | 7 | 3 | Faible | **Réalisé** |
| 7 | Pas de support imprimable | Plaquette A4 recto-verso | 7 | 5 | Faible | **Réalisé** |
| 8 | Démonstration client sans sa marque | Univers depuis un logo | 8 | 4 | Faible | **Réalisé** (logo seulement ; import depuis une adresse de site rejeté : le navigateur ne peut pas lire un autre site, règle CORS) |
| 9 | Format carré 1:1 absent | Rendu 1080 × 1080 | 6 | 7 | Élevé : positions du rendu 4:5 codées en dur | **Reporté** : demande une refonte des mises en page 4:5 |
| 10 | L'infographie comparative n'a pas la frise ni l'en-tête de la référence 2 | Gabarit « guide comparatif » complet | 7 | 6 | Moyen | **Reporté** à la prochaine version |

Rejeté : génération par lot avec l'IA gratuite (Pollinations) : limite d'une image toutes les 45 secondes, soit 6 minutes pour 8 slides ; elle reste disponible slide par slide.
