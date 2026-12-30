// Rejoue les règles de docs/evenements-socketio.md contre le serveur lancé :
//   node test-evenements.js
import { io } from 'socket.io-client';

const URL = `http://localhost:${process.env.PORT ?? 3000}`;
const sockets = [];

async function token(username) {
  const response = await fetch(`${URL}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-demo-2026` }),
  });
  return (await response.json()).token;
}

async function connect(username) {
  const auth = { token: await token(username), v: 3 };
  const socket = io(URL, { auth, reconnection: false, transports: ['websocket'] });
  sockets.push(socket);
  return new Promise((resolve) => {
    socket.on('connect', () => resolve({ socket }));
    socket.on('connect_error', (error) => resolve({ socket, code: error.data?.code ?? error.message }));
  });
}

const ask = (socket, event, data) => socket.timeout(2000).emitWithAck(event, data);
const wait = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));
const spy = (socket, event) => {
  const received = [];
  socket.on(event, (data) => received.push(data));
  return received;
};

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(ok ? 'OK   ' : 'ECHEC', label, ok ? '' : `-> ${JSON.stringify(actual)}`);
}

const alice = (await connect('alice')).socket;
const bob = (await connect('bob')).socket;

check('salon réservé refusé sans le rôle', (await ask(bob, 'room.join', { room: 'staff' })).code, 'FORBIDDEN');
check('envoi interdit dans le salon réservé', (await ask(bob, 'message.send', { room: 'staff', text: 'a' })).code, 'FORBIDDEN');
check('salon inconnu : même réponse', (await ask(bob, 'room.join', { room: '__proto__' })).code, 'FORBIDDEN');
check('salon réservé ouvert avec le rôle', (await ask(alice, 'room.join', { room: 'staff' })).ok, true);
check('charge utile absente', (await ask(alice, 'room.join')).code, 'INVALID_PAYLOAD');
check('envoi sans avoir rejoint', (await ask(alice, 'message.send', { room: 'tech', text: 'a' })).code, 'NOT_IN_ROOM');

await ask(bob, 'room.join', { room: 'general' });
const joined = await ask(alice, 'room.join', { room: 'general' });
check('entrée : présents', joined.users, ['alice', 'bob']);

check('texte non textuel', (await ask(alice, 'message.send', { room: 'general', text: 42 })).code, 'INVALID_PAYLOAD');
check('texte vide', (await ask(alice, 'message.send', { room: 'general', text: '  ' })).code, 'EMPTY_TEXT');
check('texte trop long', (await ask(alice, 'message.send', { room: 'general', text: 'a'.repeat(2001) })).code, 'TEXT_TOO_LONG');

const carol = (await connect('carol')).socket;
await ask(carol, 'room.join', { room: 'tech' });
const bobGot = spy(bob, 'message.new');
const carolGot = spy(carol, 'message.new');
const sent = await ask(alice, 'message.send', { room: 'general', text: 'salut', author: 'bob' });
await wait();
check('envoi accepté', sent.ok, true);
check('auteur fixé par le serveur', sent.message.author, 'alice');
check('reçu dans le salon', bobGot.map((m) => m.text), ['salut']);
check('pas reçu dans un autre salon', carolGot.length, 0);

const late = (await connect('carol')).socket;
check('historique à l’arrivée', (await ask(late, 'room.join', { room: 'general' })).messages.at(-1).text, 'salut');
late.disconnect();
await wait();

const aliceTyping = spy(alice, 'typing.update');
const bobTyping = spy(bob, 'typing.update');
alice.emit('typing.start', { room: 'general' });
await wait();
check('saisie vue par les autres', bobTyping.at(-1), { room: 'general', author: 'alice', typing: true });
check('saisie non renvoyée à l’émetteur', aliceTyping.length, 0);

const presence = spy(alice, 'presence.update');
const bobSecondTab = (await connect('bob')).socket;
await ask(bobSecondTab, 'room.join', { room: 'general' });
await wait();
check('deux onglets, un seul présent', presence.at(-1).users, ['alice', 'bob']);
bob.disconnect();
await wait();
check('présent tant qu’un onglet reste', presence.at(-1).users, ['alice', 'bob']);
bobSecondTab.disconnect();
await wait();
check('parti à la dernière fermeture', presence.at(-1).users, ['alice']);

const first = await ask(alice, 'room.join', { room: 'random' });
await ask(carol, 'room.join', { room: 'random' });
const copies = spy(carol, 'message.new');
const once = { room: 'random', text: 'un', clientId: `c-${Date.now()}` };
const original = await ask(alice, 'message.send', once);
const repeat = await ask(alice, 'message.send', once);
await wait();
check('renvoi : même message', repeat.message.id, original.message.id);
check('renvoi : publié une seule fois', copies.length, 1);

const resume = (lastId, epoch = first.epoch) => ask(alice, 'room.join', { room: 'random', lastId, epoch });
const last = original.message.id;
await ask(alice, 'message.send', { room: 'random', text: 'deux' });
check('reprise : seulement les manqués', (await resume(last)).messages.map((m) => m.text), ['deux']);
check('reprise : déjà à jour', (await resume(last + 1)).messages, []);
check('serveur redémarré : historique rechargé', (await resume(last, 'ancien')).reset, true);
const size = Number(process.env.HISTORY_SIZE ?? 0);
if (size > 0 && size <= 10) {
  for (let i = 0; i <= size; i++) await ask(alice, 'message.send', { room: 'random', text: `${i}` });
  check('trou : historique rechargé', (await resume(last)).reset, true);
}
await wait(2000);

const state = (await ask(alice, 'room.join', { room: 'random' })).note;
const noteSeen = spy(carol, 'note.updated');
const save = (who, text, version) => ask(who, 'note.update', { room: 'random', text, version });
check('note enregistrée', (await save(alice, 'liste', state.version)).version, state.version + 1);
await wait();
check('note reçue par les autres', noteSeen.at(-1)?.text, 'liste');
const stale = await save(carol, 'écrase', state.version);
check('version dépassée refusée', stale.code, 'CONFLICT');
check('le conflit donne la version actuelle', stale.note.text, 'liste');
check('note d’un salon non rejoint', (await ask(alice, 'note.update', { room: 'tech', text: '', version: 0 })).code, 'NOT_IN_ROOM');
await wait(2000);

const flood = await Promise.all(Array.from({ length: 30 }, () => ask(carol, 'room.join', { room: 'tech' })));
check('débit limité', flood.some((reply) => reply.code === 'RATE_LIMITED'), true);
const carolSecondTab = (await connect('carol')).socket;
check('limite par utilisateur, pas par onglet', (await ask(carolSecondTab, 'room.join', { room: 'tech' })).code, 'RATE_LIMITED');

const extra = [];
for (let i = 0; i < 5; i++) extra.push(await connect('alice'));
check('limite de connexions', extra.at(-1).code, 'TOO_MANY_CONNECTIONS');

sockets.forEach((socket) => socket.disconnect());
console.log(failures === 0 ? 'Tout est conforme.' : `${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
