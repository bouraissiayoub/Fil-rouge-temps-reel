# Événements Socket.IO – v2

## 1. Passage de la v1 à Socket.IO

| Élément de la v1 | Décision | Pourquoi |
|---|---|---|
| `type` | transformé | c'est le nom de l'événement |
| `payload` | transformé | ce sont les données de l'événement |
| `v` | transformé | déclarée une fois, dans `auth`, à la connexion |
| `hello`, `welcome` | supprimés | le nom est envoyé à la connexion |
| `NOT_IDENTIFIED`, `ALREADY_IDENTIFIED` | supprimés | une connexion acceptée a toujours un nom |
| message `error` | transformé | le refus est la réponse (accusé) à la demande |
| `INVALID_JSON`, `UNKNOWN_TYPE` | supprimés | l'encodage est géré par la bibliothèque ; un événement inconnu n'a pas de gestionnaire |
| heartbeat écrit à la main | supprimé | fourni par Socket.IO |
| reconnexion manuelle | supprimée | fournie par Socket.IO |
| validation des champs | conservée | à notre charge |

## 2. Conventions

- Nommage : `sujet.action`. Une demande du client (`message.send`) n'a pas le même nom qu'un fait annoncé par le serveur (`message.new`).
- La charge utile est toujours **un objet** : on peut ajouter un champ sans casser les clients existants.
- Toute demande qui attend une réponse reçoit un accusé :

```js
{ ok: true, ... }
{ ok: false, code: 'EMPTY_TEXT', message: 'Le message est vide.' }
```

- Le serveur attribue `id`, `author` et `at`. Le client ne peut pas les fournir.
- Taille maximale d'un paquet : 16 Kio (`maxHttpBufferSize`).

## 3. Connexion

```js
const socket = io({ auth: { author: 'Ayoub', v: 2 } });
```

Le serveur vérifie `auth` avant d'accepter. `author` : 1 à 50 caractères après retrait des espaces. En cas de refus, le client reçoit `connect_error` avec le code `INVALID_AUTH` ou `UNSUPPORTED_VERSION`.

## 4. Salons

| Salon | Qui y entre | Quand | Envoyé à l'entrée |
|---|---|---|---|
| `general`, `tech`, `random` | tout utilisateur connecté | à sa demande (`room.join`) | les 50 derniers messages et la liste des présents |

- Ce sont des salons (*rooms*) et non des espaces de noms : le comportement est le même pour tous.
- Les utilisateurs ne créent pas de salon.
- Le serveur décide de l'entrée. Après une coupure, l'appartenance est perdue : le client redemande `room.join`.
- Le salon réservé `staff` sera ajouté avec l'autorisation par rôle (v3).

## 5. Catalogue des événements

| Événement | Sens | Cible | Charge utile | Accusé |
|---|---|---|---|---|
| `room.join` | client → serveur | — | `{ room }` | `{ ok, room, messages, users }` |
| `room.leave` | client → serveur | — | `{ room }` | `{ ok }` |
| `message.send` | client → serveur | — | `{ room, text }` | `{ ok, message }` |
| `message.new` | serveur → clients | tout le salon, émetteur compris | `{ id, room, author, text, at }` | aucun |
| `presence.update` | serveur → clients | tout le salon | `{ room, users }` | aucun |
| `typing.start` | client → serveur | — | `{ room }` | aucun |
| `typing.stop` | client → serveur | — | `{ room }` | aucun |
| `typing.update` | serveur → clients | le salon sans l'émetteur | `{ room, author, typing }` | aucun |

Limites : `text` 1 à 2 000 caractères après retrait des espaces ; `room` parmi les salons de la section 4.

`id` est un entier unique et croissant tant que le serveur tourne. `at` est en ISO 8601 UTC.

## 6. Erreurs

| Code | Cas | Réaction de l'interface |
|---|---|---|
| `INVALID_PAYLOAD` | champ manquant ou de mauvais type | afficher le message |
| `UNKNOWN_ROOM` | salon inexistant | afficher le message |
| `NOT_IN_ROOM` | envoi dans un salon non rejoint | rejoindre le salon puis réessayer |
| `EMPTY_TEXT` | texte vide | garder la saisie |
| `TEXT_TOO_LONG` | plus de 2 000 caractères | garder la saisie |

- Une demande sans fonction d'accusé est ignorée.
- Sans réponse après **5 s** (`socket.timeout(5000)`), l'interface affiche « pas de réponse » et garde le texte. Le message a peut-être été publié : un renvoi peut créer un doublon.
- L'accusé garantit que le serveur a accepté le message, pas que chaque membre l'a reçu.

## 7. Présence et saisie

**Présence**
- La liste contient des **utilisateurs**, pas des connexions : deux onglets ne comptent qu'une fois.
- Un utilisateur est parti quand sa **dernière** connexion quitte le salon.
- À chaque changement, le serveur envoie la liste complète (simple et toujours cohérente, coûteux pour de très grands salons).
- Les salons d'une connexion qui se ferme sont lus dans l'événement `disconnecting`.

**Saisie en cours**
- Le client émet `typing.start` au plus une fois toutes les 2 s.
- L'indicateur disparaît après 3 s sans nouveau signal, à l'envoi du message, ou à la déconnexion.
- `typing.update` est émis en `volatile` : le perdre est sans conséquence.

## 8. Scénarios

