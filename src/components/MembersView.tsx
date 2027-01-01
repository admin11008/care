import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canViewLifeNumber, formatLifeNumber } from '../utils/lifeNumber';
import { useCare } from '../context/CareContext';
import type { Member, MemberLocation, MemberPhoto, PositionRecommendation, UnitNode } from '../types/care';
import { RecommendationReviewModal } from './RecommendationReviewModal';
import {
  batchAssignMemberOrders,
  batchPatchMembers,
  createMember,
  shiftMembersToUnit,
  softDeleteMembers,
  updateMember,
  updateMemberField,
  updateMemberLifeNumber,
  updateMemberLocation,
  updateMemberPhoto,
  type MemberLocationField,
} from '../services/careService';
import {
  computeHistoricalOrderMap,
  compareAreas,
  formatNodeWithIdentity,
  getAgeOrderIndex,
  getAgeShortCode,
  getGroupOrderIndex,
  getGroupShortCode,
  getNextMemberOrder,
  getNumberAndCustomName,
  getUnitOrderIndex,
  getUnitShortCode,
  stripPrefixNum,
} from '../utils/ordering';
import {
  getHierarchyIndex,
  getMemberHierarchyFields,
  memberMatchesSearch,
} from '../utils/scope';
import { ConfirmDialog } from './ConfirmDialog';
import { CuteSelect } from './CuteSelect';
import { MemberAvatar } from './MemberAvatar';
import { MemoEditorModal } from './MemoEditorModal';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { MEMBER_POSITION_OPTIONS, MEMBER_TITLE_OPTIONS } from '../utils/memberMeta';
const LocationPickerModal = React.lazy(() =>
  import('./LocationPickerModal').then((m) => ({ default: m.LocationPickerModal }))
);
const MemberPhotoModal = React.lazy(() =>
  import('./MemberPhotoModal').then((m) => ({ default: m.MemberPhotoModal }))
);
const MemberProfileModal = React.lazy(() =>
  import('./MemberProfileModal').then((m) => ({ default: m.MemberProfileModal }))
);
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { ShiftMembersModal } from './ShiftMembersModal';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import { PaginationBar, usePagination } from './PaginationBar';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  Camera,
  Check,
  Copy,
  Edit3,
  FileText,
  Hash,
  IdCard,
  MapPin,
  Phone,
  Pin,
  PinOff,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface MemberHistoryEntry {
  label: string;
  before: { id: string; patch: Record<string, unknown> }[];
  after: { id: string; patch: Record<string, unknown> }[];
}

type MemberColKey =
  | 'lifeNumber'
  | 'position'
  | 'title'
  | 'member'
  | 'memo'
  | 'photo'
  | 'project'
  | 'area'
  | 'age'
  | 'group'
  | 'unit'
  | 'order'
  | 'phone'
  | 'location'
  | 'location2'
  | 'location3'
  | 'action';

interface MemberColMeta {
  key: MemberColKey;
  label: string;
  align: 'left' | 'center';
  headerBg: string;
  defaultW: number;
}

const ALL_MEMBER_COLS: MemberColMeta[] = [
  { key: 'lifeNumber', label: 'Life Number', align: 'center', headerBg: 'bg-teal-950', defaultW: 112 },
  { key: 'position', label: 'Position', align: 'center', headerBg: 'bg-indigo-900', defaultW: 148 },
  { key: 'title', label: 'Title', align: 'center', headerBg: 'bg-purple-900', defaultW: 116 },
  { key: 'member', label: 'Member', align: 'left', headerBg: 'bg-indigo-950', defaultW: 158 },
  { key: 'memo', label: 'Memo', align: 'center', headerBg: 'bg-amber-950', defaultW: 110 },
  { key: 'photo', label: 'Photo', align: 'center', headerBg: 'bg-violet-950', defaultW: 78 },
  { key: 'project', label: 'Main Zion', align: 'left', headerBg: 'bg-purple-950', defaultW: 98 },
  { key: 'area', label: 'Zion', align: 'left', headerBg: 'bg-purple-900', defaultW: 102 },
  { key: 'age', label: 'Age', align: 'center', headerBg: 'bg-indigo-900', defaultW: 72 },
  { key: 'group', label: 'Group', align: 'center', headerBg: 'bg-amber-900', defaultW: 66 },
  { key: 'unit', label: 'Unit', align: 'center', headerBg: 'bg-emerald-950', defaultW: 64 },
  { key: 'order', label: 'Order', align: 'center', headerBg: 'bg-sky-950', defaultW: 66 },
  { key: 'phone', label: 'Phone', align: 'left', headerBg: 'bg-slate-900', defaultW: 136 },
  { key: 'location', label: 'Location 1', align: 'center', headerBg: 'bg-rose-900', defaultW: 112 },
  { key: 'location2', label: 'Location 2', align: 'center', headerBg: 'bg-pink-900', defaultW: 112 },
  { key: 'location3', label: 'Location 3', align: 'center', headerBg: 'bg-fuchsia-900', defaultW: 112 },
  { key: 'action', label: 'Action', align: 'center', headerBg: 'bg-rose-950', defaultW: 96 },
];

type SortDir = 'asc' | 'desc';
type SortableColKey = Exclude<MemberColKey, 'action'>;

interface ColumnFilters {
  lifeNumber: string;
  position: string;
  title: string;
  member: string;
  memo: string;
  photo: string;
  project: string;
  area: string;
  age: string;
  group: string;
  unit: string;
  order: string;
  phone: string;
  location: string;
  location2: string;
  location3: string;
}

const EMPTY_COL_FILTERS: ColumnFilters = {
  lifeNumber: '',
  position: '',
  title: '',
  member: '',
  memo: '',
  photo: '',
  project: '',
  area: '',
  age: '',
  group: '',
  unit: '',
  order: '',
  phone: '',
  location: '',
  location2: '',
  location3: '',
};

const PINNED_STORAGE_KEY = 'care_members_pinned_cols';
const LEGACY_WIDTHS_KEY = 'care_members_col_widths';
const CHECKBOX_COL_W = 36;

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
  requestedViewMode?: { mode: ViewMode; ts: number } | null;
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const normalizeMemberName = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

