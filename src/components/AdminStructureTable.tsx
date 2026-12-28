import React, { useMemo, useState } from 'react';
import type { HierarchyLevel, HierarchyState } from '../types/care';
import {
  CANONICAL_AGES,
  getAgeOrderIndex,
  getAgeShortCode,
  getGroupOrderIndex,
  getNumberAndCustomName,
  getUnitOrderIndex,
  stripPrefixNum,
} from '../utils/ordering';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Edit3,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

type StructColKey = 'project' | 'area' | 'age' | 'group' | 'unit' | 'members' | 'action';
type SortableKey = Exclude<StructColKey, 'action'>;

interface ColMeta {
  key: StructColKey;
  label: string;
  align: 'left' | 'center';
  headerBg: string;
  defaultW: number;
}

const ALL_COLS: ColMeta[] = [
  { key: 'project', label: 'Main Zion', align: 'left', headerBg: 'bg-pink-950', defaultW: 150 },
  { key: 'area', label: 'Zion', align: 'left', headerBg: 'bg-violet-950', defaultW: 160 },
  { key: 'age', label: 'Age', align: 'center', headerBg: 'bg-sky-950', defaultW: 110 },
  { key: 'group', label: 'Group', align: 'center', headerBg: 'bg-amber-900', defaultW: 130 },
  { key: 'unit', label: 'Unit', align: 'center', headerBg: 'bg-emerald-950', defaultW: 130 },
  { key: 'members', label: 'Members', align: 'center', headerBg: 'bg-indigo-950', defaultW: 96 },
  { key: 'action', label: 'Action', align: 'center', headerBg: 'bg-rose-950', defaultW: 100 },
];

const CHECKBOX_W = 36;
const SLNO_W = 46;

interface StructRow {
  id: string;
  level: HierarchyLevel;
  name: string;
  code?: string;
  orderIndex?: number;
  projectId: string;
  projectName: string;
  areaId?: string;
  areaName?: string;
  ageId?: string;
  ageCode?: string;
  ageFull?: string;
  ageOrder: number;
  groupId?: string;
  groupLabel?: string;
  groupNum?: string;
  groupCustom?: string;
  groupOrder: number;
  unitId?: string;
  unitLabel?: string;
  unitNum?: string;
  unitCustom?: string;
  unitOrder: number;
  membersCount: number;
  childCountLabel?: string;
}

interface AdminStructureTableProps {
  hierarchy: HierarchyState;
  onAddNode: (
    level: HierarchyLevel,
    payload: Record<string, unknown>
  ) => Promise<void>;
  onRenameNode: (
    level: HierarchyLevel,
    id: string,
    name: string,
    identity?: { code?: string; orderIndex?: number }
  ) => Promise<void>;
  onDeleteNodes: (
    items: { level: HierarchyLevel; id: string; name: string }[]
  ) => void;
}

