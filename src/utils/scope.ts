import type {
  CareUser,
  HierarchyLevel,
  HierarchyState,
  LeaderAssignment,
  Member,
} from '../types/care';
import { getAgeShortCode, getGroupShortCode, getUnitShortCode } from './ordering';

export interface ScopedView {
  projects: HierarchyState['projects'];
  areas: HierarchyState['areas'];
  ages: HierarchyState['ages'];
  groups: HierarchyState['groups'];
  units: HierarchyState['units'];
  members: Member[];
}

export function memberMatchesAssignment(member: Member, a: LeaderAssignment): boolean {
  switch (a.level) {
    case 'project':
      return member.projectId === a.nodeId;
    case 'area':
      return member.areaId === a.nodeId;
    case 'age':
      return member.ageId === a.nodeId;
    case 'group':
      return member.groupId === a.nodeId;
    case 'unit':
      return member.unitId === a.nodeId;
    default:
      return false;
  }
}

export function unitMatchesAssignment(
  unit: { id: string; projectId: string; areaId: string; ageId: string; groupId: string },
  a: LeaderAssignment
): boolean {
  switch (a.level) {
    case 'project':
      return unit.projectId === a.nodeId;
    case 'area':
      return unit.areaId === a.nodeId;
    case 'age':
      return unit.ageId === a.nodeId;
    case 'group':
      return unit.groupId === a.nodeId;
    case 'unit':
      return unit.id === a.nodeId;
    default:
      return false;
  }
}

/**
 * Filters out soft-deleted hierarchy nodes & members.
 * IMPORTANT: Members are NEVER removed/hidden just because a parent Unit/Group/Area/Project was deleted —
 * only members explicitly moved to Trash (`m.deleted === true`) are excluded from active views.
 */
export function sanitizeHierarchy(state: HierarchyState): HierarchyState {
  const projects = state.projects.filter((p) => !p.deleted);
  const projectIds = new Set(projects.map((p) => p.id));
  const areas = state.areas.filter((a) => !a.deleted && projectIds.has(a.projectId));
  const areaIds = new Set(areas.map((a) => a.id));
  const ages = state.ages.filter(
    (ag) => !ag.deleted && projectIds.has(ag.projectId) && areaIds.has(ag.areaId)
  );
  const ageIds = new Set(ages.map((ag) => ag.id));
  const groups = state.groups.filter(
    (g) => !g.deleted && projectIds.has(g.projectId) && areaIds.has(g.areaId) && ageIds.has(g.ageId)
  );
  const groupIds = new Set(groups.map((g) => g.id));
  const units = state.units.filter(
    (u) =>
      !u.deleted &&
      projectIds.has(u.projectId) &&
      areaIds.has(u.areaId) &&
      ageIds.has(u.ageId) &&
      groupIds.has(u.groupId)
  );
  const members = state.members.filter((m) => !m.deleted);
  return { projects, areas, ages, groups, units, members };
}

/**
 * Filters the entire hierarchy to only what the current user is allowed to see/manage.
 * - Admins see everything (excluding any orphaned records).
 * - Leaders see all nodes & members within any of their appointed assignments.
 * - Pending/inactive users see nothing.
 */
export function getScopedHierarchy(user: CareUser | null, rawState: HierarchyState): ScopedView {
  const state = sanitizeHierarchy(rawState);
  if (!user || user.status === 'inactive') {
    return { projects: [], areas: [], ages: [], groups: [], units: [], members: [] };
  }
  if (user.role === 'admin') {
    return state;
  }
  if (user.role !== 'leader' || !user.assignments?.length) {
    return { projects: [], areas: [], ages: [], groups: [], units: [], members: [] };
  }

  const assignments = user.assignments;

  const units = state.units.filter((u) => assignments.some((a) => unitMatchesAssignment(u, a)));
  const unitIds = new Set(units.map((u) => u.id));
  const groupIds = new Set(units.map((u) => u.groupId));
  const ageIds = new Set(units.map((u) => u.ageId));
  const areaIds = new Set(units.map((u) => u.areaId));
  const projectIds = new Set(units.map((u) => u.projectId));

  // Also include directly assigned nodes even if they don't have units yet
  assignments.forEach((a) => {
    if (a.level === 'project') projectIds.add(a.nodeId);
    if (a.level === 'area') {
      areaIds.add(a.nodeId);
      if (a.projectId) projectIds.add(a.projectId);
    }
    if (a.level === 'age') {
      ageIds.add(a.nodeId);
      if (a.areaId) areaIds.add(a.areaId);
      if (a.projectId) projectIds.add(a.projectId);
    }
    if (a.level === 'group') {
      groupIds.add(a.nodeId);
      if (a.ageId) ageIds.add(a.ageId);
      if (a.areaId) areaIds.add(a.areaId);
      if (a.projectId) projectIds.add(a.projectId);
    }
    if (a.level === 'unit') {
      unitIds.add(a.nodeId);
      if (a.groupId) groupIds.add(a.groupId);
      if (a.ageId) ageIds.add(a.ageId);
      if (a.areaId) areaIds.add(a.areaId);
      if (a.projectId) projectIds.add(a.projectId);
    }
  });

  // Also include child nodes under any higher-level assignment (even empty ones)
  const areas = state.areas.filter(
    (ar) =>
      areaIds.has(ar.id) ||
      assignments.some((a) => a.level === 'project' && a.nodeId === ar.projectId)
  );
  areas.forEach((ar) => areaIds.add(ar.id));

  const ages = state.ages.filter(
    (ag) =>
      ageIds.has(ag.id) ||
      assignments.some(
        (a) =>
          (a.level === 'project' && a.nodeId === ag.projectId) ||
          (a.level === 'area' && a.nodeId === ag.areaId)
      )
  );
  ages.forEach((ag) => ageIds.add(ag.id));

  const groups = state.groups.filter(
    (gr) =>
      groupIds.has(gr.id) ||
      assignments.some(
        (a) =>
          (a.level === 'project' && a.nodeId === gr.projectId) ||
          (a.level === 'area' && a.nodeId === gr.areaId) ||
          (a.level === 'age' && a.nodeId === gr.ageId)
      )
  );
  groups.forEach((gr) => groupIds.add(gr.id));

  const projects = state.projects.filter((p) => projectIds.has(p.id));
  const members = state.members.filter(
    (m) => unitIds.has(m.unitId) || assignments.some((a) => memberMatchesAssignment(m, a))
  );

  return { projects, areas, ages, groups, units, members };
}

