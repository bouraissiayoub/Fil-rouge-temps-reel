import { onUnmounted, reactive, ref } from 'vue';
import { io } from 'socket.io-client';

export const ROOMS = ['general', 'tech', 'random'];
const VERSION = 2;
const ACK_DELAY = 5000;
const TYPING_EVERY = 2000; // au plus un signal « en train d'écrire » par période
const TYPING_SHOWN = 3000;

const AUTH_ERRORS = {
  INVALID_AUTH: 'Nom refusé : 1 à 50 caractères.',
  UNSUPPORTED_VERSION: 'Version trop ancienne : rechargez la page.',
};

export function useSocket() {
  const author = ref('');
  const connected = ref(false);
  const current = ref('general');
  const joined = ref(['general']);
  const error = ref('');
  const announcements = ref([]);
  const rooms = reactive(
    Object.fromEntries(ROOMS.map((room) => [room, { messages: [], users: [], typing: [] }])),
  );

  const typingTimers = new Map();
  let socket = null;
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
    const reply = await ask('room.join', { room });
    if (!reply.ok) {
      error.value = reply.message;
      return;
    }
    rooms[room].messages = reply.messages;
    rooms[room].users = reply.users;
  }

  function connect(name) {
    error.value = '';
    socket?.disconnect();
    socket = io({ auth: { author: name, v: VERSION } });

    socket.on('connect', () => {
      connected.value = true;
      author.value = name.trim();
      error.value = '';
      announce('Connecté.');
      // l'appartenance aux salons est perdue à chaque coupure
      joined.value.forEach(enter);
    });

    socket.on('connect_error', (err) => {
      const code = err.data?.code;
      if (code) {
        author.value = '';
        error.value = AUTH_ERRORS[code] ?? code;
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
      rooms[message.room].messages.push(message);
      setTyping(message.room, message.author, false);
      if (message.author !== author.value && message.room === current.value) {
        announce(`${message.author} : ${message.text}`);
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
    Object.assign(rooms[room], { messages: [], users: [], typing: [] });
    if (current.value === room) current.value = joined.value[0] ?? '';
  }

  // Renvoie true si le serveur a accepté le message.
  async function sendMessage(room, text) {
    error.value = '';
    const reply = await ask('message.send', { room, text });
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
    author, connected, current, joined, rooms, error, announcements,
    connect, show, leave, sendMessage, typing,
  };
}
