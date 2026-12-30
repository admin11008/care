import type { AgeNode, GroupNode, HierarchyState, Member, UnitNode } from '../types/care';

/**
 * Fixed canonical Age / Category definitions.
 * Order matches the exact church/care format:
 * AM -> AF -> YM -> YF -> SM -> SF -> EL.M -> EL.F -> PR.M -> PR.F
 */
export interface CanonicalAgeDef {
  name: string;
  code: string;
  orderIndex: number;
}

export const CANONICAL_AGES: CanonicalAgeDef[] = [
  { name: 'Adult Male', code: 'AM', orderIndex: 1 },
  { name: 'Adult Female', code: 'AF', orderIndex: 2 },
  { name: 'Youth Male', code: 'YM', orderIndex: 3 },
  { name: 'Youth Female', code: 'YF', orderIndex: 4 },
  { name: 'Student Male', code: 'SM', orderIndex: 5 },
  { name: 'Student Female', code: 'SF', orderIndex: 6 },
  { name: 'Elementary Male', code: 'EL.M', orderIndex: 7 },
  { name: 'Elementary Female', code: 'EL.F', orderIndex: 8 },
  { name: 'Pre-School Male', code: 'PR.M', orderIndex: 9 },
  { name: 'Pre-School Female', code: 'PR.F', orderIndex: 10 },
];

const AGE_BY_NORMALIZED_NAME = new Map<string, CanonicalAgeDef>();
CANONICAL_AGES.forEach((def) => {
  AGE_BY_NORMALIZED_NAME.set(def.name.toLowerCase(), def);
});

// Extra friendly aliases for older/shortened names
const AGE_ALIASES: Record<string, CanonicalAgeDef> = {
  'pre school male': CANONICAL_AGES[8],
  'preschool male': CANONICAL_AGES[8],
  'pre-school male': CANONICAL_AGES[8],
  'pre school female': CANONICAL_AGES[9],
  'preschool female': CANONICAL_AGES[9],
  'pre-school female': CANONICAL_AGES[9],
  'pre-female': CANONICAL_AGES[9],
  'pre female': CANONICAL_AGES[9],
  am: CANONICAL_AGES[0],
  af: CANONICAL_AGES[1],
  ym: CANONICAL_AGES[2],
  yf: CANONICAL_AGES[3],
  sm: CANONICAL_AGES[4],
  sf: CANONICAL_AGES[5],
  'el.m': CANONICAL_AGES[6],
  'el.f': CANONICAL_AGES[7],
  'pr.m': CANONICAL_AGES[8],
  'pr.f': CANONICAL_AGES[9],
};

function lookupCanonicalAge(name: string): CanonicalAgeDef | undefined {
  const norm = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return AGE_BY_NORMALIZED_NAME.get(norm) || AGE_ALIASES[norm];
}

