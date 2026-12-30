import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { checkAuth, login } from './auth.js';
import { ROOMS, canAccess, roomsFor } from './access.js';
import { checkRoom, checkText, refuse } from './validation.js';

const PORT = Number(process.env.PORT ?? 3000);
const HISTORY_SIZE = 50;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173').split(',');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16 * 1024,
  // S'applique au WebSocket et au long polling. Sans en-tête Origin (script,
  // requête de même origine), le jeton reste la protection.
  allowRequest: (req, callback) => {
    const { origin } = req.headers;
    callback(null, origin === undefined || ALLOWED_ORIGINS.includes(origin));
  },
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.post('/api/login', express.json({ limit: '1kb' }), async (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ code: 'INVALID_PAYLOAD' });
  }
  const token = await login(username, password);
  if (!token) return res.status(401).json({ code: 'BAD_CREDENTIALS' });
  res.json({ token, user: username, rooms: roomsFor(username) });
});

// Corps illisible ou trop grand : pas de détail technique dans la réponse.
app.use((error, req, res, next) => {
  res.status(error.status ?? 500).json({ code: 'INVALID_PAYLOAD' });
});

let nextId = 1;
const history = new Map(ROOMS.map((room) => [room, []]));

// Salon bien formé, puis droit d'y accéder. Un salon inconnu et un salon
// interdit donnent la même réponse : elle n'apprend rien.
function checkAccess(username, data) {
  const check = checkRoom(data);
  if (!check.ok) return check;
  if (!canAccess(username, check.room)) return refuse('FORBIDDEN', 'Accès refusé à ce salon.');
  return check;
}

// Présents d'un salon : des utilisateurs, pas des connexions.
function usersIn(room, excludedId) {
  const names = new Set();
  for (const id of io.sockets.adapter.rooms.get(room) ?? []) {
    if (id !== excludedId) names.add(io.sockets.sockets.get(id).data.author);
  }
  return [...names].sort();
}

function sendPresence(room, excludedId) {
  io.to(room).emit('presence.update', { room, users: usersIn(room, excludedId) });
}

function sendTyping(socket, room, typing) {
  socket.volatile.to(room).emit('typing.update', { room, author: socket.data.author, typing });
}

// L'identité est contrôlée avant d'accepter la connexion.
io.use((socket, next) => {
  const result = checkAuth(socket.handshake.auth);
  if (result.code) {
    const error = new Error(result.code);
    error.data = { code: result.code };
    return next(error);
  }
  socket.data.author = result.author;
  next();
});

io.on('connection', (socket) => {
  console.log('connexion, total:', io.engine.clientsCount);

  // Une demande sans accusé est ignorée ; la charge utile peut manquer.
  function onRequest(event, handler) {
    socket.on(event, (...args) => {
      const ack = args.pop();
      if (typeof ack !== 'function') return;
      ack(handler(args[0]));
    });
  }

  onRequest('room.join', (data) => {
    const check = checkAccess(socket.data.author, data);
    if (!check.ok) return check;
    const { room } = check;
    socket.join(room);
    sendPresence(room);
    return { ok: true, room, messages: history.get(room), users: usersIn(room) };
  });

  onRequest('room.leave', (data) => {
    const check = checkAccess(socket.data.author, data);
    if (!check.ok) return check;
    if (socket.rooms.has(check.room)) {
      sendTyping(socket, check.room, false);
      socket.leave(check.room);
      sendPresence(check.room);
    }
    return { ok: true };
  });

  onRequest('message.send', (data) => {
    const roomCheck = checkAccess(socket.data.author, data);
    if (!roomCheck.ok) return roomCheck;
    const { room } = roomCheck;
    if (!socket.rooms.has(room)) return refuse('NOT_IN_ROOM', 'Rejoignez d’abord ce salon.');
    const textCheck = checkText(data);
    if (!textCheck.ok) return textCheck;

    const message = {
      id: nextId++,
      room,
      author: socket.data.author,
      text: textCheck.text,
      at: new Date().toISOString(),
    };
    const messages = history.get(room);
    messages.push(message);
    if (messages.length > HISTORY_SIZE) messages.shift();
    io.to(room).emit('message.new', message);
    return { ok: true, message };
  });

  for (const [event, typing] of [['typing.start', true], ['typing.stop', false]]) {
    socket.on(event, (data) => {
      const check = checkAccess(socket.data.author, data);
      if (check.ok && socket.rooms.has(check.room)) sendTyping(socket, check.room, typing);
    });
  }

  // Pendant « disconnecting », les salons de la connexion sont encore connus.
  socket.on('disconnecting', () => {
    for (const room of socket.rooms) {
      if (room === socket.id) continue;
      sendTyping(socket, room, false);
      sendPresence(room, socket.id);
    }
  });

  socket.on('disconnect', (reason) => {
    console.log('déconnexion:', reason, 'total:', io.engine.clientsCount);
  });
});

server.listen(PORT, () => {
  console.log(`Serveur sur http://localhost:${PORT}`);
});
