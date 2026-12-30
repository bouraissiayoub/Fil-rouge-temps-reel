# Salon temps réel

Discussion en temps réel avec Node.js, Express, Socket.IO et Vue 3 (v2).

## Lancer le projet

Serveur (port 3000) :

```bash
cd server
npm install
node index.js
```

Client (port 5173), dans un second terminal :

```bash
cd client
npm install
npm run dev
```

Ouvrir http://localhost:5173.

## Vérifier

Le serveur étant lancé :

```bash
cd server
node test-evenements.js
```

## Fonctionnalités

Salons `general`, `tech` et `random`, historique à l'arrivée, accusés de réception, liste des présents, indicateur de saisie, annonces pour les lecteurs d'écran.

## Documents

- [Événements Socket.IO](docs/evenements-socketio.md)
- [Choix technologiques](docs/choix-technologiques.md)
- [Limites de sécurité de la v2](docs/notes-v2.md)
- [Protocole de la v1](docs/protocole-messages.md) et [bilan de la v1](docs/notes-v1.md)
