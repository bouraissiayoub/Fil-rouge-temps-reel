// Rejoue les cas de la spécification contre le serveur lancé : node test-protocole.js
import { WebSocket } from 'ws';

const URL = 'ws://localhost:3000/ws';
const msg = (type, payload, v = 1) => JSON.stringify({ type, v, payload });

function open() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

// envoie data et renvoie la réponse (code d'erreur ou type), ou le code de fermeture
function ask(ws, data) {
  return new Promise((resolve) => {
    const done = (value) => {
      ws.off('message', onMessage);
      ws.off('close', onClose);
      resolve(value);
    };
    const onMessage = (raw) => {
      const { type, payload } = JSON.parse(raw);
      done(type === 'error' ? payload.code : type);
    };
    const onClose = (code) => done(`fermeture ${code}`);
    ws.on('message', onMessage);
    ws.on('close', onClose);
    ws.send(data);
  });
}

let failures = 0;
function check(label, actual, expected) {
  if (actual !== expected) failures++;
  console.log(actual === expected ? 'OK   ' : 'ECHEC', label, '->', actual);
}

const ws = await open();
check('pas du JSON', await ask(ws, 'salut'), 'INVALID_JSON');
check('pas un objet', await ask(ws, '[1]'), 'INVALID_PAYLOAD');
check('envoi avant hello', await ask(ws, msg('message.send', { text: 'a' })), 'NOT_IDENTIFIED');
check('nom vide', await ask(ws, msg('hello', { author: '   ' })), 'INVALID_PAYLOAD');
check('nom trop long', await ask(ws, msg('hello', { author: 'a'.repeat(51) })), 'INVALID_PAYLOAD');
check('hello', await ask(ws, msg('hello', { author: 'Test' })), 'welcome');
check('second hello', await ask(ws, msg('hello', { author: 'Autre' })), 'ALREADY_IDENTIFIED');
check('type inconnu', await ask(ws, msg('message.delete', {})), 'UNKNOWN_TYPE');
check('texte non textuel', await ask(ws, msg('message.send', { text: 2 })), 'INVALID_PAYLOAD');
check('texte vide', await ask(ws, msg('message.send', { text: '   ' })), 'EMPTY_TEXT');
check('texte trop long', await ask(ws, msg('message.send', { text: 'a'.repeat(2001) })), 'TEXT_TOO_LONG');
check('champ inconnu ignoré', await ask(ws, msg('message.send', { text: 'salut', color: 'red' })), 'message.new');
check('trame binaire', await ask(ws, Buffer.from([1, 2])), 'fermeture 1003');

const ws2 = await open();
check('mauvaise version', await ask(ws2, msg('hello', { author: 'Test' }, 2)), 'UNSUPPORTED_VERSION');
check('puis fermeture', await new Promise((r) => ws2.once('close', (code) => r(code))), 4000);

const ws3 = await open();
check('message de plus de 16 Kio', await ask(ws3, 'a'.repeat(17000)), 'fermeture 1009');

console.log(failures === 0 ? 'Tout est conforme.' : `${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
