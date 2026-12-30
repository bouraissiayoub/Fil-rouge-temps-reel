import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { users } from './users.js';

export const VERSION = 3;
const ALGORITHM = 'HS256';
const TOKEN_TTL = '1h';

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) {
  console.error('JWT_SECRET absent ou trop court (32 caractères minimum).');
  process.exit(1);
}

const derive = promisify(scrypt);
// Sert quand le nom est inconnu : la réponse prend le même temps.
const nobody = { salt: '00', hash: '00'.repeat(32) };

// Renvoie un jeton, ou null si le nom ou le mot de passe est faux.
export async function login(username, password) {
  const user = users.get(username);
  const { salt, hash } = user ?? nobody;
  const match = timingSafeEqual(await derive(password, salt, 32), Buffer.from(hash, 'hex'));
  if (!user || !match) return null;
  return jwt.sign({}, secret, { subject: username, expiresIn: TOKEN_TTL, algorithm: ALGORITHM });
}

// Contrôle ce que le client présente à la connexion.
export function checkAuth(auth) {
  if (auth?.v !== VERSION) return { code: 'UNSUPPORTED_VERSION' };
  if (typeof auth.token !== 'string' || auth.token === '') return { code: 'AUTH_REQUIRED' };
  try {
    // l'algorithme accepté est choisi par le serveur, jamais par le jeton
    const { sub } = jwt.verify(auth.token, secret, { algorithms: [ALGORITHM] });
    if (!users.has(sub)) return { code: 'INVALID_TOKEN' };
    return { author: sub };
  } catch (error) {
    return { code: error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN' };
  }
}
