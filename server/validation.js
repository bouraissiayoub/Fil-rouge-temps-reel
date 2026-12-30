// Règles de docs/evenements-socketio.md, sans dépendance au réseau.

export const VERSION = 2;
export const ROOMS = ['general', 'tech', 'random'];
const MAX_AUTHOR = 50;
const MAX_TEXT = 2000;

export const refuse = (code, message) => ({ ok: false, code, message });

export function checkAuth(auth) {
  if (auth?.v !== VERSION) return { code: 'UNSUPPORTED_VERSION' };
  const author = typeof auth.author === 'string' ? auth.author.trim() : '';
  if (author.length === 0 || author.length > MAX_AUTHOR) return { code: 'INVALID_AUTH' };
  return { author };
}

export function checkRoom(data) {
  if (typeof data?.room !== 'string') return refuse('INVALID_PAYLOAD', 'room doit être un texte.');
  if (!ROOMS.includes(data.room)) return refuse('UNKNOWN_ROOM', 'Ce salon n’existe pas.');
  return { ok: true, room: data.room };
}

export function checkText(data) {
  if (typeof data?.text !== 'string') return refuse('INVALID_PAYLOAD', 'text doit être un texte.');
  const text = data.text.trim();
  if (text.length === 0) return refuse('EMPTY_TEXT', 'Le message est vide.');
  if (text.length > MAX_TEXT) return refuse('TEXT_TOO_LONG', `Le message dépasse ${MAX_TEXT} caractères.`);
  return { ok: true, text };
}
