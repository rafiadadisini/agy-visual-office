interface TtlCacheEntry<T> {
  expiresAt: number;
  value: T;
}

interface InFlightEntry<T> {
  generation: number;
  promise: Promise<T>;
}

export interface TtlCache<T> {
  (key: string): Promise<T>;
  invalidate: (key?: string) => void;
}

const DEFAULT_MAX_TTL_CACHE_ENTRIES = 128;

/**
 * Menyediakan fungsi pemuat data dengan cache memori berbasis TTL, batas maksimum entri LRU, penggabungan permintaan paralel, dan pelindung versi generasi terhadap invalidasi.
 */
export function createTtlCache<T>(
  loader: (key: string) => Promise<T>,
  getTtlMs: () => number,
  maxEntries: number = DEFAULT_MAX_TTL_CACHE_ENTRIES,
): TtlCache<T> {
  const cache = new Map<string, TtlCacheEntry<T>>();
  const inFlight = new Map<string, InFlightEntry<T>>();
  const keyGenerations = new Map<string, number>();
  const safeMaxEntries = Math.max(1, Math.floor(maxEntries));
  const maxTrackedGenerations = safeMaxEntries * 4;
  let globalGeneration = 0;

  /**
   * Mengambil nomor generasi aktif untuk kunci tertentu guna mendeteksi invalidasi saat permintaan masih berlangsung.
   */
  const getKeyGeneration = (key: string): number =>
    Math.max(globalGeneration, keyGenerations.get(key) ?? 0);

  const getOrLoad = async (key: string): Promise<T> => {
    const nowMs = Date.now();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > nowMs) {
      cache.delete(key);
      cache.set(key, cached);
      return cached.value;
    }
    if (cached) {
      cache.delete(key);
    }

    const requestGeneration = getKeyGeneration(key);
    const pendingFlight = inFlight.get(key);
    if (pendingFlight && pendingFlight.generation === requestGeneration) {
      return pendingFlight.promise;
    }

    const pending = loader(key)
      .then((value) => {
        if (getKeyGeneration(key) !== requestGeneration) {
          return value;
        }
        if (cache.has(key)) {
          cache.delete(key);
        }
        while (cache.size >= safeMaxEntries) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey === undefined) break;
          cache.delete(oldestKey);
        }
        cache.set(key, {
          expiresAt: Date.now() + Math.max(0, getTtlMs()),
          value,
        });
        return value;
      })
      .finally(() => {
        if (inFlight.get(key)?.promise === pending) {
          inFlight.delete(key);
        }
      });

    inFlight.set(key, { generation: requestGeneration, promise: pending });
    return pending;
  };

  const cacheFn = getOrLoad as TtlCache<T>;
  cacheFn.invalidate = (key?: string): void => {
    if (key !== undefined) {
      const nextGen = getKeyGeneration(key) + 1;
      cache.delete(key);
      inFlight.delete(key);
      keyGenerations.set(key, nextGen);
      if (keyGenerations.size > maxTrackedGenerations) {
        globalGeneration = Math.max(globalGeneration, nextGen) + 1;
        keyGenerations.clear();
      }
      return;
    }
    globalGeneration += 1;
    keyGenerations.clear();
    cache.clear();
    inFlight.clear();
  };

  return cacheFn;
}
