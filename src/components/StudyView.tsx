import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type {
  CategorySubView,
  CategorySubViewRequest,
  Member,
  StudyEntry,
} from '../types/care';
import {
  CategoryFocusPanel,
  CategoryModeBar,
  CategoryTargetPanel,
  useCategoryTargets,
  type CategoryFocusMemberRow,
} from './CategoryFocusTarget';
import {
  createCustomStudySubject,
  createStudyCategory,
  createStudyEntry,
  deleteCustomStudySubject,
  deleteStudyCategory,
  deleteStudyEntry,
} from '../services/careService';
import { formatMonthTitle, shiftMonthKey } from '../utils/calendar';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { useStudyCatalog, type StudySubjectOption } from '../utils/studySubjects';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { MemberSearchPicker } from './MemberSearchPicker';
import { MemberAvatar } from './MemberAvatar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { CompactSearch } from './CompactSearch';
import { CuteSelect } from './CuteSelect';
import {
  EMPTY_MINI_FILTER,
  HierarchyFilterBar,
  type MiniHierarchyFilter,
} from './HierarchyFilterBar';
import { PaginationBar, usePagination } from './PaginationBar';
import { StickyTableScroll } from './StickyTableScroll';
import { StudySubjectPicker, TargetStudyModal } from './StudyAndVisitModals';
import { MemberStudyChecklistModal } from './MemberStudyChecklistModal';
import { RoyalDatePicker } from './RoyalDatePicker';
import {
  AlertCircle,
  ArrowUpDown,
  BookOpen,
  Calendar,
  Check,
  ClipboardList,
  Filter,
  FolderPlus,
  GraduationCap,
  LayoutGrid,
  ListChecks,
  Plus,
  Search,
  Table2,
  Target,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

interface StudyViewProps {
  scope: ScopeSelection;
  requestedSubView?: CategorySubViewRequest | null;
}

type StudyStatusFilter =
  | 'all'
  | 'any'
  | 'zero'
  | 'p1_24'
  | 'p25_49'
  | 'p50_74'
  | 'p75_99'
  | 'p100'
  | 'this_month';

type StudySortBy =
  | 'format'
  | 'name_asc'
  | 'name_desc'
  | 'pct_desc'
  | 'pct_asc'
  | 'sessions_desc'
  | 'recent_desc';

interface MemberStudyStats {
  member: Member;
  allEntries: StudyEntry[];
  monthEntries: StudyEntry[];
  entriesBySubject: Map<string, StudyEntry[]>;
  doneKeys: Set<string>;
  lastEntry?: StudyEntry;
  catDone: Record<string, number>;
  secDone: Record<string, number>;
  filteredDone: number;
  filteredTotal: number;
  filteredPct: number;
  overallDone: number;
  overallTotal: number;
  overallPct: number;
}

export const StudyView: React.FC<StudyViewProps> = ({ scope, requestedSubView }) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy } = useCare();
  const [subView, setSubView] = useState<CategorySubView>(requestedSubView?.view || 'input');
  const [focusBucket, setFocusBucket] = useState<string>(requestedSubView?.focusBucket || 'p25');
  const targetsByMember = useCategoryTargets('study', monthKey, careUser);

  useEffect(() => {
    if (!requestedSubView) return;
    setSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
    if (requestedSubView.innerView === 'table' || requestedSubView.innerView === 'logs') {
      setViewMode(requestedSubView.innerView);
      setShowCatalogMgr(false);
    } else if (requestedSubView.innerView === 'catalog') {
      setShowCatalogMgr(true);
    }
  }, [requestedSubView]);

  const {
    categories,
    customCategories,
    customSubjects,
    subjects,
    countsByCategory,
    totalCount,
    findSubject,
    getCategoryLabel,
    getCategoryShortLabel,
  } = useStudyCatalog(true);

  // Primary view mode: Attendance-style Members Table vs chronological Study Logs
  const [viewMode, setViewMode] = useState<'table' | 'logs'>('table');
  const [matrixMode, setMatrixMode] = useState<'sections' | 'subjects'>('sections');
  const [rangeMode, setRangeMode] = useState<'month' | 'all'>('month');

  // Data subscription (all-time studies for accurate per-member progress & %)
  const [allStudies, setAllStudies] = useState<StudyEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Filters & controls
  const [academyFilter, setAcademyFilter] = useState<string>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StudyStatusFilter>('all');
  const [sortBy, setSortBy] = useState<StudySortBy>('format');
  const [search, setSearch] = useState('');
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Add / Catalog panels
  const [showAdd, setShowAdd] = useState(false);
  const [showCatalogMgr, setShowCatalogMgr] = useState(false);

  // Quick modals from Table cells
  const [checklistTarget, setChecklistTarget] = useState<{
    member: Member;
    category?: string;
    section?: string;
    subjectKey?: string;
  } | null>(null);
  const [quickRecordTarget, setQuickRecordTarget] = useState<{
    member: Member;
    subject: StudySubjectOption;
  } | null>(null);

  // Catalog manager state
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatShort, setNewCatShort] = useState('');
  const [newSubCatId, setNewSubCatId] = useState('elohim');
  const [newSubSection, setNewSubSection] = useState('');
  const [newSubLabel, setNewSubLabel] = useState('');
  const [catalogSaving, setCatalogSaving] = useState(false);

  // Add Form State
  const [selMember, setSelMember] = useState<Member | null>(null);
  const [selPreacher, setSelPreacher] = useState<Member | null>(null);
  const [selSubjectKey, setSelSubjectKey] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const scopedMemberIds = useMemo(
    () => new Set(scopedMembers.map((m) => m.id)),
    [scopedMembers]
  );

  const memberById = useMemo(() => {
    const map = new Map<string, Member>();
    fullHierarchy.members.forEach((m) => map.set(m.id, m));
    return map;
  }, [fullHierarchy.members]);

  // Single live subscription for all studies -> powers both Members Table progress AND Logs!
  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') return;
    const unsub = onSnapshot(
      query(collection(db, 'studies')),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<StudyEntry, 'id'>), id: d.id }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            return (b.createdAt || 0) - (a.createdAt || 0);
          });
        setAllStudies(list);
        setLoaded(true);
      },
      (err) => {
        setErrorMsg(err.message || 'Could not load studies.');
        setLoaded(true);
      }
    );
    return () => unsub();
  }, [careUser]);

  const loading = Boolean(careUser && careUser.status !== 'inactive' && !loaded);

  // Scope studies to visible members
  const scopedAllStudies = useMemo(
    () => allStudies.filter((s) => scopedMemberIds.has(s.memberId)),
    [allStudies, scopedMemberIds]
  );

  const scopedMonthStudies = useMemo(
    () => scopedAllStudies.filter((s) => s.monthKey === monthKey),
    [scopedAllStudies, monthKey]
  );

  // Group all-time studies by memberId
  const studiesByMemberId = useMemo(() => {
    const map = new Map<string, StudyEntry[]>();
    scopedAllStudies.forEach((s) => {
      const arr = map.get(s.memberId) || [];
      arr.push(s);
      map.set(s.memberId, arr);
    });
    return map;
  }, [scopedAllStudies]);

  const effectiveFilter =
    academyFilter === 'all' || categories.some((c) => c.id === academyFilter)
      ? academyFilter
      : 'all';

  // Sections derived dynamically from the live catalog
  const allSections = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        academy: string;
        academyLabel: string;
        academyShortLabel: string;
        sectionId: string;
        sectionLabel: string;
        items: StudySubjectOption[];
      }
    >();
    subjects.forEach((s) => {
      const key = `${s.academy}__${s.sectionLabel}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          academy: s.academy,
          academyLabel: s.academyLabel,
          academyShortLabel: s.academyShortLabel,
          sectionId: s.sectionId,
          sectionLabel: s.sectionLabel,
          items: [],
        };
        map.set(key, grp);
      }
      grp.items.push(s);
    });
    return Array.from(map.values());
  }, [subjects]);

  const visibleSections = useMemo(
    () =>
      allSections.filter((sec) => {
        if (effectiveFilter !== 'all' && sec.academy !== effectiveFilter) return false;
        if (sectionFilter && sec.sectionLabel !== sectionFilter) return false;
        return true;
      }),
    [allSections, effectiveFilter, sectionFilter]
  );

  const sectionChipsForCategory = useMemo(
    () =>
      allSections.filter((sec) => effectiveFilter === 'all' || sec.academy === effectiveFilter),
    [allSections, effectiveFilter]
  );

  const visibleSubjects = useMemo(
    () =>
      subjects.filter((s) => {
        if (effectiveFilter !== 'all' && s.academy !== effectiveFilter) return false;
        if (sectionFilter && s.sectionLabel !== sectionFilter) return false;
        return true;
      }),
    [subjects, effectiveFilter, sectionFilter]
  );

  const visibleSubjectKeys = useMemo(
    () => new Set(visibleSubjects.map((s) => s.subjectKey)),
    [visibleSubjects]
  );

  const sectionBySubjectKey = useMemo(() => {
    const map = new Map<string, string>();
    subjects.forEach((s) => map.set(s.subjectKey, `${s.academy}__${s.sectionLabel}`));
    return map;
  }, [subjects]);

  const categoryBySubjectKey = useMemo(() => {
    const map = new Map<string, string>();
    subjects.forEach((s) => map.set(s.subjectKey, s.academy));
    return map;
  }, [subjects]);

  // Hierarchy filter options (Age / Group / Unit)
  const hFilterOptions = useMemo(() => {
    const ageSet = new Map<string, number>();
    const groupSet = new Set<string>();
    const unitSet = new Set<string>();
    scopedMembers.forEach((m) => {
      const f = getMemberHierarchyFields(m, fullHierarchy);
      if (f.age !== '—') {
        const ageNode = fullHierarchy.ages.find((a) => a.id === m.ageId);
        ageSet.set(f.age, getAgeOrderIndex(ageNode));
      }
      if (f.group !== '—') groupSet.add(stripPrefixNum(f.group));
      if (f.unit !== '—') unitSet.add(stripPrefixNum(f.unit));
    });
    return {
      ages: Array.from(ageSet.entries())
        .sort((a, b) => a[1] - b[1])
        .map((x) => x[0]),
      groups: Array.from(groupSet).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)),
      units: Array.from(unitSet).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)),
    };
  }, [scopedMembers, fullHierarchy]);

  // Build per-member study statistics rows (ALL scoped members — just like Attendance!)
  const allMemberRows: MemberStudyStats[] = useMemo(() => {
    const filteredTotal = visibleSubjects.length;
    const overallTotal = totalCount;

    return scopedMembers.map((member) => {
      const allEntries = studiesByMemberId.get(member.id) || [];
      const monthEntries = allEntries.filter((e) => e.monthKey === monthKey);
      const entriesBySubject = new Map<string, StudyEntry[]>();
      const doneKeys = new Set<string>();

      allEntries.forEach((e) => {
        doneKeys.add(e.subjectKey);
        const arr = entriesBySubject.get(e.subjectKey) || [];
        arr.push(e);
        entriesBySubject.set(e.subjectKey, arr);
      });

      const catDone: Record<string, number> = {};
      const secDone: Record<string, number> = {};
      let overallDone = 0;
      let filteredDone = 0;

      doneKeys.forEach((sk) => {
        const catId = categoryBySubjectKey.get(sk);
        const secKey = sectionBySubjectKey.get(sk);
        if (catId) {
          overallDone += 1;
          catDone[catId] = (catDone[catId] || 0) + 1;
        }
        if (secKey) {
          secDone[secKey] = (secDone[secKey] || 0) + 1;
        }
        if (visibleSubjectKeys.has(sk)) {
          filteredDone += 1;
        }
      });

      const filteredPct =
        filteredTotal > 0 ? Math.round((filteredDone / filteredTotal) * 100) : 0;
      const overallPct = overallTotal > 0 ? Math.round((overallDone / overallTotal) * 100) : 0;

      return {
        member,
        allEntries,
        monthEntries,
        entriesBySubject,
        doneKeys,
        lastEntry: allEntries[0],
        catDone,
        secDone,
        filteredDone,
        filteredTotal,
        filteredPct,
        overallDone,
        overallTotal,
        overallPct,
      };
    });
  }, [
    scopedMembers,
    studiesByMemberId,
    monthKey,
    visibleSubjects.length,
    totalCount,
    visibleSubjectKeys,
    categoryBySubjectKey,
    sectionBySubjectKey,
  ]);

  // Apply search, hierarchy filter, status filter & sorting
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = allMemberRows.filter((row) => {
      const f = getMemberHierarchyFields(row.member, fullHierarchy);
      if (hFilter.age && f.age !== hFilter.age) return false;
      if (hFilter.group && stripPrefixNum(f.group) !== hFilter.group) return false;
      if (hFilter.unit && stripPrefixNum(f.unit) !== hFilter.unit) return false;

      if (statusFilter === 'any' && row.filteredDone === 0) return false;
      if (statusFilter === 'zero' && row.filteredDone > 0) return false;
      if (statusFilter === 'p1_24' && (row.filteredPct < 1 || row.filteredPct > 24)) return false;
      if (statusFilter === 'p25_49' && (row.filteredPct < 25 || row.filteredPct > 49)) return false;
      if (statusFilter === 'p50_74' && (row.filteredPct < 50 || row.filteredPct > 74)) return false;
      if (statusFilter === 'p75_99' && (row.filteredPct < 75 || row.filteredPct > 99)) return false;
      if (statusFilter === 'p100' && row.filteredPct < 100) return false;
      if (statusFilter === 'this_month' && row.monthEntries.length === 0) return false;

      if (q) {
        if (memberMatchesSearch(row.member, q, fullHierarchy)) return true;
        return row.allEntries.some((s) => {
          const hay = `${s.preacherName || ''} ${s.subjectLabel} ${s.sectionLabel || ''} ${s.date}`.toLowerCase();
          return hay.includes(q);
        });
      }
      return true;
    });

    if (sortBy === 'name_asc') {
      list = [...list].sort((a, b) => a.member.name.localeCompare(b.member.name));
    } else if (sortBy === 'name_desc') {
      list = [...list].sort((a, b) => b.member.name.localeCompare(a.member.name));
    } else if (sortBy === 'pct_desc') {
      list = [...list].sort(
        (a, b) =>
          b.filteredPct - a.filteredPct ||
          b.filteredDone - a.filteredDone ||
          a.member.name.localeCompare(b.member.name)
      );
    } else if (sortBy === 'pct_asc') {
      list = [...list].sort(
        (a, b) =>
          a.filteredPct - b.filteredPct ||
          a.filteredDone - b.filteredDone ||
          a.member.name.localeCompare(b.member.name)
      );
    } else if (sortBy === 'sessions_desc') {
      list = [...list].sort(
        (a, b) =>
          b.allEntries.length - a.allEntries.length ||
          a.member.name.localeCompare(b.member.name)
      );
    } else if (sortBy === 'recent_desc') {
      list = [...list].sort((a, b) =>
        (b.lastEntry?.date || '').localeCompare(a.lastEntry?.date || '')
      );
    }
    return list;
  }, [allMemberRows, fullHierarchy, hFilter, statusFilter, search, sortBy]);

  // Footer column completion counts across ALL filteredRows (not just current page!)
  const summaryStats = useMemo(() => {
    const memberCount = filteredRows.length;
    let membersStudied = 0;
    let pctSum = 0;
    let totalChecks = 0;
    let monthCount = 0;
    const catSums: Record<string, number> = {};
    const secSums: Record<string, number> = {};
    const subjSums: Record<string, number> = {};

    filteredRows.forEach((r) => {
      if (r.filteredDone > 0) membersStudied += 1;
      pctSum += r.filteredPct;
      totalChecks += r.filteredDone;
      monthCount += r.monthEntries.length;
      Object.entries(r.catDone).forEach(([k, v]) => {
        catSums[k] = (catSums[k] || 0) + v;
      });
      Object.entries(r.secDone).forEach(([k, v]) => {
        secSums[k] = (secSums[k] || 0) + v;
      });
      r.doneKeys.forEach((sk) => {
        subjSums[sk] = (subjSums[sk] || 0) + 1;
      });
    });

    const avgPct = memberCount > 0 ? Math.round(pctSum / memberCount) : 0;
    return {
      memberCount,
      membersStudied,
      avgPct,
      totalChecks,
      monthCount,
      catSums,
      secSums,
      subjSums,
    };
  }, [filteredRows]);

  // KPIs across active log range (This Month vs All Time)
  const kpiStats = useMemo(() => {
    const src = rangeMode === 'month' ? scopedMonthStudies : scopedAllStudies;
    const byCat: Record<string, number> = {};
    let fromTarget = 0;
    const unique = new Set<string>();
    src.forEach((s) => {
      byCat[s.academy] = (byCat[s.academy] || 0) + 1;
      if (s.source === 'target') fromTarget += 1;
      unique.add(s.memberId);
    });
    return { total: src.length, byCat, fromTarget, unique: unique.size };
  }, [rangeMode, scopedMonthStudies, scopedAllStudies]);

  // Filtered Study Logs for Logs tab
  const filteredLogs = useMemo(() => {
    let list = rangeMode === 'month' ? scopedMonthStudies : scopedAllStudies;
    if (effectiveFilter !== 'all') {
      list = list.filter((s) => s.academy === effectiveFilter);
    }
    if (sectionFilter) {
      list = list.filter((s) => s.sectionLabel === sectionFilter);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => {
        const catLabel = getCategoryLabel(s.academy, s.academyLabel);
        const hay =
          `${s.memberName} ${s.preacherName || ''} ${catLabel} ${s.subjectLabel} ${s.sectionLabel || ''} ${s.note || ''} ${s.date}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }, [rangeMode, scopedMonthStudies, scopedAllStudies, effectiveFilter, sectionFilter, search, getCategoryLabel]);

  // Pagination for silky-smooth 60fps rendering on 1,000+ members
  const paginationResetKey = `${scope.projectId}_${scope.areaId}_${effectiveFilter}_${sectionFilter}_${statusFilter}_${sortBy}_${search}_${hFilter.age}_${hFilter.group}_${hFilter.unit}`;
  const pagination = usePagination(filteredRows, 50, paginationResetKey);

  const allSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.member.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredRows.map((r) => r.member.id)));
    }
  };

  const toggleRowSelect = (memberId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !selMember) {
      setErrorMsg('Please select a Member.');
      return;
    }
    const subj = findSubject(selSubjectKey);
    if (!subj) {
      setErrorMsg('Please select a Subject.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      await createStudyEntry(
        {
          member: selMember,
          academy: subj.academy,
          academyLabel: subj.academyLabel,
          sectionLabel: subj.sectionLabel,
          subjectKey: subj.subjectKey,
          subjectLabel: subj.subjectLabel,
          date,
          preacherId: selPreacher?.id || '',
          preacherName: selPreacher?.name || '',
          note,
          source: 'study',
        },
        careUser
      );
      setSelMember(null);
      setSelPreacher(null);
      setSelSubjectKey('');
      setNote('');
      setShowAdd(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Study entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !newCatLabel.trim()) return;
    setErrorMsg(null);
    setCatalogSaving(true);
    try {
      const id = await createStudyCategory(
        { label: newCatLabel, shortLabel: newCatShort },
        careUser
      );
      setNewSubCatId(id);
      setNewCatLabel('');
      setNewCatShort('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add category.');
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !newSubLabel.trim()) return;
    setErrorMsg(null);
    setCatalogSaving(true);
    try {
      const cat = categories.find((c) => c.id === newSubCatId);
      await createCustomStudySubject(
        {
          categoryId: newSubCatId,
          categoryLabel: cat?.label,
          sectionLabel: newSubSection.trim() || 'Custom',
          subjectLabel: newSubLabel,
        },
        careUser
      );
      setNewSubLabel('');
      setNewSubSection('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add subject.');
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await deleteStudyCategory(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete category.');
    }
  };

  const handleDeleteCustomSubject = async (id: string) => {
    try {
      await deleteCustomStudySubject(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete subject.');
    }
  };

  const handleDelete = async (s: StudyEntry) => {
    try {
      await deleteStudyEntry(s.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete Study entry.');
    }
  };

  const activeScopeLabel =
    sectionFilter
      ? `${sectionFilter} (${visibleSubjects.length})`
      : effectiveFilter !== 'all'
      ? `${getCategoryShortLabel(effectiveFilter)} (${visibleSubjects.length})`
      : `All (${totalCount})`;

  const focusRows = useMemo<CategoryFocusMemberRow[]>(() => {
    const prevKey = shiftMonthKey(monthKey, -1);
    const twoKey = shiftMonthKey(monthKey, -2);
    const threeKey = shiftMonthKey(monthKey, -3);
    const pctAtOrBefore = (entries: StudyEntry[], cutoffMonth: string, total: number) => {
      if (total <= 0) return 0;
      const done = new Set<string>();
      entries.forEach((e) => {
        if (e.monthKey <= cutoffMonth) done.add(e.subjectKey);
      });
      return Math.round((done.size / total) * 100);
    };
    return allMemberRows.map((r) => {
      const lastPct = pctAtOrBefore(r.allEntries, prevKey, r.overallTotal);
      const twoPct = pctAtOrBefore(r.allEntries, twoKey, r.overallTotal);
      const threePct = pctAtOrBefore(r.allEntries, threeKey, r.overallTotal);
      return {
        member: r.member,
        value: r.overallPct,
        lastValue: lastPct,
        twoValue: twoPct,
        threeValue: threePct,
        lastDisplay: `Last: ${lastPct}%`,
        displayBadge: `${r.overallDone}/${r.overallTotal} (${r.overallPct}%)`,
      };
    });
  }, [allMemberRows, monthKey]);

  const scopedTargetCount = useMemo(
    () => scopedMembers.reduce((sum, m) => sum + (targetsByMember[m.id] ? 1 : 0), 0),
    [scopedMembers, targetsByMember]
  );

  return (
    <div className="space-y-3">
      <CategoryModeBar
        category="study"
        subView={subView}
        onSubViewChange={setSubView}
        focusBucket={focusBucket}
        onFocusBucketChange={setFocusBucket}
        targetCount={scopedTargetCount}
      />
      {subView === 'focus' ? (
        <CategoryFocusPanel
          category="study"
          monthKey={monthKey}
          rows={focusRows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
          bucket={focusBucket}
          onBucketChange={setFocusBucket}
          onOpenTargetView={() => setSubView('target')}
        />
      ) : subView === 'target' ? (
        <CategoryTargetPanel
          category="study"
          monthKey={monthKey}
          rows={focusRows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
          requestedPeriodFilter={requestedSubView?.targetPeriodFilter}
          requestedPeriodTs={requestedSubView?.ts}
        />
      ) : (
        <>
      {/* Header & KPI Strip */}
      <div className="care-card rounded-3xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-950 via-purple-800 to-teal-700 border border-amber-300 text-white flex items-center justify-center shadow-sm shrink-0">
              <GraduationCap className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-indigo-950 leading-tight">
                Study Tracker · {formatMonthTitle(monthKey)}
              </h2>
              <p className="text-[11px] font-bold text-slate-600">
                {scopedMembers.length} members · {totalCount} subjects across {categories.length}{' '}
                categories · Auto-synced with Target Study tasks
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Primary View Toggle: Members Table vs Study Logs */}
            <div className="inline-flex p-0.5 rounded-xl bg-purple-100/80 border border-purple-300">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer inline-flex items-center gap-1.5 ${
                  viewMode === 'table'
                    ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-200 shadow-xs'
                    : 'text-indigo-950 hover:bg-white/70'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Members Table ({filteredRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('logs')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer inline-flex items-center gap-1.5 ${
                  viewMode === 'logs'
                    ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-200 shadow-xs'
                    : 'text-indigo-950 hover:bg-white/70'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Study Logs ({filteredLogs.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCatalogMgr((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                showCatalogMgr
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-amber-50 hover:bg-amber-100 border-amber-400 text-amber-950'
              }`}
            >
              <FolderPlus className="w-4 h-4" />
              Categories &amp; Subjects
            </button>

            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="care-btn-primary px-3.5 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-300" />
              Add Study
            </button>
          </div>
        </div>

        {/* Compact KPI Mini Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-indigo-900 text-[11px] font-black text-indigo-950 tabular-nums">
            Members Studied:{' '}
            <span className="text-emerald-700">
              {summaryStats.membersStudied}/{summaryStats.memberCount}
            </span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-emerald-600 text-[11px] font-black text-indigo-950 tabular-nums">
            Avg Progress ({activeScopeLabel}):{' '}
            <span className="text-emerald-700">{summaryStats.avgPct}%</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-violet-600 text-[11px] font-black text-indigo-950 tabular-nums">
            Total Logs: <span className="text-violet-700">{scopedAllStudies.length}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-sky-600 text-[11px] font-black text-indigo-950 tabular-nums">
            This Month: <span className="text-sky-700">{scopedMonthStudies.length}</span>
          </div>
          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] text-[11px] font-black text-indigo-950 tabular-nums ${
                cat.id === 'elohim'
                  ? 'border-l-indigo-700'
                  : cat.id === 'preachingAcademy'
                  ? 'border-l-teal-600'
                  : 'border-l-amber-500'
              }`}
            >
              {cat.shortLabel || cat.label}:{' '}
              <span
                className={
                  cat.id === 'elohim'
                    ? 'text-indigo-700'
                    : cat.id === 'preachingAcademy'
                    ? 'text-teal-700'
                    : 'text-amber-700'
                }
              >
                {summaryStats.catSums[cat.id] || 0}
              </span>
            </div>
          ))}
          <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-300 border-l-[3px] border-l-amber-500 text-[11px] font-black text-amber-950 tabular-nums inline-flex items-center gap-1">
            <Target className="w-3 h-3 text-amber-600" />
            From Target: {kpiStats.fromTarget}
          </div>
        </div>

        {/* Dynamic Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAcademyFilter('all');
              setSectionFilter('');
            }}
            className={`px-2.5 py-1 rounded-xl border text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1 ${
              effectiveFilter === 'all'
                ? 'bg-indigo-950 border-amber-400 text-amber-200'
                : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
            }`}
          >
            <span>All Categories</span>
            <span className="text-[9px] opacity-80 tabular-nums">({totalCount})</span>
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setAcademyFilter(cat.id);
                setSectionFilter('');
              }}
              className={`px-2.5 py-1 rounded-xl border text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1 ${
                effectiveFilter === cat.id
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
              }`}
            >
              <span>{cat.label}</span>
              <span className="text-[9px] opacity-80 tabular-nums">
                ({countsByCategory[cat.id] || 0})
              </span>
            </button>
          ))}
        </div>

        {/* Dynamic Section / Level / Book Filter Chips */}
        {sectionChipsForCategory.length > 1 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => setSectionFilter('')}
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-black cursor-pointer ${
                !sectionFilter
                  ? 'bg-amber-400 border-amber-500 text-indigo-950'
                  : 'bg-purple-50 border-purple-200 text-slate-600 hover:border-amber-400'
              }`}
            >
              All Sections ({sectionChipsForCategory.length})
            </button>
            {sectionChipsForCategory.map((sec) => (
              <button
                key={sec.key}
                type="button"
                onClick={() =>
                  setSectionFilter(sectionFilter === sec.sectionLabel ? '' : sec.sectionLabel)
                }
                className={`px-2 py-0.5 rounded-lg border text-[10px] font-black cursor-pointer tabular-nums ${
                  sectionFilter === sec.sectionLabel
                    ? 'bg-amber-400 border-amber-500 text-indigo-950'
                    : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                }`}
                title={`${sec.academyLabel} · ${sec.sectionLabel}`}
              >
                {sec.sectionId} ({sec.items.length})
              </button>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-400 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Dynamic Categories & Subjects Manager Panel */}
      {showCatalogMgr && (
        <div className="care-card rounded-3xl p-4 border-2 border-amber-400 space-y-3 animate-pop">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-indigo-950 flex items-center gap-1.5">
                <FolderPlus className="w-4 h-4 text-amber-600" />
                Manage Study Categories &amp; Subjects
              </h3>
              <p className="text-[11px] font-bold text-slate-500">
                Any category or subject added here updates live across the Members Table, Study
                Input &amp; Target Study pickers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCatalogMgr(false)}
              className="p-1 rounded-lg hover:bg-purple-50 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <form
              onSubmit={handleAddCategory}
              className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-2"
            >
              <p className="text-[10px] font-black uppercase text-indigo-900">
                + Add New Study Category
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newCatLabel}
                  onChange={(e) => setNewCatLabel(e.target.value)}
                  placeholder="Category name (e.g. Foundation Course)"
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
                />
                <input
                  type="text"
                  value={newCatShort}
                  onChange={(e) => setNewCatShort(e.target.value)}
                  placeholder="Short label"
                  className="w-28 px-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={catalogSaving || !newCatLabel.trim()}
                  className="care-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  Add
                </button>
              </div>
              {customCategories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {customCategories.map((c) => (
                    <span
                      key={c.id}
                      className="px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 text-[10px] font-black inline-flex items-center gap-1"
                    >
                      {c.label} ({countsByCategory[c.id] || 0})
                      {(careUser?.role === 'admin' || c.createdBy === careUser?.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(c.id)}
                          className="text-rose-700 hover:text-rose-900 cursor-pointer"
                          title="Delete category"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </form>

            <form
              onSubmit={handleAddSubject}
              className="p-3 rounded-2xl bg-amber-50/70 border border-amber-300 space-y-2"
            >
              <p className="text-[10px] font-black uppercase text-amber-950">
                + Add New Subject to Any Category
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={newSubCatId}
                  onChange={(e) => setNewSubCatId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none focus:border-amber-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newSubSection}
                  onChange={(e) => setNewSubSection(e.target.value)}
                  placeholder="Section / Level / Book"
                  className="flex-1 min-w-[130px] px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubLabel}
                  onChange={(e) => setNewSubLabel(e.target.value)}
                  placeholder="Subject title..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={catalogSaving || !newSubLabel.trim()}
                  className="care-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </form>
          </div>

          {customSubjects.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-black uppercase text-slate-600">
                Custom Subjects ({customSubjects.length})
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto care-scroll">
                {customSubjects.map((sub) => (
                  <span
                    key={sub.id}
                    className="px-2 py-1 rounded-lg bg-white border border-purple-200 text-[10px] font-bold text-indigo-950 inline-flex items-center gap-1.5"
                  >
                    <span className="px-1 rounded bg-amber-100 text-amber-950 font-black">
                      {getCategoryShortLabel(sub.categoryId, sub.categoryLabel)} · {sub.sectionLabel}
                    </span>
                    <span className="truncate max-w-[200px]">{sub.subjectLabel}</span>
                    {(careUser?.role === 'admin' || sub.createdBy === careUser?.uid) && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomSubject(sub.id)}
                        className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        title="Delete subject"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add Study Form */}
      {showAdd && (
        <form
          onSubmit={handleSave}
          className="care-card rounded-3xl p-4 border-2 border-amber-400 space-y-3 animate-pop"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-indigo-950 flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-violet-700" />
              Record New Study
            </h3>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="p-1 rounded-lg hover:bg-purple-50 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-extrabold uppercase text-indigo-900 block mb-1">
                Member *
              </label>
              <MemberSearchPicker
                value={selMember?.name || ''}
                onSelect={(m) => setSelMember(m)}
                members={scopedMembers}
                hierarchy={fullHierarchy}
                placeholder="Search member..."
                tone="violet"
                compact={false}
              />
            </div>

            <div>
              <label className="text-[10px] font-extrabold uppercase text-teal-800 block mb-1">
                Preacher (Whole Zion)
              </label>
              <MemberSearchPicker
                value={selPreacher?.name || ''}
                onSelect={(m) => setSelPreacher(m)}
                members={fullHierarchy.members}
                hierarchy={fullHierarchy}
                placeholder="Search preacher from whole Zion..."
                tone="teal"
                compact={false}
              />
            </div>

            <div>
              <label className="text-[10px] font-extrabold uppercase text-amber-800 block mb-1">
                Date *
              </label>
              <RoyalDatePicker
                size="md"
                clearable={false}
                value={date}
                onChange={(iso) => iso && setDate(iso)}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-violet-800 block mb-1">
              Select Subject (All {totalCount} Subjects across {categories.length} Categories) *
            </label>
            <StudySubjectPicker
              value={selSubjectKey}
              onSelect={(s) => setSelSubjectKey(s.subjectKey)}
              careUser={careUser}
            />
          </div>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-slate-600 block mb-1">
              Note (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Study remarks or next step..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-purple-200 text-xs font-semibold outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !selMember || !selSubjectKey}
              className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Study'}
            </button>
          </div>
        </form>
      )}

      {/* ================================================================
         VIEW 1: ATTENDANCE-STYLE ALL MEMBERS STUDY CHECKLIST TABLE
         ================================================================ */}
      {viewMode === 'table' && (
        <div className="space-y-2.5">
          {/* Attendance-style Control Bar */}
          <div className="care-card rounded-2xl p-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              <CompactSearch
                value={search}
                onChange={setSearch}
                placeholder="Search member / preacher / subject..."
                focusRingClass="focus:border-violet-400"
              />
              <div className="flex items-center gap-1">
                <Filter className="w-3 h-3 text-violet-600 hidden sm:block" />
                <CuteSelect
                  value={statusFilter}
                  onChange={(v) => setStatusFilter(v as StudyStatusFilter)}
                  tone="violet"
                  size="xs"
                  menuTitle="Study Status Filter"
                  options={[
                    { value: 'all', label: 'All Members' },
                    { value: 'any', label: 'Any Study (≥1)' },
                    { value: 'zero', label: 'Not Started (0)' },
                    { value: 'this_month', label: 'Studied This Month' },
                    { value: 'p1_24', label: '1% – 24%' },
                    { value: 'p25_49', label: '25% – 49%' },
                    { value: 'p50_74', label: '50% – 74%' },
                    { value: 'p75_99', label: '75% – 99%' },
                    { value: 'p100', label: '100% Complete' },
                  ]}
                />
              </div>
              <div className="flex items-center gap-1">
                <ArrowUpDown className="w-3 h-3 text-amber-600" />
                <CuteSelect
                  value={sortBy}
                  onChange={(v) => setSortBy(v as StudySortBy)}
                  tone="amber"
                  size="xs"
                  menuTitle="Sort Members"
                  options={[
                    { value: 'format', label: 'Format Order' },
                    { value: 'name_asc', label: 'Name A → Z' },
                    { value: 'name_desc', label: 'Name Z → A' },
                    { value: 'pct_desc', label: 'Progress High → Low' },
                    { value: 'pct_asc', label: 'Progress Low → High' },
                    { value: 'sessions_desc', label: 'Most Study Logs' },
                    { value: 'recent_desc', label: 'Recent Study First' },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5">
              <HierarchyFilterBar
                value={hFilter}
                onChange={setHFilter}
                options={hFilterOptions}
                selectedCount={selectedIds.size}
                allSelected={allSelected}
                onToggleSelectAll={toggleSelectAll}
                onClearSelection={() => setSelectedIds(new Set())}
              />
              {/* Matrix Columns Toggle: Sections vs All Subjects */}
              <div className="inline-flex p-0.5 rounded-xl bg-amber-50 border border-amber-400/80">
                <button
                  type="button"
                  onClick={() => setMatrixMode('sections')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer inline-flex items-center gap-1 ${
                    matrixMode === 'sections'
                      ? 'bg-indigo-950 text-amber-200'
                      : 'text-indigo-950 hover:bg-white'
                  }`}
                  title="Compact Section columns (L1..SM2, B1..B8)"
                >
                  <LayoutGrid className="w-3 h-3" />
                  Sections
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixMode('subjects')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer inline-flex items-center gap-1 ${
                    matrixMode === 'subjects'
                      ? 'bg-indigo-950 text-amber-200'
                      : 'text-indigo-950 hover:bg-white'
                  }`}
                  title="Every single subject column as an interactive checklist"
                >
                  <ListChecks className="w-3 h-3" />
                  Subjects ({visibleSubjects.length})
                </button>
              </div>
            </div>
          </div>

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

          {/* Main Attendance-Style Sticky Table */}
          <div className="care-card rounded-3xl overflow-hidden">
            {loading ? (
              <div className="py-12 text-center text-xs font-bold text-slate-500">
                Loading members &amp; study progress...
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="py-12 text-center space-y-1">
                <p className="text-sm font-black text-slate-600">No members match your filter</p>
                <p className="text-xs font-semibold text-slate-400">
                  Adjust search, status, or hierarchy filters above.
                </p>
              </div>
            ) : (
              <StickyTableScroll>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    {/* Top Row: Category group headers */}
                    <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-white">
                      <th
                        rowSpan={2}
                        style={{ width: '215px', minWidth: '215px', maxWidth: '215px', left: 0 }}
                        className="sticky z-40 px-2.5 py-2 text-left font-black border-b-2 border-r border-amber-400/70 bg-indigo-950"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span style={{ color: '#FFFFFF' }} className="text-[11px]">
                            # · Member ({filteredRows.length})
                          </span>
                        </div>
                      </th>
                      <th
                        rowSpan={2}
                        style={{
                          width: '126px',
                          minWidth: '126px',
                          maxWidth: '126px',
                          left: '215px',
                        }}
                        className="sticky z-40 px-2 py-2 text-center font-black border-b-2 border-r-2 border-r-amber-400 border-b-amber-400/70 bg-purple-950 sticky-col-shadow"
                      >
                        <div className="text-[10px] text-amber-200 leading-tight">Progress</div>
                        <div className="text-[9px] text-amber-100/80 font-bold truncate">
                          {activeScopeLabel}
                        </div>
                      </th>
                      <th
                        rowSpan={2}
                        className="px-2 py-2 text-center font-black border-b-2 border-l border-purple-700/60 bg-indigo-950 min-w-[116px]"
                      >
                        <span className="text-[10px] text-amber-200">Last Study</span>
                      </th>

                      {/* Dynamic Category Progress Group */}
                      <th
                        colSpan={categories.length}
                        className="px-2 py-1 text-center font-black text-[10px] text-amber-200 border-b border-l border-amber-400/50 bg-indigo-900"
                      >
                        Category Progress
                      </th>

                      {/* Dynamic Matrix Columns Group */}
                      {matrixMode === 'sections' ? (
                        <th
                          colSpan={visibleSections.length}
                          className="px-2 py-1 text-center font-black text-[10px] text-amber-200 border-b border-l border-amber-400/50 bg-teal-950"
                        >
                          Sections Checklist ({visibleSections.length}) · Click any cell for full
                          subjects
                        </th>
                      ) : (
                        visibleSections.map((sec) => (
                          <th
                            key={`sg-${sec.key}`}
                            colSpan={sec.items.length}
                            className={`px-2 py-1 text-center font-black text-[10px] border-b border-l border-amber-400/50 whitespace-nowrap ${
                              sec.academy === 'elohim'
                                ? 'bg-indigo-900 text-amber-200'
                                : sec.academy === 'preachingAcademy'
                                ? 'bg-teal-900 text-teal-100'
                                : 'bg-amber-900 text-amber-100'
                            }`}
                          >
                            {sec.academyShortLabel} · {sec.sectionLabel} ({sec.items.length})
                          </th>
                        ))
                      )}
                    </tr>

                    {/* Second Row: Sub-column headers */}
                    <tr className="bg-purple-50 text-indigo-950">
                      {categories.map((cat) => (
                        <th
                          key={`ch-${cat.id}`}
                          className="px-1.5 py-1.5 text-center font-extrabold text-[10px] border-b-2 border-l border-purple-200 whitespace-nowrap min-w-[74px]"
                          title={`${cat.label} (${countsByCategory[cat.id] || 0} subjects)`}
                        >
                          <div>{cat.shortLabel || cat.label}</div>
                          <div className="text-[9px] text-slate-500 font-bold tabular-nums">
                            /{countsByCategory[cat.id] || 0}
                          </div>
                        </th>
                      ))}

                      {matrixMode === 'sections'
                        ? visibleSections.map((sec) => (
                            <th
                              key={`sh-${sec.key}`}
                              className={`px-1 py-1.5 text-center font-extrabold text-[10px] border-b-2 border-l border-purple-200 whitespace-nowrap min-w-[58px] ${
                                sec.academy === 'elohim'
                                  ? 'bg-indigo-50 text-indigo-950'
                                  : sec.academy === 'preachingAcademy'
                                  ? 'bg-teal-50 text-teal-950'
                                  : 'bg-amber-50 text-amber-950'
                              }`}
                              title={`${sec.academyLabel} · ${sec.sectionLabel} (${sec.items.length} subjects)`}
                            >
                              <div>{sec.sectionId}</div>
                              <div className="text-[9px] opacity-70 tabular-nums">
                                /{sec.items.length}
                              </div>
                            </th>
                          ))
                        : visibleSubjects.map((subj) => {
                            const shortCode = subj.subjectLabel.match(/^(\d+-\d+)/)?.[1] || subj.sectionId;
                            return (
                              <th
                                key={`subh-${subj.subjectKey}`}
                                className={`px-1 py-1.5 text-center font-extrabold text-[9px] border-b-2 border-l border-purple-200 min-w-[44px] max-w-[54px] ${
                                  subj.academy === 'elohim'
                                    ? 'bg-indigo-50/80 text-indigo-950'
                                    : subj.academy === 'preachingAcademy'
                                    ? 'bg-teal-50/80 text-teal-950'
                                    : 'bg-amber-50/80 text-amber-950'
                                }`}
                                title={`${subj.academyLabel} · ${subj.sectionLabel}\n${subj.subjectLabel}`}
                              >
                                <div className="truncate">{shortCode}</div>
                              </th>
                            );
                          })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-purple-100 bg-white">
                    {pagination.pageItems.map((row, idx) => {
                      const rowNum = pagination.startIdx + idx + 1;
                      const isCheckedRow = selectedIds.has(row.member.id);
                      const last = row.lastEntry;
                      return (
                        <tr
                          key={row.member.id}
                          className={`group transition-colors ${
                            isCheckedRow ? 'bg-amber-50/70' : 'hover:bg-purple-50/40'
                          }`}
                        >
                          {/* Sticky Col 1: # + Member Name */}
                          <td
                            style={{
                              width: '215px',
                              minWidth: '215px',
                              maxWidth: '215px',
                              left: 0,
                            }}
                            className={`sticky z-20 px-2.5 py-2 border-r border-purple-200 align-middle ${
                              isCheckedRow ? 'bg-amber-50' : 'bg-white group-hover:bg-purple-50'
                            }`}
                          >
                            <div className="flex items-start gap-1.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isCheckedRow}
                                onChange={() => toggleRowSelect(row.member.id)}
                                className="w-3.5 h-3.5 mt-1 accent-amber-500 cursor-pointer shrink-0"
                              />
                              <span className="text-[10px] font-black text-slate-400 mt-1 tabular-nums w-5 shrink-0">
                                {rowNum}
                              </span>
                              <MemberAvatar
                                name={row.member.name}
                                photo={row.member.photo}
                                size="xs"
                              />
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => emitOpenMemberProfile(row.member)}
                                  className="text-[11px] font-black text-indigo-950 hover:text-violet-700 hover:underline truncate block max-w-full text-left cursor-pointer leading-tight"
                                >
                                  {row.member.name}
                                </button>
                                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                  {row.monthEntries.length > 0 && (
                                    <span className="px-1 rounded bg-sky-100 border border-sky-300 text-sky-900 text-[9px] font-black tabular-nums">
                                      Mo: {row.monthEntries.length}
                                    </span>
                                  )}
                                  {row.allEntries.length > 0 && (
                                    <span className="px-1 rounded bg-purple-100 text-purple-900 text-[9px] font-bold tabular-nums">
                                      {row.allEntries.length} logs
                                    </span>
                                  )}
                                </div>
                                <MemberHierarchyBadges
                                  member={row.member}
                                  hierarchy={fullHierarchy}
                                  compact
                                />
                              </div>
                            </div>
                          </td>

                          {/* Sticky Col 2: Overall/Filtered Progress + % (opens full checklist modal) */}
                          <td
                            style={{
                              width: '126px',
                              minWidth: '126px',
                              maxWidth: '126px',
                              left: '215px',
                            }}
                            className={`sticky z-20 px-2 py-2 border-r-2 border-r-amber-400 sticky-col-shadow align-middle ${
                              isCheckedRow ? 'bg-amber-50' : 'bg-white group-hover:bg-purple-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setChecklistTarget({
                                  member: row.member,
                                  category: effectiveFilter,
                                  section: sectionFilter,
                                })
                              }
                              className="w-full text-left space-y-1 cursor-pointer hover:opacity-85"
                              title="Open full Study Checklist for this member"
                            >
                              <div className="flex items-center justify-between text-[10px] font-black tabular-nums">
                                <span className="text-indigo-950">
                                  {row.filteredDone}/{row.filteredTotal}
                                </span>
                                <span
                                  className={
                                    row.filteredPct === 100
                                      ? 'text-emerald-700'
                                      : row.filteredPct >= 50
                                      ? 'text-violet-700'
                                      : row.filteredPct > 0
                                      ? 'text-amber-700'
                                      : 'text-slate-400'
                                  }
                                >
                                  {row.filteredPct}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-purple-100 overflow-hidden border border-purple-200">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    row.filteredPct === 100
                                      ? 'bg-emerald-500'
                                      : 'bg-gradient-to-r from-indigo-700 via-violet-600 to-amber-500'
                                  }`}
                                  style={{ width: `${row.filteredPct}%` }}
                                />
                              </div>
                            </button>
                          </td>

                          {/* Col 3: Last Study info */}
                          <td className="px-2 py-1.5 border-l border-purple-100 text-center align-middle">
                            {last ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setChecklistTarget({
                                    member: row.member,
                                    subjectKey: last.subjectKey,
                                  })
                                }
                                className="text-left block w-full cursor-pointer hover:underline"
                                title={`${last.subjectLabel}\nPreacher: ${last.preacherName || '—'}`}
                              >
                                <div className="text-[10px] font-black text-amber-950 tabular-nums">
                                  {last.date}
                                </div>
                                <div className="text-[9px] font-bold text-indigo-900 truncate max-w-[110px]">
                                  {last.subjectLabel}
                                </div>
                                {last.preacherName && (
                                  <div className="text-[9px] font-bold text-teal-800 truncate max-w-[110px]">
                                    by {last.preacherName}
                                  </div>
                                )}
                              </button>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-300">—</span>
                            )}
                          </td>

                          {/* Dynamic Category Breakdown Columns */}
                          {categories.map((cat) => {
                            const total = countsByCategory[cat.id] || 0;
                            const done = row.catDone[cat.id] || 0;
                            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                            return (
                              <td
                                key={`cd-${row.member.id}-${cat.id}`}
                                className="px-1.5 py-1.5 border-l border-purple-100 text-center align-middle"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setChecklistTarget({
                                      member: row.member,
                                      category: cat.id,
                                    })
                                  }
                                  className="w-full cursor-pointer hover:bg-amber-50 rounded-lg p-1 transition-colors"
                                  title={`${cat.label}: ${done}/${total} (${pct}%)`}
                                >
                                  <div
                                    className={`text-[10px] font-black tabular-nums ${
                                      pct === 100
                                        ? 'text-emerald-700'
                                        : done > 0
                                        ? 'text-indigo-950'
                                        : 'text-slate-300'
                                    }`}
                                  >
                                    {done}/{total}
                                  </div>
                                  <div className="text-[9px] font-bold tabular-nums text-slate-500">
                                    {pct}%
                                  </div>
                                </button>
                              </td>
                            );
                          })}

                          {/* Dynamic Section Checklist Cells OR Individual Subject Checkbox Cells */}
                          {matrixMode === 'sections'
                            ? visibleSections.map((sec) => {
                                const done = row.secDone[sec.key] || 0;
                                const total = sec.items.length;
                                const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                                return (
                                  <td
                                    key={`sc-${row.member.id}-${sec.key}`}
                                    className="px-1 py-1.5 border-l border-purple-100 text-center align-middle"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setChecklistTarget({
                                          member: row.member,
                                          category: sec.academy,
                                          section: sec.sectionLabel,
                                        })
                                      }
                                      className={`w-full min-w-[46px] px-1 py-1 rounded-lg border text-[10px] font-black tabular-nums cursor-pointer transition-all hover:scale-[1.03] ${
                                        pct === 100
                                          ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs'
                                          : done > 0
                                          ? 'bg-amber-100 border-amber-400 text-indigo-950'
                                          : 'bg-slate-50 border-slate-200 text-slate-300 hover:border-amber-400 hover:text-indigo-900'
                                      }`}
                                      title={`${row.member.name} · ${sec.academyLabel} ${sec.sectionLabel}: ${done}/${total} (${pct}%)\nClick to open checklist`}
                                    >
                                      {done}/{total}
                                    </button>
                                  </td>
                                );
                              })
                            : visibleSubjects.map((subj) => {
                                const entries = row.entriesBySubject.get(subj.subjectKey) || [];
                                const isDone = entries.length > 0;
                                const doneThisMonth = entries.some((e) => e.monthKey === monthKey);
                                return (
                                  <td
                                    key={`subc-${row.member.id}-${subj.subjectKey}`}
                                    className="px-0.5 py-1 border-l border-purple-100 text-center align-middle"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isDone) {
                                          setChecklistTarget({
                                            member: row.member,
                                            category: subj.academy,
                                            section: subj.sectionLabel,
                                            subjectKey: subj.subjectKey,
                                          });
                                        } else if (careUser) {
                                          setQuickRecordTarget({
                                            member: row.member,
                                            subject: subj,
                                          });
                                        }
                                      }}
                                      className={`w-7 h-7 mx-auto rounded-lg border inline-flex items-center justify-center cursor-pointer transition-all hover:scale-105 ${
                                        isDone
                                          ? doneThisMonth
                                            ? 'bg-emerald-500 border-amber-300 text-white ring-1 ring-amber-300'
                                            : 'bg-emerald-500 border-emerald-600 text-white'
                                          : 'bg-white border-purple-200 text-transparent hover:border-amber-500 hover:bg-amber-50'
                                      }`}
                                      title={
                                        isDone
                                          ? `${subj.subjectLabel}\nDone ×${entries.length} · Last: ${entries[0].date}${
                                              entries[0].preacherName
                                                ? ` by ${entries[0].preacherName}`
                                                : ''
                                            }\nClick to view history or add more`
                                          : `${subj.subjectLabel}\nClick to record study`
                                      }
                                    >
                                      {isDone ? (
                                        entries.length > 1 ? (
                                          <span className="text-[9px] font-black tabular-nums">
                                            ×{entries.length}
                                          </span>
                                        ) : (
                                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                                        )
                                      ) : (
                                        <span className="w-1.5 h-1.5 rounded-full bg-purple-200" />
                                      )}
                                    </button>
                                  </td>
                                );
                              })}
                        </tr>
                      );
                    })}
                  </tbody>

                  {/* Summary Footer Row */}
                  <tfoot>
                    <tr className="bg-indigo-950 text-amber-200 font-black text-[10px]">
                      <td
                        style={{ left: 0 }}
                        className="sticky z-20 px-2.5 py-2 bg-indigo-950 border-t-2 border-amber-400 border-r border-amber-400/50"
                      >
                        TOTAL / AVG ({summaryStats.memberCount} members)
                      </td>
                      <td
                        style={{ left: '215px' }}
                        className="sticky z-20 px-2 py-2 bg-purple-950 text-center border-t-2 border-amber-400 border-r-2 border-r-amber-400 tabular-nums sticky-col-shadow"
                      >
                        Avg {summaryStats.avgPct}%
                      </td>
                      <td className="px-2 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums">
                        {summaryStats.membersStudied} studied
                      </td>
                      {categories.map((cat) => (
                        <td
                          key={`ftc-${cat.id}`}
                          className="px-1.5 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                        >
                          {summaryStats.catSums[cat.id] || 0}
                        </td>
                      ))}
                      {matrixMode === 'sections'
                        ? visibleSections.map((sec) => (
                            <td
                              key={`fts-${sec.key}`}
                              className="px-1 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                            >
                              {summaryStats.secSums[sec.key] || 0}
                            </td>
                          ))
                        : visibleSubjects.map((subj) => (
                            <td
                              key={`ftsub-${subj.subjectKey}`}
                              className="px-1 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                            >
                              {summaryStats.subjSums[subj.subjectKey] || 0}
                            </td>
                          ))}
                    </tr>
                  </tfoot>
                </table>
              </StickyTableScroll>
            )}
          </div>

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
        </div>
      )}

      {/* ================================================================
         VIEW 2: CHRONOLOGICAL STUDY LOGS
         ================================================================ */}
      {viewMode === 'logs' && (
        <div className="space-y-2.5">
          <div className="care-card rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member, preacher, category, subject, date..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
              />
            </div>

            <div className="inline-flex p-0.5 rounded-xl bg-purple-50 border border-purple-200">
              <button
                type="button"
                onClick={() => setRangeMode('month')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                  rangeMode === 'month' ? 'bg-indigo-950 text-amber-200' : 'text-slate-600'
                }`}
              >
                This Month ({scopedMonthStudies.length})
              </button>
              <button
                type="button"
                onClick={() => setRangeMode('all')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                  rangeMode === 'all' ? 'bg-indigo-950 text-amber-200' : 'text-slate-600'
                }`}
              >
                All Time ({scopedAllStudies.length})
              </button>
            </div>
          </div>

          <div className="care-card rounded-3xl overflow-hidden">
            <div className="px-4 py-2.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/70 flex items-center justify-between">
              <span style={{ color: '#FFFFFF' }} className="text-xs sm:text-sm font-black">
                Study Records ({filteredLogs.length})
              </span>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs font-bold text-slate-500">
                Loading studies...
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="py-12 text-center space-y-1">
                <p className="text-sm font-black text-slate-600">No study records yet</p>
                <p className="text-xs font-semibold text-slate-400">
                  Click any member cell in <strong>Members Table</strong>, press{' '}
                  <strong>Add Study</strong> above, or check a <strong>Study</strong> task inside
                  any <strong>Target</strong> card!
                </p>
              </div>
            ) : (
              <div className="divide-y divide-purple-100">
                {filteredLogs.map((s) => {
                  const member = memberById.get(s.memberId);
                  const preacher = s.preacherId ? memberById.get(s.preacherId) : undefined;
                  const f = member ? getMemberHierarchyFields(member, fullHierarchy) : null;
                  return (
                    <div
                      key={s.id}
                      className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-start justify-between gap-2.5 hover:bg-amber-50/40"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-400 text-amber-950 text-[10px] font-black inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-2.5 h-2.5" />
                            {s.date}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black border ${
                              s.academy === 'elohim'
                                ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                                : s.academy === 'preachingAcademy'
                                ? 'bg-teal-100 border-teal-300 text-teal-900'
                                : 'bg-amber-100 border-amber-400 text-amber-950'
                            }`}
                          >
                            {getCategoryShortLabel(s.academy, s.academyLabel)} ·{' '}
                            {s.sectionLabel || s.subjectKey}
                          </span>
                          {s.source === 'target' && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-300 text-violet-900 text-[9px] font-black inline-flex items-center gap-0.5">
                              <Target className="w-2.5 h-2.5" />
                              Target
                            </span>
                          )}
                        </div>

                        <p className="text-xs sm:text-sm font-black text-indigo-950">
                          {s.subjectLabel}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-bold text-slate-600">
                          <span>
                            Member:{' '}
                            {member ? (
                              <button
                                type="button"
                                onClick={() => emitOpenMemberProfile(member)}
                                className="text-indigo-950 hover:text-violet-700 hover:underline font-black cursor-pointer"
                              >
                                {s.memberName}
                              </button>
                            ) : (
                              <strong className="text-indigo-950">{s.memberName}</strong>
                            )}
                            {f && (
                              <span className="text-[10px] text-slate-400 ml-1">
                                ({f.area} · {f.age} · G{stripPrefixNum(f.group)} · U
                                {stripPrefixNum(f.unit)})
                              </span>
                            )}
                          </span>

                          {s.preacherName && (
                            <span className="inline-flex items-center gap-1 text-teal-800">
                              <UserCheck className="w-3 h-3" />
                              Preacher:{' '}
                              {preacher ? (
                                <button
                                  type="button"
                                  onClick={() => emitOpenMemberProfile(preacher)}
                                  className="hover:underline font-black cursor-pointer"
                                >
                                  {s.preacherName}
                                </button>
                              ) : (
                                <strong>{s.preacherName}</strong>
                              )}
                            </span>
                          )}
                        </div>

                        {s.note && (
                          <p className="text-[11px] font-semibold text-slate-600 bg-amber-50/60 border border-amber-200/80 rounded-lg px-2 py-1 mt-1">
                            {s.note}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDelete(s)}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 cursor-pointer shrink-0"
                        title="Delete study entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Member Study Checklist Modal (opened from Progress / Section / Checked Subject) */}
      {checklistTarget && (
        <MemberStudyChecklistModal
          open={true}
          member={checklistTarget.member}
          memberStudies={studiesByMemberId.get(checklistTarget.member.id) || []}
          monthKey={monthKey}
          initialCategory={checklistTarget.category || 'all'}
          initialSection={checklistTarget.section || ''}
          initialSubjectKey={checklistTarget.subjectKey || ''}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          onClose={() => setChecklistTarget(null)}
        />
      )}

      {/* Quick Study Record Modal (opened from clicking an unchecked subject cell) */}
      {quickRecordTarget && careUser && (
        <TargetStudyModal
          open={true}
          member={quickRecordTarget.member}
          defaultSubjectKey={quickRecordTarget.subject.subjectKey}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          source="study"
          onSaved={async () => {}}
          onClose={() => setQuickRecordTarget(null)}
        />
      )}
        </>
      )}
    </div>
  );
};
