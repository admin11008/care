import { formatLifeNumber } from './lifeNumber';
import type {
  AgeNode,
  AreaNode,
  CareUser,
  GroupNode,
  HierarchyLevel,
  HierarchyState,
  LeaderAssignment,
  Member,
  ProjectNode,
  UnitNode,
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

// Cache sanitized structure arrays by reference so editing a single Member
// NEVER re-filters 6,900+ Units or 2,300+ Groups!
let lastSanitizeKey: {
  projects: ProjectNode[];
  areas: AreaNode[];
  ages: AgeNode[];
  groups: GroupNode[];
  units: UnitNode[];
} | null = null;
let lastSanitizeVal: Omit<HierarchyState, 'members'> | null = null;

function sanitizeStructure(state: HierarchyState): Omit<HierarchyState, 'members'> {
  if (
    lastSanitizeKey &&
    lastSanitizeVal &&
    lastSanitizeKey.projects === state.projects &&
    lastSanitizeKey.areas === state.areas &&
    lastSanitizeKey.ages === state.ages &&
    lastSanitizeKey.groups === state.groups &&
    lastSanitizeKey.units === state.units
  ) {
    return lastSanitizeVal;
  }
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
  lastSanitizeKey = {
    projects: state.projects,
    areas: state.areas,
    ages: state.ages,
    groups: state.groups,
    units: state.units,
  };
  lastSanitizeVal = { projects, areas, ages, groups, units };
  return lastSanitizeVal;
}

/**
 * Filters out soft-deleted hierarchy nodes & members.
 * IMPORTANT: Members are NEVER removed/hidden just because a parent Unit/Group/Area/Project was deleted —
 * only members explicitly moved to Trash (`m.deleted === true`) are excluded from active views.
 */
export function sanitizeHierarchy(state: HierarchyState): HierarchyState {
  const struct = sanitizeStructure(state);
  const members = state.members.filter((m) => !m.deleted);
  return { ...struct, members };
}

/**
 * Filters the entire hierarchy to only what the current user is allowed to see/manage.
 * - Admins see everything (excluding any orphaned records).
 * - Leaders see all nodes & members within any of their appointed assignments.
 * - Pending/inactive users see nothing.
 */
export function getScopedHierarchy(user: CareUser | null, rawState: HierarchyState): ScopedView {
  if (!user || user.status === 'inactive') {
    return { projects: [], areas: [], ages: [], groups: [], units: [], members: [] };
  }
  const state = sanitizeHierarchy(rawState);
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

export interface HierarchyIndex {
  projects: Map<string, ProjectNode>;
  areas: Map<string, AreaNode>;
  ages: Map<string, AgeNode>;
  groups: Map<string, GroupNode>;
  units: Map<string, UnitNode>;
  activeProjects: ProjectNode[];
  areasByProject: Map<string, AreaNode[]>;
  agesByArea: Map<string, AgeNode[]>;
  groupsByAge: Map<string, GroupNode[]>;
  unitsByGroup: Map<string, UnitNode[]>;
}

const HIERARCHY_INDEX_CACHE = new WeakMap<HierarchyState, HierarchyIndex>();

/**
 * O(1) indexed lookup maps AND parent-grouped active child arrays, cached per HierarchyState.
 * Eliminates 500,000+ `.filter()` / `.find()` iterations per render inside MembersView & tables!
 */
export function getHierarchyIndex(state: HierarchyState): HierarchyIndex {
  let idx = HIERARCHY_INDEX_CACHE.get(state);
  if (idx) return idx;

  const projects = new Map<string, ProjectNode>();
  const areas = new Map<string, AreaNode>();
  const ages = new Map<string, AgeNode>();
  const groups = new Map<string, GroupNode>();
  const units = new Map<string, UnitNode>();

  const activeProjects: ProjectNode[] = [];
  const areasByProject = new Map<string, AreaNode[]>();
  const agesByArea = new Map<string, AgeNode[]>();
  const groupsByAge = new Map<string, GroupNode[]>();
  const unitsByGroup = new Map<string, UnitNode[]>();

  for (const p of state.projects) {
    projects.set(p.id, p);
    if (!p.deleted) activeProjects.push(p);
  }
  for (const a of state.areas) {
    areas.set(a.id, a);
    if (!a.deleted) {
      let arr = areasByProject.get(a.projectId);
      if (!arr) { arr = []; areasByProject.set(a.projectId, arr); }
      arr.push(a);
    }
  }
  for (const ag of state.ages) {
    ages.set(ag.id, ag);
    if (!ag.deleted) {
      let arr = agesByArea.get(ag.areaId);
      if (!arr) { arr = []; agesByArea.set(ag.areaId, arr); }
      arr.push(ag);
    }
  }
  for (const g of state.groups) {
    groups.set(g.id, g);
    if (!g.deleted) {
      let arr = groupsByAge.get(g.ageId);
      if (!arr) { arr = []; groupsByAge.set(g.ageId, arr); }
      arr.push(g);
    }
  }
  for (const u of state.units) {
    units.set(u.id, u);
    if (!u.deleted) {
      let arr = unitsByGroup.get(u.groupId);
      if (!arr) { arr = []; unitsByGroup.set(u.groupId, arr); }
      arr.push(u);
    }
  }

  idx = {
    projects,
    areas,
    ages,
    groups,
    units,
    activeProjects,
    areasByProject,
    agesByArea,
    groupsByAge,
    unitsByGroup,
  };
  HIERARCHY_INDEX_CACHE.set(state, idx);
  return idx;
}

export function getMemberHierarchyFields(
  member: Member,
  state: HierarchyState
): MemberHierarchyFields {
  const maps = getHierarchyIndex(state);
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

function normalizeLifeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Shared member search matcher connected to BOTH Name AND Life Number (alphanumeric),
 * plus phone number and hierarchy path.
 */
export function memberMatchesSearch(
  member: Member,
  rawQuery: string,
  state?: HierarchyState,
  viewer?: CareUser | null
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (member.name.toLowerCase().includes(q)) return true;

  // Never allow guessing masked Life Number digits via search!
  const life = viewer
    ? formatLifeNumber(member.lifeNumber, viewer, member.id).trim()
    : '';
  if (life && !life.includes('******')) {
    if (life.toLowerCase().includes(q)) return true;
    const qNorm = normalizeLifeKey(q);
    if (qNorm && normalizeLifeKey(life).includes(qNorm)) return true;
  } else if (life && !q.replace(/[^0-9]/g, '').length) {
    // Allow prefix search (e.g. "V02") when masked, never numeric guessing
    if (life.toLowerCase().includes(q)) return true;
  }

  if ((member.phone || '').toLowerCase().includes(q)) return true;
  if (state && getMemberPathLabel(member, state).toLowerCase().includes(q)) return true;
  return false;
}
