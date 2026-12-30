# Salon temps réel

Discussion en temps réel avec Node.js, Express, Socket.IO et Vue 3 (v2.5).

## Lancer le projet

Serveur (port 3000) :

```bash
cd server
npm install
$env:JWT_SECRET = node -p "require('crypto').randomBytes(32).toString('hex')"
node index.js
```

Sans secret d'au moins 32 caractères, le serveur refuse de démarrer.

Comptes de démonstration : `alice`, `bob`, `carol`, mot de passe `<nom>-demo-2026`.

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
node test-auth.js
```

`test-auth.js` a besoin du même `JWT_SECRET` que le serveur.

## Fonctionnalités

Salons `general`, `tech` et `random`, historique à l'arrivée, accusés de réception, liste des présents, indicateur de saisie, annonces pour les lecteurs d'écran.

## Documents

- [Événements Socket.IO](docs/evenements-socketio.md)
- [Menaces et mesures](docs/menaces.md)
- [Choix technologiques](docs/choix-technologiques.md)
- [Limites de sécurité de la v2](docs/notes-v2.md)
- [Protocole de la v1](docs/protocole-messages.md) et [bilan de la v1](docs/notes-v1.md)
