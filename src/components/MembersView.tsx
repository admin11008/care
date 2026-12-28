import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useCare } from '../context/CareContext';
import { createMember, shiftMembersToUnit, softDeleteMembers, updateMember } from '../services/careService';
import type { Member, UnitNode } from '../types/care';
import { formatNodeWithIdentity, getNextMemberOrder } from '../utils/ordering';
import { getMemberHierarchyFields, getMemberPathLabel } from '../utils/scope';
import { ConfirmDialog } from './ConfirmDialog';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { ShiftMembersModal } from './ShiftMembersModal';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import {
  ArrowRightLeft,
  ArrowUpDown,
  Check,
  Edit3,
  Phone,
  Pin,
  PinOff,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

type MemberColKey =
  | 'member'
  | 'project'
  | 'area'
  | 'age'
  | 'group'
  | 'unit'
  | 'order'
  | 'phone'
  | 'action';

interface MemberColMeta {
  key: MemberColKey;
  label: string;
  align: 'left' | 'center';
  headerBg: string;
  defaultW: number;
}

const ALL_MEMBER_COLS: MemberColMeta[] = [
  { key: 'member', label: 'Member', align: 'left', headerBg: 'bg-indigo-950', defaultW: 165 },
  { key: 'project', label: 'Main Zion', align: 'left', headerBg: 'bg-purple-950', defaultW: 112 },
  { key: 'area', label: 'Zion', align: 'left', headerBg: 'bg-purple-900', defaultW: 110 },
  { key: 'age', label: 'Age', align: 'center', headerBg: 'bg-indigo-900', defaultW: 86 },
  { key: 'group', label: 'Group', align: 'center', headerBg: 'bg-amber-900', defaultW: 84 },
  { key: 'unit', label: 'Unit', align: 'center', headerBg: 'bg-emerald-950', defaultW: 80 },
  { key: 'order', label: 'Order', align: 'center', headerBg: 'bg-sky-950', defaultW: 84 },
  { key: 'phone', label: 'Phone', align: 'left', headerBg: 'bg-slate-900', defaultW: 124 },
  { key: 'action', label: 'Action', align: 'center', headerBg: 'bg-rose-950', defaultW: 118 },
];

const PINNED_STORAGE_KEY = 'care_members_pinned_cols';
const CHECKBOX_COL_W = 42;

function loadPinnedCols(): MemberColKey[] {
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return ['member'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const validKeys = new Set<string>(ALL_MEMBER_COLS.map((c) => c.key));
      return parsed.filter((k): k is MemberColKey => typeof k === 'string' && validKeys.has(k));
    }
  } catch {}
  return ['member'];
}

interface MembersViewProps {
  scope: ScopeSelection;
}

