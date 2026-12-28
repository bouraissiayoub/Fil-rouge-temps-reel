# Salon temps réel

Application de discussion en temps réel. v0 : envoi par `POST`, réception par Server-Sent Events.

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

Ouvrir http://localhost:5173.

Les choix techniques et les limites connues sont dans [docs/choix-technologiques.md](docs/choix-technologiques.md).
