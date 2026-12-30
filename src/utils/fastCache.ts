import type {
  AgeNode,
  AreaNode,
  GroupNode,
  Member,
  MemberAcademyRecord,
  MemberMonthRecord,
  ProjectNode,
  UnitNode,
} from '../types/care';

/**
 * Ultra-fast dual-tier client cache for ~0ms instant boot:
 * - Tier 1 (localStorage, synchronous ~1–3ms): small hot slices
 *   (projects, areas, ages, members, monthly records, academies)
 *   so frame 1 renders with REAL data before Firebase Auth/IndexedDB even wakes up!
 * - Tier 2 (native single-key IndexedDB, async ~15–25ms): huge hierarchy arrays
 *   (groups ~2,300+, units ~6,900+) stored as compact positional tuples —
 *   100x faster than Firestore's multi-index persistentLocalCache row deserialization!
 */

const LS_KEYS = {
  projects: 'care_fc_projects_v1',
  areas: 'care_fc_areas_v1',
  ages: 'care_fc_ages_v1',
  members: 'care_fc_members_v1',
  academies: 'care_fc_academies_v1',
  recordsPrefix: 'care_fc_rec_v1_',
  bigHierarchySyncedAt: 'care_fc_big_hier_ts_v1',
};

const IDB_NAME = 'care_fast_cache_v1';
const IDB_STORE = 'kv';
const IDB_KEY_GROUPS = 'groups_v1';
const IDB_KEY_UNITS = 'units_v1';

// How long cached groups/units stay fresh before background refresh (2 minutes)
export const BIG_HIERARCHY_TTL_MS = 2 * 60 * 1000;

let pendingClearPromise: Promise<void> | null = null;

function safeReadLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const pendingLsWrites = new Map<string, { value: unknown; timer: number }>();

function safeWriteLS(key: string, value: unknown): void {
  const existing = pendingLsWrites.get(key);
  if (existing) window.clearTimeout(existing.timer);
  const timer = window.setTimeout(() => {
    pendingLsWrites.delete(key);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Quota exceeded or private mode — silently skip
    }
  }, 800);
  pendingLsWrites.set(key, { value, timer });
}

// --- Tier 1: Synchronous localStorage accessors ---

export const fastCacheSync = {
  getProjects: () => safeReadLS<ProjectNode[]>(LS_KEYS.projects, []),
  setProjects: (v: ProjectNode[]) => safeWriteLS(LS_KEYS.projects, v),

  getAreas: () => safeReadLS<AreaNode[]>(LS_KEYS.areas, []),
  setAreas: (v: AreaNode[]) => safeWriteLS(LS_KEYS.areas, v),

  getAges: () => safeReadLS<AgeNode[]>(LS_KEYS.ages, []),
  setAges: (v: AgeNode[]) => safeWriteLS(LS_KEYS.ages, v),

  getMembers: () => safeReadLS<Member[]>(LS_KEYS.members, []),
  setMembers: (v: Member[]) => safeWriteLS(LS_KEYS.members, v),

  getAcademies: () => safeReadLS<Record<string, MemberAcademyRecord>>(LS_KEYS.academies, {}),
  setAcademies: (v: Record<string, MemberAcademyRecord>) => safeWriteLS(LS_KEYS.academies, v),

  getRecords: (monthKey: string) =>
    safeReadLS<Record<string, MemberMonthRecord>>(`${LS_KEYS.recordsPrefix}${monthKey}`, {}),
  setRecords: (monthKey: string, v: Record<string, MemberMonthRecord>) =>
    safeWriteLS(`${LS_KEYS.recordsPrefix}${monthKey}`, v),

  getBigHierarchySyncedAt: (): number => {
    try {
      return Number(localStorage.getItem(LS_KEYS.bigHierarchySyncedAt) || '0') || 0;
    } catch {
      return 0;
    }
  },
  setBigHierarchySyncedAt: (ts: number) => {
    try {
      localStorage.setItem(LS_KEYS.bigHierarchySyncedAt, String(ts));
    } catch {}
  },

  clearAll: () => {
    pendingLsWrites.forEach((entry) => window.clearTimeout(entry.timer));
    pendingLsWrites.clear();
    try {
      Object.keys(localStorage).forEach((k) => {
        if (
          k.startsWith('care_fc_') ||
          k === 'care_cached_profile' ||
          k === 'care_scope_selection' ||
          k === 'care_mission_bucket' ||
          k.startsWith('care_academy_member_')
        ) {
          localStorage.removeItem(k);
        }
      });
    } catch {}
    pendingClearPromise = clearIdbCache().finally(() => {
      pendingClearPromise = null;
    });
  },
};

