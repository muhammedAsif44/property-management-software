/**
 * Short-lived cache of the signed-in user, so each API request does not re-read the user from a
 * distant database (about 60 ms per query). Entries live 10 seconds at most.
 *
 * Anything that changes who may sign in, or what they see (block, suspend, role, name, email,
 * approval), must call `forgetAuthUser` so the change applies on the very next request.
 */
const TTL_MS = 10_000;
const MAX_ENTRIES = 5_000;
const cache = new Map<string, { at: number; user: unknown }>();

export function getCachedAuthUser<T>(userId: string): T | undefined {
  const hit = cache.get(userId);
  if (!hit) return undefined;
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(userId);
    return undefined;
  }
  return hit.user as T;
}

export function setCachedAuthUser(userId: string, user: unknown) {
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(userId, { at: Date.now(), user });
}

/** Forget one user, or everyone (when a whole organization changes). */
export function forgetAuthUser(userId?: string) {
  if (userId) cache.delete(userId);
  else cache.clear();
}
