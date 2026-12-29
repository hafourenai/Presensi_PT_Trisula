// Bounded, process-local limiter for a single app instance. Use only adapter-verified IPs.
const attempts = new Map();
const WINDOW_MS = 60_000;
const MAX_KEYS = 1000;

export function allowAuthAttempt(action, address, now = Date.now()) {
  const key = `${action}:${address}`;
  for (const [storedKey, entry] of attempts) {
    if (now >= entry.expiresAt) attempts.delete(storedKey);
  }
  let entry = attempts.get(key);
  if (!entry) {
    if (attempts.size >= MAX_KEYS) return false;
    entry = { count: 0, expiresAt: now + WINDOW_MS };
    attempts.set(key, entry);
  }
  const limit = action === 'forgot' ? 5 : 30;
  entry.count++;
  return entry.count <= limit;
}
