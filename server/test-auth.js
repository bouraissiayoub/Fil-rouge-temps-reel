// Démontre chaque refus. Le serveur doit être lancé avec le même JWT_SECRET :
//   node test-auth.js
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';

const URL = `http://localhost:${process.env.PORT ?? 3000}`;
const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('Définissez JWT_SECRET.');

let failures = 0;
function check(label, actual, expected) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(ok ? 'OK   ' : 'ECHEC', label, ok ? '' : `-> ${actual}`);
}

async function post(body) {
  const response = await fetch(`${URL}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
  });
  return { status: response.status, ...(await response.json()) };
}

function connect(auth, origin, transport = 'websocket') {
  const socket = io(URL, {
    auth, reconnection: false, transports: [transport],
    extraHeaders: origin ? { Origin: origin } : {},
  });
  return new Promise((resolve) => {
    const done = (result) => { socket.disconnect(); resolve(result); };
    socket.on('connect', () => done('connecté'));
    socket.on('connect_error', (error) => done(error.data?.code ?? 'refusé'));
  });
}

const good = await post(JSON.stringify({ username: 'alice', password: 'alice-demo-2026' }));
check('connexion HTTP', good.status, 200);
check('mot de passe faux', (await post(JSON.stringify({ username: 'alice', password: 'x' }))).status, 401);
check('nom inconnu : même réponse', (await post(JSON.stringify({ username: 'zoe', password: 'x' }))).status, 401);
check('corps non JSON', (await post('{oups')).status, 400);
check('champs non textuels', (await post(JSON.stringify({ username: ['alice'], password: 1 }))).status, 400);

const guesses = [];
for (let i = 0; i < 6; i++) {
  guesses.push((await post(JSON.stringify({ username: `guess-${process.pid}`, password: 'x' }))).status);
}
check('essais de mot de passe limités', guesses.at(-1), 429);

const options = { subject: 'alice', algorithm: 'HS256' };
const attempt = (token) => connect({ token, v: 3 });
check('jeton valide', await attempt(good.token), 'connecté');
check('jeton absent', await connect({ v: 3 }), 'AUTH_REQUIRED');
check('jeton malformé', await attempt('abc.def'), 'INVALID_TOKEN');
check('jeton expiré', await attempt(jwt.sign({ exp: 1 }, secret, options)), 'TOKEN_EXPIRED');
check('autre secret', await attempt(jwt.sign({}, 'x'.repeat(32), options)), 'INVALID_TOKEN');
check('alg none', await attempt(jwt.sign({}, null, { subject: 'alice', algorithm: 'none' })), 'INVALID_TOKEN');
check('ancienne version', await connect({ token: good.token, v: 2 }), 'UNSUPPORTED_VERSION');

const auth = { token: good.token, v: 3 };
for (const transport of ['websocket', 'polling']) {
  check(`origine prévue (${transport})`, await connect(auth, 'http://localhost:5173', transport), 'connecté');
  check(`origine inconnue (${transport})`, await connect(auth, 'http://pirate.example', transport), 'refusé');
}

console.log(failures === 0 ? 'Tout est conforme.' : `${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);
