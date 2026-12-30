// Seau à jetons : chaque demande en consomme un, ils reviennent avec le temps.
export function createLimiter({ capacity, perSecond }) {
  const buckets = new Map();

  function bucket(key) {
    const now = Date.now();
    const current = buckets.get(key) ?? { tokens: capacity, at: now };
    current.tokens = Math.min(capacity, current.tokens + ((now - current.at) / 1000) * perSecond);
    current.at = now;
    buckets.set(key, current);
    return current;
  }

  // Un seau redevenu plein est oublié : la mémoire ne grossit pas sans fin.
  setInterval(() => {
    for (const key of buckets.keys()) if (bucket(key).tokens >= capacity) buckets.delete(key);
  }, 60_000).unref();

  return {
    take(key) {
      const current = bucket(key);
      if (current.tokens < 1) return false;
      current.tokens -= 1;
      return true;
    },
    giveBack(key) {
      bucket(key).tokens += 1;
    },
  };
}
