// Validation des messages reçus, selon docs/protocole-messages.md.
// Aucune dépendance au réseau : testable sans lancer de serveur.

export const VERSION = 1;
const MAX_AUTHOR = 50;
const MAX_TEXT = 2000;
const CLIENT_TYPES = ['hello', 'message.send'];

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const fail = (code, message) => ({ error: { code, message } });

// author : le nom déjà déclaré sur cette connexion, ou undefined.
// Les vérifications suivent l'ordre de la spécification.
export function parseMessage(raw, author) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail('INVALID_JSON', 'Le texte reçu n’est pas du JSON.');
  }

  if (!isObject(data) || typeof data.type !== 'string' || typeof data.v !== 'number' || !isObject(data.payload)) {
    return fail('INVALID_PAYLOAD', 'Il faut type (texte), v (nombre) et payload (objet).');
  }
  const { type, v, payload } = data;

  if (v !== VERSION) {
    return { ...fail('UNSUPPORTED_VERSION', 'Version non prise en charge.'), close: 4000 };
  }
  if (!CLIENT_TYPES.includes(type)) {
    return fail('UNKNOWN_TYPE', 'Type de message inconnu.');
  }

  if (type === 'hello') {
    if (author !== undefined) {
      return fail('ALREADY_IDENTIFIED', 'Le nom est déjà déclaré.');
    }
    const name = typeof payload.author === 'string' ? payload.author.trim() : '';
    if (name.length === 0 || name.length > MAX_AUTHOR) {
      return fail('INVALID_PAYLOAD', `author doit contenir 1 à ${MAX_AUTHOR} caractères.`);
    }
    return { type, payload: { author: name } };
  }

  if (author === undefined) {
    return fail('NOT_IDENTIFIED', 'Envoyez d’abord hello.');
  }
  if (typeof payload.text !== 'string') {
    return fail('INVALID_PAYLOAD', 'text doit être un texte.');
  }
  const text = payload.text.trim();
  if (text.length === 0) {
    return fail('EMPTY_TEXT', 'Le message est vide.');
  }
  if (text.length > MAX_TEXT) {
    return fail('TEXT_TOO_LONG', `Le message dépasse ${MAX_TEXT} caractères.`);
  }
  return { type, payload: { text } };
}