export const AdminStructureTable: React.FC<AdminStructureTableProps> = ({
  hierarchy,
  onAddNode,
  onRenameNode,
  onDeleteNodes,
}) => {
  const [levelTab, setLevelTab] = useState<HierarchyLevel>('area');
  const [onlyWithMembers, setOnlyWithMembers] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [colSort, setColSort] = useState<{ key: SortableKey; dir: 'asc' | 'desc' } | null>(null);

  const [fProject, setFProject] = useState('');
  const [fArea, setFArea] = useState('');
  const [fAge, setFAge] = useState('');
  const [fGroup, setFGroup] = useState('');
  const [fUnit, setFUnit] = useState('');

  // Quick-add state
  const [addName, setAddName] = useState('');
  const [addProjId, setAddProjId] = useState('');
  const [addAreaId, setAddAreaId] = useState('');
  const [addAgeId, setAddAgeId] = useState('');
  const [addGroupId, setAddGroupId] = useState('');
  const [adding, setAdding] = useState(false);

  // Selection, pin, resize (session-only widths reset on refresh/reopen!)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pinnedCols, setPinnedCols] = useState<StructColKey[]>(['project']);
  const [manualWidths, setManualWidths] = useState<Partial<Record<StructColKey, number>>>({});

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNum, setEditNum] = useState('');

  const activeProjects = useMemo(() => hierarchy.projects.filter((p) => !p.deleted), [hierarchy.projects]);
  const activeAreas = useMemo(() => hierarchy.areas.filter((a) => !a.deleted), [hierarchy.areas]);
  const activeAges = useMemo(() => hierarchy.ages.filter((a) => !a.deleted), [hierarchy.ages]);
  const activeGroups = useMemo(() => hierarchy.groups.filter((g) => !g.deleted), [hierarchy.groups]);
  const activeUnits = useMemo(() => hierarchy.units.filter((u) => !u.deleted), [hierarchy.units]);
  const activeMembers = useMemo(() => hierarchy.members.filter((m) => !m.deleted), [hierarchy.members]);

  const projMap = useMemo(() => new Map(activeProjects.map((x) => [x.id, x])), [activeProjects]);
  const areaMap = useMemo(() => new Map(activeAreas.map((x) => [x.id, x])), [activeAreas]);
  const ageMap = useMemo(() => new Map(activeAges.map((x) => [x.id, x])), [activeAges]);
  const groupMap = useMemo(() => new Map(activeGroups.map((x) => [x.id, x])), [activeGroups]);

  // Member counts per node ID (fast single pass)
  const memCounts = useMemo(() => {
    const p = new Map<string, number>();
    const a = new Map<string, number>();
    const ag = new Map<string, number>();
    const g = new Map<string, number>();
    const u = new Map<string, number>();
    activeMembers.forEach((m) => {
      p.set(m.projectId, (p.get(m.projectId) || 0) + 1);
      a.set(m.areaId, (a.get(m.areaId) || 0) + 1);
      ag.set(m.ageId, (ag.get(m.ageId) || 0) + 1);
      g.set(m.groupId, (g.get(m.groupId) || 0) + 1);
      u.set(m.unitId, (u.get(m.unitId) || 0) + 1);
    });
    return { p, a, ag, g, u };
  }, [activeMembers]);

  // Build rows strictly for the selected structure level
  const allRows = useMemo<StructRow[]>(() => {
    let rows: StructRow[] = [];

    if (levelTab === 'project') {
      rows = activeProjects.map((p) => {
        const zCnt = activeAreas.filter((x) => x.projectId === p.id).length;
        return {
          id: p.id,
          level: 'project',
          name: p.name,
          projectId: p.id,
          projectName: p.name,
          ageOrder: 0,
          groupOrder: 0,
          unitOrder: 0,
          membersCount: memCounts.p.get(p.id) || 0,
          childCountLabel: `${zCnt} Zions`,
        };
      });
    } else if (levelTab === 'area') {
      rows = activeAreas.map((a) => {
        const p = projMap.get(a.projectId);
        const agCnt = activeAges.filter((x) => x.areaId === a.id).length;
        return {
          id: a.id,
          level: 'area',
          name: a.name,
          projectId: a.projectId,
          projectName: p?.name || '—',
          areaId: a.id,
          areaName: a.name,
          ageOrder: 0,
          groupOrder: 0,
          unitOrder: 0,
          membersCount: memCounts.a.get(a.id) || 0,
          childCountLabel: `${agCnt} Ages`,
        };
      });
    } else if (levelTab === 'age') {
      rows = activeAges.map((ag) => {
        const p = projMap.get(ag.projectId);
        const a = areaMap.get(ag.areaId);
        const code = getAgeShortCode(ag);
        const isDefault = CANONICAL_AGES.some(
          (d) => d.code === code && d.name.toLowerCase() === ag.name.trim().toLowerCase()
        );
        return {
          id: ag.id,
          level: 'age',
          name: ag.name,
          code: ag.code,
          orderIndex: ag.orderIndex,
          projectId: ag.projectId,
          projectName: p?.name || '—',
          areaId: ag.areaId,
          areaName: a?.name || '—',
          ageId: ag.id,
          ageCode: isDefault ? code : `${code} · ${ag.name}`,
          ageFull: ag.name,
          ageOrder: getAgeOrderIndex(ag),
          groupOrder: 0,
          unitOrder: 0,
          membersCount: memCounts.ag.get(ag.id) || 0,
        };
      });
    } else if (levelTab === 'group') {
      rows = activeGroups.map((g) => {
        const p = projMap.get(g.projectId);
        const a = areaMap.get(g.areaId);
        const ag = ageMap.get(g.ageId);
        const info = getNumberAndCustomName(g, 'group');
        return {
          id: g.id,
          level: 'group',
          name: g.name,
          code: g.code,
          orderIndex: g.orderIndex,
          projectId: g.projectId,
          projectName: p?.name || '—',
          areaId: g.areaId,
          areaName: a?.name || '—',
          ageId: g.ageId,
          ageCode: ag ? getAgeShortCode(ag) : '—',
          ageFull: ag?.name || '—',
          ageOrder: getAgeOrderIndex(ag),
          groupId: g.id,
          groupLabel: info.compactLabel,
          groupNum: info.num,
          groupCustom: info.customName,
          groupOrder: getGroupOrderIndex(g),
          unitOrder: 0,
          membersCount: memCounts.g.get(g.id) || 0,
        };
      });
    } else {
      rows = activeUnits.map((u) => {
        const p = projMap.get(u.projectId);
        const a = areaMap.get(u.areaId);
        const ag = ageMap.get(u.ageId);
        const g = groupMap.get(u.groupId);
        const gInfo = g ? getNumberAndCustomName(g, 'group') : { num: '—', customName: '', compactLabel: '—' };
        const uInfo = getNumberAndCustomName(u, 'unit');
        return {
          id: u.id,
          level: 'unit',
          name: u.name,
          code: u.code,
          orderIndex: u.orderIndex,
          projectId: u.projectId,
          projectName: p?.name || '—',
          areaId: u.areaId,
          areaName: a?.name || '—',
          ageId: u.ageId,
          ageCode: ag ? getAgeShortCode(ag) : '—',
          ageFull: ag?.name || '—',
          ageOrder: getAgeOrderIndex(ag),
          groupId: u.groupId,
          groupLabel: gInfo.compactLabel,
          groupNum: gInfo.num,
          groupCustom: gInfo.customName,
          groupOrder: getGroupOrderIndex(g),
          unitId: u.id,
          unitLabel: uInfo.compactLabel,
          unitNum: uInfo.num,
          unitCustom: uInfo.customName,
          unitOrder: getUnitOrderIndex(u),
          membersCount: memCounts.u.get(u.id) || 0,
        };
      });
    }

    // Default canonical format order
    return rows.sort((x, y) => {
      const pCmp = x.projectName.localeCompare(y.projectName, undefined, { numeric: true, sensitivity: 'base' });
      if (pCmp !== 0) return pCmp;
      const aCmp = (x.areaName || '').localeCompare(y.areaName || '', undefined, { numeric: true, sensitivity: 'base' });
      if (aCmp !== 0) return aCmp;
      if (x.ageOrder !== y.ageOrder) return x.ageOrder - y.ageOrder;
      if (x.groupOrder !== y.groupOrder) return x.groupOrder - y.groupOrder;
      if (x.unitOrder !== y.unitOrder) return x.unitOrder - y.unitOrder;
      return x.name.localeCompare(y.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [levelTab, activeProjects, activeAreas, activeAges, activeGroups, activeUnits, projMap, areaMap, ageMap, groupMap, memCounts]);

  // Visible columns depend on selected structure level
  const levelCols = useMemo(() => {
    return ALL_COLS.filter((c) => {
      if (levelTab === 'project') return c.key === 'project' || c.key === 'members' || c.key === 'action';
      if (levelTab === 'area') return c.key === 'project' || c.key === 'area' || c.key === 'members' || c.key === 'action';
      if (levelTab === 'age') return c.key === 'project' || c.key === 'area' || c.key === 'age' || c.key === 'members' || c.key === 'action';
      if (levelTab === 'group') return c.key !== 'unit';
      return true;
    });
  }, [levelTab]);

  const filterOpts = useMemo(() => {
    const projs = new Set<string>();
    const areas = new Set<string>();
    const ages = new Map<string, number>();
    const groups = new Set<string>();
    const units = new Set<string>();
    allRows.forEach((r) => {
      if (r.projectName) projs.add(r.projectName);
      if (r.areaName) areas.add(r.areaName);
      if (r.ageCode) ages.set(stripPrefixNum(r.ageCode.split(' · ')[0]), r.ageOrder);
      if (r.groupNum) groups.add(stripPrefixNum(r.groupNum));
      if (r.unitNum) units.add(stripPrefixNum(r.unitNum));
    });
    const nat = (arr: string[]) => arr.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return {
      projects: nat(Array.from(projs)),
      areas: nat(Array.from(areas)),
      ages: Array.from(ages.entries()).sort((a, b) => a[1] - b[1]).map(([c]) => c),
      groups: nat(Array.from(groups)),
      units: nat(Array.from(units)),
    };
  }, [allRows]);

  const visibleRows = useMemo(() => {
    let list = onlyWithMembers ? allRows.filter((r) => r.membersCount > 0) : allRows;
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase();
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.projectName.toLowerCase().includes(q) ||
          (r.areaName || '').toLowerCase().includes(q) ||
          (r.ageCode || '').toLowerCase().includes(q) ||
          (r.groupLabel || '').toLowerCase().includes(q) ||
          (r.unitLabel || '').toLowerCase().includes(q)
      );
    }
    if (fProject) list = list.filter((r) => r.projectName === fProject);
    if (fArea) list = list.filter((r) => r.areaName === fArea);
    if (fAge) list = list.filter((r) => (r.ageCode || '').startsWith(fAge));
    if (fGroup) list = list.filter((r) => stripPrefixNum(r.groupNum || '') === fGroup);
    if (fUnit) list = list.filter((r) => stripPrefixNum(r.unitNum || '') === fUnit);

    if (!colSort) return list;
    const mult = colSort.dir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (colSort.key === 'project') cmp = a.projectName.localeCompare(b.projectName, undefined, { numeric: true });
      else if (colSort.key === 'area') cmp = (a.areaName || '').localeCompare(b.areaName || '', undefined, { numeric: true });
      else if (colSort.key === 'age') cmp = a.ageOrder - b.ageOrder;
      else if (colSort.key === 'group') cmp = a.groupOrder - b.groupOrder;
      else if (colSort.key === 'unit') cmp = a.unitOrder - b.unitOrder;
      else if (colSort.key === 'members') cmp = a.membersCount - b.membersCount;
      return cmp * mult;
    });
  }, [allRows, onlyWithMembers, globalSearch, fProject, fArea, fAge, fGroup, fUnit, colSort]);

  const hasFilters = Boolean(globalSearch.trim() || fProject || fArea || fAge || fGroup || fUnit || colSort);
  const clearFilters = () => {
    setGlobalSearch('');
    setFProject('');
    setFArea('');
    setFAge('');
    setFGroup('');
    setFUnit('');
    setColSort(null);
  };

  const switchLevel = (next: HierarchyLevel) => {
    setLevelTab(next);
    setSelectedIds(new Set());
    setEditingId(null);
    clearFilters();
    setPinnedCols(
      next === 'project'
        ? ['project']
        : next === 'area'
        ? ['area']
        : next === 'age'
        ? ['area', 'age']
        : next === 'group'
        ? ['group']
        : ['unit']
    );
  };

  const visiblePinned = useMemo(
    () => pinnedCols.filter((k) => levelCols.some((c) => c.key === k)),
    [pinnedCols, levelCols]
  );
  const orderedCols = useMemo(() => {
    const ps = new Set(visiblePinned);
    return [
      ...visiblePinned.map((k) => levelCols.find((c) => c.key === k)).filter((x): x is ColMeta => Boolean(x)),
      ...levelCols.filter((c) => !ps.has(c.key)),
    ];
  }, [levelCols, visiblePinned]);

  const getColW = (col: ColMeta) => manualWidths[col.key] ?? col.defaultW;
  const hasCustomWidths = Object.keys(manualWidths).length > 0;

  const pinnedLeftOffsets = useMemo(() => {
    const map: Partial<Record<StructColKey, number>> = {};
    let offset = CHECKBOX_W + SLNO_W;
    visiblePinned.forEach((k) => {
      map[k] = offset;
      const meta = ALL_COLS.find((c) => c.key === k);
      offset += meta ? getColW(meta) : 120;
    });
    return map;
  }, [visiblePinned, manualWidths]);
  const lastPinnedKey = visiblePinned.length > 0 ? visiblePinned[visiblePinned.length - 1] : null;

  const startResize = (key: StructColKey, startX: number, initialW: number) => {
    const onMove = (clientX: number) => {
      const nextW = Math.min(440, Math.max(62, Math.round(initialW + (clientX - startX))));
      setManualWidths((prev) => ({ ...prev, [key]: nextW }));
    };
    const hm = (e: MouseEvent) => onMove(e.clientX);
    const ht = (e: TouchEvent) => {
      if (e.touches[0]) onMove(e.touches[0].clientX);
    };
    const done = () => {
      window.removeEventListener('mousemove', hm);
      window.removeEventListener('mouseup', done);
      window.removeEventListener('touchmove', ht);
      window.removeEventListener('touchend', done);
    };
    window.addEventListener('mousemove', hm);
    window.addEventListener('mouseup', done);
    window.addEventListener('touchmove', ht, { passive: true });
    window.addEventListener('touchend', done);
  };

  const togglePin = (key: StructColKey) => {
    setPinnedCols((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const allSelected = visibleRows.length > 0 && visibleRows.every((r) => selectedIds.has(r.id));
  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(visibleRows.map((r) => r.id)));
  };
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSort = (key: SortableKey) => {
    setColSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  // Effective Quick-Add cascading selections
  const effProj = addProjId || activeProjects[0]?.id || '';
  const effAreas = activeAreas.filter((a) => a.projectId === effProj);
  const effArea = effAreas.some((a) => a.id === addAreaId) ? addAreaId : effAreas[0]?.id || '';
  const effAges = activeAges.filter((ag) => ag.areaId === effArea);
  const effAge = effAges.some((ag) => ag.id === addAgeId) ? addAgeId : effAges[0]?.id || '';
  const effGroups = activeGroups.filter((g) => g.ageId === effAge);
  const effGroup = effGroups.some((g) => g.id === addGroupId) ? addGroupId : effGroups[0]?.id || '';

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const nm = addName.trim();
    if (!nm || adding) return;
    setAdding(true);
    try {
      if (levelTab === 'project') {
        await onAddNode('project', { name: nm });
      } else if (levelTab === 'area' && effProj) {
        await onAddNode('area', { name: nm, projectId: effProj });
      } else if (levelTab === 'age' && effProj && effArea) {
        const derivedIdx = getAgeOrderIndex({ name: nm });
        await onAddNode('age', {
          name: nm,
          code: getAgeShortCode({ name: nm }),
          orderIndex: derivedIdx < 900 ? derivedIdx : effAges.length + 1,
          projectId: effProj,
          areaId: effArea,
        });
      } else if (levelTab === 'group' && effProj && effArea && effAge) {
        const maxIdx = effGroups.reduce((m, g) => Math.max(m, getGroupOrderIndex(g) < 900 ? getGroupOrderIndex(g) : 0), 0);
        const nextIdx = maxIdx + 1;
        await onAddNode('group', {
          name: nm,
          code: `G${nextIdx}`,
          orderIndex: nextIdx,
          projectId: effProj,
          areaId: effArea,
          ageId: effAge,
        });
      } else if (levelTab === 'unit' && effProj && effArea && effAge && effGroup) {
        const sibs = activeUnits.filter((u) => u.groupId === effGroup);
        const maxIdx = sibs.reduce((m, u) => Math.max(m, getUnitOrderIndex(u) < 900 ? getUnitOrderIndex(u) : 0), 0);
        const nextIdx = maxIdx + 1;
        await onAddNode('unit', {
          name: nm,
          code: `U${nextIdx}`,
          orderIndex: nextIdx,
          projectId: effProj,
          areaId: effArea,
          ageId: effAge,
          groupId: effGroup,
        });
      }
      setAddName('');
    } finally {
      setAdding(false);
    }
  };

  const findMissingSlot = (r: StructRow): number => {
    const used = new Set<number>();
    if (r.level === 'group') {
      activeGroups
        .filter((g) => g.ageId === r.ageId && g.id !== r.id)
        .forEach((g) => {
          const i = getGroupOrderIndex(g);
          if (i > 0 && i < 900) used.add(i);
        });
    } else if (r.level === 'unit') {
      activeUnits
        .filter((u) => u.groupId === r.groupId && u.id !== r.id)
        .forEach((u) => {
          const i = getUnitOrderIndex(u);
          if (i > 0 && i < 900) used.add(i);
        });
    }
    let n = 1;
    while (used.has(n)) n += 1;
    return n;
  };

  const saveEdit = async (r: StructRow) => {
    const trimmed = editName.trim();
    if (r.level === 'group' || r.level === 'unit') {
      const parsed = parseInt(editNum, 10);
      const fallback = parseInt(r.level === 'group' ? r.groupNum || '' : r.unitNum || '', 10);
      const finalNum =
        Number.isFinite(parsed) && parsed > 0
          ? parsed
          : Number.isFinite(fallback) && fallback > 0
          ? fallback
          : findMissingSlot(r);
      const prefix = r.level === 'group' ? 'G' : 'U';
      const defName = `${r.level === 'group' ? 'Group' : 'Unit'} ${finalNum}`;
      await onRenameNode(r.level, r.id, trimmed || defName, {
        code: `${prefix}${finalNum}`,
        orderIndex: finalNum,
      });
    } else if (trimmed) {
      await onRenameNode(r.level, r.id, trimmed);
    }
    setEditingId(null);
  };

  const LEVEL_TABS: { id: HierarchyLevel; label: string; count: number; cls: string }[] = [
    { id: 'project', label: '1. Main Zions', count: activeProjects.length, cls: 'from-pink-600 to-rose-500' },
    { id: 'area', label: '2. Zions', count: activeAreas.length, cls: 'from-violet-600 to-purple-500' },
    { id: 'age', label: '3. Ages', count: activeAges.length, cls: 'from-sky-600 to-blue-500' },
    { id: 'group', label: '4. Groups', count: activeGroups.length, cls: 'from-amber-600 to-orange-500' },
    { id: 'unit', label: '5. Units', count: activeUnits.length, cls: 'from-emerald-600 to-teal-500' },
  ];

  return (
    <div className="space-y-3">
      {/* Level Selector Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {LEVEL_TABS.map((t) => {
          const active = levelTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchLevel(t.id)}
              className={`px-3 py-1.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
                active
                  ? `bg-gradient-to-r ${t.cls} text-white border-transparent shadow-md`
                  : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none ${
                  active ? 'bg-black/25 text-amber-100' : 'bg-purple-100 text-violet-900'
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Quick Add Strip for Active Level */}
      <form
        onSubmit={handleQuickAdd}
        className="care-card rounded-2xl p-2.5 flex flex-wrap items-center gap-2"
      >
        {levelTab !== 'project' && activeProjects.length > 0 && (
          <CuteSelect
            value={effProj}
            onChange={(v) => {
              setAddProjId(v);
              setAddAreaId('');
              setAddAgeId('');
              setAddGroupId('');
            }}
            tone="pink"
            menuTitle="Main Zion"
            options={activeProjects.map((p) => ({ value: p.id, label: p.name }))}
          />
        )}
        {(levelTab === 'age' || levelTab === 'group' || levelTab === 'unit') && (
          <CuteSelect
            value={effArea}
            onChange={(v) => {
              setAddAreaId(v);
              setAddAgeId('');
              setAddGroupId('');
            }}
            tone="violet"
            menuTitle="Zion"
            options={effAreas.map((a) => ({ value: a.id, label: a.name }))}
          />
        )}
        {(levelTab === 'group' || levelTab === 'unit') && (
          <CuteSelect
            value={effAge}
            onChange={(v) => {
              setAddAgeId(v);
              setAddGroupId('');
            }}
            tone="sky"
            menuTitle="Age"
            options={effAges.map((ag) => ({
              value: ag.id,
              label: getAgeShortCode(ag),
              sublabel: ag.name,
            }))}
          />
        )}
        {levelTab === 'unit' && (
          <CuteSelect
            value={effGroup}
            onChange={setAddGroupId}
            tone="amber"
            menuTitle="Group"
            options={effGroups.map((g) => {
              const info = getNumberAndCustomName(g, 'group');
              return { value: g.id, label: info.compactLabel, sublabel: g.name };
            })}
          />
        )}
        <input
          type="text"
          value={addName}
          onChange={(e) => setAddName(e.target.value)}
          disabled={adding}
          placeholder={`Add new ${levelTab === 'project' ? 'Main Zion' : levelTab === 'area' ? 'Zion (auto-adds 10 Ages × 10 Groups × 3 Units)' : levelTab === 'age' ? 'Age Category' : levelTab === 'group' ? 'Group' : 'Unit'}...`}
          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
        />
        <button
          type="submit"
          disabled={adding || !addName.trim()}
          className="care-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          {adding ? 'Adding...' : 'Add'}
        </button>
      </form>

      {/* Toolbar: Search, Active Only, Bulk Trash, Reset Widths/Pins */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search structure..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyWithMembers((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer ${
              onlyWithMembers
                ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                : 'bg-white border-purple-200 text-slate-700'
            }`}
          >
            {onlyWithMembers ? 'With Members Only' : 'Show All'}
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => {
                const targets = visibleRows
                  .filter((r) => selectedIds.has(r.id))
                  .map((r) => ({ level: r.level, id: r.id, name: r.name }));
                onDeleteNodes(targets);
                setSelectedIds(new Set());
              }}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Trash ({selectedIds.size})
            </button>
          )}
          {hasCustomWidths && (
            <button
              type="button"
              onClick={() => setManualWidths({})}
              className="px-2.5 py-1.5 rounded-xl bg-violet-50 border border-violet-300 text-violet-800 text-[11px] font-extrabold cursor-pointer"
            >
              Reset Widths
            </button>
          )}
          {pinnedCols.length > 0 && (
            <button
              type="button"
              onClick={() => setPinnedCols([])}
              className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-400 text-amber-900 text-[11px] font-extrabold cursor-pointer"
            >
              Clear Pins
            </button>
          )}
        </div>
      </div>

      {/* OPEN FULL-WIDTH STRUCTURE TABLE */}
      <div className="-mx-3 sm:-mx-6 lg:-mx-8 bg-white border-y-2 border-amber-400/70">
        <StickyTableScroll>
          <table className="w-full table-fixed text-xs border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 border-b-2 border-amber-400/70">
                <th
                  style={{ left: 0, width: `${CHECKBOX_W}px`, minWidth: `${CHECKBOX_W}px` }}
                  className="sticky z-40 bg-indigo-950 px-1.5 py-2 text-center border-r border-amber-300/30"
                >
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 accent-amber-400 cursor-pointer"
                  />
                </th>
                <th
                  style={{ left: `${CHECKBOX_W}px`, width: `${SLNO_W}px`, minWidth: `${SLNO_W}px` }}
                  className={`sticky z-40 bg-indigo-950 px-1 py-2 text-center text-[10px] font-extrabold whitespace-nowrap ${
                    !lastPinnedKey ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-amber-300/30'
                  }`}
                >
                  Sl.No
                </th>
                {orderedCols.map((col) => {
                  const isPinned = visiblePinned.includes(col.key);
                  const isLastPinned = lastPinnedKey === col.key;
                  const leftPx = pinnedLeftOffsets[col.key];
                  const wPx = getColW(col);
                  return (
                    <th
                      key={col.key}
                      style={{
                        width: `${wPx}px`,
                        minWidth: `${wPx}px`,
                        maxWidth: `${wPx}px`,
                        ...(isPinned ? { left: `${leftPx}px` } : {}),
                      }}
                      className={`relative px-2 py-2 font-extrabold whitespace-nowrap border-r border-amber-300/30 ${
                        col.align === 'center' ? 'text-center' : 'text-left'
                      } ${
                        isPinned
                          ? `sticky z-40 ${col.headerBg} ${isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : ''}`
                          : 'bg-transparent'
                      }`}
                    >
                      <div className={`flex items-center gap-0.5 pr-1 ${col.align === 'center' ? 'justify-center' : 'justify-between'}`}>
                        {col.key !== 'action' ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(col.key as SortableKey)}
                            className="inline-flex items-center gap-0.5 hover:text-amber-200 cursor-pointer truncate"
                          >
                            <span>{col.label}</span>
                            {colSort?.key === col.key ? (
                              colSort.dir === 'asc' ? (
                                <ArrowUp className="w-3 h-3 text-amber-300 shrink-0" />
                              ) : (
                                <ArrowDown className="w-3 h-3 text-amber-300 shrink-0" />
                              )
                            ) : (
                              <ArrowUpDown className="w-2.5 h-2.5 text-amber-200/70 shrink-0" />
                            )}
                          </button>
                        ) : (
                          <span>{col.label}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => togglePin(col.key)}
                          title={isPinned ? `Unpin ${col.label}` : `Pin ${col.label} left`}
                          className={`p-0.5 rounded border cursor-pointer shrink-0 ${
                            isPinned
                              ? 'bg-amber-400/25 border-amber-300 text-amber-200'
                              : 'bg-white/10 border-white/25 text-amber-100/70 hover:text-amber-200'
                          }`}
                        >
                          {isPinned ? <Pin className="w-2.5 h-2.5" /> : <PinOff className="w-2.5 h-2.5" />}
                        </button>
                      </div>
                      <span
                        className="care-col-resizer"
                        title="Drag to resize column"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          startResize(col.key, e.clientX, wPx);
                        }}
                        onTouchStart={(e) => {
                          if (e.touches[0]) {
                            e.stopPropagation();
                            startResize(col.key, e.touches[0].clientX, wPx);
                          }
                        }}
                      />
                    </th>
                  );
                })}
              </tr>

              {/* Row 2: Filter Row */}
              <tr className="bg-purple-50 border-b-2 border-amber-400/70">
                <th
                  style={{ left: 0, width: `${CHECKBOX_W}px`, minWidth: `${CHECKBOX_W}px` }}
                  className="sticky z-40 bg-purple-50 px-1 py-1.5 text-center border-r border-purple-200"
                >
                  <Search className="w-3 h-3 text-violet-600 mx-auto" />
                </th>
                <th
                  style={{ left: `${CHECKBOX_W}px`, width: `${SLNO_W}px`, minWidth: `${SLNO_W}px` }}
                  className={`sticky z-40 bg-purple-50 px-1 py-1.5 text-center ${
                    !lastPinnedKey ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-200'
                  }`}
                >
                  <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-full bg-indigo-100 border border-indigo-300 text-[9px] font-extrabold text-indigo-900 tabular-nums">
                    {visibleRows.length}
                  </span>
                </th>
                {orderedCols.map((col) => {
                  const isPinned = visiblePinned.includes(col.key);
                  const isLastPinned = lastPinnedKey === col.key;
                  const leftPx = pinnedLeftOffsets[col.key];
                  const cls = isPinned
                    ? `sticky z-30 bg-purple-50 ${isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-200'}`
                    : 'border-r border-purple-200';
                  return (
                    <th key={`f-${col.key}`} style={isPinned ? { left: `${leftPx}px` } : undefined} className={`px-1.5 py-1.5 ${cls}`}>
                      {col.key === 'project' && (
                        <CuteSelect value={fProject} onChange={setFProject} tone="pink" size="xs" menuTitle="Main Zion" className="w-full" options={[{ value: '', label: 'All' }, ...filterOpts.projects.map((p) => ({ value: p, label: p }))]} />
                      )}
                      {col.key === 'area' && (
                        <CuteSelect value={fArea} onChange={setFArea} tone="violet" size="xs" menuTitle="Zion" className="w-full" options={[{ value: '', label: 'All' }, ...filterOpts.areas.map((a) => ({ value: a, label: a }))]} />
                      )}
                      {col.key === 'age' && (
                        <CuteSelect value={fAge} onChange={setFAge} tone="sky" size="xs" align="center" menuTitle="Age" className="w-full" options={[{ value: '', label: 'All' }, ...filterOpts.ages.map((a) => ({ value: a, label: a }))]} />
                      )}
                      {col.key === 'group' && (
                        <CuteSelect value={fGroup} onChange={setFGroup} tone="amber" size="xs" align="center" menuTitle="Group" className="w-full" options={[{ value: '', label: 'All' }, ...filterOpts.groups.map((g) => ({ value: g, label: g, sublabel: `Group ${g}` }))]} />
                      )}
                      {col.key === 'unit' && (
                        <CuteSelect value={fUnit} onChange={setFUnit} tone="emerald" size="xs" align="center" menuTitle="Unit" className="w-full" options={[{ value: '', label: 'All' }, ...filterOpts.units.map((u) => ({ value: u, label: u, sublabel: `Unit ${u}` }))]} />
                      )}
                      {col.key === 'action' && hasFilters && (
                        <button type="button" onClick={clearFilters} className="w-full py-1 px-1 rounded bg-rose-100 border border-rose-400 text-rose-800 text-[10px] font-extrabold cursor-pointer">
                          Clear
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={orderedCols.length + 2} className="py-10 text-center text-xs font-bold text-slate-600">
                    No structure items match the current filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r, idx) => {
                  const isEditing = editingId === r.id;
                  const checked = selectedIds.has(r.id);
                  return (
                    <tr
                      key={r.id}
                      className={`border-b border-purple-100 hover:bg-amber-50/40 ${checked ? 'bg-pink-50/60' : ''}`}
                    >
                      <td
                        style={{ left: 0, width: `${CHECKBOX_W}px`, minWidth: `${CHECKBOX_W}px` }}
                        className="sticky z-20 bg-white px-2 py-2 text-center border-r border-purple-100"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(r.id)}
                          className="w-4 h-4 accent-amber-500 cursor-pointer"
                        />
                      </td>
                      <td
                        style={{ left: `${CHECKBOX_W}px`, width: `${SLNO_W}px`, minWidth: `${SLNO_W}px` }}
                        className={`sticky z-20 bg-white px-1 py-2 text-center text-[11px] font-extrabold text-indigo-900/80 tabular-nums ${
                          !lastPinnedKey ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-100'
                        }`}
                      >
                        {idx + 1}
                      </td>
                      {orderedCols.map((col) => {
                        const isPinned = visiblePinned.includes(col.key);
                        const isLastPinned = lastPinnedKey === col.key;
                        const leftPx = pinnedLeftOffsets[col.key];
                        const wPx = getColW(col);
                        const stickyCls = isPinned
                          ? `sticky z-20 bg-white ${isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-100'}`
                          : 'border-r border-purple-100';

                        let cell: React.ReactNode = null;
                        const isOwnCol = col.key === r.level;

                        if (isEditing && isOwnCol) {
                          cell = (
                            <div className="flex items-center gap-1 justify-center">
                              {(r.level === 'group' || r.level === 'unit') && (
                                <input
                                  type="number"
                                  min={1}
                                  value={editNum}
                                  onChange={(e) => setEditNum(e.target.value)}
                                  placeholder="#"
                                  className="w-11 px-1 py-1 rounded bg-white border border-amber-400 text-center text-xs font-extrabold outline-none"
                                />
                              )}
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                autoFocus
                                onKeyDown={async (e) => {
                                  if (e.key === 'Enter') await saveEdit(r);
                                  else if (e.key === 'Escape') setEditingId(null);
                                }}
                                placeholder={r.level === 'group' ? 'Name (e.g. Paul)' : r.level === 'unit' ? 'Name (e.g. Raju)' : 'Name'}
                                className="flex-1 min-w-0 px-2 py-1 rounded bg-white border border-pink-400 text-xs font-bold outline-none"
                              />
                            </div>
                          );
                        } else if (col.key === 'project') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-pink-50 border border-pink-300 text-pink-800 font-extrabold text-[11px] inline-block whitespace-normal break-words">
                              {r.projectName}
                            </span>
                          );
                        } else if (col.key === 'area') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-300 text-violet-800 font-extrabold text-[11px] inline-block whitespace-normal break-words">
                              {r.areaName}
                            </span>
                          );
                        } else if (col.key === 'age') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-300 text-sky-900 font-extrabold text-[11px] inline-block whitespace-normal break-words" title={r.ageFull}>
                              {r.ageCode}
                            </span>
                          );
                        } else if (col.key === 'group') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-400 text-amber-900 font-extrabold text-[11px] inline-block whitespace-normal break-words">
                              {r.groupLabel}
                            </span>
                          );
                        } else if (col.key === 'unit') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-400 text-emerald-900 font-extrabold text-[11px] inline-block whitespace-normal break-words">
                              {r.unitLabel}
                            </span>
                          );
                        } else if (col.key === 'members') {
                          cell = (
                            <div className="inline-flex flex-col items-center">
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${r.membersCount > 0 ? 'bg-indigo-100 border border-indigo-300 text-indigo-900' : 'bg-slate-100 text-slate-500'}`}>
                                {r.membersCount}
                              </span>
                              {r.childCountLabel && (
                                <span className="text-[9px] font-bold text-slate-500 mt-0.5">{r.childCountLabel}</span>
                              )}
                            </div>
                          );
                        } else if (col.key === 'action') {
                          cell = isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button type="button" onClick={() => saveEdit(r)} className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 cursor-pointer">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" onClick={() => setEditingId(null)} className="p-1.5 rounded-lg bg-slate-200 text-slate-700 cursor-pointer">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(r.id);
                                  if (r.level === 'group') {
                                    setEditName(r.groupCustom || '');
                                    const num = parseInt(r.groupNum || '', 10);
                                    setEditNum(Number.isFinite(num) && num > 0 ? String(num) : String(findMissingSlot(r)));
                                  } else if (r.level === 'unit') {
                                    setEditName(r.unitCustom || '');
                                    const num = parseInt(r.unitNum || '', 10);
                                    setEditNum(Number.isFinite(num) && num > 0 ? String(num) : String(findMissingSlot(r)));
                                  } else {
                                    setEditName(r.name);
                                    setEditNum('');
                                  }
                                }}
                                className="p-1.5 rounded-lg text-slate-600 hover:text-violet-700 hover:bg-violet-50 cursor-pointer"
                                title={r.level === 'group' || r.level === 'unit' ? 'Edit # / Name' : 'Rename'}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteNodes([{ level: r.level, id: r.id, name: r.name }])}
                                className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Move to Trash (Members stay safe)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        }

                        return (
                          <td
                            key={col.key}
                            style={{
                              width: `${wPx}px`,
                              minWidth: `${wPx}px`,
                              maxWidth: `${wPx}px`,
                              ...(isPinned ? { left: `${leftPx}px` } : {}),
                            }}
                            className={`px-2 py-2 align-middle ${col.align === 'center' ? 'text-center' : 'text-left'} ${stickyCls}`}
                          >
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </StickyTableScroll>
      </div>
    </div>
  );
};
