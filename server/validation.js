// Un schéma par événement entrant. Aucun détail du validateur n'est envoyé au client.
import { z } from 'zod';

const room = z.string().max(50);
const roomSchema = z.object({ room });
// reprise : le dernier message vu, et le démarrage du serveur qui l'a numéroté
const joinSchema = z.object({ room, lastId: z.number().int().min(0).optional(), epoch: z.string().max(64).optional() });
const messageSchema = z.object({ room, text: z.string().trim().min(1).max(2000), clientId: z.string().min(1).max(64).optional() });

// la note n'est pas rognée : on garde les retours à la ligne tels quels
const noteSchema = z.object({ room, text: z.string().max(4000), version: z.number().int().min(0) });

export const refuse = (code, message) => ({ ok: false, code, message });

function check(schema, data) {
  const result = schema.safeParse(data);
  // on utilise le résultat du schéma, jamais la charge utile d'origine
  if (result.success) return { ok: true, ...result.data };
  const issue = result.error.issues[0];
  if (issue.path[0] === 'text' && issue.code === 'too_small') return refuse('EMPTY_TEXT', 'Le message est vide.');
  if (issue.path[0] === 'text' && issue.code === 'too_big') return refuse('TEXT_TOO_LONG', 'Le texte est trop long.');
  return refuse('INVALID_PAYLOAD', 'Demande invalide.');
}

export const checkRoom = (data) => check(roomSchema, data);
export const checkJoin = (data) => check(joinSchema, data);
export const checkNote = (data) => check(noteSchema, data);
export const checkMessage = (data) => check(messageSchema, data);
