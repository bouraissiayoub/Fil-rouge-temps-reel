// Le seul endroit qui décide qui entre dans quel salon.
import { users } from './users.js';

const RULES = {
  general: () => true,
  tech: () => true,
  random: () => true,
  staff: (roles) => roles.includes('staff'),
};

export const ROOMS = Object.keys(RULES);

// Sans règle écrite pour un salon, l'accès est refusé.
// Les rôles sont relus ici à chaque demande, ils ne viennent jamais du client.
export function canAccess(username, room) {
  return Object.hasOwn(RULES, room) && RULES[room](users.get(username)?.roles ?? []);
}

export const roomsFor = (username) => ROOMS.filter((room) => canAccess(username, room));
