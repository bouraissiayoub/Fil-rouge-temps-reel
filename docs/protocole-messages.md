# Protocole de messages WebSocket – v1

Périmètre : une discussion unique, sans salons, sans présence, sans authentification.

## 1. Transport et connexion

- URL : `ws://localhost:3000/ws` (en développement, via le proxy Vite : `ws://localhost:5173/ws`).
- Trames **texte** uniquement, contenant un objet JSON en UTF-8.
- Taille maximale d'un message : **16 Kio** (`maxPayload: 16384`).
- Après l'ouverture, le client envoie `hello` avant tout autre message.

## 2. Enveloppe commune

```json
{ "type": "message.send", "v": 1, "payload": {} }
```

| Champ | Type JSON | Obligatoire | Contrainte |
|---|---|---|---|
| `type` | string | oui | un des types du tableau ci-dessous |
| `v` | number (entier) | oui | `1` |
| `payload` | object | oui | dépend du type |

`type`, `v` et `payload` forment l'enveloppe : un champ commun pourra être ajouté sans se mélanger aux données.

Nommage : `sujet.action` pour les messages de discussion. `message.send` est une **demande** du client, `message.new` est un **fait** annoncé par le serveur.

## 3. Types de messages

| Type | Sens | Rôle | Charge utile |
|---|---|---|---|
| `hello` | client → serveur | déclarer son nom | `author` |
| `welcome` | serveur → ce client | le nom est accepté | `author` |
| `message.send` | client → serveur | demander l'envoi d'un message | `text` |
| `message.new` | serveur → tous les clients identifiés, expéditeur compris | un message a été accepté | `id`, `author`, `text`, `at` |
| `error` | serveur → ce client | la demande est refusée | `code`, `message` |

Le nom est déclaré **une seule fois par connexion** : le serveur le mémorise et l'ajoute lui-même aux messages. Une authentification pourra remplacer `hello` sans modifier les autres messages.

## 4. Charges utiles et validation

| Champ | Type | Fixé par | Contrainte |
|---|---|---|---|
| `author` | string | client (dans `hello`) | 1 à 50 caractères, espaces de début et de fin retirés |
| `text` | string | client | 1 à 2 000 caractères, espaces de début et de fin retirés |
| `id` | number (entier) | serveur | unique et croissant tant que le serveur tourne |
| `at` | string | serveur | ISO 8601 en UTC, par exemple `2026-12-29T09:15:00.000Z` |
| `code` | string | serveur | un des codes de la section 5 |
| `message` | string | serveur | phrase lisible, non destinée à être analysée |

Règles :
- Le client ne peut pas fixer `id`, `at` ni l'`author` d'un message.
- Un champ inconnu est **ignoré**.
- Un type inconnu est **refusé par le serveur** (`UNKNOWN_TYPE`) et **ignoré par le client**.
- Un second `hello` sur la même connexion est refusé (`ALREADY_IDENTIFIED`) : le nom ne change pas.

## 5. Erreurs et fermeture

### Erreurs récupérables (la connexion reste ouverte)

| Code | Cas |
|---|---|
| `INVALID_JSON` | le texte reçu n'est pas du JSON |
| `INVALID_PAYLOAD` | le JSON n'est pas un objet, un champ obligatoire manque ou a le mauvais type, ou `author` est vide ou trop long |
| `UNKNOWN_TYPE` | type inconnu |
| `NOT_IDENTIFIED` | `message.send` avant `hello` |
| `ALREADY_IDENTIFIED` | second `hello` |
| `EMPTY_TEXT` | texte vide après retrait des espaces |
| `TEXT_TOO_LONG` | plus de 2 000 caractères |

### Erreurs qui ferment la connexion

| Cas | Réponse | Code de fermeture | Réaction du client |
|---|---|---|---|
| Trame binaire | fermeture | `1003` | ne pas reconnecter automatiquement, signaler l'erreur |
| Message de plus de 16 Kio | fermeture (faite par `ws`) | `1009` | signaler l'erreur, ne pas renvoyer le même message |
| `v` différent de `1` | `error` `UNSUPPORTED_VERSION`, puis fermeture | `4000` | ne pas reconnecter, demander de recharger la page |

Autres codes : `1000` fermeture normale, `1001` arrêt du serveur ou départ de la page. Après `1001` ou `1006` (coupure), le client peut se reconnecter, puis **renvoie `hello`**.