function extractTrailingNumber(name: string): number | null {
  const m = name.trim().match(/(\d+)\s*$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Returns the immutable short identity code for an Age node.
 * Preserves stored `node.code` even if `node.name` is renamed.
 */
export function getAgeShortCode(age?: Pick<AgeNode, 'name' | 'code'> | null): string {
  if (!age) return '—';
  if (age.code && age.code.trim()) return age.code.trim();
  const matched = lookupCanonicalAge(age.name);
  if (matched) return matched.code;
  return age.name || '—';
}

export function getAgeOrderIndex(age?: Pick<AgeNode, 'name' | 'code' | 'orderIndex'> | null): number {
  if (!age) return 9999;
  if (typeof age.orderIndex === 'number' && age.orderIndex > 0) return age.orderIndex;
  if (age.code && age.code.trim()) {
    const byCode = lookupCanonicalAge(age.code);
    if (byCode) return byCode.orderIndex;
  }
  const matched = lookupCanonicalAge(age.name);
  if (matched) return matched.orderIndex;
  return 900;
}

/**
 * Returns the immutable short identity code for a Group node (e.g., `G1`, `G2`, ... `G10`).
 * Even when `Group 1` is renamed to `"Paul"`, if `code` is `'G1'`, this ALWAYS returns `'G1'`.
 */
export function getGroupShortCode(group?: Pick<GroupNode, 'name' | 'code' | 'orderIndex'> | null): string {
  if (!group) return '—';
  if (group.code && group.code.trim()) return group.code.trim();
  if (typeof group.orderIndex === 'number' && group.orderIndex > 0) return `G${group.orderIndex}`;
  const num = extractTrailingNumber(group.name);
  if (num !== null) return `G${num}`;
  return group.name || '—';
}

export function getGroupOrderIndex(group?: Pick<GroupNode, 'name' | 'code' | 'orderIndex'> | null): number {
  if (!group) return 9999;
  if (typeof group.orderIndex === 'number' && group.orderIndex > 0) return group.orderIndex;
  if (group.code && group.code.trim()) {
    const codeNum = extractTrailingNumber(group.code);
    if (codeNum !== null) return codeNum;
  }
  const num = extractTrailingNumber(group.name);
  if (num !== null) return num;
  return 900;
}

/**
 * Returns the immutable short identity code for a Unit node (e.g., `U1`, `U2`, `U3`).
 * Even when `Unit 1` is renamed to `"Raju"`, if `code` is `'U1'`, this ALWAYS returns `'U1'`.
 */
export function getUnitShortCode(unit?: Pick<UnitNode, 'name' | 'code' | 'orderIndex'> | null): string {
  if (!unit) return '—';
  if (unit.code && unit.code.trim()) return unit.code.trim();
  if (typeof unit.orderIndex === 'number' && unit.orderIndex > 0) return `U${unit.orderIndex}`;
  const num = extractTrailingNumber(unit.name);
  if (num !== null) return `U${num}`;
  return unit.name || '—';
}

export function getUnitOrderIndex(unit?: Pick<UnitNode, 'name' | 'code' | 'orderIndex'> | null): number {
  if (!unit) return 9999;
  if (typeof unit.orderIndex === 'number' && unit.orderIndex > 0) return unit.orderIndex;
  if (unit.code && unit.code.trim()) {
    const codeNum = extractTrailingNumber(unit.code);
    if (codeNum !== null) return codeNum;
  }
  const num = extractTrailingNumber(unit.name);
  if (num !== null) return num;
  return 900;
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const CANONICAL_ZION_ORDER: string[] = [
  'Nellore',
  'Gudur',
  'Buchi',
  'Vakadu',
  'Ongole',
  'Tirupathi',
  'Madanapalle',
  'Kandukur',
  'Podili',
  'Chinarikatla',
  'Sullutupeta',
];

const ZION_ORDER_MAP = new Map<string, number>();
CANONICAL_ZION_ORDER.forEach((name, idx) => {
  ZION_ORDER_MAP.set(name.toLowerCase(), idx + 1);
});

// Friendly spelling aliases matching live Firestore Zion names
const ZION_ALIASES: Record<string, number> = {
  nellore: 1,
  gudur: 2,
  guduru: 2,
  buchi: 3,
  vakadu: 4,
  ongole: 5,
  tirupathi: 6,
  tirupati: 6,
  madanapalle: 7,
  madanapalli: 7,
  kandukur: 8,
  kandukuru: 8,
  podili: 9,
  chinarikatla: 10,
  sullutupeta: 11,
  sullurupeta: 11,
  sullurpeta: 11,
};

export function getAreaOrderIndex(area?: { name: string } | null): number {
  if (!area || !area.name) return 9999;
  const norm = area.name.trim().toLowerCase().replace(/\s+/g, ' ');
  return ZION_ORDER_MAP.get(norm) ?? ZION_ALIASES[norm] ?? 900;
}

export function compareAreas(a: { name: string }, b: { name: string }): number {
  const oa = getAreaOrderIndex(a);
  const ob = getAreaOrderIndex(b);
  if (oa !== ob) return oa - ob;
  return NATURAL_COLLATOR.compare(a.name, b.name);
}

export function compareAges(a: AgeNode, b: AgeNode): number {
  const oa = getAgeOrderIndex(a);
  const ob = getAgeOrderIndex(b);
  if (oa !== ob) return oa - ob;
  return NATURAL_COLLATOR.compare(a.name, b.name);
}

export function compareGroups(a: GroupNode, b: GroupNode): number {
  const oa = getGroupOrderIndex(a);
  const ob = getGroupOrderIndex(b);
  if (oa !== ob) return oa - ob;
  return NATURAL_COLLATOR.compare(a.name, b.name);
}

export function compareUnits(a: UnitNode, b: UnitNode): number {
  const oa = getUnitOrderIndex(a);
  const ob = getUnitOrderIndex(b);
  if (oa !== ob) return oa - ob;
  return NATURAL_COLLATOR.compare(a.name, b.name);
}

/**
 * Returns a strict comparator for Members matching the exact requested table order:
 * Main Zion -> Zion -> Age (AM..PR.F) -> Group (G1..G10) -> Unit (U1..U3) -> Order (1..last) -> Name
 */
export function createMemberCanonicalComparator(state: HierarchyState) {
  const projectMap = new Map(state.projects.map((p) => [p.id, p]));
  const areaMap = new Map(state.areas.map((a) => [a.id, a]));
  const ageMap = new Map(state.ages.map((a) => [a.id, a]));
  const groupMap = new Map(state.groups.map((g) => [g.id, g]));
  const unitMap = new Map(state.units.map((u) => [u.id, u]));

  return (a: Member, b: Member): number => {
    // 1. Main Zion (Project)
    const pA = projectMap.get(a.projectId)?.name || 'zzz';
    const pB = projectMap.get(b.projectId)?.name || 'zzz';
    const pCmp = NATURAL_COLLATOR.compare(pA, pB);
    if (pCmp !== 0) return pCmp;

    // 2. Zion (Area) — exact default order: Nellore -> Gudur -> Buchi -> Vakadu -> Ongole -> Tirupathi -> Madanapalle -> Kandukur -> Podili -> Chinarikatla -> Sullutupeta
    const arA = areaMap.get(a.areaId);
    const arB = areaMap.get(b.areaId);
    const arOrderA = getAreaOrderIndex(arA);
    const arOrderB = getAreaOrderIndex(arB);
    if (arOrderA !== arOrderB) return arOrderA - arOrderB;
    const arCmp = NATURAL_COLLATOR.compare(arA?.name || 'zzz', arB?.name || 'zzz');
    if (arCmp !== 0) return arCmp;

    // 3. Age (AM -> AF -> YM -> YF -> SM -> SF -> EL.M -> EL.F -> PR.M -> PR.F)
    const agA = ageMap.get(a.ageId);
    const agB = ageMap.get(b.ageId);
    const agOrderA = getAgeOrderIndex(agA);
    const agOrderB = getAgeOrderIndex(agB);
    if (agOrderA !== agOrderB) return agOrderA - agOrderB;
    const agCmp = NATURAL_COLLATOR.compare(agA?.name || 'zzz', agB?.name || 'zzz');
    if (agCmp !== 0) return agCmp;

    // 4. Group (G1 -> G2 -> ... -> G10)
    const gA = groupMap.get(a.groupId);
    const gB = groupMap.get(b.groupId);
    const gOrderA = getGroupOrderIndex(gA);
    const gOrderB = getGroupOrderIndex(gB);
    if (gOrderA !== gOrderB) return gOrderA - gOrderB;
    const gCmp = NATURAL_COLLATOR.compare(gA?.name || 'zzz', gB?.name || 'zzz');
    if (gCmp !== 0) return gCmp;

    // 5. Unit (U1 -> U2 -> U3)
    const uA = unitMap.get(a.unitId);
    const uB = unitMap.get(b.unitId);
    const uOrderA = getUnitOrderIndex(uA);
    const uOrderB = getUnitOrderIndex(uB);
    if (uOrderA !== uOrderB) return uOrderA - uOrderB;
    const uCmp = NATURAL_COLLATOR.compare(uA?.name || 'zzz', uB?.name || 'zzz');
    if (uCmp !== 0) return uCmp;

    // 6. Member Order Number (1, 2, 3, ...; unnumbered members go after numbered ones)
    const hasOrdA = typeof a.order === 'number' && a.order > 0;
    const hasOrdB = typeof b.order === 'number' && b.order > 0;
    if (hasOrdA && hasOrdB && a.order !== b.order) return (a.order as number) - (b.order as number);
    if (hasOrdA && !hasOrdB) return -1;
    if (!hasOrdA && hasOrdB) return 1;

    // 7. Tie-break by createdAt then Name
    const cCmp = (a.createdAt ?? 0) - (b.createdAt ?? 0);
    if (cCmp !== 0) return cCmp;
    return NATURAL_COLLATOR.compare(a.name, b.name);
  };
}

/**
 * Computes the next sequential order number (`max + 1`, starting at `1`)
 * among active members in a given Unit.
 */
export function getNextMemberOrder(members: Member[], unitId: string): number {
  let maxOrder = 0;
  for (const m of members) {
    if (m.deleted) continue;
    if (m.unitId !== unitId) continue;
    if (typeof m.order === 'number' && m.order > maxOrder) {
      maxOrder = m.order;
    }
  }
  return maxOrder + 1;
}

/**
 * Formats a display label combining renamed name + short identity code if renamed.
 * e.g., if `Group 1` (code `G1`) is renamed to `Paul`, returns `"Paul (G1)"`.
 * If still `"Group 1"`, returns `"Group 1"`.
 */
export function formatNodeWithIdentity(
  node: { name: string; code?: string; orderIndex?: number },
  kind: 'age' | 'group' | 'unit'
): string {
  const code =
    kind === 'age'
      ? getAgeShortCode(node)
      : kind === 'group'
      ? getGroupShortCode(node)
      : getUnitShortCode(node);
  if (!code || code === '—' || code === node.name) return node.name;
  if (kind === 'group' && node.name.toLowerCase() === `group ${code.replace(/^G/i, '')}`) {
    return node.name;
  }
  if (kind === 'unit' && node.name.toLowerCase() === `unit ${code.replace(/^U/i, '')}`) {
    return node.name;
  }
  if (kind === 'age') return node.name;
  return `${node.name} (${code})`;
}

/**
 * Strips leading `G` or `U` from immutable short codes (`G1` -> `1`, `U2` -> `2`)
 * for compact table columns where the column header already says "Group" / "Unit".
 */
export function stripPrefixNum(code: string): string {
  const m = code.match(/^[GU](\d+)$/i);
  return m ? m[1] : code;
}

/**
 * Returns the fixed numeric identity (`"1"`, `"2"`, ...) plus an optional custom name
 * when a Group or Unit has been renamed from its default `"Group N"` / `"Unit N"`.
 * Example:
 *  - Default `{ name: "Group 2", code: "G2" }` -> `{ num: "2", customName: "", compactLabel: "2" }`
 *  - Renamed `{ name: "Paul", code: "G2" }`    -> `{ num: "2", customName: "Paul", compactLabel: "2 · Paul" }`
 */
export function getNumberAndCustomName(
  node: { name: string; code?: string; orderIndex?: number },
  kind: 'group' | 'unit'
): { num: string; customName: string; compactLabel: string } {
  const raw = kind === 'group' ? getGroupShortCode(node) : getUnitShortCode(node);
  const num = stripPrefixNum(raw);
  const trimmed = (node.name || '').trim();
  const defaultName = kind === 'group' ? `group ${num}` : `unit ${num}`;
  const isDefault =
    !trimmed ||
    trimmed.toLowerCase() === defaultName ||
    trimmed.toLowerCase() === num.toLowerCase() ||
    trimmed.toLowerCase() === raw.toLowerCase();
  const customName = isDefault ? '' : trimmed;
  return {
    num,
    customName,
    compactLabel: customName ? `${num} · ${customName}` : num,
  };
}

/**
 * Computes strictly independent display order numbers per Unit:
 * - If a member has an explicit saved `member.order > 0`, their number is ALWAYS `member.order`
 *   (duplicates like two members both having `#1` are preserved and never auto-shifted).
 * - Unnumbered legacy members receive a stable fallback number strictly from their
 *   original creation order (`createdAt` -> `name`) in the Unit — completely independent
 *   of any other member's edited `order` number!
 */
export function computeHistoricalOrderMap(members: Member[]): {
  displayOrderById: Record<string, number>;
  missingOrderUpdates: { id: string; order: number }[];
} {
  const byUnit = new Map<string, Member[]>();
  members.forEach((m) => {
    if (m.deleted) return;
    const arr = byUnit.get(m.unitId) || [];
    arr.push(m);
    byUnit.set(m.unitId, arr);
  });

  const displayMap: Record<string, number> = {};
  const missing: { id: string; order: number }[] = [];

  byUnit.forEach((list) => {
    // Sort purely by immutable creation history so editing ANY member's order
    // NEVER changes or shifts another member's displayed number.
    const byCreation = [...list].sort((a, b) => {
      const cDiff = (a.createdAt ?? 0) - (b.createdAt ?? 0);
      if (cDiff !== 0) return cDiff;
      return NATURAL_COLLATOR.compare(a.name, b.name);
    });

    byCreation.forEach((m, idx) => {
      const fallbackOrd = idx + 1;
      if (typeof m.order === 'number' && m.order > 0) {
        displayMap[m.id] = m.order;
      } else {
        displayMap[m.id] = fallbackOrd;
        missing.push({ id: m.id, order: fallbackOrd });
      }
    });
  });

  return { displayOrderById: displayMap, missingOrderUpdates: missing };
}
