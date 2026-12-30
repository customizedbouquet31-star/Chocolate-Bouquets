/**
 * Shared L1 (in-memory) + L2 (localStorage) SWR cache with cross-tab synchronization.
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

export const DEFAULT_TTL_MS = 2 * 60 * 1000; // 2 minutes fresh window
export const MAX_STALE_MS = 10 * 60 * 1000; // 10 minutes max SWR window (never 24 hours)

const CATALOG_CACHE_KEYS = ['all_products', 'all_categories', 'mapped_categories', 'home_reels'];
const SYNC_CHANNEL_NAME = 'tcb_catalog_sync';
const SYNC_STORAGE_KEY = 'tcb_catalog_version';

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }
}

export function getCached<T>(key: string, maxAgeMs = MAX_STALE_MS): T | null {
  const now = Date.now();

  const mem = memoryCache.get(key);
  if (mem && now - mem.timestamp < maxAgeMs) {
    return mem.data as T;
  }

  const storage = getStorage();
  if (storage) {
    try {
      const raw = storage.getItem(`tcb_cache_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEntry<T>;
        if (now - parsed.timestamp < maxAgeMs) {
          memoryCache.set(key, parsed as CacheEntry<unknown>);
          return parsed.data;
        }
      }
    } catch {
      // Storage restricted or corrupted
    }
  }

  return null;
}

export function isCacheFresh(key: string, freshTtlMs = DEFAULT_TTL_MS): boolean {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem) {
    return now - mem.timestamp < freshTtlMs;
  }
  const storage = getStorage();
  if (storage) {
    try {
      const raw = storage.getItem(`tcb_cache_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEntry<unknown>;
        return now - parsed.timestamp < freshTtlMs;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function setCached<T>(key: string, data: T): void {
  const item: CacheEntry<T> = { data, timestamp: Date.now() };
  memoryCache.set(key, item as CacheEntry<unknown>);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(`tcb_cache_${key}`, JSON.stringify(item));
    } catch {
      // Storage quota exceeded or restricted
    }
  }
}

export function dedupeFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fetcher().finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, promise);
  return promise;
}

export function clearCache(key?: string): void {
  if (key) {
    memoryCache.delete(key);
    inFlightRequests.delete(key);
    const storage = getStorage();
    if (storage) {
      try {
        storage.removeItem(`tcb_cache_${key}`);
      } catch {
        // Ignore
      }
    }
  } else {
    memoryCache.clear();
    inFlightRequests.clear();
    const storage = getStorage();
    if (storage) {
      try {
        Object.keys(storage)
          .filter((k) => k.startsWith('tcb_cache_'))
          .forEach((k) => storage.removeItem(k));
      } catch {
        // Ignore
      }
    }
  }
}

export function broadcastCatalogInvalidation(): void {
  if (typeof window === 'undefined') return;

  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.postMessage({ type: 'CATALOG_INVALIDATED', timestamp: Date.now() });
      channel.close();
    }
  } catch {
    // BroadcastChannel unavailable
  }

  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, String(Date.now()));
  } catch {
    // localStorage unavailable
  }
}

export function invalidateCatalogCache(broadcast = true): void {
  for (const key of CATALOG_CACHE_KEYS) {
    clearCache(key);
  }
  if (broadcast) {
    broadcastCatalogInvalidation();
  }
}

export function subscribeCrossTabInvalidation(onInvalidate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data?.type === 'CATALOG_INVALIDATED') {
          invalidateCatalogCache(false);
          onInvalidate();
        }
      };
    }
  } catch {
    // BroadcastChannel unavailable
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === SYNC_STORAGE_KEY) {
      invalidateCatalogCache(false);
      onInvalidate();
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    if (channel) {
      channel.close();
    }
    window.removeEventListener('storage', handleStorage);
  };
}