export const MembersView: React.FC<MembersViewProps> = ({ scope, requestedViewMode }) => {
  const { careUser, scopedHierarchy, fullHierarchy, pendingRecByMember, refreshHierarchy } = useCare();
  const [reviewingRec, setReviewingRec] = useState<PositionRecommendation | null>(null);
  const hIndex = useMemo(() => getHierarchyIndex(fullHierarchy), [fullHierarchy]);
  const [syncingStruct, setSyncingStruct] = useState(false);
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'format' | 'asc' | 'desc'>('format');
  const [colSort, setColSort] = useState<{ key: SortableColKey; dir: SortDir } | null>(null);
  const [colFilters, setColFilters] = useState<ColumnFilters>(EMPTY_COL_FILTERS);
  const [showDuplicatesOnly, setShowDuplicatesOnly] = useState(false);
  const [autoNumbering, setAutoNumbering] = useState(false);
  const [undoStack, setUndoStack] = useState<MemberHistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<MemberHistoryEntry[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  useEffect(() => {
    if (requestedViewMode?.mode) setViewMode(requestedViewMode.mode);
  }, [requestedViewMode?.ts, requestedViewMode?.mode]);
  const [showAdd, setShowAdd] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setHistoryNotice(msg);
    window.setTimeout(() => {
      setHistoryNotice((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  const pushHistory = useCallback((entry: MemberHistoryEntry) => {
    setUndoStack((prev) => [...prev.slice(-29), entry]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(async () => {
    if (historyBusy || undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setHistoryBusy(true);
    try {
      await batchPatchMembers(last.before);
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev.slice(-29), last]);
      showNotice(`Undid: ${last.label}`);
    } finally {
      setHistoryBusy(false);
    }
  }, [historyBusy, undoStack, showNotice]);

  const handleRedo = useCallback(async () => {
    if (historyBusy || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistoryBusy(true);
    try {
      await batchPatchMembers(next.after);
      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev.slice(-29), next]);
      showNotice(`Redid: ${next.label}`);
    } finally {
      setHistoryBusy(false);
    }
  }, [historyBusy, redoStack, showNotice]);

  // Keyboard shortcuts: Ctrl+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        if (redoStack.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack.length, redoStack.length, handleUndo, handleRedo]);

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
  const [lifeNumber, setLifeNumber] = useState('');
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
  const [locationTarget, setLocationTarget] = useState<{
    member: Member;
    field: MemberLocationField;
    label: string;
  } | null>(null);
  const [photoTarget, setPhotoTarget] = useState<Member | null>(null);
  const [profileTarget, setProfileTarget] = useState<Member | null>(null);
  const [memoTarget, setMemoTarget] = useState<Member | null>(null);
  const [editName, setEditName] = useState('');
  const [editLifeNumber, setEditLifeNumber] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editOrder, setEditOrder] = useState<string>('');
  const [editUnitId, setEditUnitId] = useState<string>('');

  // Pinned columns & temporary session-only drag-to-resize widths
  // (Always resets back to clean default widths on refresh / reopen!)
  const [pinnedCols, setPinnedCols] = useState<MemberColKey[]>(loadPinnedCols);
  const headerRefs = useRef<Partial<Record<MemberColKey, HTMLTableCellElement | null>>>({});
  const [manualWidths, setManualWidths] = useState<Partial<Record<MemberColKey, number>>>({});

  // Clear any legacy persisted column widths so defaults always apply
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_WIDTHS_KEY);
    } catch {}
  }, []);

  const getEffectiveColW = (col: MemberColMeta): number => manualWidths[col.key] ?? col.defaultW;
  const hasCustomWidths = Object.keys(manualWidths).length > 0;

  const resetColWidths = () => {
    setManualWidths({});
  };

  const startResize = (key: MemberColKey, startX: number, initialW: number) => {
    const onMove = (clientX: number) => {
      const nextW = Math.min(420, Math.max(48, Math.round(initialW + (clientX - startX))));
      setManualWidths((prev) => ({ ...prev, [key]: nextW }));
    };
    const handleMouseMove = (e: MouseEvent) => onMove(e.clientX);
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) onMove(e.touches[0].clientX);
    };
    const cleanup = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', cleanup);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', cleanup);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', cleanup);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', cleanup);
  };

  const isAdmin = careUser?.role === 'admin';
  const canManage = Boolean(careUser && (isAdmin || careUser.canAddMembers));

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
    let offset = isAdmin ? CHECKBOX_COL_W : 0;
    visiblePinnedCols.forEach((k) => {
      map[k] = offset;
      const meta = ALL_MEMBER_COLS.find((c) => c.key === k);
      offset += meta ? getEffectiveColW(meta) : 96;
    });
    return map;
  }, [visiblePinnedCols, manualWidths, isAdmin]);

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

  // Compute strictly independent order numbers per Unit (uses shared helper):
  // changing one member's Order # NEVER shifts another member's number (duplicates allowed!).
  const { displayOrderById, missingOrderUpdates } = useMemo(
    () => computeHistoricalOrderMap(fullHierarchy.members),
    [fullHierarchy.members]
  );

  const baseScopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  // Detect duplicate member names (case/space-insensitive) inside the active scope
  const dupInfo = useMemo(() => {
    const countByName = new Map<string, number>();
    for (const m of baseScopedMembers) {
      const key = normalizeMemberName(m.name);
      if (!key) continue;
      countByName.set(key, (countByName.get(key) || 0) + 1);
    }
    const duplicateNamesSet = new Set<string>();
    const groupIdxByName = new Map<string, number>();
    let groupIdx = 0;
    let duplicateMemberCount = 0;
    countByName.forEach((cnt, key) => {
      if (cnt >= 2) {
        duplicateNamesSet.add(key);
        duplicateMemberCount += cnt;
        groupIdxByName.set(key, groupIdx++);
      }
    });
    return {
      countByName,
      duplicateNamesSet,
      groupIdxByName,
      duplicateMemberCount,
      duplicateGroupCount: duplicateNamesSet.size,
    };
  }, [baseScopedMembers]);

  // Unique dropdown filter options per column (computed from base scoped list)
  const filterOptions = useMemo(() => {
    const projects = new Set<string>();
    const areas = new Set<string>();
    const ages = new Set<string>();
    const groups = new Set<string>();
    const units = new Set<string>();

    baseScopedMembers.forEach((m) => {
      const f = getMemberHierarchyFields(m, fullHierarchy);
      if (f.project !== '—') projects.add(f.project);
      if (f.area !== '—') areas.add(f.area);
      if (f.age !== '—') ages.add(f.age);
      if (f.group !== '—') groups.add(f.group);
      if (f.unit !== '—') units.add(f.unit);
    });

    const natSort = (arr: string[]) =>
      arr.sort((a, b) => NATURAL_COLLATOR.compare(a, b));

    return {
      projects: natSort(Array.from(projects)),
      areas: Array.from(areas)
        .sort((a, b) => compareAreas({ name: a }, { name: b })),
      ages: Array.from(ages).sort(
        (a, b) => getAgeOrderIndex({ name: a }) - getAgeOrderIndex({ name: b })
      ),
      groups: Array.from(groups).sort(
        (a, b) =>
          getGroupOrderIndex({ name: a.replace(/^G/i, 'Group ') }) -
          getGroupOrderIndex({ name: b.replace(/^G/i, 'Group ') })
      ),
      units: Array.from(units).sort(
        (a, b) =>
          getUnitOrderIndex({ name: a.replace(/^U/i, 'Unit ') }) -
          getUnitOrderIndex({ name: b.replace(/^U/i, 'Unit ') })
      ),
    };
  }, [baseScopedMembers, fullHierarchy]);

  const hasActiveColFilters = useMemo(
    () => Object.values(colFilters).some((v) => v.trim() !== ''),
    [colFilters]
  );

  const toggleColSort = (key: SortableColKey) => {
    setColSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const setColFilter = (key: keyof ColumnFilters, value: string) => {
    setColFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearAllFilters = () => {
    setSearch('');
    setColFilters(EMPTY_COL_FILTERS);
    setColSort(null);
    setSortOrder('format');
    setShowDuplicatesOnly(false);
  };

  const members = useMemo(() => {
    let list = baseScopedMembers;
    if (showDuplicatesOnly) {
      list = list.filter((m) => dupInfo.duplicateNamesSet.has(normalizeMemberName(m.name)));
    }
    if (search.trim()) {
      list = list.filter((m) => memberMatchesSearch(m, search, fullHierarchy));
    }

    if (hasActiveColFilters) {
      list = list.filter((m) => {
        const f = getMemberHierarchyFields(m, fullHierarchy);
        const ordStr = String(displayOrderById[m.id] ?? '');
        if (colFilters.lifeNumber.trim()) {
          const lf = colFilters.lifeNumber.trim().toLowerCase();
          const cur = formatLifeNumber(m.lifeNumber, careUser, m.id).toLowerCase();
          if (!cur.includes(lf) && !cur.replace(/[^a-z0-9]/g, '').includes(lf.replace(/[^a-z0-9]/g, ''))) {
            return false;
          }
        }
        if (colFilters.position && (m.position || '') !== colFilters.position) return false;
        if (colFilters.title && (m.title || '') !== colFilters.title) return false;
        if (colFilters.member.trim() && !memberMatchesSearch(m, colFilters.member)) {
          return false;
        }
        if (colFilters.memo === 'has' && !(m.memo || '').trim()) return false;
        if (colFilters.memo === 'none' && Boolean((m.memo || '').trim())) return false;
        if (colFilters.photo === 'has' && !m.photo?.fileId) return false;
        if (colFilters.photo === 'none' && Boolean(m.photo?.fileId)) return false;
        if (colFilters.project && f.project !== colFilters.project) return false;
        if (colFilters.area && f.area !== colFilters.area) return false;
        if (colFilters.age && f.age !== colFilters.age) return false;
        if (colFilters.group && f.group !== colFilters.group) return false;
        if (colFilters.unit && f.unit !== colFilters.unit) return false;
        if (colFilters.order.trim() && ordStr !== colFilters.order.trim()) return false;
        if (
          colFilters.phone.trim() &&
          !(m.phone || '').toLowerCase().includes(colFilters.phone.trim().toLowerCase())
        ) {
          return false;
        }
        if (colFilters.location === 'pinned' && !m.location) return false;
        if (colFilters.location === 'none' && Boolean(m.location)) return false;
        if (colFilters.location2 === 'pinned' && !m.location2) return false;
        if (colFilters.location2 === 'none' && Boolean(m.location2)) return false;
        if (colFilters.location3 === 'pinned' && !m.location3) return false;
        if (colFilters.location3 === 'none' && Boolean(m.location3)) return false;
        return true;
      });
    }

    if (colSort) {
      const mult = colSort.dir === 'asc' ? 1 : -1;
      return [...list].sort((a, b) => {
        const fa = getMemberHierarchyFields(a, fullHierarchy);
        const fb = getMemberHierarchyFields(b, fullHierarchy);
        let cmp = 0;
        if (colSort.key === 'lifeNumber') {
          cmp = NATURAL_COLLATOR.compare(
            formatLifeNumber(a.lifeNumber, careUser, a.id) || 'zzz',
            formatLifeNumber(b.lifeNumber, careUser, b.id) || 'zzz'
          );
        } else if (colSort.key === 'position') {
          cmp = NATURAL_COLLATOR.compare(a.position || 'zzz', b.position || 'zzz');
        } else if (colSort.key === 'title') {
          cmp = NATURAL_COLLATOR.compare(a.title || 'zzz', b.title || 'zzz');
        } else if (colSort.key === 'member') {
          cmp = NATURAL_COLLATOR.compare(a.name, b.name);
        } else if (colSort.key === 'memo') {
          cmp = ((a.memo || '').trim() ? 1 : 0) - ((b.memo || '').trim() ? 1 : 0);
        } else if (colSort.key === 'photo') {
          cmp = (a.photo?.fileId ? 1 : 0) - (b.photo?.fileId ? 1 : 0);
        } else if (colSort.key === 'project') {
          cmp = NATURAL_COLLATOR.compare(fa.project, fb.project);
        } else if (colSort.key === 'area') {
          cmp = compareAreas({ name: fa.area }, { name: fb.area });
        } else if (colSort.key === 'age') {
          cmp =
            getAgeOrderIndex(hIndex.ages.get(a.ageId)) -
            getAgeOrderIndex(hIndex.ages.get(b.ageId));
        } else if (colSort.key === 'group') {
          cmp =
            getGroupOrderIndex(hIndex.groups.get(a.groupId)) -
            getGroupOrderIndex(hIndex.groups.get(b.groupId));
        } else if (colSort.key === 'unit') {
          cmp =
            getUnitOrderIndex(hIndex.units.get(a.unitId)) -
            getUnitOrderIndex(hIndex.units.get(b.unitId));
        } else if (colSort.key === 'order') {
          cmp = (displayOrderById[a.id] ?? 99999) - (displayOrderById[b.id] ?? 99999);
        } else if (colSort.key === 'phone') {
          cmp = NATURAL_COLLATOR.compare(a.phone || '', b.phone || '');
        } else if (colSort.key === 'location') {
          cmp = (a.location ? 1 : 0) - (b.location ? 1 : 0);
        } else if (colSort.key === 'location2') {
          cmp = (a.location2 ? 1 : 0) - (b.location2 ? 1 : 0);
        } else if (colSort.key === 'location3') {
          cmp = (a.location3 ? 1 : 0) - (b.location3 ? 1 : 0);
        }
        return cmp * mult;
      });
    }

    if (showDuplicatesOnly && !colSort) {
      return [...list].sort((a, b) => {
        const na = normalizeMemberName(a.name);
        const nb = normalizeMemberName(b.name);
        if (na !== nb) return NATURAL_COLLATOR.compare(na, nb);
        return NATURAL_COLLATOR.compare(a.name, b.name);
      });
    }

    if (sortOrder === 'format') return list;
    return [...list].sort((a, b) =>
      sortOrder === 'asc'
        ? NATURAL_COLLATOR.compare(a.name, b.name)
        : NATURAL_COLLATOR.compare(b.name, a.name)
    );
  }, [
    baseScopedMembers,
    showDuplicatesOnly,
    dupInfo,
    search,
    hasActiveColFilters,
    colFilters,
    colSort,
    sortOrder,
    fullHierarchy,
    hIndex,
    displayOrderById,
  ]);

  // Smart inline dropdown handler for Main Zion / Zion / Age / Group / Unit
  // Preserves matching Age code (AF->AF), Group code (G1->G1), Unit code (U1->U1) when moving!
  const handleInlineHierarchyChange = async (
    m: Member,
    level: 'project' | 'area' | 'age' | 'group' | 'unit',
    newId: string
  ) => {
    const pool = careUser?.role === 'admin' ? fullHierarchy : scopedHierarchy;
    const pIdx = getHierarchyIndex(pool);
    const curAgeCode = getAgeShortCode(pIdx.ages.get(m.ageId));
    const curGroupCode = getGroupShortCode(pIdx.groups.get(m.groupId));
    const curUnitCode = getUnitShortCode(pIdx.units.get(m.unitId));

    let nextProjectId = m.projectId;
    let nextAreaId = m.areaId;
    let nextAgeId = m.ageId;
    let nextGroupId = m.groupId;
    let nextUnitId = m.unitId;

    if (level === 'project') {
      if (newId === m.projectId) return;
      nextProjectId = newId;
      const areas = pIdx.areasByProject.get(nextProjectId) || [];
      if (areas.length === 0) return;
      nextAreaId = areas[0].id;
    }

    if (level === 'project' || level === 'area') {
      if (level === 'area') {
        if (newId === m.areaId) return;
        nextAreaId = newId;
        const area = pIdx.areas.get(newId);
        if (area) nextProjectId = area.projectId;
      }
      const ages = pIdx.agesByArea.get(nextAreaId) || [];
      const matchedAge = ages.find((ag) => getAgeShortCode(ag) === curAgeCode) || ages[0];
      if (!matchedAge) return;
      nextAgeId = matchedAge.id;
    }

    if (level === 'project' || level === 'area' || level === 'age') {
      if (level === 'age') {
        if (newId === m.ageId) return;
        nextAgeId = newId;
      }
      const groups = pIdx.groupsByAge.get(nextAgeId) || [];
      const matchedGroup = groups.find((g) => getGroupShortCode(g) === curGroupCode) || groups[0];
      if (!matchedGroup) return;
      nextGroupId = matchedGroup.id;
    }

    if (level === 'project' || level === 'area' || level === 'age' || level === 'group') {
      if (level === 'group') {
        if (newId === m.groupId) return;
        nextGroupId = newId;
      }
      const units = pIdx.unitsByGroup.get(nextGroupId) || [];
      const matchedUnit = units.find((u) => getUnitShortCode(u) === curUnitCode) || units[0];
      if (!matchedUnit) return;
      nextUnitId = matchedUnit.id;
    }

    if (level === 'unit') {
      if (newId === m.unitId) return;
      nextUnitId = newId;
    }

    // Strictly only update THIS member's hierarchy — keep their Order # untouched!
    // Never shift or overwrite any other member's group, unit, or order.
    const afterPatch = {
      projectId: nextProjectId,
      areaId: nextAreaId,
      ageId: nextAgeId,
      groupId: nextGroupId,
      unitId: nextUnitId,
    };
    const beforePatch = {
      projectId: m.projectId,
      areaId: m.areaId,
      ageId: m.ageId,
      groupId: m.groupId,
      unitId: m.unitId,
    };
    await updateMember(m.id, afterPatch);
    pushHistory({
      label: `Moved ${m.name}`,
      before: [{ id: m.id, patch: beforePatch }],
      after: [{ id: m.id, patch: afterPatch }],
    });
  };

  const handleSaveHistoricalOrders = async () => {
    if (missingOrderUpdates.length === 0) return;
    setAutoNumbering(true);
    try {
      const before = missingOrderUpdates.map((u) => {
        const orig = fullHierarchy.members.find((m) => m.id === u.id);
        return { id: u.id, patch: { order: orig?.order } };
      });
      const after = missingOrderUpdates.map((u) => ({
        id: u.id,
        patch: { order: u.order },
      }));
      await batchAssignMemberOrders(missingOrderUpdates);
      pushHistory({
        label: `Auto-numbered ${missingOrderUpdates.length} members`,
        before,
        after,
      });
      showNotice(`Saved Order # for ${missingOrderUpdates.length} members`);
    } finally {
      setAutoNumbering(false);
    }
  };

  const handleResetOrdersToHistory = () => {
    const scopeMembers = filterMembersByScope(scopedHierarchy.members, scope).filter((m) => !m.deleted);
    if (scopeMembers.length === 0) return;
    setConfirmState({
      open: true,
      message: `Reset Order # for all ${scopeMembers.length} member(s) in this view back to original creation history order (1, 2, 3... per Unit)? You can Undo anytime.`,
      onConfirm: async () => {
        setConfirmState((p) => ({ ...p, open: false }));
        const byUnit = new Map<string, Member[]>();
        scopeMembers.forEach((m) => {
          const arr = byUnit.get(m.unitId) || [];
          arr.push(m);
          byUnit.set(m.unitId, arr);
        });
        const before: { id: string; patch: Record<string, unknown> }[] = [];
        const after: { id: string; patch: Record<string, unknown> }[] = [];
        byUnit.forEach((list) => {
          const sorted = [...list].sort((a, b) => {
            const cDiff = (a.createdAt ?? 0) - (b.createdAt ?? 0);
            if (cDiff !== 0) return cDiff;
            return NATURAL_COLLATOR.compare(a.name, b.name);
          });
          sorted.forEach((m, idx) => {
            const nextOrd = idx + 1;
            before.push({ id: m.id, patch: { order: m.order } });
            after.push({ id: m.id, patch: { order: nextOrd } });
          });
        });
        await batchPatchMembers(after);
        pushHistory({ label: `Reset Order # (${after.length} members)`, before, after });
        showNotice(`Order # reset to creation history (${after.length} members)`);
      },
    });
  };

  const membersResetKey = `${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${sortOrder}|${showDuplicatesOnly ? 'dup' : ''}|${colSort?.key || ''}|${colSort?.dir || ''}|${colFilters.lifeNumber}|${colFilters.member}|${colFilters.photo}|${colFilters.project}|${colFilters.area}|${colFilters.age}|${colFilters.group}|${colFilters.unit}|${colFilters.order}|${colFilters.phone}|${colFilters.location}|${colFilters.location2}|${colFilters.location3}`;
  const pagination = usePagination(members, 50, membersResetKey);

  // Only compute unitCounts in Summary view & use O(1) Map lookups (kills 11M-iteration render freeze!)
  const unitCounts = useMemo(() => {
    if (viewMode !== 'summary') return [];
    const countsByUnit = new Map<string, number>();
    for (const m of members) {
      countsByUnit.set(m.unitId, (countsByUnit.get(m.unitId) || 0) + 1);
    }
    return availableUnits
      .filter((u) => (countsByUnit.get(u.id) || 0) > 0 || availableUnits.length <= 60)
      .map((u) => ({
        unit: u,
        count: countsByUnit.get(u.id) || 0,
        area: hIndex.areas.get(u.areaId)?.name || '—',
        group: hIndex.groups.get(u.groupId)?.name || '—',
      }));
  }, [viewMode, availableUnits, members, hIndex]);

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
        const before = ids.map((id) => {
          const orig = fullHierarchy.members.find((m) => m.id === id);
          return { id, patch: { deleted: orig?.deleted ?? false } };
        });
        const after = ids.map((id) => ({ id, patch: { deleted: true } }));
        await softDeleteMembers(ids, careUser.uid);
        pushHistory({ label: `Deleted ${label}`, before, after });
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
          ...(lifeNumber.trim() ? { lifeNumber: lifeNumber.trim() } : {}),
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
      setLifeNumber('');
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
    setEditLifeNumber(m.lifeNumber || '');
    setEditPhone(m.phone || '');
    setEditOrder(typeof m.order === 'number' && m.order > 0 ? String(m.order) : '');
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
    if (canViewLifeNumber(careUser, m.id) || !m.lifeNumber) {
      patch.lifeNumber = editLifeNumber.trim();
    }
    if (Number.isFinite(parsedOrder) && parsedOrder > 0) {
      patch.order = parsedOrder;
    }
    if (isAdmin && targetUnit && targetUnit.id !== m.unitId) {
      patch.projectId = targetUnit.projectId;
      patch.areaId = targetUnit.areaId;
      patch.ageId = targetUnit.ageId;
      patch.groupId = targetUnit.groupId;
      patch.unitId = targetUnit.id;
    }
    const beforePatch: Record<string, unknown> = {
      name: m.name,
      lifeNumber: m.lifeNumber || '',
      phone: m.phone || '',
      order: m.order,
      projectId: m.projectId,
      areaId: m.areaId,
      ageId: m.ageId,
      groupId: m.groupId,
      unitId: m.unitId,
    };
    await updateMember(m.id, patch);
    pushHistory({
      label: `Edited ${patch.name || m.name}`,
      before: [{ id: m.id, patch: beforePatch }],
      after: [{ id: m.id, patch: { ...patch } }],
    });
    setEditingId(null);
  };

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
              placeholder="Search name, Life No..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-48 pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-medium outline-none focus:border-pink-400"
            />
          </div>
          {isAdmin && (
            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-amber-50/80 border border-amber-400/70">
              <button
                type="button"
                disabled={undoStack.length === 0 || historyBusy}
                onClick={handleUndo}
                title={
                  undoStack.length > 0
                    ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
                    : 'Nothing to undo'
                }
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 text-indigo-950 hover:bg-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
                {undoStack.length > 0 && (
                  <span className="px-1.5 rounded-full bg-indigo-900 text-amber-200 text-[9px]">
                    {undoStack.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0 || historyBusy}
                onClick={handleRedo}
                title={
                  redoStack.length > 0
                    ? `Redo: ${redoStack[redoStack.length - 1].label} (Ctrl+Y)`
                    : 'Nothing to redo'
                }
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 text-indigo-950 hover:bg-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span>Redo</span>
                {redoStack.length > 0 && (
                  <span className="px-1.5 rounded-full bg-indigo-900 text-amber-200 text-[9px]">
                    {redoStack.length}
                  </span>
                )}
              </button>
            </div>
          )}
          {isAdmin && missingOrderUpdates.length > 0 && (
            <button
              type="button"
              disabled={autoNumbering}
              onClick={handleSaveHistoricalOrders}
              className="px-3 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 border border-sky-400 text-sky-900 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Permanently save sequential history order numbers (1, 2, 3...) for existing members"
            >
              <Hash className="w-3.5 h-3.5" />
              {autoNumbering ? 'Saving...' : `Save Order # (${missingOrderUpdates.length})`}
            </button>
          )}
          {isAdmin && baseScopedMembers.length > 0 && (
            <button
              type="button"
              onClick={handleResetOrdersToHistory}
              className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-400 text-amber-900 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
              title="Re-number all members in this view sequentially (1, 2, 3...) by original creation history"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Order #
            </button>
          )}
          {(hasActiveColFilters || colSort || search.trim() || showDuplicatesOnly) && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Clear Filters
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDuplicatesOnly((v) => !v)}
            title={
              dupInfo.duplicateMemberCount > 0
                ? `Show only duplicate member names (${dupInfo.duplicateMemberCount} rows / ${dupInfo.duplicateGroupCount} repeated names)`
                : 'No duplicate names found in this scope'
            }
            className={`px-3 py-2 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
              showDuplicatesOnly
                ? 'bg-gradient-to-r from-amber-500 to-rose-600 border-amber-300 text-white shadow-sm'
                : dupInfo.duplicateMemberCount > 0
                ? 'bg-amber-50 hover:bg-amber-100 border-amber-400 text-amber-900'
                : 'bg-white border-purple-100 text-slate-500 hover:border-amber-300'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Same Names</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none tabular-nums ${
                showDuplicatesOnly
                  ? 'bg-white/25 text-white'
                  : dupInfo.duplicateMemberCount > 0
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {dupInfo.duplicateMemberCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setColSort(null);
              setSortOrder((s) => (s === 'format' ? 'asc' : s === 'asc' ? 'desc' : 'format'));
            }}
            className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 hover:border-pink-200 flex items-center gap-1.5 cursor-pointer"
            title="Switch list sorting"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
            {colSort
              ? `Sorted: ${ALL_MEMBER_COLS.find((c) => c.key === colSort.key)?.label}`
              : sortOrder === 'format'
              ? 'Format Order'
              : sortOrder === 'asc'
              ? 'A → Z'
              : 'Z → A'}
          </button>
          <ViewModeBar value={viewMode} onChange={setViewMode} />

          {isAdmin && selectedIds.size > 0 && (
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
                  <CuteSelect
                    value={addProjectId}
                    tone="pink"
                    menuTitle="Main Zion"
                    className="mt-1 w-full py-2"
                    options={scopedHierarchy.projects.map((p) => ({ value: p.id, label: p.name }))}
                    onChange={(p) => {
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
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-violet-600 uppercase">Zion</label>
                  <CuteSelect
                    value={addAreaId}
                    tone="violet"
                    menuTitle="Zion"
                    className="mt-1 w-full py-2"
                    options={addAreas.map((a) => ({ value: a.id, label: a.name }))}
                    onChange={(a) => {
                      setAddAreaId(a);
                      const ag = scopedHierarchy.ages.find((x) => x.areaId === a)?.id || '';
                      setAddAgeId(ag);
                      const g = scopedHierarchy.groups.find((x) => x.ageId === ag)?.id || '';
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                    }}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-sky-600 uppercase">Age</label>
                  <CuteSelect
                    value={addAgeId}
                    tone="sky"
                    menuTitle="Age Category"
                    className="mt-1 w-full py-2"
                    options={addAges.map((ag) => ({
                      value: ag.id,
                      label: ag.name,
                      sublabel: getAgeShortCode(ag),
                    }))}
                    onChange={(ag) => {
                      setAddAgeId(ag);
                      const g = scopedHierarchy.groups.find((x) => x.ageId === ag)?.id || '';
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                    }}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-amber-600 uppercase">Group</label>
                  <CuteSelect
                    value={addGroupId}
                    tone="amber"
                    menuTitle="Group"
                    className="mt-1 w-full py-2"
                    options={addGroups.map((g) => ({
                      value: g.id,
                      label: formatNodeWithIdentity(g, 'group'),
                    }))}
                    onChange={(g) => {
                      setAddGroupId(g);
                      const u = scopedHierarchy.units.find((x) => x.groupId === g)?.id || '';
                      setAddUnitId(u);
                      setAddOrder(u ? String(getNextMemberOrder(fullHierarchy.members, u)) : '1');
                    }}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-emerald-600 uppercase">Unit</label>
                  <CuteSelect
                    value={addUnitId}
                    tone="emerald"
                    menuTitle="Unit"
                    className="mt-1 w-full py-2"
                    options={addUnits.map((u) => ({
                      value: u.id,
                      label: formatNodeWithIdentity(u, 'unit'),
                    }))}
                    onChange={(u) => {
                      setAddUnitId(u);
                      setAddOrder(u ? String(getNextMemberOrder(fullHierarchy.members, u)) : '1');
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                <div className="sm:col-span-1">
                  <label className="text-[10px] font-extrabold text-teal-700 uppercase">
                    Life Number
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    placeholder="e.g. SNI-1042"
                    value={lifeNumber}
                    onChange={(e) => setLifeNumber(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-teal-200 text-xs font-extrabold text-teal-900 outline-none focus:border-teal-500"
                  />
                </div>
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

      {/* Selection Helper Bar for Grid/List (Admin Only) */}
      {isAdmin && members.length > 0 && (viewMode === 'grid' || viewMode === 'list') && (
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

      {/* Show subtle sync bar if Groups/Units haven't loaded yet so order is never silently wrong */}
      {fullHierarchy.members.length > 0 && fullHierarchy.units.length === 0 && (
        <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-extrabold text-amber-900">
          <span className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-600 border-t-transparent animate-spin" />
            Syncing Group &amp; Unit structure for exact ordering...
          </span>
          <button
            type="button"
            disabled={syncingStruct}
            onClick={async () => {
              setSyncingStruct(true);
              try {
                await refreshHierarchy();
              } finally {
                setSyncingStruct(false);
              }
            }}
            className="px-3 py-1 rounded-xl bg-amber-500 text-white hover:bg-amber-600 cursor-pointer disabled:opacity-60"
          >
            {syncingStruct ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      )}

      {/* Duplicate Names Banner */}
      {showDuplicatesOnly && (
        <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-amber-950 animate-pop">
          <span className="flex items-center gap-2">
            <Copy className="w-4 h-4 text-rose-600 shrink-0" />
            {dupInfo.duplicateMemberCount > 0 ? (
              <>
                Showing{' '}
                <strong className="text-rose-700">{dupInfo.duplicateMemberCount}</strong> duplicate
                member row(s) across{' '}
                <strong className="text-indigo-950">{dupInfo.duplicateGroupCount}</strong> repeated
                name(s) — grouped together for easy check.
              </>
            ) : (
              'No repeated member names found in this view!'
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowDuplicatesOnly(false);
              if (colFilters.member.trim()) setColFilter('member', '');
            }}
            className="px-3 py-1 rounded-xl bg-white hover:bg-amber-100 border border-amber-500 text-amber-900 cursor-pointer"
          >
            Show All Members
          </button>
        </div>
      )}

      {/* Views */}
      {baseScopedMembers.length === 0 ? (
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
            <div className="flex items-center gap-3">
              {hasCustomWidths && (
                <button
                  type="button"
                  onClick={resetColWidths}
                  className="text-violet-700 hover:underline font-extrabold cursor-pointer"
                >
                  Reset Widths
                </button>
              )}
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
          </div>

          <div className="-mx-3 sm:-mx-6 lg:-mx-8 bg-white border-y-2 border-amber-400/70">
            <div className="overflow-x-auto lg:overflow-x-visible care-table-scroller">
              <table className="w-full table-fixed text-xs border-collapse">
                <thead className="sticky top-0 z-40 shadow-md">
                  <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 border-b-2 border-amber-400/70">
                    {isAdmin && (
                      <th
                        style={{
                          left: 0,
                          width: `${CHECKBOX_COL_W}px`,
                          minWidth: `${CHECKBOX_COL_W}px`,
                          maxWidth: `${CHECKBOX_COL_W}px`,
                        }}
                        className="sticky z-50 bg-indigo-950 px-1.5 py-2 text-center border-r border-amber-300/30"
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
                      const wPx = getEffectiveColW(col);
                      return (
                        <th
                          key={col.key}
                          ref={(el) => {
                            headerRefs.current[col.key] = el;
                          }}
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
                                  isLastPinned
                                    ? 'sticky-col-shadow border-r-2 border-amber-400'
                                    : ''
                                }`
                              : 'bg-transparent'
                          }`}
                        >
                          <div
                            className={`flex items-center gap-0.5 pr-1 ${
                              col.align === 'center' ? 'justify-center' : 'justify-between'
                            }`}
                          >
                            {col.key !== 'action' ? (
                              <button
                                type="button"
                                onClick={() => toggleColSort(col.key as SortableColKey)}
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
                              <span className="truncate">{col.label}</span>
                            )}
                            <button
                              type="button"
                              onClick={() => togglePinCol(col.key)}
                              title={isPinned ? `Unpin ${col.label}` : `Pin ${col.label} to left`}
                              aria-label={isPinned ? `Unpin ${col.label}` : `Pin ${col.label} to left`}
                              className={`p-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                                isPinned
                                  ? 'bg-amber-400/25 border-amber-300 text-amber-200 hover:bg-amber-400/40'
                                  : 'bg-white/10 border-white/25 text-amber-100/70 hover:text-amber-200 hover:border-amber-300/70'
                              }`}
                            >
                              {isPinned ? (
                                <Pin className="w-2.5 h-2.5" />
                              ) : (
                                <PinOff className="w-2.5 h-2.5" />
                              )}
                            </button>
                          </div>
                          {/* Drag-to-resize column handle */}
                          <span
                            className="care-col-resizer"
                            title="Drag to resize column width"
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

                  {/* Row 2: Excel-style Per-Column Search & Filter Bar */}
                  <tr className="bg-purple-50 border-b-2 border-amber-400/70">
                    {isAdmin && (
                      <th
                        style={{
                          left: 0,
                          width: `${CHECKBOX_COL_W}px`,
                          minWidth: `${CHECKBOX_COL_W}px`,
                        }}
                        className="sticky z-40 bg-purple-50 px-1 py-1.5 text-center border-r border-purple-200"
                      >
                        <Search className="w-3 h-3 text-violet-600 mx-auto" />
                      </th>
                    )}
                    {orderedCols.map((col) => {
                      const isPinned = visiblePinnedCols.includes(col.key);
                      const isLastPinned = lastPinnedColKey === col.key;
                      const leftPx = pinnedLeftOffsets[col.key];
                      const stickyCls = isPinned
                        ? `sticky z-30 bg-purple-50 ${
                            isLastPinned ? 'sticky-col-shadow border-r-2 border-amber-400' : 'border-r border-purple-200'
                          }`
                        : 'border-r border-purple-200';
                      const inputCls =
                        'w-full px-1.5 py-1 rounded-md bg-white border border-purple-300 text-[10px] font-bold text-slate-800 outline-none focus:border-amber-500';

                      return (
                        <th
                          key={`filter-${col.key}`}
                          style={isPinned ? { left: `${leftPx}px` } : undefined}
                          className={`px-1.5 py-1.5 ${stickyCls}`}
                        >
                          {col.key === 'lifeNumber' && (
                            <input
                              type="text"
                              value={colFilters.lifeNumber}
                              onChange={(e) => setColFilter('lifeNumber', e.target.value)}
                              placeholder="Life No..."
                              className={`${inputCls} text-center`}
                            />
                          )}
                          {col.key === 'position' && (
                            <CuteSelect
                              value={colFilters.position}
                              onChange={(v) => setColFilter('position', v)}
                              tone="violet"
                              size="xs"
                              align="center"
                              menuTitle="Filter Position"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...MEMBER_POSITION_OPTIONS.map((p) => ({ value: p, label: p })),
                              ]}
                            />
                          )}
                          {col.key === 'title' && (
                            <CuteSelect
                              value={colFilters.title}
                              onChange={(v) => setColFilter('title', v)}
                              tone="pink"
                              size="xs"
                              align="center"
                              menuTitle="Filter Title"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...MEMBER_TITLE_OPTIONS.map((t) => ({ value: t, label: t })),
                              ]}
                            />
                          )}
                          {col.key === 'member' && (
                            <input
                              type="text"
                              value={colFilters.member}
                              onChange={(e) => setColFilter('member', e.target.value)}
                              placeholder="Name / No..."
                              className={inputCls}
                            />
                          )}
                          {col.key === 'memo' && (
                            <CuteSelect
                              value={colFilters.memo}
                              onChange={(v) => setColFilter('memo', v)}
                              tone="amber"
                              size="xs"
                              align="center"
                              menuTitle="Filter Memo"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                { value: 'has', label: 'Has Memo' },
                                { value: 'none', label: 'Empty' },
                              ]}
                            />
                          )}
                          {col.key === 'photo' && (
                            <CuteSelect
                              value={colFilters.photo}
                              onChange={(v) => setColFilter('photo', v)}
                              tone="violet"
                              size="xs"
                              align="center"
                              menuTitle="Filter Photo"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                { value: 'has', label: 'Photo' },
                                { value: 'none', label: 'No Photo' },
                              ]}
                            />
                          )}
                          {col.key === 'project' && (
                            <CuteSelect
                              value={colFilters.project}
                              onChange={(v) => setColFilter('project', v)}
                              tone="pink"
                              size="xs"
                              menuTitle="Filter Main Zion"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...filterOptions.projects.map((p) => ({ value: p, label: p })),
                              ]}
                            />
                          )}
                          {col.key === 'area' && (
                            <CuteSelect
                              value={colFilters.area}
                              onChange={(v) => setColFilter('area', v)}
                              tone="violet"
                              size="xs"
                              menuTitle="Filter Zion"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...filterOptions.areas.map((a) => ({ value: a, label: a })),
                              ]}
                            />
                          )}
                          {col.key === 'age' && (
                            <CuteSelect
                              value={colFilters.age}
                              onChange={(v) => setColFilter('age', v)}
                              tone="sky"
                              size="xs"
                              align="center"
                              menuTitle="Filter Age"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...filterOptions.ages.map((ag) => ({ value: ag, label: ag })),
                              ]}
                            />
                          )}
                          {col.key === 'group' && (
                            <CuteSelect
                              value={colFilters.group}
                              onChange={(v) => setColFilter('group', v)}
                              tone="amber"
                              size="xs"
                              align="center"
                              menuTitle="Filter Group"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...filterOptions.groups.map((g) => ({
                                  value: g,
                                  label: stripPrefixNum(g),
                                  sublabel: `Group ${stripPrefixNum(g)}`,
                                })),
                              ]}
                            />
                          )}
                          {col.key === 'unit' && (
                            <CuteSelect
                              value={colFilters.unit}
                              onChange={(v) => setColFilter('unit', v)}
                              tone="emerald"
                              size="xs"
                              align="center"
                              menuTitle="Filter Unit"
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                ...filterOptions.units.map((u) => ({
                                  value: u,
                                  label: stripPrefixNum(u),
                                  sublabel: `Unit ${stripPrefixNum(u)}`,
                                })),
                              ]}
                            />
                          )}
                          {col.key === 'order' && (
                            <input
                              type="number"
                              min={1}
                              value={colFilters.order}
                              onChange={(e) => setColFilter('order', e.target.value)}
                              placeholder="No"
                              className={`${inputCls} text-center`}
                            />
                          )}
                          {col.key === 'phone' && (
                            <input
                              type="text"
                              value={colFilters.phone}
                              onChange={(e) => setColFilter('phone', e.target.value)}
                              placeholder="Phone..."
                              className={inputCls}
                            />
                          )}
                          {(col.key === 'location' || col.key === 'location2' || col.key === 'location3') && (
                            <CuteSelect
                              value={colFilters[col.key]}
                              onChange={(v) => setColFilter(col.key as keyof ColumnFilters, v)}
                              tone="pink"
                              size="xs"
                              align="center"
                              menuTitle={`Filter ${col.label}`}
                              className="w-full"
                              options={[
                                { value: '', label: 'All' },
                                { value: 'pinned', label: 'Pinned' },
                                { value: 'none', label: 'No Pin' },
                              ]}
                            />
                          )}
                          {col.key === 'action' && hasActiveColFilters && (
                            <button
                              type="button"
                              onClick={() => setColFilters(EMPTY_COL_FILTERS)}
                              className="w-full py-1 px-1.5 rounded-md bg-rose-100 border border-rose-400 text-rose-800 text-[10px] font-extrabold cursor-pointer hover:bg-rose-200"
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
                  {members.length === 0 ? (
                    <tr>
                      <td
                        colSpan={orderedCols.length + (isAdmin ? 1 : 0)}
                        className="py-8 text-center text-xs font-bold text-slate-600"
                      >
                        No members match your column filter.
                      </td>
                    </tr>
                  ) : null}
                  {pagination.pageItems.map((m, rowIdx) => {
                    const f = getMemberHierarchyFields(m, fullHierarchy);
                    const isEditing = editingId === m.id;
                    const checked = selectedIds.has(m.id);
                    const normName = normalizeMemberName(m.name);
                    const dupCount = dupInfo.countByName.get(normName) || 0;
                    const dupGroupIdx = dupInfo.groupIdxByName.get(normName) ?? -1;
                    const dupRowCls =
                      showDuplicatesOnly && dupGroupIdx >= 0
                        ? dupGroupIdx % 2 === 0
                          ? 'bg-amber-50/70'
                          : 'bg-rose-50/60'
                        : '';
                    return (
                      <tr
                        key={m.id}
                        className={`border-b border-purple-50 hover:bg-amber-50/40 ${
                          checked ? 'bg-pink-50/60' : dupRowCls
                        }`}
                      >
                        {isAdmin && (
                          <td
                            style={{
                              left: 0,
                              width: `${CHECKBOX_COL_W}px`,
                              minWidth: `${CHECKBOX_COL_W}px`,
                            }}
                            className="sticky z-20 bg-white px-2.5 py-2.5 text-center border-r border-purple-100"
                          >
                            <button
                              type="button"
                              onClick={() => toggleSelect(m.id)}
                              title={checked ? 'Selected (click to unselect)' : 'Click to select'}
                              className={`min-w-[22px] h-5 px-1 mx-auto rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center cursor-pointer border transition-all ${
                                checked
                                  ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                                  : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                              }`}
                            >
                              {pagination.startIdx + rowIdx + 1}
                            </button>
                          </td>
                        )}
                        {orderedCols.map((col) => {
                          const isPinned = visiblePinnedCols.includes(col.key);
                          const isLastPinned = lastPinnedColKey === col.key;
                          const leftPx = pinnedLeftOffsets[col.key];
                          const wPx = getEffectiveColW(col);
                          const stickyClasses = isPinned
                            ? `sticky z-20 bg-white ${
                                isLastPinned
                                  ? 'sticky-col-shadow border-r-2 border-amber-400'
                                  : 'border-r border-purple-100'
                              }`
                            : 'border-r border-purple-100';

                          let content: React.ReactNode = null;
                          if (col.key === 'lifeNumber') {
                            const canSeeLife = canViewLifeNumber(careUser, m.id);
                            const displayLife = formatLifeNumber(m.lifeNumber, careUser, m.id);
                            content = isEditing && (canSeeLife || !m.lifeNumber) ? (
                              <input
                                type="text"
                                maxLength={64}
                                value={editLifeNumber}
                                onChange={(e) => setEditLifeNumber(e.target.value)}
                                placeholder="Life No..."
                                className="w-full px-1.5 py-1 rounded-lg border border-teal-400 text-[11px] font-extrabold text-teal-900 text-center outline-none"
                              />
                            ) : canManage && (isAdmin || !m.lifeNumber || canSeeLife) ? (
                              <InlineLifeNumberInput
                                value={canSeeLife ? m.lifeNumber || '' : ''}
                                rowIdx={rowIdx}
                                onSave={async (nextVal) => {
                                  if (nextVal === (m.lifeNumber || '')) return;
                                  await updateMemberLifeNumber(m.id, nextVal);
                                  pushHistory({
                                    label: `Life Number for ${m.name}`,
                                    before: [{ id: m.id, patch: { lifeNumber: m.lifeNumber || '' } }],
                                    after: [{ id: m.id, patch: { lifeNumber: nextVal } }],
                                  });
                                }}
                              />
                            ) : m.lifeNumber ? (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-teal-50 border border-teal-400 text-teal-900 font-extrabold text-[10px] max-w-full truncate"
                                title={`Life Number: ${displayLife}`}
                              >
                                <IdCard className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{displayLife}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400 font-bold">—</span>
                            );
                          } else if (col.key === 'position') {
                            const pendingRec = pendingRecByMember[m.id];
                            content = (
                              <div className="flex flex-col items-center gap-1 w-full">
                                {isAdmin ? (
                                  <CuteSelect
                                    value={m.position || ''}
                                    onChange={(val) => {
                                      void updateMemberField(m.id, 'position', val);
                                    }}
                                    tone="violet"
                                    size="xs"
                                    align="center"
                                    menuTitle={`Position · ${m.name}`}
                                    className="w-full"
                                    options={[
                                      { value: '', label: '—' },
                                      ...MEMBER_POSITION_OPTIONS.map((p) => ({ value: p, label: p })),
                                    ]}
                                  />
                                ) : m.position ? (
                                  <span className="inline-block px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-300 text-indigo-900 text-[10px] font-extrabold truncate max-w-full" title={m.position}>
                                    {m.position}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-bold">—</span>
                                )}
                                {pendingRec && (
                                  <button
                                    type="button"
                                    onClick={() => setReviewingRec(pendingRec)}
                                    title={`Pending Recommendation by ${pendingRec.recommendedByName}: Click to ${isAdmin ? 'Approve & Apply Position' : 'view'}`}
                                    className="w-full px-1.5 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 border border-amber-500 text-amber-900 text-[9px] font-black truncate cursor-pointer animate-pulse"
                                  >
                                    ⏳ → {pendingRec.appliedPosition}
                                  </button>
                                )}
                              </div>
                            );
                          } else if (col.key === 'title') {
                            content = isAdmin ? (
                              <CuteSelect
                                value={m.title || ''}
                                onChange={(val) => {
                                  void updateMemberField(m.id, 'title', val);
                                }}
                                tone="pink"
                                size="xs"
                                align="center"
                                menuTitle={`Title · ${m.name}`}
                                className="w-full"
                                options={[
                                  { value: '', label: '—' },
                                  ...MEMBER_TITLE_OPTIONS.map((t) => ({ value: t, label: t })),
                                ]}
                              />
                            ) : m.title ? (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-900 text-[10px] font-extrabold truncate max-w-full" title={m.title}>
                                {m.title}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-bold">—</span>
                            );
                          } else if (col.key === 'member') {
                            content = isEditing ? (
                              <input
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-pink-300 text-xs font-bold outline-none"
                              />
                            ) : (
                              <div className="flex items-center gap-1 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => setProfileTarget(m)}
                                  className="font-extrabold text-indigo-950 hover:text-violet-700 hover:underline block truncate text-left flex-1 min-w-0 cursor-pointer"
                                  title={`Open full profile for ${m.name}`}
                                >
                                  {m.name}
                                </button>
                                {dupCount >= 2 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowDuplicatesOnly(true);
                                      setColFilter('member', m.name.trim());
                                    }}
                                    title={`Same name appears ${dupCount} times in this view — click to filter`}
                                    className="px-1 py-0.5 rounded bg-rose-100 hover:bg-rose-200 border border-rose-400 text-rose-800 text-[9px] font-black leading-none shrink-0 cursor-pointer tabular-nums"
                                  >
                                    ×{dupCount}
                                  </button>
                                )}
                              </div>
                            );
                          } else if (col.key === 'memo') {
                            const hasMemo = Boolean((m.memo || '').trim());
                            content = (
                              <button
                                type="button"
                                onClick={() => setMemoTarget(m)}
                                title={hasMemo ? m.memo : canManage ? `Add memo for ${m.name}` : 'No memo'}
                                className={`w-full px-2 py-1 rounded-lg border text-[10px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer transition-all ${
                                  hasMemo
                                    ? 'bg-amber-50 hover:bg-amber-100 border-amber-400 text-amber-950'
                                    : 'bg-white hover:bg-amber-50/60 border-purple-200 text-slate-400'
                                }`}
                              >
                                <FileText className="w-3 h-3 shrink-0 text-amber-600" />
                                <span className="truncate">{hasMemo ? m.memo : 'Memo'}</span>
                              </button>
                            );
                          } else if (col.key === 'photo') {
                            content = (
                              <button
                                type="button"
                                onClick={() => setPhotoTarget(m)}
                                title={
                                  m.photo?.fileName
                                    ? `View/Edit photo (${m.photo.fileName})`
                                    : canManage
                                    ? `Upload photo for ${m.name} to Google Drive`
                                    : `No photo for ${m.name}`
                                }
                                className="inline-flex items-center justify-center gap-1 cursor-pointer group mx-auto"
                              >
                                {m.photo?.fileId ? (
                                  <MemberAvatar
                                    name={m.name}
                                    photo={m.photo}
                                    size="sm"
                                    className="group-hover:scale-110 transition-transform"
                                  />
                                ) : canManage ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-400 text-violet-800 text-[10px] font-extrabold transition-colors">
                                    <Camera className="w-3 h-3" />
                                    Add
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-bold">—</span>
                                )}
                              </button>
                            );
                          } else if (col.key === 'project') {
                            const projOpts = hIndex.activeProjects;
                            content = isAdmin ? (
                              <CuteSelect
                                value={m.projectId}
                                onChange={(val) => handleInlineHierarchyChange(m, 'project', val)}
                                tone="pink"
                                menuTitle="Main Zion"
                                className="w-full"
                                title={`Main Zion: ${f.project}`}
                                options={projOpts.map((p) => ({ value: p.id, label: p.name }))}
                              />
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-pink-50 border border-pink-300 text-pink-800 font-extrabold text-[11px] block truncate">
                                {f.project}
                              </span>
                            );
                          } else if (col.key === 'area') {
                            const areaOpts = hIndex.areasByProject.get(m.projectId) || [];
                            content = isAdmin ? (
                              <CuteSelect
                                value={m.areaId}
                                onChange={(val) => handleInlineHierarchyChange(m, 'area', val)}
                                tone="violet"
                                menuTitle="Zion"
                                className="w-full"
                                title={`Zion: ${f.area}`}
                                options={areaOpts.map((a) => ({ value: a.id, label: a.name }))}
                              />
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-300 text-violet-800 font-extrabold text-[11px] block truncate">
                                {f.area}
                              </span>
                            );
                          } else if (col.key === 'age') {
                            const ageOpts = hIndex.agesByArea.get(m.areaId) || [];
                            content = isAdmin ? (
                              <CuteSelect
                                value={m.ageId}
                                onChange={(val) => handleInlineHierarchyChange(m, 'age', val)}
                                tone="sky"
                                align="center"
                                menuTitle="Age Category"
                                menuMinWidth={165}
                                className="w-full"
                                title={`Age: ${f.ageFull}`}
                                options={ageOpts.map((ag) => ({
                                  value: ag.id,
                                  label: getAgeShortCode(ag),
                                  sublabel: ag.name,
                                }))}
                              />
                            ) : (
                              <span
                                className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 font-extrabold text-[11px]"
                                title={f.ageFull}
                              >
                                {f.age}
                              </span>
                            );
                          } else if (col.key === 'group') {
                            const rowGroups = hIndex.groupsByAge.get(m.ageId) || [];
                            content = isAdmin ? (
                              <CuteSelect
                                value={m.groupId}
                                onChange={(val) => handleInlineHierarchyChange(m, 'group', val)}
                                tone="amber"
                                align="center"
                                menuTitle="Group"
                                menuMinWidth={150}
                                className="w-full"
                                title={
                                  f.groupFull !== f.group ? `Group: ${f.groupFull} (${f.group})` : `Group: ${f.groupFull}`
                                }
                                options={rowGroups.map((g) => {
                                  const info = getNumberAndCustomName(g, 'group');
                                  return {
                                    value: g.id,
                                    label: info.compactLabel,
                                    sublabel: info.customName ? `Group ${info.num} · ${info.customName}` : `Group ${info.num}`,
                                  };
                                })}
                              />
                            ) : (
                              <span
                                className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 font-extrabold text-[11px] truncate block"
                                title={
                                  f.groupFull !== f.group ? `${f.groupFull} (${f.group})` : f.groupFull
                                }
                              >
                                {(() => {
                                  const gObj = hIndex.groups.get(m.groupId);
                                  return gObj ? getNumberAndCustomName(gObj, 'group').compactLabel : stripPrefixNum(f.group);
                                })()}
                              </span>
                            );
                          } else if (col.key === 'unit') {
                            const rowUnits = hIndex.unitsByGroup.get(m.groupId) || [];
                            content = isAdmin ? (
                              <CuteSelect
                                value={m.unitId}
                                onChange={(val) => handleInlineHierarchyChange(m, 'unit', val)}
                                tone="emerald"
                                align="center"
                                menuTitle="Unit"
                                menuMinWidth={145}
                                className="w-full"
                                title={f.unitFull !== f.unit ? `Unit: ${f.unitFull} (${f.unit})` : `Unit: ${f.unitFull}`}
                                options={rowUnits.map((u) => {
                                  const info = getNumberAndCustomName(u, 'unit');
                                  return {
                                    value: u.id,
                                    label: info.compactLabel,
                                    sublabel: info.customName ? `Unit ${info.num} · ${info.customName}` : `Unit ${info.num}`,
                                  };
                                })}
                              />
                            ) : (
                              <span
                                className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-800 font-extrabold text-[11px] truncate block"
                                title={f.unitFull !== f.unit ? `${f.unitFull} (${f.unit})` : f.unitFull}
                              >
                                {(() => {
                                  const uObj = hIndex.units.get(m.unitId);
                                  return uObj ? getNumberAndCustomName(uObj, 'unit').compactLabel : stripPrefixNum(f.unit);
                                })()}
                              </span>
                            );
                          } else if (col.key === 'order') {
                            const shownOrder = displayOrderById[m.id];
                            content = canManage ? (
                              <InlineOrderInput
                                value={shownOrder}
                                isSaved={typeof m.order === 'number' && m.order > 0}
                                rowIdx={rowIdx}
                                onSave={async (nextNum) => {
                                  if (nextNum === m.order) return;
                                  await updateMember(m.id, { order: nextNum });
                                  pushHistory({
                                    label: `Order ${nextNum} for ${m.name}`,
                                    before: [{ id: m.id, patch: { order: m.order } }],
                                    after: [{ id: m.id, patch: { order: nextNum } }],
                                  });
                                }}
                              />
                            ) : (
                              <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-sky-100 border border-sky-300 text-sky-900 font-extrabold text-[11px]">
                                {shownOrder || '—'}
                              </span>
                            );
                          } else if (col.key === 'phone') {
                            content = isEditing ? (
                              <input
                                type="tel"
                                value={editPhone}
                                onChange={(e) => setEditPhone(e.target.value)}
                                placeholder="Phone..."
                                autoFocus
                                className="w-full px-2 py-1 rounded-lg bg-white border border-emerald-400 text-[11px] font-bold text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200"
                              />
                            ) : m.phone ? (
                              <a
                                href={`tel:${m.phone.replace(/[^+\d]/g, '')}`}
                                className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-lg bg-emerald-100 border border-emerald-500 text-emerald-800 font-extrabold text-[11px] hover:bg-emerald-200 transition-colors"
                                title={`Call ${m.phone}`}
                              >
                                <Phone className="w-3 h-3 shrink-0" />
                                <span className="truncate">{m.phone}</span>
                              </a>
                            ) : (
                              <span className="text-slate-500 font-bold">—</span>
                            );
                          } else if (
                            col.key === 'location' ||
                            col.key === 'location2' ||
                            col.key === 'location3'
                          ) {
                            const locField: MemberLocationField = col.key;
                            const loc = m[locField];
                            content = loc ? (
                              <div className="inline-flex items-center gap-1 max-w-full">
                                <a
                                  href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={
                                    loc.label
                                      ? `Open ${col.label}: ${loc.label}`
                                      : `Open ${col.label} (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})`
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-100 border border-sky-500 text-sky-900 font-extrabold text-[11px] hover:bg-sky-200 transition-colors"
                                >
                                  <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
                                  <span className="truncate max-w-[54px]">{loc.label || 'Map'}</span>
                                </a>
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLocationTarget({ member: m, field: locField, label: col.label })
                                    }
                                    title={`Edit ${col.label} on map`}
                                    className="p-1 rounded-md text-slate-600 hover:text-violet-700 hover:bg-violet-50 cursor-pointer shrink-0"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            ) : canManage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLocationTarget({ member: m, field: locField, label: col.label })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-400 text-rose-800 font-extrabold text-[10px] cursor-pointer transition-all"
                                title={`Open full-screen map to pin ${col.label}`}
                              >
                                <MapPin className="w-3 h-3" />
                                Add Pin
                              </button>
                            ) : (
                              <span className="text-slate-500 font-bold">—</span>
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
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => setShiftTargets([m])}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                                    title="Shift to another Unit/Zion (Admin only)"
                                  >
                                    <ArrowRightLeft className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => startEdit(m)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-violet-600 hover:bg-violet-50 cursor-pointer"
                                  title="Edit Name / Phone"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => askMoveToTrash([m.id], `"${m.name}"`)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Move to Trash (Admin only)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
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
                              className={`px-2 py-2 whitespace-nowrap overflow-hidden ${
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
          {pagination.pageItems.map((m, rowIdx) => {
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
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => toggleSelect(m.id)}
                      title={checked ? 'Selected (click to unselect)' : 'Click to select'}
                      className={`min-w-[22px] h-5 px-1 mt-1.5 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 cursor-pointer border transition-all ${
                        checked
                          ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                          : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                      }`}
                    >
                      {pagination.startIdx + rowIdx + 1}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPhotoTarget(m)}
                    className="cursor-pointer shrink-0"
                    title={m.photo?.fileId ? `View photo (${m.photo.fileName})` : `Add photo for ${m.name}`}
                  >
                    <MemberAvatar name={m.name} photo={m.photo} size="md" />
                  </button>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg border border-pink-300 text-xs font-bold outline-none"
                        />
                        {canViewLifeNumber(careUser, m.id) || !m.lifeNumber ? (
                          <input
                            value={editLifeNumber}
                            onChange={(e) => setEditLifeNumber(e.target.value)}
                            placeholder="Life Number"
                            className="w-full px-2.5 py-1 rounded-lg border border-teal-300 text-xs font-bold outline-none"
                          />
                        ) : (
                          <div className="w-full px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-xs font-bold text-slate-600">
                            {formatLifeNumber(m.lifeNumber, careUser, m.id)} (Protected)
                          </div>
                        )}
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
                          <button
                            type="button"
                            onClick={() => setProfileTarget(m)}
                            className="truncate hover:text-violet-700 hover:underline cursor-pointer text-left"
                            title={`Open full profile for ${m.name}`}
                          >
                            {m.name}
                          </button>
                          {(dupInfo.countByName.get(normalizeMemberName(m.name)) || 0) >= 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowDuplicatesOnly(true);
                                setColFilter('member', m.name.trim());
                              }}
                              title="Duplicate name — click to filter"
                              className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-400 text-rose-800 text-[9px] font-black leading-none shrink-0 cursor-pointer tabular-nums"
                            >
                              ×{dupInfo.countByName.get(normalizeMemberName(m.name))}
                            </button>
                          )}
                        </p>
                        {m.lifeNumber && (
                          <p className="text-[10px] font-extrabold text-teal-800 inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-300">
                            <IdCard className="w-2.5 h-2.5" />
                            {formatLifeNumber(m.lifeNumber, careUser, m.id)}
                          </p>
                        )}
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
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setShiftTargets([m])}
                                  className="p-1.5 rounded-lg text-slate-600 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                                  title="Shift (Admin only)"
                                >
                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => startEdit(m)}
                                className="p-1.5 rounded-lg text-slate-600 hover:text-violet-600 hover:bg-violet-50 cursor-pointer"
                                title="Edit Name / Phone"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => askMoveToTrash([m.id], `"${m.name}"`)}
                                  className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Move to Trash (Admin only)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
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
          {pagination.pageItems.map((m, rowIdx) => {
            const checked = selectedIds.has(m.id);
            return (
              <div
                key={m.id}
                className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-pink-50/40 ${
                  checked ? 'bg-pink-50/60' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => toggleSelect(m.id)}
                      title={checked ? 'Selected (click to unselect)' : 'Click to select'}
                      className={`min-w-[22px] h-5 px-1 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 cursor-pointer border transition-all ${
                        checked
                          ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                          : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                      }`}
                    >
                      {pagination.startIdx + rowIdx + 1}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPhotoTarget(m)}
                    className="cursor-pointer shrink-0"
                    title={m.photo?.fileId ? `View photo (${m.photo.fileName})` : `Add photo for ${m.name}`}
                  >
                    <MemberAvatar name={m.name} photo={m.photo} size="sm" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-slate-800 truncate flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setProfileTarget(m)}
                        className="truncate hover:text-violet-700 hover:underline cursor-pointer text-left"
                        title={`Open full profile for ${m.name}`}
                      >
                        {m.name}
                      </button>
                      {(dupInfo.countByName.get(normalizeMemberName(m.name)) || 0) >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowDuplicatesOnly(true);
                            setColFilter('member', m.name.trim());
                          }}
                          title="Duplicate name — click to filter"
                          className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-400 text-rose-800 text-[9px] font-black leading-none shrink-0 cursor-pointer tabular-nums"
                        >
                          ×{dupInfo.countByName.get(normalizeMemberName(m.name))}
                        </button>
                      )}
                      {m.lifeNumber && (
                        <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-300 text-teal-800 text-[10px] font-extrabold shrink-0">
                          {formatLifeNumber(m.lifeNumber, careUser, m.id)}
                        </span>
                      )}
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
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShiftTargets([m])}
                        className="p-1.5 rounded-lg text-slate-600 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                        title="Shift (Admin only)"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => askMoveToTrash([m.id], `"${m.name}"`)}
                        className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Move to Trash (Admin only)"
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

      {viewMode !== 'summary' && (
        <PaginationBar
          page={pagination.page}
          pageSize={pagination.pageSize}
          totalItems={pagination.totalItems}
          totalPages={pagination.totalPages}
          startIdx={pagination.startIdx}
          endIdx={pagination.endIdx}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      )}

      <ShiftMembersModal
        open={shiftTargets.length > 0}
        memberNames={shiftTargets.map((m) => m.name)}
        hierarchy={careUser?.role === 'admin' ? fullHierarchy : scopedHierarchy}
        onConfirm={async (targetUnit: UnitNode) => {
          const ids = shiftTargets.map((m) => m.id);
          let nextOrd = getNextMemberOrder(fullHierarchy.members, targetUnit.id);
          const before = shiftTargets.map((m) => ({
            id: m.id,
            patch: {
              projectId: m.projectId,
              areaId: m.areaId,
              ageId: m.ageId,
              groupId: m.groupId,
              unitId: m.unitId,
              order: m.order,
            },
          }));
          const after = shiftTargets.map((m) => ({
            id: m.id,
            patch: {
              projectId: targetUnit.projectId,
              areaId: targetUnit.areaId,
              ageId: targetUnit.ageId,
              groupId: targetUnit.groupId,
              unitId: targetUnit.id,
              order: nextOrd++,
            },
          }));
          await shiftMembersToUnit(ids, targetUnit, fullHierarchy.members);
          pushHistory({
            label: `Shifted ${shiftTargets.length} member(s)`,
            before,
            after,
          });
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
        confirmLabel="Confirm"
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((p) => ({ ...p, open: false }))}
      />

      {locationTarget && (
        <React.Suspense fallback={null}>
          <LocationPickerModal
            open={true}
            memberName={`${locationTarget.member.name} · ${locationTarget.label}`}
            initialLocation={locationTarget.member[locationTarget.field]}
            onSave={async (loc: MemberLocation | null) => {
              await updateMemberLocation(locationTarget.member.id, loc, locationTarget.field);
              showNotice(
                loc
                  ? `Saved ${locationTarget.label} for ${locationTarget.member.name}`
                  : `Removed ${locationTarget.label} for ${locationTarget.member.name}`
              );
            }}
            onClose={() => setLocationTarget(null)}
          />
        </React.Suspense>
      )}

      {profileTarget && (
        <React.Suspense fallback={null}>
          <MemberProfileModal
            open={true}
            member={fullHierarchy.members.find((x) => x.id === profileTarget.id) || profileTarget}
            orderNumber={displayOrderById[profileTarget.id]}
            isAdmin={isAdmin}
            canManage={canManage}
            onOpenPhoto={(m) => setPhotoTarget(m)}
            onOpenLocation={(m, field, label) => setLocationTarget({ member: m, field, label })}
            onClose={() => setProfileTarget(null)}
          />
        </React.Suspense>
      )}

      <RecommendationReviewModal
        rec={reviewingRec}
        careUser={careUser}
        isAdmin={isAdmin}
        onClose={() => setReviewingRec(null)}
        onReviewed={(decision, rec) => {
          showNotice(
            decision === 'approved'
              ? `Approved! ${rec.memberName} → ${rec.appliedPosition} updated!`
              : `Rejected recommendation for ${rec.memberName}`
          );
        }}
      />

      {memoTarget && (
        <MemoEditorModal
          open={true}
          memberName={memoTarget.name}
          lifeNumber={formatLifeNumber(memoTarget.lifeNumber, careUser, memoTarget.id)}
          initialMemo={memoTarget.memo || ''}
          canEdit={canManage}
          onSave={async (nextMemo) => {
            await updateMemberField(memoTarget.id, 'memo', nextMemo);
            showNotice(
              nextMemo.trim()
                ? `Saved Memo for ${memoTarget.name}`
                : `Cleared Memo for ${memoTarget.name}`
            );
          }}
          onClose={() => setMemoTarget(null)}
        />
      )}

      {photoTarget && (
        <React.Suspense fallback={null}>
          <MemberPhotoModal
            open={true}
            member={photoTarget}
            canEdit={canManage}
            isAdmin={isAdmin}
            actorUid={careUser?.uid}
            onSavePhoto={async (photo: MemberPhoto | null) => {
              await updateMemberPhoto(photoTarget.id, photo);
              showNotice(
                photo
                  ? `Saved photo "${photo.fileName}" to Google Drive`
                  : `Removed photo for ${photoTarget.name}`
              );
            }}
            onClose={() => setPhotoTarget(null)}
          />
        </React.Suspense>
      )}

      {historyNotice && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[9000] px-4 py-2 rounded-2xl bg-indigo-950 border-2 border-amber-400 text-amber-50 text-xs font-extrabold shadow-xl animate-pop whitespace-nowrap">
          {historyNotice}
        </div>
      )}
    </div>
  );
};

