import React, { useMemo, useState } from 'react';
import type { HierarchyState, Member, MemberLocation, UnitNode } from '../types/care';
import {
  computeHistoricalOrderMap,
  getAgeOrderIndex,
  getAgeShortCode,
  getGroupOrderIndex,
  getNumberAndCustomName,
  getUnitOrderIndex,
  stripPrefixNum,
} from '../utils/ordering';
import { CuteSelect } from './CuteSelect';
import { LocationPickerModal } from './LocationPickerModal';
import { StickyTableScroll } from './StickyTableScroll';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  Edit3,
  MapPin,
  Phone,
  Pin,
  PinOff,
  Search,
  Trash2,
  X,
} from 'lucide-react';

type ColKey = 'project' | 'area' | 'age' | 'group' | 'unit' | 'order' | 'member' | 'phone' | 'location' | 'action';
type SortableColKey = Exclude<ColKey, 'action'>;

interface ColMeta {
  key: ColKey;
  label: string;
  align: 'left' | 'center';
  headerBg: string;
  defaultW: number;
}

const ALL_COLS: ColMeta[] = [
  { key: 'project', label: 'Main Zion', align: 'left', headerBg: 'bg-purple-950', defaultW: 108 },
  { key: 'area', label: 'Zion', align: 'left', headerBg: 'bg-purple-900', defaultW: 118 },
  { key: 'age', label: 'Age', align: 'center', headerBg: 'bg-indigo-900', defaultW: 72 },
  { key: 'group', label: 'Group', align: 'center', headerBg: 'bg-amber-900', defaultW: 92 },
  { key: 'unit', label: 'Unit', align: 'center', headerBg: 'bg-emerald-950', defaultW: 86 },
  { key: 'order', label: 'Order', align: 'center', headerBg: 'bg-sky-950', defaultW: 62 },
  { key: 'member', label: 'Member Name', align: 'left', headerBg: 'bg-indigo-950', defaultW: 228 },
  { key: 'phone', label: 'Phone', align: 'left', headerBg: 'bg-slate-900', defaultW: 128 },
  { key: 'location', label: 'Location', align: 'center', headerBg: 'bg-rose-900', defaultW: 108 },
  { key: 'action', label: 'Action', align: 'center', headerBg: 'bg-rose-950', defaultW: 102 },
];

const CHECKBOX_W = 36;
const SLNO_W = 44;

interface RowItem {
  rowKey: string;
  kind: 'member' | 'empty_unit';
  member?: Member;
  unit?: UnitNode;
  projectId: string;
  projectName: string;
  areaId: string;
  areaName: string;
  ageId: string;
  ageCode: string;
  ageOrder: number;
  groupId: string;
  groupLabel: string;
  groupNum: string;
  groupOrder: number;
  unitId: string;
  unitLabel: string;
  unitNum: string;
  unitOrder: number;
  orderNum: number;
  memberName: string;
  phone: string;
}

interface AdminStructureTableProps {
  hierarchy: HierarchyState;
  selectedMemberIds: Set<string>;
  onToggleMemberSelect: (id: string) => void;
  onSetSelectedMemberIds: (next: Set<string>) => void;
  onBulkShift: (members: Member[]) => void;
  onBulkDelete: (ids: string[], label: string) => void;
  onShiftOne: (member: Member) => void;
  onDeleteOne: (member: Member) => void;
  onSaveMemberInline: (id: string, patch: { name: string; order?: number; phone: string }) => Promise<void>;
  onSaveMemberLocation: (id: string, loc: MemberLocation | null) => Promise<void>;
}

