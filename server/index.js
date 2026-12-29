import express from 'express';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { parseMessage, VERSION } from './protocol.js';

let nextId = 1;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

const send = (ws, type, payload) => ws.send(JSON.stringify({ type, v: VERSION, payload }));

// Diffusion à tous les clients identifiés, expéditeur compris.
function broadcast(type, payload) {
  for (const client of wss.clients) {
    if (client.author !== undefined && client.readyState === WebSocket.OPEN) {
      send(client, type, payload);
    }
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  console.log('client connecté, total:', wss.clients.size);

  ws.on('message', (data, isBinary) => {
    if (isBinary) return ws.close(1003, 'texte uniquement');

    const result = parseMessage(data.toString(), ws.author);
    if (result.error) {
      send(ws, 'error', result.error);
      if (result.close) ws.close(result.close);
      return;
    }

    if (result.type === 'hello') {
      ws.author = result.payload.author; // état propre à cette connexion
      send(ws, 'welcome', { author: ws.author });
      return;
    }

    broadcast('message.new', {
      id: nextId++,
      author: ws.author,
      text: result.payload.text,
      at: new Date().toISOString(),
    });
  });

  // sans cet écouteur, une erreur de protocole (message trop gros…) arrête le serveur
  ws.on('error', (err) => console.error('erreur WebSocket:', err.message));

  ws.on('close', (code) => {
    console.log('client parti, code:', code, 'total:', wss.clients.size);
  });
});

// Heartbeat : coupe les connexions qui n'ont pas répondu au ping précédent.
const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (!client.isAlive) {
      console.log('client mort, supprimé');
      client.terminate();
      continue;
    }
    client.isAlive = false;
    client.ping();
  }
}, 30_000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(3000, () => {
  console.log('Serveur sur http://localhost:3000');
});