function focusAdjacentInlineInput(
  col: 'lifeNumber' | 'order',
  rowIdx: number,
  delta: 1 | -1
): boolean {
  const nextEl = document.querySelector<HTMLInputElement>(
    `input[data-care-inline-col="${col}"][data-care-inline-row="${rowIdx + delta}"]`
  );
  if (nextEl && !nextEl.disabled) {
    nextEl.focus();
    nextEl.scrollIntoView({ block: 'nearest' });
    nextEl.select();
    return true;
  }
  return false;
}

const InlineLifeNumberInput: React.FC<{
  value: string;
  rowIdx: number;
  onSave: (next: string) => Promise<void>;
}> = ({ value, rowIdx, onSave }) => {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = async () => {
    const clean = draft.trim().slice(0, 64);
    if (clean === value) return;
    setSaving(true);
    try {
      await onSave(clean);
    } finally {
      setSaving(false);
    }
  };

  return (
    <input
      type="text"
      maxLength={64}
      enterKeyHint="next"
      data-care-inline-col="lifeNumber"
      data-care-inline-row={rowIdx}
      value={draft}
      disabled={saving}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const delta: 1 | -1 = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1;
          const moved = focusAdjacentInlineInput('lifeNumber', rowIdx, delta);
          if (!moved) {
            (e.target as HTMLInputElement).blur();
          }
        }
      }}
      placeholder="Add No..."
      title="Alphanumeric Life Number (Enter = save & jump to next row)"
      className={`w-full min-w-[78px] px-1.5 py-1 rounded-lg text-center text-[11px] font-extrabold outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-200 disabled:opacity-50 ${
        draft.trim()
          ? 'bg-teal-50 border border-teal-400 text-teal-900'
          : 'bg-slate-50 border border-dashed border-slate-300 text-slate-600'
      }`}
    />
  );
};

const InlineOrderInput: React.FC<{
  value?: number;
  isSaved?: boolean;
  rowIdx: number;
  onSave: (next: number) => Promise<void>;
}> = ({ value, isSaved = true, rowIdx, onSave }) => {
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
    if (isSaved && n === value) return;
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
      enterKeyHint="next"
      data-care-inline-col="order"
      data-care-inline-row={rowIdx}
      value={draft}
      disabled={saving}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const delta: 1 | -1 = e.shiftKey ? -1 : 1;
          const moved = focusAdjacentInlineInput('order', rowIdx, delta);
          if (!moved) {
            (e.target as HTMLInputElement).blur();
          }
        }
      }}
      placeholder="No"
      title={
        isSaved
          ? 'Edit only this member’s Order (Enter = save & jump to next row)'
          : 'History order — editing saves only this member (Enter = next row)'
      }
      className={`w-full min-w-[42px] px-1 py-1 rounded-lg text-center text-xs font-extrabold outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-200 disabled:opacity-50 ${
        isSaved
          ? 'bg-sky-50 border border-sky-400 text-sky-900'
          : 'bg-amber-50 border border-dashed border-amber-500 text-amber-900'
      }`}
    />
  );
};