// --- Tier 2: Compact Tuple IndexedDB for huge Groups & Units arrays ---

type GroupTuple = [
  string, // id
  string, // name
  string, // code
  number, // orderIndex
  string, // projectId
  string, // areaId
  string, // ageId
  0 | 1, // deleted
  number, // createdAt
];

type UnitTuple = [
  string, // id
  string, // name
  string, // code
  number, // orderIndex
  string, // projectId
  string, // areaId
  string, // ageId
  string, // groupId
  0 | 1, // deleted
  number, // createdAt
];

function packGroups(groups: GroupNode[]): GroupTuple[] {
  return groups.map((g) => [
    g.id,
    g.name,
    g.code || '',
    g.orderIndex || 0,
    g.projectId,
    g.areaId,
    g.ageId,
    g.deleted ? 1 : 0,
    g.createdAt || 0,
  ]);
}

function unpackGroups(tuples: GroupTuple[]): GroupNode[] {
  return tuples.map((t) => ({
    id: t[0],
    name: t[1],
    ...(t[2] ? { code: t[2] } : {}),
    ...(t[3] ? { orderIndex: t[3] } : {}),
    projectId: t[4],
    areaId: t[5],
    ageId: t[6],
    ...(t[7] ? { deleted: true } : {}),
    ...(t[8] ? { createdAt: t[8] } : {}),
  }));
}

function packUnits(units: UnitNode[]): UnitTuple[] {
  return units.map((u) => [
    u.id,
    u.name,
    u.code || '',
    u.orderIndex || 0,
    u.projectId,
    u.areaId,
    u.ageId,
    u.groupId,
    u.deleted ? 1 : 0,
    u.createdAt || 0,
  ]);
}

function unpackUnits(tuples: UnitTuple[]): UnitNode[] {
  return tuples.map((t) => ({
    id: t[0],
    name: t[1],
    ...(t[2] ? { code: t[2] } : {}),
    ...(t[3] ? { orderIndex: t[3] } : {}),
    projectId: t[4],
    areaId: t[5],
    ageId: t[6],
    groupId: t[7],
    ...(t[8] ? { deleted: true } : {}),
    ...(t[9] ? { createdAt: t[9] } : {}),
  }));
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openFastIdb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
  return dbPromise;
}

function idbGet<T>(key: string): Promise<T | null> {
  return openFastIdb()
    .then(
      (db) =>
        new Promise<T | null>((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(key);
            req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        })
    )
    .catch(() => null);
}

function idbSet(key: string, value: unknown): Promise<void> {
  return openFastIdb()
    .then(
      (db) =>
        new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).put(value, key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        })
    )
    .catch(() => {});
}

async function clearIdbCache(): Promise<void> {
  try {
    const db = await openFastIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

export async function loadBigHierarchyFromIdb(): Promise<{
  groups: GroupNode[];
  units: UnitNode[];
} | null> {
  if (pendingClearPromise) await pendingClearPromise;
  const [rawGroups, rawUnits] = await Promise.all([
    idbGet<GroupTuple[]>(IDB_KEY_GROUPS),
    idbGet<UnitTuple[]>(IDB_KEY_UNITS),
  ]);
  if (!rawGroups && !rawUnits) return null;
  return {
    groups: rawGroups ? unpackGroups(rawGroups) : [],
    units: rawUnits ? unpackUnits(rawUnits) : [],
  };
}

export async function saveBigHierarchyToIdb(
  groups: GroupNode[],
  units: UnitNode[]
): Promise<void> {
  if (pendingClearPromise) await pendingClearPromise;
  await Promise.all([
    idbSet(IDB_KEY_GROUPS, packGroups(groups)),
    idbSet(IDB_KEY_UNITS, packUnits(units)),
  ]);
  fastCacheSync.setBigHierarchySyncedAt(Date.now());
}

/**
 * Lightweight custom event so Admin actions (create/rename/delete/restore node)
 * can immediately refresh the cached groups/units hierarchy without keeping
 * a permanent 9,200-doc onSnapshot listener alive on every client!
 */
export const HIERARCHY_REFRESH_EVENT = 'care:refresh-hierarchy';

export function emitHierarchyRefresh(): void {
  try {
    window.dispatchEvent(new CustomEvent(HIERARCHY_REFRESH_EVENT));
  } catch {}
}
