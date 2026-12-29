import express from 'express';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { parseMessage, VERSION } from './protocol.js';

const messages = [];
let nextId = 1;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

const clients = new Set();

const send = (ws, type, payload) => ws.send(JSON.stringify({ type, v: VERSION, payload }));

// Diffusion à tous les clients identifiés, expéditeur compris.
function broadcastWs(type, payload) {
  for (const client of wss.clients) {
    if (client.author !== undefined && client.readyState === WebSocket.OPEN) {
      send(client, type, payload);
    }
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
ws.on('pong', () => { ws.isAlive = true; });
  console.log('client WebSocket connecté, total:', wss.clients.size);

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

    const message = {
      id: nextId++,
      author: ws.author,
      text: result.payload.text,
      at: new Date().toISOString(),
    };
    messages.push(message);
    broadcastWs('message.new', message);
  });

  // sans cet écouteur, une erreur de protocole (message trop gros…) arrête le serveur
  ws.on('error', (err) => console.error('erreur WebSocket:', err.message));

  ws.on('close', (code) => {
    console.log('client WebSocket parti, code:', code, 'total:', wss.clients.size);
  });
});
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
function toFrame(message) {
  return `id: ${message.id}\nevent: message\ndata: ${JSON.stringify(message)}\n\n`;
}

function broadcast(message) {
  const frame = toFrame(message);
  for (const res of clients) {
    res.write(frame);
  }
}

app.get('/api/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
  });

  res.write('retry: 3000\n\n');
  const lastId = Number(req.headers['last-event-id'] ?? req.query.lastEventId ?? 0);
for (const message of messages) {
  if (message.id > lastId) {
    res.write(toFrame(message));
  }
}

  clients.add(res);
  console.log('client connected, total:', clients.size);

  res.on('close', () => {
    clients.delete(res);
    console.log('client disconnected, total:', clients.size);
  });
});

server.listen(3000, () => {
  console.log('Serveur sur http://localhost:3000');
});
app.post('/api/messages', (req, res) => {
     const { author, text } = req.body;
    
     if (!author || !text || !author.trim() || !text.trim()) {
    return res.status(400).json({ error: 'author and text are required' });
  }
const message = {
        id: nextId,
         author,
        text,
        at: new Date().toISOString(),
    };
  nextId++;
  messages.push(message);
broadcast(message);
res.status(201).json(message);
});
