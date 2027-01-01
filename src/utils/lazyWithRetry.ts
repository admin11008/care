import { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'care_chunk_reload_ts';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
      ? err
      : '';
  return /dynamically imported module|ChunkLoadError|Importing a module script failed|Failed to fetch|error loading dynamically imported module/i.test(
    msg
  );
}

export function reloadOnceForNewDeploy(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (now - last < RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps React.lazy() so if a new deploy replaces hashed chunks while the user's tab is open,
 * it retries once briefly and then silently reloads once to pick up the fresh build automatically.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) throw firstErr;
      await new Promise((r) => setTimeout(r, 250));
      try {
        return await factory();
      } catch (secondErr) {
        if (isChunkLoadError(secondErr)) {
          reloadOnceForNewDeploy();
        }
        throw secondErr;
      }
    }
  });
}
