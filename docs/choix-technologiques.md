# Choix technologiques

## Tableau de la séance 1

### Caractérisation des besoins

| Besoin | Sens | Fréquence | Latence tolérée | Perte tolérée | Données |
|---|---|---|---|---|---|
| 1. Messages et accusés | Bidirectionnel (le client envoie, le serveur diffuse et accuse réception) | Moyenne (rythme humain) | < 1 s | Faible : ni perte ni doublon | Texte (JSON) |
| 2a. Présence | Serveur → client (le client signale seulement son arrivée/départ) | Faible (arrivée/départ) | Quelques secondes | Moyenne : la mise à jour suivante corrige | Texte |
| 2b. Saisie en cours | Client → serveur → autres clients | Élevée pendant la frappe (à limiter) | < 1 s | Élevée : un « écrit… » manqué est sans gravité | Texte |
| 3. Note partagée | Bidirectionnel, plusieurs éditeurs simultanés | Faible à moyenne, par rafales | < 1 s | Faible : l'ordre et les versions comptent | Texte |
| 5. Reprise après coupure | Surtout serveur → client, déclenché par le curseur du client | Rare (après une coupure) | Peu critique | Nulle : sans trou, sans doublon, dans l'ordre | Texte |

### Choix visés

| Besoin | Choix | Justification | Limite principale |
|---|---|---|---|
| 1. Messages et accusés | WebSocket | Le client envoie et reçoit souvent ; une connexion bidirectionnelle permet au serveur de répondre à chaque envoi par un accusé. | Reconnexion et salons à construire soi-même. |
| 2. Présence et saisie | WebSocket | La saisie vient du client à haute fréquence et doit être rapide ; la présence est poussée par le serveur. On limite le débit des événements de saisie. | Beaucoup de petits messages : débit à limiter. |
| 3. Note partagée | WebSocket | Plusieurs personnes éditent en même temps ; un numéro de version dans chaque message permet au serveur de détecter les conflits. | Ordre et conflits sont à gérer par l'application, pas par le protocole. |
| 5. Reprise après coupure | WebSocket + curseur | Le serveur numérote les messages et garde un historique ; à la reconnexion, le client envoie son dernier numéro et reçoit ce qu'il a manqué. | Pas de reprise native, contrairement à SSE. |

## Observations sur la v0 (POST + SSE)

La v0 utilise SSE, imposé par la séance 2, avant le passage à WebSocket en séance 4.

**Latence.** En local, un message apparaît dans l'autre onglet de façon perçue comme immédiate (non mesurée).

**Nombre de requêtes.** Une requête `POST` par message envoyé, et une seule connexion `GET /api/stream` longue par onglet. Aucune requête répétée quand rien ne se passe, contrairement au polling.

**Comportement à la coupure.**
- La page affiche « déconnecté », puis se reconnecte seule.
- Le serveur rejoue les messages d'identifiant supérieur à `Last-Event-ID` (ou au paramètre `lastEventId`), avant d'ajouter le client à la diffusion.
- Derrière le proxy Vite, la coupure du serveur n'était pas transmise au navigateur : la page restait « connecté ». Le proxy a été configuré pour fermer la connexion du client.
- Si le serveur est encore arrêté au moment où le navigateur réessaie, le proxy répond par une erreur HTTP et `EventSource` abandonne définitivement. Le client recrée donc lui-même l'`EventSource` toutes les 3 secondes, en passant le dernier identifiant dans l'URL (un nouvel `EventSource` n'envoie pas `Last-Event-ID`).

## Limites connues

- Les messages sont en mémoire : un redémarrage du serveur les efface.
- Après un redémarrage, les identifiants repartent à 1. Le dernier identifiant connu du client ne correspond alors plus à rien : des messages peuvent ne pas être rejoués et des identifiants peuvent être en double dans la page (à traiter avec plusieurs instances, séance 9).
- Une page ouverte ou rechargée ne passe pas par la reprise du navigateur : avec `lastEventId=0`, elle reçoit tout l'historique en mémoire, sans limite.
- Validation minimale : un `author` ou `text` non textuel provoque une erreur 500 (validation par schéma prévue en séance 8).
- Pas d'authentification, de salons ni de présence (séances suivantes).

## Passage à WebSocket (v1)

La v1 remplace `POST` + SSE par une seule connexion WebSocket. Les observations sur la v0 ci-dessus restent comme point de comparaison.

### Ce que WebSocket apporte

- **Une seule connexion** pour envoyer et recevoir : plus de requête HTTP par message.
- **Moins de surcoût par message :** quelques octets d'en-tête de trame, contre des en-têtes HTTP complets (ordre de grandeur du cours, non mesuré ici).
- **Le serveur sait qui parle** sur chaque connexion : le nom est déclaré une fois, et un client ne peut pas envoyer un message sous un autre nom.
- **Des connexions mortes détectées** par ping/pong, en 30 à 60 s.

### Ce qui est perdu

- **La reconnexion automatique :** il faut cliquer sur « Reconnecter » et ressaisir son nom.
- **La reprise des messages manqués :** la v1 ne garde aucun historique.
- **La simplicité :** types de messages, validation, erreurs et heartbeat sont à écrire.

### Limites connues de la v1

- Les messages envoyés pendant une coupure sont perdus pour le client coupé.
- Une reconnexion vide la liste des messages affichés.
- Le champ de saisie est vidé à l'envoi, même si le serveur refuse le message.
- Les identifiants repartent à 1 après un redémarrage du serveur.
- Aucune authentification : n'importe qui peut choisir n'importe quel nom, y compris un nom déjà pris.

## Migration vers Socket.IO (v2)

| Écrit à la main en v1 | Avec Socket.IO |
|---|---|
| Enveloppe `type` / `payload`, analyse du JSON | événements nommés |
| `hello` / `welcome` | `auth` à la connexion, contrôlé par un middleware |
| Heartbeat ping/pong | fourni |
| Reconnexion par un bouton | automatique |
| Messages `error` séparés | accusés de réception liés à la demande |
| Diffusion par une boucle sur les clients | salons |

Ce qui reste à notre charge : la validation, l'historique, la présence par utilisateur, l'indicateur de saisie, le retour dans les salons après une coupure et les annonces d'accessibilité.

Ce que cela coûte : le client doit être un client Socket.IO (un WebSocket seul ne suffit plus), et la bibliothèque ajoute son propre format sur le réseau.
