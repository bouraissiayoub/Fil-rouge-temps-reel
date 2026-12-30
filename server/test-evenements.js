// Rejoue les règles de docs/evenements-socketio.md contre le serveur lancé :
//   node test-evenements.js
import { io } from 'socket.io-client';

const URL = `http://localhost:${process.env.PORT ?? 3000}`;
const sockets = [];

function connect(auth) {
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

check('mauvaise version refusée', (await connect({ author: 'x', v: 1 })).code, 'UNSUPPORTED_VERSION');
check('nom vide refusé', (await connect({ author: '  ', v: 2 })).code, 'INVALID_AUTH');
check('nom trop long refusé', (await connect({ author: 'a'.repeat(51), v: 2 })).code, 'INVALID_AUTH');

const alice = (await connect({ author: 'alice', v: 2 })).socket;
const bob = (await connect({ author: 'bob', v: 2 })).socket;

check('salon inconnu', (await ask(alice, 'room.join', { room: 'staff' })).code, 'UNKNOWN_ROOM');
check('charge utile absente', (await ask(alice, 'room.join')).code, 'INVALID_PAYLOAD');
check('envoi sans avoir rejoint', (await ask(alice, 'message.send', { room: 'tech', text: 'a' })).code, 'NOT_IN_ROOM');

await ask(bob, 'room.join', { room: 'general' });
const joined = await ask(alice, 'room.join', { room: 'general' });
check('entrée : présents', joined.users, ['alice', 'bob']);

check('texte non textuel', (await ask(alice, 'message.send', { room: 'general', text: 42 })).code, 'INVALID_PAYLOAD');
check('texte vide', (await ask(alice, 'message.send', { room: 'general', text: '  ' })).code, 'EMPTY_TEXT');
check('texte trop long', (await ask(alice, 'message.send', { room: 'general', text: 'a'.repeat(2001) })).code, 'TEXT_TOO_LONG');

const carol = (await connect({ author: 'carol', v: 2 })).socket;
await ask(carol, 'room.join', { room: 'tech' });
const bobGot = spy(bob, 'message.new');
const carolGot = spy(carol, 'message.new');
const sent = await ask(alice, 'message.send', { room: 'general', text: 'salut', author: 'bob' });
await wait();
check('envoi accepté', sent.ok, true);
check('auteur fixé par le serveur', sent.message.author, 'alice');
check('reçu dans le salon', bobGot.map((m) => m.text), ['salut']);
check('pas reçu dans un autre salon', carolGot.length, 0);

const late = (await connect({ author: 'dave', v: 2 })).socket;
check('historique à l’arrivée', (await ask(late, 'room.join', { room: 'general' })).messages.map((m) => m.text), ['salut']);
late.disconnect();
await wait();

const aliceTyping = spy(alice, 'typing.update');
const bobTyping = spy(bob, 'typing.update');
alice.emit('typing.start', { room: 'general' });
await wait();
check('saisie vue par les autres', bobTyping.at(-1), { room: 'general', author: 'alice', typing: true });
check('saisie non renvoyée à l’émetteur', aliceTyping.length, 0);

const presence = spy(alice, 'presence.update');
const bobSecondTab = (await connect({ author: 'bob', v: 2 })).socket;
await ask(bobSecondTab, 'room.join', { room: 'general' });
await wait();
check('deux onglets, un seul présent', presence.at(-1).users, ['alice', 'bob']);
bob.disconnect();
await wait();
check('présent tant qu’un onglet reste', presence.at(-1).users, ['alice', 'bob']);
bobSecondTab.disconnect();
await wait();
check('parti à la dernière fermeture', presence.at(-1).users, ['alice']);

sockets.forEach((socket) => socket.disconnect());
console.log(failures === 0 ? 'Tout est conforme.' : `${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
