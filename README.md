# Salon temps réel

Application de discussion en temps réel. v1 : envoi et réception par WebSocket.

Prérequis : Node.js LTS.

## Serveur (port 3000)

```bash
cd server
npm install
npm run dev
```

## Client (port 5173)

Dans un second terminal :

```bash
cd client
npm install
npm run dev
```

Ouvrir http://localhost:5173, saisir un nom, puis discuter.

## Vérifications (serveur lancé)

```bash
cd server
node test-protocole.js    # chaque cas de la spécification
node test-heartbeat.js    # un client muet est coupé après 30 à 60 s
```

## Documentation

- [Protocole de messages](docs/protocole-messages.md)
- [Choix technologiques et limites](docs/choix-technologiques.md)
- [Notes sur la v1](docs/notes-v1.md)