/**
 * Determines the primary "child tab" level for a leader so they get instant tabs!
 * Example:
 * - Group Leader -> tabs are Units inside their group (+ "All")
 * - Age Leader -> tabs are Groups (or Units) inside their age (+ "All")
 * - Area Leader -> tabs are Ages (+ "All")
 * - Project Leader -> tabs are Areas (+ "All")
 * - Unit Leader -> tabs are Units if multiple, else "All"
 * - Admin -> tabs are Projects (+ "All")
 */
export function getPrimaryTabLevel(user: CareUser | null): HierarchyLevel {
  if (!user || user.role === 'admin') return 'project';
  const levels = user.assignments.map((a) => a.level);
  if (levels.includes('project')) return 'area';
  if (levels.includes('area')) return 'age';
  if (levels.includes('age')) return 'group';
  if (levels.includes('group')) return 'unit';
  return 'unit';
}

export interface MemberHierarchyFields {
  project: string;
  area: string;
  age: string; // Short code e.g. AM, AF, YM, YF, SM, SF, EL.M, EL.F, PR.M, PR.F
  group: string; // Short immutable identity code e.g. G1..G10
  unit: string; // Short immutable identity code e.g. U1..U3
  ageFull: string;
  groupFull: string;
  unitFull: string;
}

// Cached O(1) lookup Maps per HierarchyState object — eliminates ~9,400-item `.find()` scans per row!
const HIERARCHY_MAPS_CACHE = new WeakMap<
  HierarchyState,
  {
    projects: Map<string, HierarchyState['projects'][number]>;
    areas: Map<string, HierarchyState['areas'][number]>;
    ages: Map<string, HierarchyState['ages'][number]>;
    groups: Map<string, HierarchyState['groups'][number]>;
    units: Map<string, HierarchyState['units'][number]>;
  }
>();

function getHierarchyMaps(state: HierarchyState) {
  let maps = HIERARCHY_MAPS_CACHE.get(state);
  if (!maps) {
    maps = {
      projects: new Map(state.projects.map((p) => [p.id, p])),
      areas: new Map(state.areas.map((a) => [a.id, a])),
      ages: new Map(state.ages.map((a) => [a.id, a])),
      groups: new Map(state.groups.map((g) => [g.id, g])),
      units: new Map(state.units.map((u) => [u.id, u])),
    };
    HIERARCHY_MAPS_CACHE.set(state, maps);
  }
  return maps;
}

export function getMemberHierarchyFields(
  member: Member,
  state: HierarchyState
): MemberHierarchyFields {
  const maps = getHierarchyMaps(state);
  const ageNode = maps.ages.get(member.ageId);
  const groupNode = maps.groups.get(member.groupId);
  const unitNode = maps.units.get(member.unitId);
  return {
    project: maps.projects.get(member.projectId)?.name || '—',
    area: maps.areas.get(member.areaId)?.name || '—',
    age: getAgeShortCode(ageNode),
    group: getGroupShortCode(groupNode),
    unit: getUnitShortCode(unitNode),
    ageFull: ageNode?.name || '—',
    groupFull: groupNode?.name || '—',
    unitFull: unitNode?.name || '—',
  };
}

export function getMemberPathLabel(member: Member, state: HierarchyState): string {
  const f = getMemberHierarchyFields(member, state);
  return [
    f.project,
    f.area,
    f.age,
    f.ageFull !== f.age ? f.ageFull : '',
    f.group,
    f.groupFull !== f.group ? f.groupFull : '',
    f.unit,
    f.unitFull !== f.unit ? f.unitFull : '',
  ]
    .filter((v) => v && v !== '—')
    .join(' ');
}
