import type { MechCatalogSummary, MechRecord } from '../types/mech';

let catalogIndexCache: MechCatalogSummary[] | null = null;
let catalogIndexPromise: Promise<MechCatalogSummary[]> | null = null;

const mechByIdCache = new Map<string, MechRecord>();
const chunkPromises = new Map<string, Promise<Record<string, MechRecord> | null>>();

let allMechsCache: Record<string, MechRecord> | null = null;
let allMechsPromise: Promise<Record<string, MechRecord>> | null = null;

function getChunkKey(id: string): string {
  const first = id.trim().toLowerCase().charAt(0);
  return /^[a-z]$/.test(first) ? first : 'other';
}

/**
 * Loads the lightweight BattleMech catalog index (`./data/catalog-index.json`),
 * caching the parsed array in memory across subsequent calls.
 */
export async function loadCatalogIndex(): Promise<MechCatalogSummary[]> {
  if (catalogIndexCache) {
    return catalogIndexCache;
  }
  if (catalogIndexPromise) {
    return catalogIndexPromise;
  }

  catalogIndexPromise = (async () => {
    try {
      const response = await fetch('./data/catalog-index.json');
      if (!response.ok) {
        throw new Error(`Failed to fetch catalog-index.json (HTTP ${response.status})`);
      }
      const data = (await response.json()) as MechCatalogSummary[];
      catalogIndexCache = Array.isArray(data) ? data : [];
      return catalogIndexCache;
    } catch (err) {
      catalogIndexPromise = null;
      throw err;
    }
  })();

  return catalogIndexPromise;
}

async function loadChunk(chunkKey: string): Promise<Record<string, MechRecord> | null> {
  const existing = chunkPromises.get(chunkKey);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    try {
      const response = await fetch(`./data/chunks/${chunkKey}.json`);
      if (!response.ok) {
        return null;
      }
      const chunkMap = (await response.json()) as Record<string, MechRecord>;
      if (chunkMap && typeof chunkMap === 'object') {
        for (const [k, v] of Object.entries(chunkMap)) {
          mechByIdCache.set(k, v);
        }
        return chunkMap;
      }
      return null;
    } catch {
      return null;
    }
  })();

  chunkPromises.set(chunkKey, promise);
  return promise;
}

/**
 * Loads a single full `MechRecord` by id.
 * Fast-loads only the matching alphabetical chunk (`./data/chunks/<letter>.json`)
 * on mobile/tablet devices, falling back to `./data/mechs-full.json` if needed.
 */
export async function loadFullMech(id: string): Promise<MechRecord | null> {
  if (!id) return null;
  const normalizedId = id.trim();

  const cached = mechByIdCache.get(normalizedId) ?? mechByIdCache.get(normalizedId.toLowerCase());
  if (cached) {
    return cached;
  }

  if (allMechsCache) {
    return allMechsCache[normalizedId] ?? allMechsCache[normalizedId.toLowerCase()] ?? null;
  }

  const chunkKey = getChunkKey(normalizedId);
  const chunkMap = await loadChunk(chunkKey);
  if (chunkMap) {
    const found = chunkMap[normalizedId] ?? chunkMap[normalizedId.toLowerCase()];
    if (found) {
      return found;
    }
  }

  // Fallback to full map if chunk wasn't present or id lived elsewhere
  try {
    const full = await loadAllFullMechs();
    return full[normalizedId] ?? full[normalizedId.toLowerCase()] ?? null;
  } catch {
    return null;
  }
}

/**
 * Loads the complete map of all full `MechRecord` entries (`./data/mechs-full.json`),
 * caching them in memory.
 */
export async function loadAllFullMechs(): Promise<Record<string, MechRecord>> {
  if (allMechsCache) {
    return allMechsCache;
  }
  if (allMechsPromise) {
    return allMechsPromise;
  }

  allMechsPromise = (async () => {
    try {
      const response = await fetch('./data/mechs-full.json');
      if (!response.ok) {
        throw new Error(`Failed to fetch mechs-full.json (HTTP ${response.status})`);
      }
      const data = (await response.json()) as Record<string, MechRecord>;
      allMechsCache = data && typeof data === 'object' ? data : {};
      for (const [k, v] of Object.entries(allMechsCache)) {
        mechByIdCache.set(k, v);
      }
      return allMechsCache;
    } catch (err) {
      allMechsPromise = null;
      throw err;
    }
  })();

  return allMechsPromise;
}