**1. Alice rejoint un salon où Bob est présent et envoie un message**
1. Alice se connecte avec `auth` → `connect`.
2. Alice → `room.join { room: 'general' }`, accusé avec l'historique et `['alice', 'bob']`.
3. Bob reçoit `presence.update`.
4. Alice → `message.send { room: 'general', text: 'salut' }`.
5. Alice et Bob reçoivent `message.new` ; Alice reçoit `{ ok: true, message }`.

**2. Bob perd sa connexion sans fermeture propre**
1. Bob voit « déconnecté » quand son client ne reçoit plus le heartbeat.
2. Le serveur détecte l'absence de réponse au heartbeat et ferme la connexion.
3. Alice reçoit `presence.update` sans Bob.
4. Au retour du réseau, Bob se reconnecte seul, redemande `room.join` et reçoit l'historique.
5. Alice reçoit `presence.update` avec Bob.

L'ordre entre les étapes 1 et 2 dépend des délais de détection de chaque côté.

**3. Charge utile invalide, puis salon non rejoint**
1. `message.send { room: 'general', text: 42 }` → `{ ok: false, code: 'INVALID_PAYLOAD' }`.
2. `message.send { room: 'tech', text: 'a' }` sans avoir rejoint `tech` → `{ ok: false, code: 'NOT_IN_ROOM' }`.
3. La connexion reste ouverte.

## 9. Décisions laissées ouvertes

- **Authentification (v2.5) :** `author` dans `auth` sera remplacé par un jeton.
- **Reprise (v3) :** ajouter `lastId` à `room.join`.
- **Doublons au renvoi (v3) :** ajouter `clientId` à `message.send`.
- **Note partagée (v3) :** nouveaux événements `note.*`, sans modifier les existants.
- **Plusieurs instances (v4) :** présence, historique et identifiants reposent sur la mémoire d'un seul processus.
- **Homonymes :** sans authentification, deux personnes du même nom sont vues comme un seul utilisateur.

## 10. Écarts entre le schéma et l'implémentation v2

- Le client rejoint `general` dès la connexion.
- Sur `NOT_IN_ROOM`, le client rejoint le salon et garde le texte ; c'est l'utilisateur qui renvoie.
- Hors connexion, le client n'émet pas le message : il affiche « Hors connexion » et garde le texte.
- La limite d'un `typing.start` toutes les 2 s est appliquée par le client seulement.
- `room.leave` sur un salon non rejoint répond `{ ok: true }` sans rien diffuser.
- L'historique est en mémoire : il est vide après un redémarrage du serveur.

## 11. Authentification (v2.5)

### Route `POST /api/login`

Corps : `{ "username": "...", "password": "..." }` (JSON, 1 Kio au plus).

| Statut | Réponse | Cas |
|---|---|---|
| 200 | `{ token, user }` | identifiants corrects |
| 400 | `{ code: 'INVALID_PAYLOAD' }` | corps non JSON ou champs non textuels |
| 401 | `{ code: 'BAD_CREDENTIALS' }` | nom inconnu ou mot de passe faux (même réponse) |

### Connexion (remplace la section 3)

`auth` devient `{ token, v: 3 }`. Le jeton (JWT HS256, 1 h) contient `sub`, `iat` et `exp`, sans donnée sensible. `author` n'est plus envoyé par le client.

Codes de `connect_error` : `AUTH_REQUIRED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `UNSUPPORTED_VERSION`. Dans ces quatre cas, l'interface revient à l'écran de connexion sans réessayer.

Une origine non prévue est refusée (HTTP 403 ou échec de la mise à niveau). Origines autorisées : variable `ALLOWED_ORIGINS`.

L'expiration est contrôlée à la connexion : une connexion déjà ouverte reste active jusqu'à sa coupure.

## 12. Version 3

### Salons et droits
`staff` est réservé au rôle `staff`. La décision est prise dans `server/access.js`. Un salon inconnu et un salon interdit répondent `FORBIDDEN` (remplace `UNKNOWN_ROOM`). La route de connexion renvoie aussi `rooms`, la liste des salons autorisés.

### Ordre des contrôles
Limite de débit, schéma, droit, appartenance.

### Limites
| Limite | Valeur | Refus |
|---|---|---|
| Demandes par utilisateur | 20, puis 5 par seconde | `RATE_LIMITED` |
| Connexions par utilisateur | 5 | `TOO_MANY_CONNECTIONS` |
| Échecs de mot de passe par adresse et nom | 5, puis 1 toutes les 30 s | HTTP 429 |

### Reprise
`room.join { room, lastId?, epoch? }` répond `{ ok, room, epoch, reset, messages, users, note }`. `reset: false` : `messages` contient seulement les numéros supérieurs à `lastId`. `reset: true` : historique complet (première entrée, redémarrage du serveur, ou messages perdus).

### Idempotence
`message.send { room, text, clientId? }` : un renvoi avec le même `clientId` reçoit le message déjà publié. Les 500 derniers envois sont mémorisés.

### Note partagée
| Événement | Sens | Charge utile | Accusé |
|---|---|---|---|
| `note.update` | client → serveur | `{ room, text, version }` (4 000 caractères au plus) | `{ ok, version }` ou `{ ok: false, code: 'CONFLICT', note }` |
| `note.updated` | serveur → salon sans l'émetteur | `{ room, text, version, author }` | aucun |

La note entière est remplacée à chaque fois : pas de fusion automatique. En cas de conflit, l'utilisateur choisit.
