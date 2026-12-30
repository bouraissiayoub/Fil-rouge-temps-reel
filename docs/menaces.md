# Menaces et mesures

Gravité : haute, moyenne, basse. Échéance : séance 7 (v2.5), 8 (v3), 9, ou hors périmètre.

| # | Menace | Famille | Gravité | Mesure retenue | Échéance | Preuve |
|---|---|---|---|---|---|---|
| 1 | Se faire passer pour quelqu'un | identité | haute | jeton JWT, identité lue dans le jeton | 7 | `test-auth.js`, « auteur fixé par le serveur » |
| 2 | Forger un jeton (`alg: none`, autre secret) | identité | haute | algorithme HS256 imposé, secret de 32 caractères minimum | 7 | `test-auth.js` |
| 3 | Réutiliser un ancien jeton | identité | moyenne | expiration après 1 h | 7 | `test-auth.js`, « jeton expiré » |
| 4 | Se connecter depuis un autre site | origine | haute | liste d'origines (`allowRequest`) | 7 | `test-auth.js`, origines |
| 5 | Entrer dans un salon réservé | autorisation | haute | droits par rôle | 8 | `test-evenements.js`, « salon réservé » |
| 6 | Deviner un mot de passe | saturation | haute | limite de débit sur `/api/login` | 8 | `test-auth.js`, « essais limités » |
| 7 | Inonder un salon | saturation | haute | limite de débit par utilisateur | 8 | `test-evenements.js`, « débit limité » |
| 8 | Ouvrir des milliers de connexions | saturation | haute | limite de connexions par utilisateur | 8 | `test-evenements.js`, « limite de connexions » |
| 9 | Envoyer des charges utiles piégées | entrées | moyenne | validation par schéma | 8 | `test-evenements.js`, « charge utile absente » |
| 10 | Envoyer un paquet énorme | entrées | moyenne | `maxHttpBufferSize` 16 Kio, texte limité à 2 000 | déjà en v2 | « texte trop long » |
| 11 | Injecter du HTML | contenu | haute | Vue échappe l'affichage, pas de `v-html` | déjà en v2 | relecture de `App.vue` |
| 12 | Publier deux fois un message renvoyé | fiabilité | basse | identifiant client (`clientId`) | 8 | `test-evenements.js`, « renvoi » |
| 13 | Écouter le réseau | identité | haute | HTTPS au déploiement | 9 | — |
| 14 | Se connecter avec un script sans en-tête `Origin` | origine | basse | non traité : l'origine protège les navigateurs, le jeton protège le serveur | hors périmètre | — |

Un jeton reste valable jusqu'à son expiration, même après un changement de mot de passe : pas de révocation dans ce projet.
