import { randomUUID } from 'node:crypto';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { checkAuth, login } from './auth.js';
import { ROOMS, canAccess, roomsFor } from './access.js';
import { createLimiter } from './rateLimit.js';
import { checkJoin, checkMessage, checkNote, checkRoom, refuse } from './validation.js';

const PORT = Number(process.env.PORT ?? 3000);
const HISTORY_SIZE = Number(process.env.HISTORY_SIZE ?? 50);
const RECENT_SIZE = 500; // envois mémorisés pour ignorer les renvois
const MAX_CONNECTIONS = 5; // par utilisateur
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

// Les limites sont par utilisateur : ouvrir d'autres onglets ne les contourne pas.
const events = createLimiter({ capacity: 20, perSecond: 5 });
const logins = createLimiter({ capacity: 5, perSecond: 1 / 30 });
const connections = new Map();

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.post('/api/login', express.json({ limit: '1kb' }), async (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ code: 'INVALID_PAYLOAD' });
  }
  const attempt = `${req.ip}|${username.slice(0, 50)}`;
  if (!logins.take(attempt)) return res.status(429).json({ code: 'RATE_LIMITED' });
  const token = await login(username, password);
  if (!token) return res.status(401).json({ code: 'BAD_CREDENTIALS' });
  logins.giveBack(attempt); // seuls les échecs comptent
  res.json({ token, user: username, rooms: roomsFor(username) });
});

// Corps illisible ou trop grand : pas de détail technique dans la réponse.
app.use((error, req, res, next) => {
  res.status(error.status ?? 500).json({ code: 'INVALID_PAYLOAD' });
});

let nextId = 1;
const epoch = randomUUID(); // change à chaque démarrage : les numéros repartent de 1
const dropped = new Map(); // dernier numéro sorti de l'historique, par salon
const recent = new Map(); // auteur + salon + clientId -> message déjà publié
const history = new Map(ROOMS.map((room) => [room, []]));

// Salon bien formé, puis droit d'y accéder. Un salon inconnu et un salon
// interdit donnent la même réponse : elle n'apprend rien.
function checkAccess(username, data) {
  const check = checkRoom(data);
  if (!check.ok) return check;
  if (!canAccess(username, check.room)) return refuse('FORBIDDEN', 'Accès refusé à ce salon.');
  return check;
}

const notes = new Map(ROOMS.map((room) => [room, { text: '', version: 0, author: '' }]));

// Renvoie seulement ce qui manque, ou tout l'historique (reset) si c'est
// impossible : première entrée, redémarrage du serveur ou trou.
function catchUp(room, lastId, clientEpoch) {
  const messages = history.get(room);
  if (lastId === undefined || clientEpoch !== epoch || lastId < (dropped.get(room) ?? 0)) {
    return { reset: true, messages };
  }
  return { reset: false, messages: messages.filter((message) => message.id > lastId) };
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
  if (!result.code && (connections.get(result.author) ?? 0) >= MAX_CONNECTIONS) {
    result.code = 'TOO_MANY_CONNECTIONS';
  }
  if (result.code) {
    const error = new Error(result.code);
    error.data = { code: result.code };
    return next(error);
  }
  const { author } = result;
  socket.data.author = author;
  connections.set(author, (connections.get(author) ?? 0) + 1);
  socket.conn.once('close', () => {
    const left = connections.get(author) - 1;
    if (left === 0) connections.delete(author);
    else connections.set(author, left);
  });
  next();
});

io.on('connection', (socket) => {
  console.log('connexion, total:', io.engine.clientsCount);

  // La limite passe avant tout le reste : refuser doit coûter peu.
  socket.use((packet, next) => {
    if (events.take(socket.data.author)) return next();
    const ack = packet.at(-1);
    if (typeof ack === 'function') ack(refuse('RATE_LIMITED', 'Trop de demandes, patientez.'));
  });

  // Une demande sans accusé est ignorée ; la charge utile peut manquer.
  function onRequest(event, handler) {
    socket.on(event, (...args) => {
      const ack = args.pop();
      if (typeof ack !== 'function') return;
      ack(handler(args[0]));
    });
  }

  onRequest('room.join', (data) => {
    const check = checkJoin(data);
    if (!check.ok) return check;
    const { room, lastId } = check;
    if (!canAccess(socket.data.author, room)) return refuse('FORBIDDEN', 'Accès refusé à ce salon.');
    socket.join(room);
    sendPresence(room);
    return { ok: true, room, epoch, ...catchUp(room, lastId, check.epoch), users: usersIn(room), note: notes.get(room) };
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

  // Ordre : limite de débit, forme (schéma), droit, appartenance.
  onRequest('message.send', (data) => {
    const check = checkMessage(data);
    if (!check.ok) return check;
    const { room, text, clientId } = check;
    if (!canAccess(socket.data.author, room)) return refuse('FORBIDDEN', 'Accès refusé à ce salon.');
    if (!socket.rooms.has(room)) return refuse('NOT_IN_ROOM', 'Rejoignez d’abord ce salon.');

    // un renvoi reçoit la même réponse, sans nouvelle publication
    const key = clientId && JSON.stringify([socket.data.author, room, clientId]);
    if (recent.has(key)) return { ok: true, message: recent.get(key) };

    const message = {
      id: nextId++,
      room,
      author: socket.data.author,
      text,
      at: new Date().toISOString(),
    };
    const messages = history.get(room);
    messages.push(message);
    if (messages.length > HISTORY_SIZE) dropped.set(room, messages.shift().id);
    if (key) {
      recent.set(key, message);
      if (recent.size > RECENT_SIZE) recent.delete(recent.keys().next().value);
    }
    io.to(room).emit('message.new', message);
    return { ok: true, message };
  });

  // Aucune attente entre la lecture de la version et l'écriture : deux
  // modifications ne peuvent pas s'intercaler.
  onRequest('note.update', (data) => {
    const check = checkNote(data);
    if (!check.ok) return check;
    const { room, text, version } = check;
    if (!canAccess(socket.data.author, room)) return refuse('FORBIDDEN', 'Accès refusé à ce salon.');
    if (!socket.rooms.has(room)) return refuse('NOT_IN_ROOM', 'Rejoignez d’abord ce salon.');
    const current = notes.get(room);
    if (version !== current.version) {
      return { ...refuse('CONFLICT', 'La note a été modifiée entre-temps.'), note: current };
    }
    const note = { text, version: version + 1, author: socket.data.author };
    notes.set(room, note);
    socket.to(room).emit('note.updated', { room, ...note });
    return { ok: true, version: note.version };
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