export const AdminStructureTable: React.FC<AdminStructureTableProps> = ({
  hierarchy,
  selectedMemberIds,
  onToggleMemberSelect,
  onSetSelectedMemberIds,
  onBulkShift,
  onBulkDelete,
  onShiftOne,
  onDeleteOne,
  onSaveMemberInline,
  onSaveMemberLocation,
}) => {
  const [globalSearch, setGlobalSearch] = useState('');
  const [showEmptyUnits, setShowEmptyUnits] = useState(false);
  const [colSort, setColSort] = useState<{ key: SortableColKey; dir: 'asc' | 'desc' } | null>(null);

  const [fProject, setFProject] = useState('');
  const [fArea, setFArea] = useState('');
  const [fAge, setFAge] = useState('');
  const [fGroup, setFGroup] = useState('');
  const [fUnit, setFUnit] = useState('');
  const [fOrder, setFOrder] = useState('');
  const [fMember, setFMember] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [locTarget, setLocTarget] = useState<Member | null>(null);

  // Pin & session-only column resize (resets cleanly to defaults on refresh/reopen!)
  const [pinnedCols, setPinnedCols] = useState<ColKey[]>(['member']);
  const [manualWidths, setManualWidths] = useState<Partial<Record<ColKey, number>>>({});

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editOrder, setEditOrder] = useState('');
  const [editPhone, setEditPhone] = useState('');

  const { displayOrderById } = useMemo(
    () => computeHistoricalOrderMap(hierarchy.members),
    [hierarchy.members]
  );

  const projectMap = useMemo(() => new Map(hierarchy.projects.map((p) => [p.id, p])), [hierarchy.projects]);
  const areaMap = useMemo(() => new Map(hierarchy.areas.map((a) => [a.id, a])), [hierarchy.areas]);
  const ageMap = useMemo(() => new Map(hierarchy.ages.map((a) => [a.id, a])), [hierarchy.ages]);
  const groupMap = useMemo(() => new Map(hierarchy.groups.map((g) => [g.id, g])), [hierarchy.groups]);
  const unitMap = useMemo(() => new Map(hierarchy.units.map((u) => [u.id, u])), [hierarchy.units]);

  const allRows = useMemo<RowItem[]>(() => {
    const activeMembers = hierarchy.members.filter((m) => !m.deleted);
    const occupiedUnitIds = new Set(activeMembers.map((m) => m.unitId));

    const rows: RowItem[] = activeMembers.map((m) => {
      const p = projectMap.get(m.projectId);
      const a = areaMap.get(m.areaId);
      const ag = ageMap.get(m.ageId);
      const g = groupMap.get(m.groupId);
      const u = unitMap.get(m.unitId);
      const gInfo = g ? getNumberAndCustomName(g, 'group') : { num: '—', customName: '', compactLabel: '—' };
      const uInfo = u ? getNumberAndCustomName(u, 'unit') : { num: '—', customName: '', compactLabel: '—' };
      return {
        rowKey: `m_${m.id}`,
        kind: 'member',
        member: m,
        projectId: m.projectId,
        projectName: p?.name || '—',
        areaId: m.areaId,
        areaName: a?.name || '—',
        ageId: m.ageId,
        ageCode: ag ? getAgeShortCode(ag) : '—',
        ageOrder: getAgeOrderIndex(ag),
        groupId: m.groupId,
        groupLabel: gInfo.compactLabel,
        groupNum: gInfo.num,
        groupOrder: getGroupOrderIndex(g),
        unitId: m.unitId,
        unitLabel: uInfo.compactLabel,
        unitNum: uInfo.num,
        unitOrder: getUnitOrderIndex(u),
        orderNum: displayOrderById[m.id] || 0,
        memberName: m.name,
        phone: m.phone || '',
      };
    });

    if (showEmptyUnits) {
      hierarchy.units
        .filter((u) => !u.deleted && !occupiedUnitIds.has(u.id))
        .forEach((u) => {
          const p = projectMap.get(u.projectId);
          const a = areaMap.get(u.areaId);
          const ag = ageMap.get(u.ageId);
          const g = groupMap.get(u.groupId);
          const gInfo = g ? getNumberAndCustomName(g, 'group') : { num: '—', customName: '', compactLabel: '—' };
          const uInfo = getNumberAndCustomName(u, 'unit');
          rows.push({
            rowKey: `u_${u.id}`,
            kind: 'empty_unit',
            unit: u,
            projectId: u.projectId,
            projectName: p?.name || '—',
            areaId: u.areaId,
            areaName: a?.name || '—',
            ageId: u.ageId,
            ageCode: ag ? getAgeShortCode(ag) : '—',
            ageOrder: getAgeOrderIndex(ag),
            groupId: u.groupId,
            groupLabel: gInfo.compactLabel,
            groupNum: gInfo.num,
            groupOrder: getGroupOrderIndex(g),
            unitId: u.id,
            unitLabel: uInfo.compactLabel,
            unitNum: uInfo.num,
            unitOrder: getUnitOrderIndex(u),
            orderNum: 0,
            memberName: '(Empty Unit)',
            phone: '',
          });
        });
    }

    // Default canonical format order: Main Zion -> Zion -> Age -> Group -> Unit -> Order -> Name
    return rows.sort((x, y) => {
      const pCmp = x.projectName.localeCompare(y.projectName, undefined, { numeric: true, sensitivity: 'base' });
      if (pCmp !== 0) return pCmp;
      const aCmp = x.areaName.localeCompare(y.areaName, undefined, { numeric: true, sensitivity: 'base' });
      if (aCmp !== 0) return aCmp;
      if (x.ageOrder !== y.ageOrder) return x.ageOrder - y.ageOrder;
      if (x.groupOrder !== y.groupOrder) return x.groupOrder - y.groupOrder;
      if (x.unitOrder !== y.unitOrder) return x.unitOrder - y.unitOrder;
      if (x.kind !== y.kind) return x.kind === 'member' ? -1 : 1;
      if (x.orderNum !== y.orderNum) return (x.orderNum || 99999) - (y.orderNum || 99999);
      return x.memberName.localeCompare(y.memberName, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [hierarchy, showEmptyUnits, projectMap, areaMap, ageMap, groupMap, unitMap, displayOrderById]);

  const filterOpts = useMemo(() => {
    const projs = new Set<string>();
    const areas = new Set<string>();
    const ages = new Map<string, number>();
    const groups = new Set<string>();
    const units = new Set<string>();
    allRows.forEach((r) => {
      if (r.projectName !== '—') projs.add(r.projectName);
      if (r.areaName !== '—') areas.add(r.areaName);
      if (r.ageCode !== '—') ages.set(r.ageCode, r.ageOrder);
      if (r.groupNum !== '—') groups.add(stripPrefixNum(r.groupNum));
      if (r.unitNum !== '—') units.add(stripPrefixNum(r.unitNum));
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

  const hasFilters = Boolean(
    globalSearch.trim() || fProject || fArea || fAge || fGroup || fUnit || fOrder.trim() || fMember.trim() || fPhone.trim()
  );

  const clearAllFilters = () => {
    setGlobalSearch('');
    setFProject('');
    setFArea('');
    setFAge('');
    setFGroup('');
    setFUnit('');
    setFOrder('');
    setFMember('');
    setFPhone('');
    setColSort(null);
  };

  const visibleRows = useMemo(() => {
    let list = allRows;
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase();
      list = list.filter(
        (r) =>
          r.memberName.toLowerCase().includes(q) ||
          r.projectName.toLowerCase().includes(q) ||
          r.areaName.toLowerCase().includes(q) ||
          r.ageCode.toLowerCase().includes(q) ||
          r.groupLabel.toLowerCase().includes(q) ||
          r.unitLabel.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q)
      );
    }
    if (fProject) list = list.filter((r) => r.projectName === fProject);
    if (fArea) list = list.filter((r) => r.areaName === fArea);
    if (fAge) list = list.filter((r) => r.ageCode === fAge);
    if (fGroup) list = list.filter((r) => stripPrefixNum(r.groupNum) === fGroup);
    if (fUnit) list = list.filter((r) => stripPrefixNum(r.unitNum) === fUnit);
    if (fOrder.trim()) list = list.filter((r) => String(r.orderNum || '') === fOrder.trim());
    if (fMember.trim()) {
      const q = fMember.trim().toLowerCase();
      list = list.filter((r) => r.memberName.toLowerCase().includes(q));
    }
    if (fPhone.trim()) {
      const q = fPhone.trim().toLowerCase();
      list = list.filter((r) => r.phone.toLowerCase().includes(q));
    }
    if (fLocation === 'pinned') list = list.filter((r) => Boolean(r.member?.location));
    if (fLocation === 'none') list = list.filter((r) => r.kind === 'member' && !r.member?.location);

    if (!colSort) return list;
    const mult = colSort.dir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (colSort.key === 'project') cmp = a.projectName.localeCompare(b.projectName, undefined, { numeric: true });
      else if (colSort.key === 'area') cmp = a.areaName.localeCompare(b.areaName, undefined, { numeric: true });
      else if (colSort.key === 'age') cmp = a.ageOrder - b.ageOrder;
      else if (colSort.key === 'group') cmp = a.groupOrder - b.groupOrder;
      else if (colSort.key === 'unit') cmp = a.unitOrder - b.unitOrder;
      else if (colSort.key === 'order') cmp = (a.orderNum || 99999) - (b.orderNum || 99999);
      else if (colSort.key === 'member') cmp = a.memberName.localeCompare(b.memberName, undefined, { numeric: true });
      else if (colSort.key === 'phone') cmp = a.phone.localeCompare(b.phone, undefined, { numeric: true });
      else if (colSort.key === 'location') cmp = (a.member?.location ? 1 : 0) - (b.member?.location ? 1 : 0);
      return cmp * mult;
    });
  }, [allRows, globalSearch, fProject, fArea, fAge, fGroup, fUnit, fOrder, fMember, fPhone, fLocation, colSort]);

  const memberRowsVisible = useMemo(
    () => visibleRows.filter((r) => r.kind === 'member' && r.member).map((r) => r.member as Member),
    [visibleRows]
  );
  const allSelected =
    memberRowsVisible.length > 0 && memberRowsVisible.every((m) => selectedMemberIds.has(m.id));
  const toggleSelectAll = () => {
    if (allSelected) onSetSelectedMemberIds(new Set());
    else onSetSelectedMemberIds(new Set(memberRowsVisible.map((m) => m.id)));
  };

  const getColW = (col: ColMeta) => manualWidths[col.key] ?? col.defaultW;
  const hasCustomWidths = Object.keys(manualWidths).length > 0;

  const startResize = (key: ColKey, startX: number, initialW: number) => {
    const onMove = (clientX: number) => {
      const nextW = Math.min(460, Math.max(52, Math.round(initialW + (clientX - startX))));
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

  const togglePin = (key: ColKey) => {
    setPinnedCols((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const orderedCols = useMemo(() => {
    const pinnedSet = new Set(pinnedCols);
    const pinnedMetas = pinnedCols
      .map((k) => ALL_COLS.find((c) => c.key === k))
      .filter((x): x is ColMeta => Boolean(x));
    const unpinned = ALL_COLS.filter((c) => !pinnedSet.has(c.key));
    return [...pinnedMetas, ...unpinned];
  }, [pinnedCols]);

  const pinnedLeftOffsets = useMemo(() => {
    const map: Partial<Record<ColKey, number>> = {};
    let offset = CHECKBOX_W + SLNO_W;
    pinnedCols.forEach((k) => {
      map[k] = offset;
      const meta = ALL_COLS.find((c) => c.key === k);
      offset += meta ? getColW(meta) : 96;
    });
    return map;
  }, [pinnedCols, manualWidths]);

  const lastPinnedKey = pinnedCols.length > 0 ? pinnedCols[pinnedCols.length - 1] : null;

  const toggleSort = (key: SortableColKey) => {
    setColSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  return (
    <div className="space-y-2.5">
      {/* Compact Toolbar */}
      <div className="care-card rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search name, Zion, phone..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowEmptyUnits((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all ${
              showEmptyUnits
                ? 'bg-amber-100 border-amber-500 text-amber-900'
                : 'bg-emerald-50 border-emerald-400 text-emerald-900'
            }`}
          >
            {showEmptyUnits ? 'All Rows (incl. Empty Units)' : 'Active Members Only'}
          </button>

          {hasFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {selectedMemberIds.size > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  onBulkShift(hierarchy.members.filter((m) => !m.deleted && selectedMemberIds.has(m.id)))
                }
                className="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Shift ({selectedMemberIds.size})
              </button>
              <button
                type="button"
                onClick={() =>
                  onBulkDelete(
                    Array.from(selectedMemberIds),
                    `${selectedMemberIds.size} selected member(s)`
                  )
                }
                className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Trash ({selectedMemberIds.size})
              </button>
            </>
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
          {(pinnedCols.length !== 1 || pinnedCols[0] !== 'member') && (
            <button
              type="button"
              onClick={() => setPinnedCols(['member'])}
              className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-400 text-amber-900 text-[11px] font-extrabold cursor-pointer"
            >
              Reset Pins
            </button>
          )}
        </div>
      </div>

      {/* OPEN FULL-WIDTH TABLE (edge-to-edge, NO cramped box, drag-resize, pin, search, filter, sort) */}
      <div className="-mx-3 sm:-mx-6 lg:-mx-8 bg-white border-y-2 border-amber-400/70">
        <StickyTableScroll>
          <table className="w-full table-fixed text-xs border-collapse">
            <thead className="sticky top-0 z-40 shadow-md">
              <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 border-b-2 border-amber-400/70">
                <th
                  style={{ left: 0, width: `${CHECKBOX_W}px`, minWidth: `${CHECKBOX_W}px`, maxWidth: `${CHECKBOX_W}px` }}
                  className="sticky z-50 bg-indigo-950 px-1.5 py-2 text-center border-r border-amber-300/30"
                >
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 accent-amber-400 cursor-pointer"
                  />
                </th>
                <th
                  style={{ left: `${CHECKBOX_W}px`, width: `${SLNO_W}px`, minWidth: `${SLNO_W}px`, maxWidth: `${SLNO_W}px` }}
                  className={`sticky z-50 bg-indigo-950 px-1 py-2 text-center font-extrabold text-[10px] whitespace-nowrap ${
                    !lastPinnedKey ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-amber-300/30'
                  }`}
                >
                  Sl.No
                </th>
                {orderedCols.map((col) => {
                  const isPinned = pinnedCols.includes(col.key);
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
                          ? `sticky z-40 ${col.headerBg} ${
                              isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : ''
                            }`
                          : 'bg-transparent'
                      }`}
                    >
                      <div className={`flex items-center gap-0.5 pr-1 ${col.align === 'center' ? 'justify-center' : 'justify-between'}`}>
                        {col.key !== 'action' ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(col.key as SortableColKey)}
                            className="inline-flex items-center gap-0.5 hover:text-amber-200 cursor-pointer truncate min-w-0"
                            title={`Sort by ${col.label}`}
                          >
                            <span className="truncate">{col.label}</span>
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

              {/* Row 2: Column Filter & Search Row */}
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
                  const isPinned = pinnedCols.includes(col.key);
                  const isLastPinned = lastPinnedKey === col.key;
                  const leftPx = pinnedLeftOffsets[col.key];
                  const cls = isPinned
                    ? `sticky z-30 bg-purple-50 ${isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-200'}`
                    : 'border-r border-purple-200';
                  const inputCls =
                    'w-full px-1.5 py-1 rounded-md bg-white border border-purple-300 text-[10px] font-bold text-slate-800 outline-none focus:border-amber-500';
                  return (
                    <th key={`f-${col.key}`} style={isPinned ? { left: `${leftPx}px` } : undefined} className={`px-1.5 py-1.5 ${cls}`}>
                      {col.key === 'project' && (
                        <CuteSelect
                          value={fProject}
                          onChange={setFProject}
                          tone="pink"
                          size="xs"
                          menuTitle="Main Zion"
                          className="w-full"
                          options={[{ value: '', label: 'All' }, ...filterOpts.projects.map((p) => ({ value: p, label: p }))]}
                        />
                      )}
                      {col.key === 'area' && (
                        <CuteSelect
                          value={fArea}
                          onChange={setFArea}
                          tone="violet"
                          size="xs"
                          menuTitle="Zion"
                          className="w-full"
                          options={[{ value: '', label: 'All' }, ...filterOpts.areas.map((a) => ({ value: a, label: a }))]}
                        />
                      )}
                      {col.key === 'age' && (
                        <CuteSelect
                          value={fAge}
                          onChange={setFAge}
                          tone="sky"
                          size="xs"
                          align="center"
                          menuTitle="Age"
                          className="w-full"
                          options={[{ value: '', label: 'All' }, ...filterOpts.ages.map((a) => ({ value: a, label: a }))]}
                        />
                      )}
                      {col.key === 'group' && (
                        <CuteSelect
                          value={fGroup}
                          onChange={setFGroup}
                          tone="amber"
                          size="xs"
                          align="center"
                          menuTitle="Group"
                          className="w-full"
                          options={[{ value: '', label: 'All' }, ...filterOpts.groups.map((g) => ({ value: g, label: g, sublabel: `Group ${g}` }))]}
                        />
                      )}
                      {col.key === 'unit' && (
                        <CuteSelect
                          value={fUnit}
                          onChange={setFUnit}
                          tone="emerald"
                          size="xs"
                          align="center"
                          menuTitle="Unit"
                          className="w-full"
                          options={[{ value: '', label: 'All' }, ...filterOpts.units.map((u) => ({ value: u, label: u, sublabel: `Unit ${u}` }))]}
                        />
                      )}
                      {col.key === 'order' && (
                        <input
                          type="number"
                          min={1}
                          value={fOrder}
                          onChange={(e) => setFOrder(e.target.value)}
                          placeholder="#"
                          className={`${inputCls} text-center`}
                        />
                      )}
                      {col.key === 'member' && (
                        <input
                          type="text"
                          value={fMember}
                          onChange={(e) => setFMember(e.target.value)}
                          placeholder="Search member..."
                          className={inputCls}
                        />
                      )}
                      {col.key === 'phone' && (
                        <input
                          type="text"
                          value={fPhone}
                          onChange={(e) => setFPhone(e.target.value)}
                          placeholder="Phone..."
                          className={inputCls}
                        />
                      )}
                      {col.key === 'location' && (
                        <CuteSelect
                          value={fLocation}
                          onChange={setFLocation}
                          tone="pink"
                          size="xs"
                          align="center"
                          menuTitle="Location"
                          className="w-full"
                          options={[
                            { value: '', label: 'All' },
                            { value: 'pinned', label: 'Pinned' },
                            { value: 'none', label: 'No Pin' },
                          ]}
                        />
                      )}
                      {col.key === 'action' && hasFilters && (
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="w-full py-1 px-1 rounded bg-rose-100 border border-rose-400 text-rose-800 text-[10px] font-extrabold cursor-pointer"
                        >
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
                    No rows match the current filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r, idx) => {
                  const m = r.member;
                  const isEditing = Boolean(m && editingId === m.id);
                  const checked = Boolean(m && selectedMemberIds.has(m.id));
                  return (
                    <tr
                      key={r.rowKey}
                      className={`border-b border-purple-100 hover:bg-amber-50/40 ${
                        checked ? 'bg-pink-50/60' : r.kind === 'empty_unit' ? 'bg-slate-50/60 opacity-75' : ''
                      }`}
                    >
                      <td
                        style={{ left: 0, width: `${CHECKBOX_W}px`, minWidth: `${CHECKBOX_W}px` }}
                        className="sticky z-20 bg-white px-2 py-2 text-center border-r border-purple-100"
                      >
                        {m ? (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleMemberSelect(m.id)}
                            className="w-4 h-4 accent-amber-500 cursor-pointer"
                          />
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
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
                        const isPinned = pinnedCols.includes(col.key);
                        const isLastPinned = lastPinnedKey === col.key;
                        const leftPx = pinnedLeftOffsets[col.key];
                        const wPx = getColW(col);
                        const stickyCls = isPinned
                          ? `sticky z-20 bg-white ${
                              isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-100'
                            }`
                          : 'border-r border-purple-100';

                        let cell: React.ReactNode = null;
                        if (col.key === 'project') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-pink-50 border border-pink-300 text-pink-800 font-extrabold text-[11px] inline-block max-w-full whitespace-normal break-words leading-tight">
                              {r.projectName}
                            </span>
                          );
                        } else if (col.key === 'area') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-300 text-violet-800 font-extrabold text-[11px] inline-block max-w-full whitespace-normal break-words leading-tight">
                              {r.areaName}
                            </span>
                          );
                        } else if (col.key === 'age') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-300 text-sky-900 font-extrabold text-[11px]">
                              {r.ageCode}
                            </span>
                          );
                        } else if (col.key === 'group') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-400 text-amber-900 font-extrabold text-[11px] inline-block max-w-full whitespace-normal break-words leading-tight">
                              {r.groupLabel}
                            </span>
                          );
                        } else if (col.key === 'unit') {
                          cell = (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-400 text-emerald-900 font-extrabold text-[11px] inline-block max-w-full whitespace-normal break-words leading-tight">
                              {r.unitLabel}
                            </span>
                          );
                        } else if (col.key === 'order') {
                          cell = isEditing ? (
                            <input
                              type="number"
                              min={1}
                              value={editOrder}
                              onChange={(e) => setEditOrder(e.target.value)}
                              className="w-full px-1 py-1 rounded bg-sky-50 border border-sky-400 text-center text-xs font-extrabold outline-none"
                            />
                          ) : (
                            <span className="font-extrabold text-sky-800 text-[11px]">
                              {r.orderNum || '—'}
                            </span>
                          );
                        } else if (col.key === 'member') {
                          cell = isEditing ? (
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              autoFocus
                              className="w-full px-2 py-1 rounded bg-white border border-pink-400 text-xs font-bold outline-none"
                            />
                          ) : (
                            <span
                              className={`block whitespace-normal break-words leading-snug font-extrabold ${
                                r.kind === 'empty_unit' ? 'text-slate-400 italic' : 'text-slate-900'
                              }`}
                            >
                              {r.memberName}
                            </span>
                          );
                        } else if (col.key === 'phone') {
                          cell = isEditing ? (
                            <input
                              type="tel"
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                              placeholder="Phone..."
                              className="w-full px-2 py-1 rounded bg-white border border-emerald-400 text-[11px] font-bold outline-none"
                            />
                          ) : r.phone ? (
                            <a
                              href={`tel:${r.phone.replace(/[^+\d]/g, '')}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 border border-emerald-500 text-emerald-800 font-extrabold text-[11px]"
                            >
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{r.phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400 font-bold">—</span>
                          );
                        } else if (col.key === 'location' && m) {
                          const loc = m.location;
                          cell = loc ? (
                            <div className="inline-flex items-center gap-1">
                              <a
                                href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-100 border border-sky-500 text-sky-900 font-extrabold text-[11px]"
                                title={loc.label || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`}
                              >
                                <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
                                <span className="truncate max-w-[54px]">{loc.label || 'Map'}</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => setLocTarget(m)}
                                className="p-1 rounded text-slate-600 hover:text-violet-700 hover:bg-violet-50 cursor-pointer"
                                title="Edit pin"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setLocTarget(m)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-400 text-rose-800 font-extrabold text-[10px] cursor-pointer"
                            >
                              <MapPin className="w-3 h-3" />
                              Add Pin
                            </button>
                          );
                        } else if (col.key === 'action' && m) {
                          cell = isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!editName.trim()) return;
                                  const n = parseInt(editOrder, 10);
                                  await onSaveMemberInline(m.id, {
                                    name: editName.trim(),
                                    phone: editPhone.trim(),
                                    ...(Number.isFinite(n) && n > 0 ? { order: n } : {}),
                                  });
                                  setEditingId(null);
                                }}
                                className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="p-1.5 rounded-lg bg-slate-200 text-slate-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onShiftOne(m)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                                title="Shift"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(m.id);
                                  setEditName(m.name);
                                  setEditOrder(r.orderNum > 0 ? String(r.orderNum) : '');
                                  setEditPhone(m.phone || '');
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-violet-600 hover:bg-violet-50 cursor-pointer"
                                title="Edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteOne(m)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Move to Trash"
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

      <LocationPickerModal
        open={Boolean(locTarget)}
        memberName={locTarget?.name || ''}
        initialLocation={locTarget?.location}
        onSave={async (loc) => {
          if (!locTarget) return;
          await onSaveMemberLocation(locTarget.id, loc);
        }}
        onClose={() => setLocTarget(null)}
      />
    </div>
  );
};
