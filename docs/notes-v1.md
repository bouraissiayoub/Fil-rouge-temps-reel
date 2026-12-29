# Notes sur la v1 : ce qu'il a fallu écrire

| Élément écrit à la main | Où | Transport ou application ? |
|---|---|---|
| Enveloppe `type`, `v`, `payload` | `server/protocol.js`, `useWebSocket.js` | Application |
| Aiguillage par type de message | `server/index.js`, `useWebSocket.js` | Plutôt transport : une bibliothèque peut le fournir (événements nommés) |
| Validation des champs | `server/protocol.js` | Application |
| Identification de la connexion (`hello`, `welcome`) | `server/index.js` | Application |
| Diffusion aux clients identifiés | `server/index.js` | Plutôt transport (salons, diffusion) |
| Heartbeat ping/pong | `server/index.js` | Transport |
| États de connexion | `useWebSocket.js` | Transport |
| Reconnexion (manuelle) | `useWebSocket.js`, `App.vue` | Transport |
| Messages d'erreur et codes de fermeture | `server/`, `App.vue` | Les deux : le mécanisme est du transport, les codes sont applicatifs |

Non écrit en v1, et à prévoir : reconnexion automatique, reprise, accusés de réception, salons.