### Ordre des vérifications

Un message peut avoir plusieurs défauts. Le serveur s'arrête au **premier** et ne répond qu'à celui-là :

1. trame binaire (fermeture `1003`) ;
2. JSON valide (`INVALID_JSON`) ;
3. objet avec `type` (string), `v` (nombre) et `payload` (objet) (`INVALID_PAYLOAD`) ;
4. version (`UNSUPPORTED_VERSION`, fermeture `4000`) ;
5. type connu (`UNKNOWN_TYPE`) ;
6. identification (`NOT_IDENTIFIED` ou `ALREADY_IDENTIFIED`) ;
7. contenu de la charge utile (`INVALID_PAYLOAD`, `EMPTY_TEXT`, `TEXT_TOO_LONG`).

La taille maximale (16 Kio) est contrôlée par `ws` avant tout.

## 6. Versionnage

La version est dans **chaque message** (`v`) : chaque message se décrit lui-même et peut être vérifié seul.

- Sans nouvelle version : ajouter un champ facultatif, ajouter un type.
- Nouvelle version : renommer ou supprimer un champ, changer son type ou son sens, rendre un champ obligatoire.

## 7. Exemples

### Un exemple par type

```json
{ "type": "hello", "v": 1, "payload": { "author": "Ayoub" } }
{ "type": "welcome", "v": 1, "payload": { "author": "Ayoub" } }
{ "type": "message.send", "v": 1, "payload": { "text": "salam" } }
{ "type": "message.new", "v": 1, "payload": { "id": 1, "author": "Ayoub", "text": "salam", "at": "2026-12-29T09:15:00.000Z" } }
{ "type": "error", "v": 1, "payload": { "code": "EMPTY_TEXT", "message": "Le message est vide." } }
```

### Cas d'erreur

Texte fait d'espaces :

```json
→ { "type": "message.send", "v": 1, "payload": { "text": "   " } }
← { "type": "error", "v": 1, "payload": { "code": "EMPTY_TEXT", "message": "Le message est vide." } }
```

Envoi avant `hello` :

```json
→ { "type": "message.send", "v": 1, "payload": { "text": "salam" } }
← { "type": "error", "v": 1, "payload": { "code": "NOT_IDENTIFIED", "message": "Envoyez d'abord hello." } }
```

Version inconnue (suivie de la fermeture `4000`) :

```json
→ { "type": "hello", "v": 2, "payload": { "author": "Ayoub" } }
← { "type": "error", "v": 1, "payload": { "code": "UNSUPPORTED_VERSION", "message": "Version non prise en charge." } }
```

## 8. Correspondance avec la v0

| v0 | v1 |
|---|---|
| `POST /api/messages` `{ author, text }` | `hello` une fois, puis `message.send` `{ text }` |
| événement SSE `message` `{ id, author, text, at }` | `message.new`, mêmes champs |
| réponse `400` `{ error }` | `error` `{ code, message }` |

La v1 n'a pas de reprise des messages manqués : après une coupure, les messages envoyés entre-temps sont perdus pour ce client (la v0 les rejouait).

## 9. Évolutions prévues (non implémentées)

- **Saisie en cours :** nouveaux types `typing.start` et `typing.stop`, sans toucher aux types existants.
- **Reprise :** champ facultatif `lastId` dans la charge utile de `hello` ; le serveur renvoie les messages suivants.
- **Accusés de réception :** champ facultatif `requestId` dans l'enveloppe, repris dans la réponse.
- **Salons :** champ facultatif `room` dans la charge utile, avec un salon par défaut.

## 10. Détection des connexions mortes

Le serveur envoie un ping WebSocket toutes les 30 s et coupe (`terminate`) toute connexion qui n'a pas répondu au ping précédent. Le navigateur répond seul : aucun message applicatif n'est nécessaire.

## 11. Écarts entre la spécification et l'implémentation v1

| Spécification | Implémentation v1 |
|---|---|
| Après `4000`, le client ne reconnecte pas et demande de recharger | Le client affiche le code et propose « Reconnecter » quel que soit le code |
| Après `1003`, le client ne reconnecte pas | Même remarque |
| `1001` à l'arrêt du serveur | Le serveur n'envoie pas de fermeture à l'arrêt : le client voit `1006` |
| Longueurs en caractères | Comptées par `length` en JavaScript : certains emojis comptent pour 2 |
