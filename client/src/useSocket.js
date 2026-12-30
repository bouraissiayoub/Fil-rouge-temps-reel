import { onUnmounted, reactive, ref } from 'vue';
import { io } from 'socket.io-client';

const ROOMS = ['general', 'tech', 'random', 'staff'];
const VERSION = 3;
const ACK_DELAY = 5000;
const TYPING_EVERY = 2000; // au plus un signal « en train d'écrire » par période
const TYPING_SHOWN = 3000;
const NOTE_DELAY = 500; // la note est envoyée après une courte pause

const AUTH_ERRORS = {
  AUTH_REQUIRED: 'Connectez-vous.',
  INVALID_TOKEN: 'Session refusée : reconnectez-vous.',
  TOKEN_EXPIRED: 'Session expirée : reconnectez-vous.',
  TOO_MANY_CONNECTIONS: 'Trop d’onglets ouverts avec ce compte.',
  UNSUPPORTED_VERSION: 'Version trop ancienne : rechargez la page.',
};

// saved : ce que le serveur a ; draft : ce que l'utilisateur voit et modifie
const emptyNote = () => ({ version: 0, saved: '', draft: '', conflict: null, saving: false });

export function useSocket() {
  const author = ref('');
  const connected = ref(false);
  const current = ref('general');
  const joined = ref(['general']);
  const allowed = ref([]); // salons autorisés, décidés par le serveur
  const error = ref('');
  const announcements = ref([]);
  const rooms = reactive(
    Object.fromEntries(ROOMS.map((room) => [room, { messages: [], users: [], typing: [], note: emptyNote() }])),
  );

  const typingTimers = new Map();
  const pending = new Map(); // messages arrivés en direct pendant un rattrapage
  const epochs = new Map();
  const noteTimers = new Map();
  let noteAnnounced = 0;
  let socket = null;
  let token = ''; // en mémoire seulement : un rechargement demande de se reconnecter
  let lastTyping = 0;
  let announcementId = 0;

  // Lu par les lecteurs d'écran : on ajoute une ligne à une région déjà présente.
  function announce(text) {
    announcements.value = [...announcements.value.slice(-4), { id: ++announcementId, text }];
  }

  function setTyping(room, name, typing) {
    const key = `${room}/${name}`;
    clearTimeout(typingTimers.get(key));
    typingTimers.delete(key);
    const others = rooms[room].typing.filter((n) => n !== name);
    rooms[room].typing = typing ? [...others, name] : others;
    if (typing) typingTimers.set(key, setTimeout(() => setTyping(room, name, false), TYPING_SHOWN));
  }

  // Envoie une demande et renvoie toujours une réponse, même sans serveur.
  async function ask(event, data) {
    if (!socket?.connected) return { ok: false, message: 'Hors connexion.' };
    try {
      return await socket.timeout(ACK_DELAY).emitWithAck(event, data);
    } catch {
      return { ok: false, message: 'Pas de réponse du serveur.' };
    }
  }

  async function enter(room) {
    const seen = rooms[room].messages;
    // le plus grand numéro vu, pas forcément le dernier reçu
    const resume = epochs.has(room)
      ? { lastId: Math.max(0, ...seen.map((m) => m.id)), epoch: epochs.get(room) }
      : {};
    pending.set(room, []);
    const reply = await ask('room.join', { room, ...resume });
    const live = pending.get(room) ?? [];
    pending.delete(room);
    if (!reply.ok) {
      error.value = reply.message;
      rooms[room].messages = merge(rooms[room].messages, live);
      return;
    }
    epochs.set(room, reply.epoch);
    rooms[room].messages = merge(reply.reset ? [] : rooms[room].messages, reply.messages, live);
    rooms[room].users = reply.users;
    receiveNote(room, reply.note, reply.reset);
    saveLater(room);
    const missed = reply.reset ? 0 : reply.messages.filter((m) => m.author !== author.value).length;
    if (missed) announce(`Messages récupérés dans ${room} : ${missed}.`);
  }

  // Le brouillon de l'utilisateur n'est jamais écrasé : s'il a des
  // modifications non enregistrées, il choisit.
  function receiveNote(room, incoming, force = false) {
    const note = rooms[room].note;
    if (!force && incoming.version <= note.version) return;
    if (note.draft === note.saved || note.draft === incoming.text) {
      Object.assign(note, { version: incoming.version, saved: incoming.text, draft: incoming.text, conflict: null });
    } else {
      note.conflict = incoming;
    }
  }

  function saveLater(room, delay = NOTE_DELAY) {
    clearTimeout(noteTimers.get(room));
    noteTimers.set(room, setTimeout(() => saveNote(room), delay));
  }

  async function saveNote(room) {
    const note = rooms[room].note;
    if (note.saving || note.conflict || note.draft === note.saved || !socket?.connected) return;
    note.saving = true;
    const text = note.draft;
    const reply = await ask('note.update', { room, text, version: note.version });
    note.saving = false;
    if (reply.ok) {
      Object.assign(note, { version: reply.version, saved: text });
      if (note.draft !== text) saveLater(room);
      else if (note.conflict) receiveNote(room, note.conflict);
    } else if (reply.code === 'CONFLICT') {
      receiveNote(room, reply.note, true);
    } else {
      error.value = reply.message;
      if (reply.code === 'RATE_LIMITED') saveLater(room, 2000);
    }
  }

  function editNote(room, text) {
    rooms[room].note.draft = text;
    saveLater(room);
  }

  function resolveNote(room, keepMine) {
    const note = rooms[room].note;
    const theirs = note.conflict;
    Object.assign(note, { version: theirs.version, saved: theirs.text, conflict: null });
    if (keepMine) saveNote(room);
    else note.draft = theirs.text;
  }

  // Sans doublon et dans l'ordre des numéros.
  function merge(...lists) {
    const byId = new Map(lists.flat().map((m) => [m.id, m]));
    return [...byId.values()].sort((a, b) => a.id - b.id);
  }

  function signOut(message) {
    token = '';
    socket?.disconnect();
    author.value = '';
    error.value = message;
  }

  async function signIn(username, password) {
    error.value = '';
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (response.status === 401) error.value = 'Nom ou mot de passe incorrect.';
      else if (response.status === 429) error.value = 'Trop d’essais, patientez.';
      else if (!response.ok) error.value = 'Connexion impossible.';
      else {
        const session = await response.json();
        token = session.token;
        reset(session.rooms);
        open(session.user);
      }
    } catch {
      error.value = 'Serveur injoignable.';
    }
  }

  // Rien de la session précédente ne doit rester pour l'utilisateur suivant.
  function reset(list) {
    allowed.value = list;
    joined.value = ['general'];
    current.value = 'general';
    pending.clear();
    epochs.clear();
    noteTimers.forEach(clearTimeout);
    ROOMS.forEach((room) => Object.assign(rooms[room], { messages: [], users: [], typing: [], note: emptyNote() }));
  }

  function open(user) {
    socket?.disconnect();
    // une fonction : le jeton est relu à chaque tentative de connexion
    socket = io({ auth: (send) => send({ token, v: VERSION }) });

    socket.on('connect', () => {
      connected.value = true;
      author.value = user;
      error.value = '';
      announce('Connecté.');
      // l'appartenance aux salons est perdue à chaque coupure
      joined.value.forEach(enter);
    });

    socket.on('connect_error', (err) => {
      const code = err.data?.code;
      if (code) {
        signOut(AUTH_ERRORS[code] ?? code);
      } else if (err.context?.status === 403) {
        signOut('Connexion refusée par le serveur (origine).');
      } else {
        error.value = 'Serveur injoignable, nouvelle tentative…';
      }
    });

    socket.on('disconnect', (reason) => {
      connected.value = false;
      ROOMS.forEach((room) => rooms[room].typing.forEach((n) => setTyping(room, n, false)));
      announce('Déconnecté.');
      // après une fermeture décidée par le serveur, la reconnexion n'est pas automatique
      if (reason === 'io server disconnect') socket.connect();
    });

    socket.on('message.new', (message) => {
      const waiting = pending.get(message.room);
      if (waiting) waiting.push(message);
      else rooms[message.room].messages = merge(rooms[message.room].messages, [message]);
      setTyping(message.room, message.author, false);
      if (message.author !== author.value && message.room === current.value) {
        announce(`${message.author} : ${message.text}`);
      }
    });

    socket.on('note.updated', ({ room, ...note }) => {
      receiveNote(room, note);
      // poliment, et pas à chaque enregistrement
      if (room === current.value && Date.now() - noteAnnounced > 10000) {
        noteAnnounced = Date.now();
        announce(`Note modifiée par ${note.author}.`);
      }
    });

    socket.on('presence.update', ({ room, users }) => {
      rooms[room].users = users;
    });

    socket.on('typing.update', ({ room, author: name, typing }) => {
      if (name !== author.value) setTyping(room, name, typing);
    });
  }

  function show(room) {
    error.value = '';
    lastTyping = 0;
    current.value = room;
    if (!joined.value.includes(room)) {
      joined.value.push(room);
      enter(room);
    }
  }

  async function leave(room) {
    const reply = await ask('room.leave', { room });
    if (!reply.ok) {
      error.value = reply.message;
      return;
    }
    joined.value = joined.value.filter((r) => r !== room);
    epochs.delete(room);
    clearTimeout(noteTimers.get(room));
    Object.assign(rooms[room], { messages: [], users: [], typing: [], note: emptyNote() });
    if (current.value === room) current.value = joined.value[0] ?? '';
  }

  // Renvoie true si le serveur a accepté le message.
  async function sendMessage(room, text, clientId) {
    error.value = '';
    const reply = await ask('message.send', { room, text, clientId });
    if (!reply.ok) {
      error.value = reply.message;
      if (reply.code === 'NOT_IN_ROOM') enter(room);
    }
    return reply.ok;
  }

  function typing(room, hasText) {
    if (!socket?.connected) return;
    if (!hasText) {
      lastTyping = 0;
      socket.emit('typing.stop', { room });
    } else if (Date.now() - lastTyping >= TYPING_EVERY) {
      lastTyping = Date.now();
      socket.volatile.emit('typing.start', { room });
    }
  }

  onUnmounted(() => socket?.disconnect());

  return {
    author, connected, current, joined, allowed, rooms, error, announcements,
    signIn, show, leave, sendMessage, typing, editNote, resolveNote,
  };
}