export const MembersView: React.FC<MembersViewProps> = ({ scope }) => {
  const { careUser, scopedHierarchy, fullHierarchy } = useCare();
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'format' | 'asc' | 'desc'>('format');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [showAdd, setShowAdd] = useState(false);

  // Selection for bulk delete / shift
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shiftTargets, setShiftTargets] = useState<Member[]>([]);

  // Confirm Dialog
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    message: string;
    onConfirm: () => Promise<void>;
  }>({ open: false, message: '', onConfirm: async () => {} });

  // Add form cascading select state (Main Zion -> Zion -> Age -> Group -> Unit)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [addOrder, setAddOrder] = useState<string>('');
  const [addProjectId, setAddProjectId] = useState('');
  const [addAreaId, setAddAreaId] = useState('');
  const [addAgeId, setAddAgeId] = useState('');
  const [addGroupId, setAddGroupId] = useState('');
  const [addUnitId, setAddUnitId] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline edit state (including direct Group / Unit / Order edit in table!)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editOrder, setEditOrder] = useState<string>('');
  const [editGroupId, setEditGroupId] = useState<string>('');
  const [editUnitId, setEditUnitId] = useState<string>('');

  // Pinned columns state (all columns pinnable; pinned stay left, unpinned scroll right)
  const [pinnedCols, setPinnedCols] = useState<MemberColKey[]>(loadPinnedCols);
  const headerRefs = useRef<Partial<Record<MemberColKey, HTMLTableCellElement | null>>>({});
  const [colWidths, setColWidths] = useState<Partial<Record<MemberColKey, number>>>({});

  const canManage = Boolean(careUser && (careUser.role === 'admin' || careUser.canAddMembers));

  const togglePinCol = (key: MemberColKey) => {
    setPinnedCols((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const resetPins = () => {
    setPinnedCols(['member']);
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(['member']));
    } catch {}
  };

  const availableColMetas = useMemo(
    () => ALL_MEMBER_COLS.filter((c) => c.key !== 'action' || canManage),
    [canManage]
  );

  const visiblePinnedCols = useMemo(
    () => pinnedCols.filter((k) => availableColMetas.some((c) => c.key === k)),
    [pinnedCols, availableColMetas]
  );

  const orderedCols = useMemo(() => {
    const pinnedSet = new Set(visiblePinnedCols);
    const pinnedMetas = visiblePinnedCols
      .map((k) => availableColMetas.find((c) => c.key === k))
      .filter((x): x is MemberColMeta => Boolean(x));
    const unpinnedMetas = availableColMetas.filter((c) => !pinnedSet.has(c.key));
    return [...pinnedMetas, ...unpinnedMetas];
  }, [availableColMetas, visiblePinnedCols]);

  const pinnedLeftOffsets = useMemo(() => {
    const map: Partial<Record<MemberColKey, number>> = {};
    let offset = canManage ? CHECKBOX_COL_W : 0;
    visiblePinnedCols.forEach((k) => {
      map[k] = offset;
      const meta = ALL_MEMBER_COLS.find((c) => c.key === k);
      offset += colWidths[k] ?? meta?.defaultW ?? 120;
    });
    return map;
  }, [visiblePinnedCols, colWidths, canManage]);

  const lastPinnedColKey =
    visiblePinnedCols.length > 0 ? visiblePinnedCols[visiblePinnedCols.length - 1] : null;

  const availableUnits = useMemo(() => {
    return scopedHierarchy.units.filter((u) => {
      if (scope.projectId !== 'all' && u.projectId !== scope.projectId) return false;
      if (scope.areaId !== 'all' && u.areaId !== scope.areaId) return false;
      if (scope.ageId !== 'all' && u.ageId !== scope.ageId) return false;
      if (scope.groupId !== 'all' && u.groupId !== scope.groupId) return false;
      if (scope.unitId !== 'all' && u.id !== scope.unitId) return false;
      return true;
    });
  }, [scopedHierarchy.units, scope]);

  const members = useMemo(() => {
    let list = filterMembersByScope(scopedHierarchy.members, scope);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.phone || '').toLowerCase().includes(q) ||
          getMemberPathLabel(m, fullHierarchy).toLowerCase().includes(q)
      );
    }
    if (sortOrder === 'format') return list;
    return [...list].sort((a, b) =>
      sortOrder === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
    );
  }, [scopedHierarchy.members, scope, search, sortOrder, fullHierarchy]);

  const unitCounts = useMemo(() => {
    return availableUnits.map((u) => ({
      unit: u,
      count: members.filter((m) => m.unitId === u.id).length,
      area: fullHierarchy.areas.find((a) => a.id === u.areaId)?.name || '—',
      group: fullHierarchy.groups.find((g) => g.id === u.groupId)?.name || '—',
    }));
  }, [availableUnits, members, fullHierarchy]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = members.length > 0 && members.every((m) => selectedIds.has(m.id));
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(members.map((m) => m.id)));
    }
  };

  const askMoveToTrash = (ids: string[], label: string) => {
    if (!careUser || ids.length === 0) return;
    setConfirmState({
      open: true,
      message: `Move ${label} to Trash? You can restore anytime from Admin → Trash.`,
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, open: false }));
        await softDeleteMembers(ids, careUser.uid);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      },
    });
  };

  const addAreas = useMemo(
    () => scopedHierarchy.areas.filter((a) => !addProjectId || a.projectId === addProjectId),
    [scopedHierarchy.areas, addProjectId]
  );
  const addAges = useMemo(
    () => scopedHierarchy.ages.filter((ag) => !addAreaId || ag.areaId === addAreaId),
    [scopedHierarchy.ages, addAreaId]
  );
  const addGroups = useMemo(
    () => scopedHierarchy.groups.filter((g) => !addAgeId || g.ageId === addAgeId),
    [scopedHierarchy.groups, addAgeId]
  );
  const addUnits = useMemo(
    () => scopedHierarchy.units.filter((u) => !addGroupId || u.groupId === addGroupId),
    [scopedHierarchy.units, addGroupId]
  );

  const initAddSelects = () => {
    const p =
      (scope.projectId !== 'all' ? scope.projectId : scopedHierarchy.projects[0]?.id) || '';
    const a =
      (scope.areaId !== 'all'
        ? scope.areaId
        : scopedHierarchy.areas.find((x) => x.projectId === p)?.id) || '';
    const ag =
      (scope.ageId !== 'all'
        ? scope.ageId
        : scopedHierarchy.ages.find((x) => x.areaId === a)?.id) || '';
    const g =
      (scope.groupId !== 'all'
        ? scope.groupId
        : scopedHierarchy.groups.find((x) => x.ageId === ag)?.id) || '';
    const u =
      (scope.unitId !== 'all'
        ? scope.unitId
        : scopedHierarchy.units.find((x) => x.groupId === g)?.id) || '';
    setAddProjectId(p);
    setAddAreaId(a);
    setAddAgeId(ag);
    setAddGroupId(g);
    setAddUnitId(u);
    setAddOrder(u ? String(getNextMemberOrder(fullHierarchy.members, u)) : '1');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !name.trim()) return;
    const unit = scopedHierarchy.units.find((u) => u.id === addUnitId);
    if (!unit) return;

    const parsedOrder = parseInt(addOrder, 10);
    const finalOrder =
      Number.isFinite(parsedOrder) && parsedOrder > 0
        ? parsedOrder
        : getNextMemberOrder(fullHierarchy.members, unit.id);

    setSaving(true);
    try {
      await createMember(
        {
          name: name.trim(),
          order: finalOrder,
          phone: phone.trim(),
          notes: notes.trim(),
          projectId: unit.projectId,
          areaId: unit.areaId,
          ageId: unit.ageId,
          groupId: unit.groupId,
          unitId: unit.id,
        },
        careUser.uid
      );
      setName('');
      setPhone('');
      setNotes('');
      setAddOrder(String(Math.max(finalOrder + 1, getNextMemberOrder(fullHierarchy.members, unit.id) + 1)));
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (m: Member) => {
    setEditingId(m.id);
    setEditName(m.name);
    setEditPhone(m.phone || '');
    setEditOrder(typeof m.order === 'number' && m.order > 0 ? String(m.order) : '');
    setEditGroupId(m.groupId);
    setEditUnitId(m.unitId);
  };

  const saveEdit = async (m: Member) => {
    if (!editName.trim()) return;
    const parsedOrder = parseInt(editOrder, 10);
    const targetUnit =
      fullHierarchy.units.find((u) => u.id === editUnitId) ||
      fullHierarchy.units.find((u) => u.id === m.unitId);
    const patch: Partial<Member> = {
      name: editName.trim(),
      phone: editPhone.trim(),
    };
    if (Number.isFinite(parsedOrder) && parsedOrder > 0) {
      patch.order = parsedOrder;
    }
    if (targetUnit && targetUnit.id !== m.unitId) {
      patch.projectId = targetUnit.projectId;
      patch.areaId = targetUnit.areaId;
      patch.ageId = targetUnit.ageId;
      patch.groupId = targetUnit.groupId;
      patch.unitId = targetUnit.id;
      if (!(Number.isFinite(parsedOrder) && parsedOrder > 0)) {
        patch.order = getNextMemberOrder(fullHierarchy.members, targetUnit.id);
      }
    }
    await updateMember(m.id, patch);
    setEditingId(null);
  };

  // Dynamically measure rendered column widths so stacked pinned left offsets never overlap
  useLayoutEffect(() => {
    if (viewMode !== 'table') return;
    const measure = () => {
      const next: Partial<Record<MemberColKey, number>> = {};
      availableColMetas.forEach((col) => {
        const el = headerRefs.current[col.key];
        if (el) {
          const w = Math.ceil(el.getBoundingClientRect().width);
          if (w > 0) next[col.key] = w;
        }
      });
      setColWidths((prev) => {
        let changed = false;
        for (const col of availableColMetas) {
          if (next[col.key] && next[col.key] !== prev[col.key]) {
            changed = true;
            break;
          }
        }
        return changed ? { ...prev, ...next } : prev;
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [viewMode, availableColMetas, visiblePinnedCols, members.length]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="care-card rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 text-white flex items-center justify-center shadow-md shadow-pink-200">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-800">Members Directory</h2>
            <p className="text-xs text-slate-500 font-medium">
              <span className="font-bold text-pink-600">{members.length}</span> members
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search name, phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-44 pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-medium outline-none focus:border-pink-400"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setSortOrder((s) => (s === 'format' ? 'asc' : s === 'asc' ? 'desc' : 'format'))
            }
            className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 hover:border-pink-200 flex items-center gap-1.5 cursor-pointer"
            title="Switch list sorting"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
            {sortOrder === 'format' ? 'Format Order' : sortOrder === 'asc' ? 'A → Z' : 'Z → A'}
          </button>
          <ViewModeBar value={viewMode} onChange={setViewMode} />

          {canManage && selectedIds.size > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setShiftTargets(members.filter((m) => selectedIds.has(m.id)))
                }
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Shift ({selectedIds.size})
              </button>
              <button
                type="button"
                onClick={() =>
                  askMoveToTrash(
                    Array.from(selectedIds),
                    `${selectedIds.size} selected member(s)`
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete ({selectedIds.size})
              </button>
            </>
          )}

          {canManage ? (
            <button
              type="button"
              onClick={() => {
                initAddSelects();
                setShowAdd((v) => !v);
              }}
              className="care-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Add Member
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-700">
              <ShieldAlert className="w-3.5 h-3.5" />
              Add Member: Admin permission needed
            </span>
          )}
        </div>
      </div>

      {/* Add Member Form */}
      {showAdd && canManage && (
        <form
          onSubmit={handleCreate}
          className="care-card rounded-3xl p-5 border-2 border-pink-200 animate-pop space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-pink-600 flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              Add New Member
            </h3>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="p-1 rounded-lg hover:bg-pink-50 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {scopedHierarchy.units.length === 0 ? (
            <p className="text-xs text-rose-600 font-semibold">
              No Units exist in this scope yet. Ask Admin to create a Unit first.
            </p>
          ) : (
            <div className="space-y-3">
              {/* Cascading Select Boxes: Zion -> Area -> Age -> Group -> Unit */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                <div>
                  <label className="text-[10px] font-extrabold text-pink-600 uppercase">Main Zion</label>
                  <select
                    value={addProjectId}
                    onChange={(e) => {
                      const p = e.target.value;
                      setAddProjectId(p);
                      const a = scopedHierarchy.areas.find((x) => x.projectId === p)?.id || '';
                      setAddAreaId(a);
                      const ag = scopedHierarchy.ages.find((x) => x.areaId === a)?.id || '';
                      setAddAgeId(ag);
                      const g = scopedHierarchy.groups.find((x) => x.ageId === ag)?.id || '';
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                    }}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold outline-none focus:border-pink-400"
                  >
                    {scopedHierarchy.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-violet-600 uppercase">Zion</label>
                  <select
                    value={addAreaId}
                    onChange={(e) => {
                      const a = e.target.value;
                      setAddAreaId(a);
                      const ag = scopedHierarchy.ages.find((x) => x.areaId === a)?.id || '';
                      setAddAgeId(ag);
                      const g = scopedHierarchy.groups.find((x) => x.ageId === ag)?.id || '';
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                    }}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold outline-none focus:border-violet-400"
                  >
                    {addAreas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-sky-600 uppercase">Age</label>
                  <select
                    value={addAgeId}
                    onChange={(e) => {
                      const ag = e.target.value;
                      setAddAgeId(ag);
                      const g = scopedHierarchy.groups.find((x) => x.ageId === ag)?.id || '';
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                    }}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold outline-none focus:border-sky-400"
                  >
                    {addAges.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-amber-600 uppercase">Group</label>
                  <select
                    value={addGroupId}
                    onChange={(e) => {
                      const g = e.target.value;
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                      setAddOrder(u ? String(getNextMemberOrder(fullHierarchy.members, u)) : '1');
                    }}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold outline-none focus:border-amber-400"
                  >
                    {addGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {formatNodeWithIdentity(g, 'group')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-emerald-600 uppercase">Unit</label>
                  <select
                    value={addUnitId}
                    onChange={(e) => {
                      const u = e.target.value;
                      setAddUnitId(u);
                      setAddOrder(u ? String(getNextMemberOrder(fullHierarchy.members, u)) : '1');
                    }}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold outline-none focus:border-emerald-400"
                  >
                    {addUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {formatNodeWithIdentity(u, 'unit')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="sm:col-span-1">
                  <label className="text-[10px] font-extrabold text-sky-700 uppercase">
                    Order #
                  </label>
                  <input
                    type="number"
                    min={1}
                    placeholder="Auto"
                    value={addOrder}
                    onChange={(e) => setAddOrder(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-extrabold text-sky-800 outline-none focus:border-sky-400"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] font-extrabold text-slate-600 uppercase">
                    Member Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-slate-500 uppercase">Phone</label>
                  <input
                    type="tel"
                    placeholder="Optional phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={saving || !addUnitId}
                    className="w-full care-btn-primary py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Member'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Selection Helper Bar for Grid/List */}
      {canManage && members.length > 0 && (viewMode === 'grid' || viewMode === 'list') && (
        <div className="flex items-center justify-between px-2 text-xs font-bold text-slate-500">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              className="w-4 h-4 accent-pink-500 cursor-pointer"
            />
            Select All ({members.length})
          </label>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-pink-600 hover:underline cursor-pointer"
            >
              Clear selection
            </button>
          )}
        </div>
      )}

      {/* Views */}
      {members.length === 0 ? (
        <div className="care-card rounded-3xl p-10 text-center">
          <p className="text-sm font-bold text-slate-500">No members found in this scope.</p>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW: Every column has Pin/Unpin! Pinned stay on left; unpinned scroll horizontally. */
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-bold text-slate-500">
            <span className="flex items-center gap-1.5">
              <Pin className="w-3.5 h-3.5 text-amber-600" />
              {visiblePinnedCols.length > 0 ? (
                <>
                  Pinned left:{' '}
                  <strong className="text-slate-800">
                    {visiblePinnedCols
                      .map((k) => ALL_MEMBER_COLS.find((c) => c.key === k)?.label)
                      .filter(Boolean)
                      .join(', ')}
                  </strong>
                </>
              ) : (
                'Click the pin icon on any column header to keep it fixed on the left.'
              )}
            </span>
            {(visiblePinnedCols.length !== 1 || visiblePinnedCols[0] !== 'member') && (
              <button
                type="button"
                onClick={resetPins}
                className="text-amber-700 hover:underline font-extrabold cursor-pointer"
              >
                Reset Pins
              </button>
            )}
          </div>

          <div className="rounded-3xl bg-white border-2 border-purple-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto care-scroll">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 border-b-2 border-amber-400/70">
                    {canManage && (
                      <th
                        style={{
                          left: 0,
                          width: `${CHECKBOX_COL_W}px`,
                          minWidth: `${CHECKBOX_COL_W}px`,
                        }}
                        className={`sticky z-40 bg-indigo-950 px-2.5 py-3 text-center ${
                          !lastPinnedColKey ? 'sticky-col-shadow border-r-2 border-amber-400/80' : 'border-r border-amber-300/30'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 accent-amber-400 cursor-pointer"
                        />
                      </th>
                    )}
                    {orderedCols.map((col) => {
                      const isPinned = visiblePinnedCols.includes(col.key);
                      const isLastPinned = lastPinnedColKey === col.key;
                      const leftPx = pinnedLeftOffsets[col.key];
                      const measuredW = colWidths[col.key];
                      return (
                        <th
                          key={col.key}
                          ref={(el) => {
                            headerRefs.current[col.key] = el;
                          }}
                          style={
                            isPinned
                              ? {
                                  left: `${leftPx}px`,
                                  minWidth: `${Math.max(col.defaultW, measuredW ?? 0)}px`,
                                }
                              : { minWidth: `${col.defaultW}px` }
                          }
                          className={`px-3 py-2.5 font-extrabold whitespace-nowrap border-r border-amber-300/30 ${
                            col.align === 'center' ? 'text-center' : 'text-left'
                          } ${
                            isPinned
                              ? `sticky z-30 ${col.headerBg} ${
                                  isLastPinned
                                    ? 'sticky-col-shadow border-r-2 border-amber-400'
                                    : ''
                                }`
                              : ''
                          }`}
                        >
                          <div
                            className={`flex items-center gap-1.5 ${
                              col.align === 'center' ? 'justify-center' : 'justify-between'
                            }`}
                          >
                            <span>{col.label}</span>
                            <button
                              type="button"
                              onClick={() => togglePinCol(col.key)}
                              title={isPinned ? `Unpin ${col.label}` : `Pin ${col.label} to left`}
                              aria-label={isPinned ? `Unpin ${col.label}` : `Pin ${col.label} to left`}
                              className={`p-1 rounded-lg border transition-all cursor-pointer shrink-0 ${
                                isPinned
                                  ? 'bg-amber-400/25 border-amber-300 text-amber-200 hover:bg-amber-400/40'
                                  : 'bg-white/10 border-white/25 text-amber-100/70 hover:text-amber-200 hover:border-amber-300/70'
                              }`}
                            >
                              {isPinned ? (
                                <Pin className="w-3 h-3" />
                              ) : (
                                <PinOff className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => {
                    const f = getMemberHierarchyFields(m, fullHierarchy);
                    const isEditing = editingId === m.id;
                    const checked = selectedIds.has(m.id);
                    return (
                      <tr
                        key={m.id}
                        className={`border-b border-purple-50 hover:bg-amber-50/40 ${
                          checked ? 'bg-pink-50/60' : ''
                        }`}
                      >
                        {canManage && (
                          <td
                            style={{
                              left: 0,
                              width: `${CHECKBOX_COL_W}px`,
                              minWidth: `${CHECKBOX_COL_W}px`,
                            }}
                            className={`sticky z-20 bg-white px-2.5 py-2.5 text-center border-r border-purple-100 ${
                              !lastPinnedColKey ? 'sticky-col-shadow border-r-2 border-amber-400' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelect(m.id)}
                              className="w-4 h-4 accent-amber-500 cursor-pointer"
                            />
                          </td>
                        )}
                        {orderedCols.map((col) => {
                          const isPinned = visiblePinnedCols.includes(col.key);
                          const isLastPinned = lastPinnedColKey === col.key;
                          const leftPx = pinnedLeftOffsets[col.key];
                          const stickyClasses = isPinned
                            ? `sticky z-20 bg-white ${
                                isLastPinned
                                  ? 'sticky-col-shadow border-r-2 border-amber-400'
                                  : 'border-r border-purple-100'
                              }`
                            : 'border-r border-purple-100';

                          let content: React.ReactNode = null;
                          if (col.key === 'member') {
                            content = isEditing ? (
                              <input
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="px-2 py-1 rounded-lg border border-pink-300 text-xs font-bold outline-none w-32"
                              />
                            ) : (
                              <span className="font-extrabold text-slate-800">{m.name}</span>
                            );
                          } else if (col.key === 'project') {
                            content = (
                              <span className="px-2 py-0.5 rounded-md bg-pink-50 text-pink-700 font-bold text-[11px]">
                                {f.project}
                              </span>
                            );
                          } else if (col.key === 'area') {
                            content = (
                              <span className="px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 font-bold text-[11px]">
                                {f.area}
                              </span>
                            );
                          } else if (col.key === 'age') {
                            content = (
                              <span
                                className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 font-extrabold text-[11px]"
                                title={f.ageFull}
                              >
                                {f.age}
                              </span>
                            );
                          } else if (col.key === 'group') {
                            const rowGroups = (
                              careUser?.role === 'admin' ? fullHierarchy.groups : scopedHierarchy.groups
                            ).filter((g) => g.ageId === m.ageId && !g.deleted);
                            content = isEditing ? (
                              <select
                                value={editGroupId}
                                onChange={(e) => {
                                  const ng = e.target.value;
                                  setEditGroupId(ng);
                                  const firstU = (
                                    careUser?.role === 'admin'
                                      ? fullHierarchy.units
                                      : scopedHierarchy.units
                                  ).find((u) => u.groupId === ng && !u.deleted);
                                  if (firstU) setEditUnitId(firstU.id);
                                }}
                                className="px-1.5 py-1 rounded-lg border border-amber-400 text-[11px] font-extrabold outline-none"
                              >
                                {rowGroups.map((g) => (
                                  <option key={g.id} value={g.id}>
                                    {formatNodeWithIdentity(g, 'group')}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 font-extrabold text-[11px]"
                                title={
                                  f.groupFull !== f.group ? `${f.groupFull} (${f.group})` : f.groupFull
                                }
                              >
                                {f.group}
                              </span>
                            );
                          } else if (col.key === 'unit') {
                            const targetGroupId = isEditing ? editGroupId : m.groupId;
                            const rowUnits = (
                              careUser?.role === 'admin' ? fullHierarchy.units : scopedHierarchy.units
                            ).filter((u) => u.groupId === targetGroupId && !u.deleted);
                            content = isEditing ? (
                              <select
                                value={editUnitId}
                                onChange={(e) => setEditUnitId(e.target.value)}
                                className="px-1.5 py-1 rounded-lg border border-emerald-400 text-[11px] font-extrabold outline-none"
                              >
                                {rowUnits.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {formatNodeWithIdentity(u, 'unit')}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-800 font-extrabold text-[11px]"
                                title={f.unitFull !== f.unit ? `${f.unitFull} (${f.unit})` : f.unitFull}
                              >
                                {f.unit}
                              </span>
                            );
                          } else if (col.key === 'order') {
                            content = canManage ? (
                              <InlineOrderInput
                                value={m.order}
                                onSave={async (nextNum) => {
                                  if (nextNum === m.order) return;
                                  await updateMember(m.id, { order: nextNum });
                                }}
                              />
                            ) : (
                              <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-sky-100 border border-sky-300 text-sky-900 font-extrabold text-[11px]">
                                {typeof m.order === 'number' && m.order > 0 ? m.order : '—'}
                              </span>
                            );
                          } else if (col.key === 'phone') {
                            content = isEditing ? (
                              <input
                                value={editPhone}
                                onChange={(e) => setEditPhone(e.target.value)}
                                placeholder="Phone"
                                className="px-2 py-1 rounded-lg border border-purple-200 text-xs outline-none w-28"
                              />
                            ) : (
                              <span className="text-slate-600">{m.phone || '—'}</span>
                            );
                          } else if (col.key === 'action') {
                            content = isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => saveEdit(m)}
                                  className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="p-1.5 rounded-lg bg-slate-200 border border-slate-400 text-slate-700 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setShiftTargets([m])}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                                  title="Shift to another Unit/Zion"
                                >
                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEdit(m)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-violet-600 hover:bg-violet-50 cursor-pointer"
                                  title="Edit"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => askMoveToTrash([m.id], `"${m.name}"`)}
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
                              style={isPinned ? { left: `${leftPx}px` } : undefined}
                              className={`px-3 py-2.5 whitespace-nowrap ${
                                col.align === 'center' ? 'text-center' : 'text-left'
                              } ${stickyClasses}`}
                            >
                              {content}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {members.map((m, idx) => {
            const avatarColors = [
              'from-pink-500 to-rose-400',
              'from-violet-500 to-purple-400',
              'from-sky-500 to-blue-400',
              'from-emerald-500 to-teal-400',
              'from-amber-500 to-orange-400',
            ];
            const color = avatarColors[idx % avatarColors.length];
            const isEditing = editingId === m.id;
            const checked = selectedIds.has(m.id);

            return (
              <div
                key={m.id}
                className={`care-card rounded-2xl p-4 flex items-start justify-between gap-2.5 transition-all ${
                  checked ? 'border-pink-400 bg-pink-50/40' : 'hover:border-pink-200'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {canManage && (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(m.id)}
                      className="w-4 h-4 mt-2 accent-pink-500 cursor-pointer shrink-0"
                    />
                  )}
                  <div
                    className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${color} text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm`}
                  >
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg border border-pink-300 text-xs font-bold outline-none"
                        />
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="Phone"
                          className="w-full px-2.5 py-1 rounded-lg border border-purple-200 text-xs outline-none"
                        />
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-extrabold text-slate-800 truncate flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-sky-900 text-[10px] font-extrabold shrink-0">
                        {typeof m.order === 'number' && m.order > 0 ? `#${m.order}` : '—'}
                      </span>
                      <span className="truncate">{m.name}</span>
                    </p>
                        <MemberHierarchyBadges member={m} hierarchy={fullHierarchy} compact />
                        {m.phone && (
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-1.5">
                            <Phone className="w-3 h-3 text-emerald-500" />
                            {m.phone}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1 shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => saveEdit(m)}
                          className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 rounded-lg bg-slate-200 border border-slate-400 text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                              <button
                                type="button"
                                onClick={() => setShiftTargets([m])}
                                className="p-1.5 rounded-lg text-slate-600 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                                title="Shift"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(m)}
                                className="p-1.5 rounded-lg text-slate-600 hover:text-violet-600 hover:bg-violet-50 cursor-pointer"
                                title="Edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => askMoveToTrash([m.id], `"${m.name}"`)}
                                className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Move to Trash"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div className="care-card rounded-3xl divide-y divide-purple-50 overflow-hidden">
          {members.map((m) => {
            const checked = selectedIds.has(m.id);
            return (
              <div
                key={m.id}
                className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-pink-50/40 ${
                  checked ? 'bg-pink-50/60' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {canManage && (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(m.id)}
                      className="w-4 h-4 accent-pink-500 cursor-pointer shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-slate-800 truncate flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-sky-900 text-[10px] font-extrabold shrink-0">
                        {typeof m.order === 'number' && m.order > 0 ? `#${m.order}` : '—'}
                      </span>
                      <span className="truncate">{m.name}</span>
                    </p>
                    <MemberHierarchyBadges member={m} hierarchy={fullHierarchy} compact />
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {m.phone && (
                    <a
                      href={`tel:${m.phone}`}
                      className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" />
                      {m.phone}
                    </a>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShiftTargets([m])}
                        className="p-1.5 rounded-lg text-slate-600 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                        title="Shift"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => askMoveToTrash([m.id], `"${m.name}"`)}
                        className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {unitCounts.map(({ unit, count, area, group }) => (
            <div key={unit.id} className="care-card rounded-2xl p-4 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-800 truncate">{unit.name}</p>
                <div className="flex flex-wrap gap-1 mt-1">
                  <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 text-[10px] font-bold">
                    {area}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">
                    {group}
                  </span>
                </div>
              </div>
              <span className="px-3 py-1 rounded-xl bg-pink-50 text-pink-600 text-sm font-extrabold">
                {count}
              </span>
            </div>
          ))}
        </div>
      )}

      <ShiftMembersModal
        open={shiftTargets.length > 0}
        memberNames={shiftTargets.map((m) => m.name)}
        hierarchy={careUser?.role === 'admin' ? fullHierarchy : scopedHierarchy}
        onConfirm={async (targetUnit: UnitNode) => {
          const ids = shiftTargets.map((m) => m.id);
          await shiftMembersToUnit(ids, targetUnit, fullHierarchy.members);
          setShiftTargets([]);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            ids.forEach((id) => next.delete(id));
            return next;
          });
        }}
        onCancel={() => setShiftTargets([])}
      />

      <ConfirmDialog
        open={confirmState.open}
        title="Confirm?"
        message={confirmState.message}
        confirmLabel="Move to Trash"
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((p) => ({ ...p, open: false }))}
      />
    </div>
  );
};

const InlineOrderInput: React.FC<{
  value?: number;
  onSave: (next: number) => Promise<void>;
}> = ({ value, onSave }) => {
  const [draft, setDraft] = useState(typeof value === 'number' && value > 0 ? String(value) : '');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setDraft(typeof value === 'number' && value > 0 ? String(value) : '');
  }, [value]);

  const commit = async () => {
    const n = parseInt(draft, 10);
    if (!Number.isFinite(n) || n <= 0) {
      setDraft(typeof value === 'number' && value > 0 ? String(value) : '');
      return;
    }
    if (n === value) return;
    setSaving(true);
    try {
      await onSave(n);
    } finally {
      setSaving(false);
    }
  };

  return (
    <input
      type="number"
      min={1}
      value={draft}
      disabled={saving}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.target as HTMLInputElement).blur();
        }
      }}
      placeholder="#"
      title="Edit Order number (auto-sorts list)"
      className="w-14 px-1.5 py-1 rounded-lg bg-sky-50/70 border border-sky-300 text-center text-xs font-extrabold text-sky-900 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-200 disabled:opacity-50"
    />
  );
};
