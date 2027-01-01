import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { Member } from '../types/care';
import { useStudyCatalog } from '../utils/studySubjects';
import { computeAcademySummary, type AcademySummary } from '../utils/academies';
import {
  computeMemberStats,
  formatMonthTitle,
  getDaysInMonth,
  getMonthWeeks,
  type MemberMonthlyStats,
} from '../utils/calendar';
import { memberMatchesSearch } from '../utils/scope';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { AutoScrollStrip } from './AutoScrollStrip';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { emitCareJump, emitOpenMemberProfile } from '../utils/careEvents';
import {
  buildAttendanceBreakdown,
  buildPreachingBreakdown,
  CodeBreakdownCard,
  CodeCategoryStrip,
} from './CodeBreakdownPanel';
import { AttendanceStatusMatrix } from './AttendanceStatusMatrix';
import {
  compareAreas,
  getAgeOrderIndex,
  getAgeShortCode,
  getGroupOrderIndex,
  getGroupShortCode,
  getUnitOrderIndex,
  getUnitShortCode,
  stripPrefixNum,
} from '../utils/ordering';
import {
  Activity,
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpDown,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  Check,
  ChevronRight,
  Coins,
  Eye,
  Filter,
  GraduationCap,
  HeartHandshake,
  Home,
  LayoutGrid,
  LineChart,
  Megaphone,
  Minus,
  Phone,
  PieChart,
  Search,
  Sparkles,
  Table2,
  Users,
  X,
} from 'lucide-react';

export type DashView = 'overview' | 'charts' | 'compare' | 'table' | 'cards';

interface DashboardViewProps {
  scope: ScopeSelection;
  onScopeChange: (next: ScopeSelection) => void;
  onJumpToMission: (bucketId: string) => void;
  requestedView?: { view: DashView; ts: number } | null;
}

type DashFilter =
  | 'all'
  | '1w'
  | '4w'
  | '0w'
  | 'tither'
  | 'non_tither'
  | 'preaching'
  | 'visited'
  | 'visit0'
  | 'elohim'
  | 'preach_acad';
type BreakdownSort =
  | 'name'
  | 'oneW'
  | 'fourW'
  | 'zeroW'
  | 'tithe'
  | 'preaching'
  | 'visits'
  | 'elohim'
  | 'preachAcad';

interface MemberWithStats {
  member: Member;
  stats: MemberMonthlyStats;
  prevStats: MemberMonthlyStats;
  academy: AcademySummary;
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const DashboardView: React.FC<DashboardViewProps> = ({
  scope,
  onScopeChange,
  onJumpToMission,
  requestedView,
}) => {
  const {
    careUser,
    monthKey,
    prevMonthKey,
    scopedHierarchy,
    fullHierarchy,
    recordsByMember,
    prevRecordsByMember,
    academiesByMember,
  } = useCare();
  const { totalCount: totalStudySubjects } = useStudyCatalog(true);
  const [studySubjectsByMember, setStudySubjectsByMember] = useState<Record<string, Set<string>>>({});

  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') return;
    const unsub = onSnapshot(
      collection(db, 'studies'),
      (snap) => {
        const map: Record<string, Set<string>> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { memberId?: string; subjectKey?: string };
          if (!data.memberId || !data.subjectKey) return;
          if (!map[data.memberId]) map[data.memberId] = new Set();
          map[data.memberId].add(data.subjectKey);
        });
        setStudySubjectsByMember(map);
      },
      () => {}
    );
    return () => unsub();
  }, [careUser]);

  const [dashView, setDashView] = useState<DashView>('overview');
  React.useEffect(() => {
    if (requestedView?.view) setDashView(requestedView.view);
  }, [requestedView?.ts, requestedView?.view]);
  const [dashFilter, setDashFilter] = useState<DashFilter>('all');
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');
  const [breakdownSort, setBreakdownSort] = useState<BreakdownSort>('name');
  const [onlyActiveBreakdown, setOnlyActiveBreakdown] = useState<boolean>(true);
  const [activeWeekIdx, setActiveWeekIdx] = useState<number | null>(null);

  // Interactive Click-to-Inspect Detail Drawer state
  const [detailModal, setDetailModal] = useState<{
    title: string;
    subtitle: string;
    accent: string;
    items: MemberWithStats[];
  } | null>(null);
  const [detailSearch, setDetailSearch] = useState('');

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);
  const prevWeeks = useMemo(() => getMonthWeeks(prevMonthKey), [prevMonthKey]);
  const prevDaysInMonth = useMemo(() => getDaysInMonth(prevMonthKey), [prevMonthKey]);

  const members = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const allMemberStats = useMemo<MemberWithStats[]>(
    () =>
      members.map((m) => ({
        member: m,
        stats: computeMemberStats(recordsByMember[m.id], weeks, daysInMonth),
        prevStats: computeMemberStats(prevRecordsByMember[m.id], prevWeeks, prevDaysInMonth),
        academy: computeAcademySummary(academiesByMember[m.id]),
      })),
    [
      members,
      recordsByMember,
      prevRecordsByMember,
      academiesByMember,
      weeks,
      daysInMonth,
      prevWeeks,
      prevDaysInMonth,
    ]
  );

  // Apply quick dashboard filter
  const memberStats = useMemo(() => {
    if (dashFilter === 'all') return allMemberStats;
    if (dashFilter === '1w') return allMemberStats.filter((x) => x.stats.is1W);
    if (dashFilter === '4w') return allMemberStats.filter((x) => x.stats.is4W);
    if (dashFilter === '0w') return allMemberStats.filter((x) => x.stats.attendanceTotal === 0);
    if (dashFilter === 'tither') return allMemberStats.filter((x) => x.stats.tithePaidAny);
    if (dashFilter === 'non_tither') return allMemberStats.filter((x) => !x.stats.tithePaidAny);
    if (dashFilter === 'preaching')
      return allMemberStats.filter((x) => x.stats.preachingTotalDays > 0);
    if (dashFilter === 'visited') return allMemberStats.filter((x) => x.stats.visitedAny);
    if (dashFilter === 'visit0') return allMemberStats.filter((x) => !x.stats.visitedAny);
    if (dashFilter === 'elohim') return allMemberStats.filter((x) => x.academy.elohimChecks > 0);
    return allMemberStats.filter((x) => x.academy.preachingChecks > 0);
  }, [allMemberStats, dashFilter]);

  const summarize = (list: MemberWithStats[], usePrev: boolean) => {
    const total = list.length;
    let oneW = 0;
    let fourW = 0;
    let zeroW = 0;
    let midW = 0; // 1..3
    let totalAttendance = 0;
    let tithePaid = 0;
    let preachingActive = 0;
    let preachingDays = 0;
    let p0 = 0;
    let p1_4 = 0;
    let p5_8 = 0;
    let p9_12 = 0;
    let p12 = 0;
    let visitedMembers = 0;
    let totalVisits = 0;
    let unityVisits = 0;
    let elohimPctSum = 0;
    let elohimCompleted = 0;
    let preachAcadPctSum = 0;
    let preachAcadCompleted = 0;

    list.forEach((item) => {
      const s = usePrev ? item.prevStats : item.stats;
      if (s.attendanceTotal === 0) zeroW += 1;
      else if (s.attendanceTotal < 4) midW += 1;
      if (s.is1W) oneW += 1;
      if (s.is4W) fourW += 1;
      totalAttendance += s.attendanceTotal;
      if (s.tithePaidAny) tithePaid += 1;
      if (s.preachingTotalDays > 0) preachingActive += 1;
      preachingDays += s.preachingTotalDays;
      if (s.visitedAny) visitedMembers += 1;
      totalVisits += s.visitsCount;
      unityVisits += s.unityVisitsCount;

      elohimPctSum += item.academy.elohimPct;
      elohimCompleted += item.academy.elohimCompleted;
      preachAcadPctSum += item.academy.preachingPct;
      preachAcadCompleted += item.academy.preachingCompleted;

      const d = s.preachingTotalDays;
      if (d === 0) p0 += 1;
      else if (d <= 4) p1_4 += 1;
      else if (d <= 8) p5_8 += 1;
      else if (d <= 12) p9_12 += 1;
      else p12 += 1;
    });

    return {
      total,
      oneW,
      fourW,
      zeroW,
      midW,
      totalAttendance,
      tithePaid,
      titheUnpaid: total - tithePaid,
      preachingActive,
      preachingDays,
      p0,
      p1_4,
      p5_8,
      p9_12,
      p12,
      visitedMembers,
      visit0: total - visitedMembers,
      totalVisits,
      unityVisits,
      visitedPct: total ? Math.round((visitedMembers / total) * 100) : 0,
      elohimAvgPct: total ? Math.round(elohimPctSum / total) : 0,
      elohimCompleted,
      preachAcadAvgPct: total ? Math.round(preachAcadPctSum / total) : 0,
      preachAcadCompleted,
      oneWPct: total ? Math.round((oneW / total) * 100) : 0,
      fourWPct: total ? Math.round((fourW / total) * 100) : 0,
      zeroWPct: total ? Math.round((zeroW / total) * 100) : 0,
      tithePct: total ? Math.round((tithePaid / total) * 100) : 0,
      preachingPct: total ? Math.round((preachingActive / total) * 100) : 0,
    };
  };

  const kpi = useMemo(() => summarize(memberStats, false), [memberStats]);
  const prevKpi = useMemo(() => summarize(memberStats, true), [memberStats]);
  const attCodeBreakdown = useMemo(() => buildAttendanceBreakdown(memberStats), [memberStats]);
  const preachCodeBreakdown = useMemo(() => buildPreachingBreakdown(memberStats), [memberStats]);
  const matrixMembers = useMemo(() => memberStats.map((x) => x.member), [memberStats]);

  const ssStats = useMemo(() => {
    let active = 0;
    let prevActive = 0;
    memberStats.forEach((x) => {
      const rec = recordsByMember[x.member.id];
      const prevRec = prevRecordsByMember[x.member.id];
      if (rec?.sabbathSchool && weeks.some((w) => rec.sabbathSchool?.[w.weekKey])) active += 1;
      if (prevRec?.sabbathSchool && prevWeeks.some((w) => prevRec.sabbathSchool?.[w.weekKey]))
        prevActive += 1;
    });
    return {
      active,
      ss0: Math.max(0, memberStats.length - active),
      delta: active - prevActive,
      pct: memberStats.length ? Math.round((active / memberStats.length) * 100) : 0,
    };
  }, [memberStats, recordsByMember, prevRecordsByMember, weeks, prevWeeks]);

  const studyDashStats = useMemo(() => {
    let membersStudied = 0;
    let pctSum = 0;
    let totalDone = 0;
    memberStats.forEach((x) => {
      const done = studySubjectsByMember[x.member.id]?.size || 0;
      if (done > 0) membersStudied += 1;
      totalDone += done;
      if (totalStudySubjects > 0) {
        pctSum += Math.round((done / totalStudySubjects) * 100);
      }
    });
    return {
      membersStudied,
      study0: Math.max(0, memberStats.length - membersStudied),
      totalDone,
      avgPct: memberStats.length ? Math.round(pctSum / memberStats.length) : 0,
    };
  }, [memberStats, studySubjectsByMember, totalStudySubjects]);

  // Weekly counts dashboard (This Week / Cumulative 1W / Cumulative 4W / Weekly Tithe)
  const weeklyData = useMemo(() => {
    return weeks.map((w, idx) => {
      let thisWeek = 0;
      let cum1W = 0;
      let cum4W = 0;
      let titheCount = 0;
      const weekMembers: MemberWithStats[] = [];

      memberStats.forEach((item) => {
        const c = item.stats.weeklyAttendanceCounts[idx] ?? 0;
        if (c > 0) {
          thisWeek += 1;
          weekMembers.push(item);
        }
        let cum = 0;
        for (let j = 0; j <= idx; j++) cum += item.stats.weeklyAttendanceCounts[j] ?? 0;
        if (cum >= 1) cum1W += 1;
        if (cum >= 4) cum4W += 1;
        if (recordsByMember[item.member.id]?.tithe?.[w.weekKey]) titheCount += 1;
      });
      return { week: w, thisWeek, cum1W, cum4W, titheCount, weekMembers };
    });
  }, [weeks, memberStats, recordsByMember]);

  // Child Breakdown (follows exact Members Table Format Order & short codes!)
  const breakdown = useMemo(() => {
    interface RowMeta {
      projectName?: string;
      areaName?: string;
      ageCode?: string;
      groupNum?: string;
      unitNum?: string;
      ageOrder?: number;
      groupOrder?: number;
      unitOrder?: number;
    }

    const computeRow = (id: string, name: string, subset: MemberWithStats[], meta: RowMeta = {}) => {
      const curr = summarize(subset, false);
      const prev = summarize(subset, true);
      return {
        id,
        name,
        meta,
        total: curr.total,
        oneW: curr.oneW,
        oneWPct: curr.oneWPct,
        oneWDiff: curr.oneW - prev.oneW,
        fourW: curr.fourW,
        fourWPct: curr.fourWPct,
        fourWDiff: curr.fourW - prev.fourW,
        zeroW: curr.zeroW,
        tithePaid: curr.tithePaid,
        tithePct: curr.tithePct,
        titheDiff: curr.tithePaid - prev.tithePaid,
        preachingDays: curr.preachingDays,
        preachingDiff: curr.preachingDays - prev.preachingDays,
        visitedMembers: curr.visitedMembers,
        visitsDiff: curr.visitedMembers - prev.visitedMembers,
        unityVisits: curr.unityVisits,
        elohimAvgPct: curr.elohimAvgPct,
        preachAcadAvgPct: curr.preachAcadAvgPct,
        subset,
      };
    };

    // O(1) lookup Maps & single-pass member grouping (eliminates O(N²) scans across thousands of Units!)
    const projMap = new Map(fullHierarchy.projects.map((x) => [x.id, x]));
    const areaMap = new Map(fullHierarchy.areas.map((x) => [x.id, x]));
    const ageMap = new Map(fullHierarchy.ages.map((x) => [x.id, x]));
    const groupMap = new Map(fullHierarchy.groups.map((x) => [x.id, x]));

    const byUnit = new Map<string, MemberWithStats[]>();
    const byGroup = new Map<string, MemberWithStats[]>();
    const byArea = new Map<string, MemberWithStats[]>();
    for (const item of memberStats) {
      const m = item.member;
      let arr = byUnit.get(m.unitId);
      if (!arr) { arr = []; byUnit.set(m.unitId, arr); }
      arr.push(item);

      arr = byGroup.get(m.groupId);
      if (!arr) { arr = []; byGroup.set(m.groupId, arr); }
      arr.push(item);

      arr = byArea.get(m.areaId);
      if (!arr) { arr = []; byArea.set(m.areaId, arr); }
      arr.push(item);
    }

    const getUnitMeta = (u: { projectId: string; areaId: string; ageId: string; groupId: string; name: string; code?: string; orderIndex?: number }): RowMeta => {
      const p = projMap.get(u.projectId);
      const a = areaMap.get(u.areaId);
      const ag = ageMap.get(u.ageId);
      const g = groupMap.get(u.groupId);
      return {
        projectName: p?.name || '—',
        areaName: a?.name || '—',
        ageCode: getAgeShortCode(ag),
        groupNum: stripPrefixNum(getGroupShortCode(g)),
        unitNum: stripPrefixNum(getUnitShortCode(u)),
        ageOrder: getAgeOrderIndex(ag),
        groupOrder: getGroupOrderIndex(g),
        unitOrder: getUnitOrderIndex(u),
      };
    };

    const getGroupMeta = (g: { projectId: string; areaId: string; ageId: string; name: string; code?: string; orderIndex?: number }): RowMeta => {
      const p = projMap.get(g.projectId);
      const a = areaMap.get(g.areaId);
      const ag = ageMap.get(g.ageId);
      return {
        projectName: p?.name || '—',
        areaName: a?.name || '—',
        ageCode: getAgeShortCode(ag),
        groupNum: stripPrefixNum(getGroupShortCode(g)),
        ageOrder: getAgeOrderIndex(ag),
        groupOrder: getGroupOrderIndex(g),
      };
    };

    const sortRows = (rows: ReturnType<typeof computeRow>[]) => {
      return [...rows].sort((a, b) => {
        if (breakdownSort === 'name') {
          const pCmp = NATURAL_COLLATOR.compare(
            a.meta.projectName || a.name,
            b.meta.projectName || b.name
          );
          if (pCmp !== 0) return pCmp;
          const arCmp = compareAreas(
            { name: a.meta.areaName || '' },
            { name: b.meta.areaName || '' }
          );
          if (arCmp !== 0) return arCmp;
          if ((a.meta.ageOrder ?? 0) !== (b.meta.ageOrder ?? 0)) return (a.meta.ageOrder ?? 0) - (b.meta.ageOrder ?? 0);
          if ((a.meta.groupOrder ?? 0) !== (b.meta.groupOrder ?? 0)) return (a.meta.groupOrder ?? 0) - (b.meta.groupOrder ?? 0);
          if ((a.meta.unitOrder ?? 0) !== (b.meta.unitOrder ?? 0)) return (a.meta.unitOrder ?? 0) - (b.meta.unitOrder ?? 0);
          return NATURAL_COLLATOR.compare(a.name, b.name);
        }
        if (breakdownSort === 'oneW') return b.oneW - a.oneW;
        if (breakdownSort === 'fourW') return b.fourW - a.fourW;
        if (breakdownSort === 'zeroW') return b.zeroW - a.zeroW;
        if (breakdownSort === 'tithe') return b.tithePaid - a.tithePaid;
        if (breakdownSort === 'visits') return b.visitedMembers - a.visitedMembers;
        if (breakdownSort === 'elohim') return b.elohimAvgPct - a.elohimAvgPct;
        if (breakdownSort === 'preachAcad') return b.preachAcadAvgPct - a.preachAcadAvgPct;
        return b.preachingDays - a.preachingDays;
      });
    };

    if (scope.unitId !== 'all') return null;

    if (scope.groupId !== 'all') {
      const units = scopedHierarchy.units.filter((u) => u.groupId === scope.groupId);
      if (units.length === 0) return null;
      const activeUnits = units.filter((u) => (byUnit.get(u.id)?.length || 0) > 0);
      const source = onlyActiveBreakdown && activeUnits.length > 0 ? activeUnits : units;
      const allRows = sortRows(
        source.map((u) =>
          computeRow(u.id, u.name, byUnit.get(u.id) || [], getUnitMeta(u))
        )
      );
      return {
        title: 'Each Unit Breakdown',
        levelKey: 'unitId' as const,
        kind: 'unit' as const,
        allRows,
        totalCount: units.length,
        activeCount: activeUnits.length,
      };
    }

    const visibleGroups = scopedHierarchy.groups.filter(
      (g) =>
        (scope.projectId === 'all' || g.projectId === scope.projectId) &&
        (scope.areaId === 'all' || g.areaId === scope.areaId) &&
        (scope.ageId === 'all' || g.ageId === scope.ageId)
    );
    if (visibleGroups.length === 1) {
      const units = scopedHierarchy.units.filter((u) => u.groupId === visibleGroups[0].id);
      if (units.length > 0) {
        const activeUnits = units.filter((u) => (byUnit.get(u.id)?.length || 0) > 0);
        const source = onlyActiveBreakdown && activeUnits.length > 0 ? activeUnits : units;
        const allRows = sortRows(
          source.map((u) =>
            computeRow(u.id, u.name, byUnit.get(u.id) || [], getUnitMeta(u))
          )
        );
        return {
          title: 'Each Unit Breakdown',
          levelKey: 'unitId' as const,
          kind: 'unit' as const,
          allRows,
          totalCount: units.length,
          activeCount: activeUnits.length,
        };
      }
    }

    if (visibleGroups.length > 1 && scope.ageId !== 'all') {
      const activeGroups = visibleGroups.filter((g) => (byGroup.get(g.id)?.length || 0) > 0);
      const source =
        onlyActiveBreakdown && activeGroups.length > 0 ? activeGroups : visibleGroups;
      const allRows = sortRows(
        source.map((g) =>
          computeRow(g.id, g.name, byGroup.get(g.id) || [], getGroupMeta(g))
        )
      );
      return {
        title: 'Each Group Breakdown',
        levelKey: 'groupId' as const,
        kind: 'group' as const,
        allRows,
        totalCount: visibleGroups.length,
        activeCount: activeGroups.length,
      };
    }

    const visibleAreas = scopedHierarchy.areas.filter(
      (a) => scope.projectId === 'all' || a.projectId === scope.projectId
    );
    if (visibleAreas.length > 1 && scope.areaId === 'all') {
      const activeAreas = visibleAreas.filter((a) => (byArea.get(a.id)?.length || 0) > 0);
      const source = onlyActiveBreakdown && activeAreas.length > 0 ? activeAreas : visibleAreas;
      const allRows = sortRows(
        source.map((a) =>
          computeRow(a.id, a.name, byArea.get(a.id) || [], {
            areaName: a.name,
            projectName: projMap.get(a.projectId)?.name || '—',
          })
        )
      );
      return {
        title: 'Each Zion Breakdown',
        levelKey: 'areaId' as const,
        kind: 'area' as const,
        allRows,
        totalCount: visibleAreas.length,
        activeCount: activeAreas.length,
      };
    }

    const visibleUnits = scopedHierarchy.units.filter(
      (u) =>
        (scope.projectId === 'all' || u.projectId === scope.projectId) &&
        (scope.areaId === 'all' || u.areaId === scope.areaId) &&
        (scope.ageId === 'all' || u.ageId === scope.ageId)
    );
    if (visibleUnits.length > 1) {
      const activeUnits = visibleUnits.filter((u) => (byUnit.get(u.id)?.length || 0) > 0);
      const source = onlyActiveBreakdown && activeUnits.length > 0 ? activeUnits : visibleUnits;
      const allRows = sortRows(
        source.map((u) =>
          computeRow(u.id, u.name, byUnit.get(u.id) || [], getUnitMeta(u))
        )
      );
      return {
        title: 'Units Overview',
        levelKey: 'unitId' as const,
        kind: 'unit' as const,
        allRows,
        totalCount: visibleUnits.length,
        activeCount: activeUnits.length,
      };
    }

    return null;
  }, [scope, scopedHierarchy, fullHierarchy, memberStats, breakdownSort, onlyActiveBreakdown]);

  const breakdownRows = breakdown ? breakdown.allRows : [];

  const openDetails = (
    title: string,
    subtitle: string,
    accent: string,
    items: MemberWithStats[]
  ) => {
    setDetailSearch('');
    setDetailModal({ title, subtitle, accent, items });
  };

  const filteredDetailItems = useMemo(() => {
    if (!detailModal) return [];
    if (!detailSearch.trim()) return detailModal.items;
    return detailModal.items.filter((x) => memberMatchesSearch(x.member, detailSearch, fullHierarchy));
  }, [detailModal, detailSearch, fullHierarchy]);

  const compareMetrics = [
    {
      label: '1 W',
      prev: prevKpi.oneW,
      curr: kpi.oneW,
      invertGood: false,
      accent: 'text-emerald-600',
      bar: 'from-emerald-400 to-teal-500',
      onClick: () =>
        openDetails(
          '1 W Members',
          `${kpi.oneW} members with ≥1 worship`,
          'from-emerald-500 to-teal-500',
          memberStats.filter((x) => x.stats.is1W)
        ),
    },
    {
      label: '4 W',
      prev: prevKpi.fourW,
      curr: kpi.fourW,
      invertGood: false,
      accent: 'text-violet-600',
      bar: 'from-violet-400 to-purple-600',
      onClick: () =>
        openDetails(
          '4 W Members',
          `${kpi.fourW} members with 4+ worships`,
          'from-violet-500 to-purple-600',
          memberStats.filter((x) => x.stats.is4W)
        ),
    },
    {
      label: '0 W',
      prev: prevKpi.zeroW,
      curr: kpi.zeroW,
      invertGood: true,
      accent: 'text-rose-600',
      bar: 'from-rose-400 to-pink-500',
      onClick: () =>
        openDetails(
          '0 W Members',
          `${kpi.zeroW} members needing care`,
          'from-rose-500 to-pink-500',
          memberStats.filter((x) => x.stats.attendanceTotal === 0)
        ),
    },
    {
      label: 'Tithe',
      prev: prevKpi.tithePaid,
      curr: kpi.tithePaid,
      invertGood: false,
      accent: 'text-amber-600',
      bar: 'from-amber-400 to-orange-500',
      onClick: () =>
        openDetails(
          'Tithers',
          `${kpi.tithePaid} members tithed this month`,
          'from-amber-500 to-orange-500',
          memberStats.filter((x) => x.stats.tithePaidAny)
        ),
    },
    {
      label: 'Non Tithers',
      prev: prevKpi.titheUnpaid,
      curr: kpi.titheUnpaid,
      invertGood: true,
      accent: 'text-pink-600',
      bar: 'from-pink-400 to-rose-500',
      onClick: () =>
        openDetails(
          'Non Tithers',
          `${kpi.titheUnpaid} members without tithe yet`,
          'from-pink-500 to-rose-500',
          memberStats.filter((x) => !x.stats.tithePaidAny)
        ),
    },
    {
      label: 'Preaching Days',
      prev: prevKpi.preachingDays,
      curr: kpi.preachingDays,
      invertGood: false,
      accent: 'text-sky-600',
      bar: 'from-sky-400 to-blue-500',
      onClick: () =>
        openDetails(
          'Preaching Active',
          `${kpi.preachingActive} members · ${kpi.preachingDays} total days`,
          'from-sky-500 to-blue-500',
          memberStats.filter((x) => x.stats.preachingTotalDays > 0)
        ),
    },
    {
      label: 'Visited',
      prev: prevKpi.visitedMembers,
      curr: kpi.visitedMembers,
      invertGood: false,
      accent: 'text-rose-600',
      bar: 'from-rose-400 to-pink-500',
      onClick: () =>
        openDetails(
          'Visited Members',
          `${kpi.visitedMembers} members · ${kpi.unityVisits} Unity Visits`,
          'from-rose-500 to-violet-500',
          memberStats.filter((x) => x.stats.visitedAny)
        ),
    },
    {
      label: 'Unity Visits',
      prev: prevKpi.unityVisits,
      curr: kpi.unityVisits,
      invertGood: false,
      accent: 'text-purple-600',
      bar: 'from-purple-400 to-indigo-500',
      onClick: () =>
        openDetails(
          'Unity Visits',
          `${kpi.unityVisits} Unity Visits this month`,
          'from-violet-500 to-pink-500',
          memberStats.filter((x) => x.stats.unityVisitsCount > 0)
        ),
    },
  ];

  // Compact SVG Line Chart geometry
  const lineChartMax = Math.max(
    1,
    ...weeklyData.map((d) => Math.max(d.thisWeek, d.cum1W, d.cum4W, d.titheCount))
  );
  const chartW = 360;
  const chartH = 135;
  const padX = 24;
  const padY = 16;
  const stepX = weeklyData.length > 1 ? (chartW - padX * 2) / (weeklyData.length - 1) : 0;
  const getY = (val: number) => chartH - padY - (val / lineChartMax) * (chartH - padY * 2);
  const buildPolyline = (vals: number[]) =>
    vals
      .map((v, i) => `${padX + i * stepX},${getY(v)}`)
      .join(' ');

  const showCharts = dashView === 'overview' || dashView === 'charts';
  const showCompare = dashView === 'overview' || dashView === 'compare';
  const showBreakdown = dashView === 'overview' || dashView === 'table' || dashView === 'cards';

  return (
    <div className="space-y-3.5">
      {/* Compact Dashboard Control Bar: Filters (top row, full width) + Views (cleanly separated) */}
      <div className="care-card rounded-2xl p-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2">
        {/* Quick Filter Chips (Auto-scrolls gently if overflowing) */}
        <AutoScrollStrip className="flex-1 min-w-0 flex items-center gap-1.5 pr-2">
          <span className="text-[10px] font-extrabold text-slate-600 uppercase flex items-center gap-1 shrink-0 pl-1">
            <Filter className="w-3 h-3 text-pink-500" />
            Filter
          </span>
          {(
            [
              { id: 'all', label: `All (${allMemberStats.length})` },
              { id: '1w', label: '1 W' },
              { id: '4w', label: '4 W' },
              { id: '0w', label: '0 W' },
              { id: 'tither', label: 'Tithers' },
              { id: 'non_tither', label: 'Non Tithers' },
              { id: 'preaching', label: 'Preaching' },
              { id: 'visited', label: 'Visited' },
              { id: 'visit0', label: 'Visit 0' },
              { id: 'elohim', label: 'Elohim Acad' },
              { id: 'preach_acad', label: 'Preach Acad' },
            ] as { id: DashFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setDashFilter(f.id)}
              className={`shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                dashFilter === f.id
                  ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white shadow-xs'
                  : 'bg-white border border-purple-100 text-slate-600 hover:border-pink-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </AutoScrollStrip>

        {/* View Mode Switcher (cleanly separated with divider, zero overlap) */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-purple-50/90 border border-purple-200 self-start xl:self-auto shrink-0 xl:ml-2">
          {(
            [
              { id: 'overview', label: 'All', icon: <Activity className="w-3.5 h-3.5" /> },
              { id: 'charts', label: 'Graphs', icon: <PieChart className="w-3.5 h-3.5" /> },
              { id: 'compare', label: 'Compare', icon: <ArrowRightLeft className="w-3.5 h-3.5" /> },
              { id: 'table', label: 'Table', icon: <Table2 className="w-3.5 h-3.5" /> },
              { id: 'cards', label: 'Cards', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
            ] as { id: DashView; label: string; icon: React.ReactNode }[]
          ).map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setDashView(v.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                    dashView === v.id
                      ? 'bg-white text-violet-700 border border-purple-200 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
            >
              {v.icon}
              <span className="hidden sm:inline">{v.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* HERO KPI RING CARDS (Compact 2-col on Phone, 6-col on Wide PC! Tap any card for details!) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <RingKpiCard
          title="Members"
          value={kpi.total}
          pct={100}
          subtitle={`${kpi.totalAttendance} check-ins`}
          color="#EC4899"
          track="#FCE7F3"
          icon={<Users className="w-3.5 h-3.5 text-pink-500" />}
          onClick={() =>
            openDetails(
              'All Members',
              `${kpi.total} members in current view`,
              'from-pink-500 to-rose-500',
              memberStats
            )
          }
        />
        <RingKpiCard
          title="0 W"
          value={kpi.zeroW}
          pct={kpi.zeroWPct}
          delta={kpi.zeroW - prevKpi.zeroW}
          invertGood
          subtitle="Tap to view"
          color="#F43F5E"
          track="#FFE4E6"
          icon={<HeartHandshake className="w-3.5 h-3.5 text-rose-500" />}
          onClick={() =>
            openDetails(
              '0 W (Need Care)',
              `${kpi.zeroW} members with 0 attendance`,
              'from-rose-500 to-pink-500',
              memberStats.filter((x) => x.stats.attendanceTotal === 0)
            )
          }
        />
        <RingKpiCard
          title="1 W"
          value={kpi.oneW}
          pct={kpi.oneWPct}
          delta={kpi.oneW - prevKpi.oneW}
          subtitle={`Last: ${prevKpi.oneW}`}
          color="#10B981"
          track="#D1FAE5"
          icon={<Sparkles className="w-3.5 h-3.5 text-emerald-500" />}
          onClick={() =>
            openDetails(
              '1 W Members',
              `${kpi.oneW} members (${kpi.oneWPct}%) with ≥1 worship`,
              'from-emerald-500 to-teal-500',
              memberStats.filter((x) => x.stats.is1W)
            )
          }
        />
        <RingKpiCard
          title="4 W"
          value={kpi.fourW}
          pct={kpi.fourWPct}
          delta={kpi.fourW - prevKpi.fourW}
          subtitle={`Last: ${prevKpi.fourW}`}
          color="#7C3AED"
          track="#EDE9FE"
          icon={<Award className="w-3.5 h-3.5 text-violet-500" />}
          onClick={() =>
            openDetails(
              '4 W Members',
              `${kpi.fourW} members (${kpi.fourWPct}%) with 4+ worships`,
              'from-violet-500 to-purple-600',
              memberStats.filter((x) => x.stats.is4W)
            )
          }
        />
        <RingKpiCard
          title="Tithe"
          value={kpi.tithePaid}
          pct={kpi.tithePct}
          delta={kpi.tithePaid - prevKpi.tithePaid}
          subtitle={`${kpi.titheUnpaid} Non Tithers`}
          color="#F59E0B"
          track="#FEF3C7"
          icon={<Coins className="w-3.5 h-3.5 text-amber-500" />}
          onClick={() =>
            openDetails(
              'Tithers',
              `${kpi.tithePaid} members (${kpi.tithePct}%)`,
              'from-amber-500 to-orange-500',
              memberStats.filter((x) => x.stats.tithePaidAny)
            )
          }
        />
        <RingKpiCard
          title="Preaching"
          value={kpi.preachingActive}
          pct={kpi.preachingPct}
          delta={kpi.preachingDays - prevKpi.preachingDays}
          deltaSuffix="d"
          subtitle={`${kpi.preachingDays} total days`}
          color="#0EA5E9"
          track="#E0F2FE"
          icon={<Megaphone className="w-3.5 h-3.5 text-sky-500" />}
          onClick={() =>
            openDetails(
              'Preaching Active',
              `${kpi.preachingActive} members · ${kpi.preachingDays} days`,
              'from-sky-500 to-blue-500',
              memberStats.filter((x) => x.stats.preachingTotalDays > 0)
            )
          }
        />
      </div>

      {/* ALL CATEGORIES KPI RING ROW (Sabbath School, Visit, Elohim, P.Acad, Study) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <RingKpiCard
          title="Sabbath School"
          value={ssStats.active}
          pct={ssStats.pct}
          delta={ssStats.delta}
          subtitle={`${ssStats.ss0} SS 0 · weekly`}
          color="#9333EA"
          track="#F3E8FF"
          icon={<BookOpen className="w-3.5 h-3.5 text-purple-600" />}
          onClick={() =>
            openDetails(
              'Sabbath School Members',
              `${ssStats.active} attended · ${ssStats.ss0} SS 0`,
              'from-purple-600 to-violet-700',
              memberStats.filter((x) => {
                const rec = recordsByMember[x.member.id];
                return Boolean(
                  rec?.sabbathSchool && weeks.some((w) => rec.sabbathSchool?.[w.weekKey])
                );
              })
            )
          }
        />
        <RingKpiCard
          title="Visit"
          value={kpi.visitedMembers}
          pct={kpi.visitedPct}
          delta={kpi.visitedMembers - prevKpi.visitedMembers}
          subtitle={`${kpi.unityVisits} Unity · ${kpi.visit0} Visit 0`}
          color="#F43F5E"
          track="#FFE4E6"
          icon={<Home className="w-3.5 h-3.5 text-rose-500" />}
          onClick={() =>
            openDetails(
              'Visited Members',
              `${kpi.visitedMembers} visited · ${kpi.unityVisits} Unity Visits`,
              'from-rose-500 to-violet-500',
              memberStats.filter((x) => x.stats.visitedAny)
            )
          }
        />
        <RingKpiCard
          title="Elohim Academy"
          value={kpi.elohimCompleted}
          pct={kpi.elohimAvgPct}
          subtitle={`Avg ${kpi.elohimAvgPct}% · 5/5 subjects`}
          color="#6366F1"
          track="#E0E7FF"
          icon={<GraduationCap className="w-3.5 h-3.5 text-indigo-500" />}
          onClick={() =>
            openDetails(
              'Elohim Academy Progress',
              `Avg ${kpi.elohimAvgPct}% across ${kpi.total} members`,
              'from-indigo-500 via-purple-500 to-pink-500',
              [...memberStats].sort((a, b) => b.academy.elohimPct - a.academy.elohimPct)
            )
          }
        />
        <RingKpiCard
          title="Preaching Academy"
          value={kpi.preachAcadCompleted}
          pct={kpi.preachAcadAvgPct}
          subtitle={`Avg ${kpi.preachAcadAvgPct}% · 5/5 subjects`}
          color="#14B8A6"
          track="#CCFBF1"
          icon={<BookOpen className="w-3.5 h-3.5 text-teal-500" />}
          onClick={() =>
            openDetails(
              'Preaching Academy Progress',
              `Avg ${kpi.preachAcadAvgPct}% across ${kpi.total} members`,
              'from-teal-500 via-emerald-500 to-sky-500',
              [...memberStats].sort((a, b) => b.academy.preachingPct - a.academy.preachingPct)
            )
          }
        />
        <RingKpiCard
          title="Study"
          value={studyDashStats.membersStudied}
          pct={studyDashStats.avgPct}
          subtitle={`Avg ${studyDashStats.avgPct}% · ${studyDashStats.study0} Study 0%`}
          color="#D97706"
          track="#FEF3C7"
          icon={<GraduationCap className="w-3.5 h-3.5 text-amber-600" />}
          onClick={() =>
            openDetails(
              'Study Members',
              `${studyDashStats.membersStudied} studied · ${studyDashStats.totalDone} subjects logged`,
              'from-indigo-950 via-purple-800 to-amber-600',
              [...memberStats].sort(
                (a, b) =>
                  (studySubjectsByMember[b.member.id]?.size || 0) -
                  (studySubjectsByMember[a.member.id]?.size || 0)
              )
            )
          }
        />
      </div>

      {/* Live Attendance & Preaching Category Strips (Shifted from Input views to Dashboard!) */}
      <div className="space-y-2">
        <CodeCategoryStrip
          groups={attCodeBreakdown.groups}
          onSelectGroup={(groupId) => {
            const g = attCodeBreakdown.groups.find((x) => x.id === groupId);
            if (!g) return;
            openDetails(
              `Attendance · ${g.title}`,
              `${g.count} check-ins across ${g.memberCount} members`,
              'from-emerald-600 to-indigo-700',
              memberStats.filter(
                (x) =>
                  x.stats.attendanceByGroup[
                    g.id as keyof typeof x.stats.attendanceByGroup
                  ] > 0
              )
            );
          }}
        />
        <CodeCategoryStrip
          groups={preachCodeBreakdown.groups}
          legacyCount={preachCodeBreakdown.legacyCount}
          onSelectGroup={(groupId) => {
            const g = preachCodeBreakdown.groups.find((x) => x.id === groupId);
            if (!g) return;
            openDetails(
              `Preaching · ${g.title}`,
              `${g.count} sessions across ${g.memberCount} members`,
              'from-sky-600 to-violet-700',
              memberStats.filter(
                (x) =>
                  x.stats.preachingByGroup[
                    g.id as keyof typeof x.stats.preachingByGroup
                  ] > 0
              )
            );
          }}
        />
      </div>

      {/* 3-Month × 5-Week Circular Attendance Status Matrix (with dual-month comparison!) */}
      {(dashView === 'overview' || dashView === 'charts') && (
        <AttendanceStatusMatrix
          members={matrixMembers}
          onInspect={(title, subtitle, gradient, list) => {
            const byId = new Map(memberStats.map((x) => [x.member.id, x]));
            const items = list
              .map((m) => byId.get(m.id))
              .filter((x): x is MemberWithStats => Boolean(x));
            openDetails(title, subtitle, gradient, items);
          }}
        />
      )}

      {/* ANALYTICS BENTO ROW: Line/Bar Graph + Worship Circle Donut + Preaching/Tithe Progress Bars */}
      {showCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* 1. Weekly Trend Line / Bar Graph (5 cols on PC) */}
          <div className="lg:col-span-5 care-card rounded-3xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-pink-500 to-violet-500 text-white flex items-center justify-center">
                  {chartType === 'line' ? (
                    <LineChart className="w-4 h-4" />
                  ) : (
                    <BarChart3 className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800">Weekly Trend Graph</h3>
                  <p className="text-[10px] font-semibold text-slate-400">
                    Click any week to inspect attended members
                  </p>
                </div>
              </div>
              <div className="inline-flex bg-purple-50 p-0.5 rounded-xl border border-purple-200">
                <button
                  type="button"
                  onClick={() => setChartType('line')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                    chartType === 'line'
                      ? 'bg-white text-violet-700 border border-purple-200 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Line
                </button>
                <button
                  type="button"
                  onClick={() => setChartType('bar')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                    chartType === 'bar'
                      ? 'bg-white text-pink-600 border border-pink-200 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Bar
                </button>
              </div>
            </div>

            {chartType === 'line' ? (
              <div className="w-full">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH + 22}`}
                  className="w-full h-40 overflow-visible"
                >
                  {/* Subtle horizontal gridlines */}
                  {[0, 0.5, 1].map((t) => {
                    const y = padY + t * (chartH - padY * 2);
                    return (
                      <line
                        key={t}
                        x1={padX}
                        x2={chartW - padX}
                        y1={y}
                        y2={y}
                        stroke="#F3E8FF"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                    );
                  })}

                  {/* Lines: Cum 1W (emerald), This Week (sky), Cum 4W (violet), Tithe (amber) */}
                  {weeklyData.length > 1 && (
                    <>
                      <polyline
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="animate-draw"
                        points={buildPolyline(weeklyData.map((d) => d.cum1W))}
                      />
                      <polyline
                        fill="none"
                        stroke="#0EA5E9"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="animate-draw"
                        points={buildPolyline(weeklyData.map((d) => d.thisWeek))}
                      />
                      <polyline
                        fill="none"
                        stroke="#7C3AED"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="animate-draw"
                        points={buildPolyline(weeklyData.map((d) => d.cum4W))}
                      />
                      <polyline
                        fill="none"
                        stroke="#F59E0B"
                        strokeWidth="2"
                        strokeDasharray="4 3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={buildPolyline(weeklyData.map((d) => d.titheCount))}
                      />
                    </>
                  )}

                  {/* Interactive Clickable Nodes */}
                  {weeklyData.map((d, i) => {
                    const cx = weeklyData.length > 1 ? padX + i * stepX : chartW / 2;
                    return (
                      <g
                        key={d.week.weekKey}
                        className="cursor-pointer"
                        onMouseEnter={() => setActiveWeekIdx(i)}
                        onMouseLeave={() => setActiveWeekIdx(null)}
                        onClick={() =>
                          openDetails(
                            `${d.week.label} Attended`,
                            `${d.thisWeek} members attended (${d.week.rangeLabel})`,
                            'from-sky-500 to-violet-500',
                            d.weekMembers
                          )
                        }
                      >
                        <circle cx={cx} cy={getY(d.cum1W)} r="4" fill="#10B981" stroke="#fff" strokeWidth="1.5" />
                        <circle cx={cx} cy={getY(d.thisWeek)} r="4.5" fill="#0EA5E9" stroke="#fff" strokeWidth="1.5" />
                        <circle cx={cx} cy={getY(d.cum4W)} r="4" fill="#7C3AED" stroke="#fff" strokeWidth="1.5" />
                        <text
                          x={cx}
                          y={chartH + 14}
                          textAnchor="middle"
                          className="fill-slate-500 text-[10px] font-bold"
                        >
                          {d.week.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* Live Hover / Legend Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-extrabold border-t border-purple-50">
                  <div className="flex items-center gap-2.5">
                    <span className="flex items-center gap-1 text-sky-600">
                      <span className="w-2 h-2 rounded-full bg-sky-500" /> Wk
                    </span>
                    <span className="flex items-center gap-1 text-emerald-600">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" /> 1W
                    </span>
                    <span className="flex items-center gap-1 text-violet-600">
                      <span className="w-2 h-2 rounded-full bg-violet-600" /> 4W
                    </span>
                    <span className="flex items-center gap-1 text-amber-600">
                      <span className="w-2 h-2 rounded-full bg-amber-500" /> Tithe
                    </span>
                  </div>
                  {activeWeekIdx !== null && weeklyData[activeWeekIdx] && (
                    <span className="text-slate-600">
                      {weeklyData[activeWeekIdx].week.shortLabel}:{' '}
                      <strong className="text-sky-600">{weeklyData[activeWeekIdx].thisWeek}</strong>/
                      <strong className="text-emerald-600">{weeklyData[activeWeekIdx].cum1W}</strong>/
                      <strong className="text-violet-600">{weeklyData[activeWeekIdx].cum4W}</strong>
                    </span>
                  )}
                </div>
              </div>
            ) : (
              /* Animated Bar Graph */
              <div className="grid grid-cols-5 gap-2 items-end h-40 pt-2">
                {weeklyData.map((d) => {
                  const wkH = Math.max(8, Math.round((d.thisWeek / lineChartMax) * 100));
                  const w1H = Math.max(8, Math.round((d.cum1W / lineChartMax) * 100));
                  const w4H = Math.max(8, Math.round((d.cum4W / lineChartMax) * 100));
                  return (
                    <button
                      key={d.week.weekKey}
                      type="button"
                      onClick={() =>
                        openDetails(
                          `${d.week.label} Attended`,
                          `${d.thisWeek} members attended (${d.week.rangeLabel})`,
                          'from-sky-500 to-violet-500',
                          d.weekMembers
                        )
                      }
                      className="flex flex-col items-center gap-1 h-full justify-end group cursor-pointer"
                    >
                      <div className="flex items-end gap-1 h-28 w-full justify-center">
                        <div
                          className="w-2.5 rounded-t-md bg-gradient-to-t from-sky-500 to-blue-400 transition-all duration-500"
                          style={{ height: `${wkH}%` }}
                          title={`This Week: ${d.thisWeek}`}
                        />
                        <div
                          className="w-2.5 rounded-t-md bg-gradient-to-t from-emerald-500 to-teal-400 transition-all duration-500"
                          style={{ height: `${w1H}%` }}
                          title={`1 W: ${d.cum1W}`}
                        />
                        <div
                          className="w-2.5 rounded-t-md bg-gradient-to-t from-violet-600 to-purple-400 transition-all duration-500"
                          style={{ height: `${w4H}%` }}
                          title={`4 W: ${d.cum4W}`}
                        />
                      </div>
                      <span className="text-[10px] font-extrabold text-slate-700 group-hover:text-pink-600">
                        {d.week.shortLabel}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500">
                        {d.thisWeek}/{d.cum1W}/{d.cum4W}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Worship Circle Donut Chart (3 cols on PC) */}
          <div className="lg:col-span-3 care-card rounded-3xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white flex items-center justify-center">
                <PieChart className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">Worship Circle</h3>
                <p className="text-[10px] font-semibold text-slate-400">Tap slice for members</p>
              </div>
            </div>

            <div className="flex items-center justify-around gap-3">
              <WorshipDonut
                total={kpi.total}
                fourW={kpi.fourW}
                midW={kpi.midW}
                zeroW={kpi.zeroW}
              />
              <div className="space-y-1.5 flex-1">
                <button
                  type="button"
                  onClick={() =>
                    openDetails(
                      '4 W+ Members',
                      `${kpi.fourW} members`,
                      'from-violet-500 to-purple-600',
                      memberStats.filter((x) => x.stats.is4W)
                    )
                  }
                  className="w-full flex items-center justify-between px-2 py-1 rounded-xl bg-violet-50 hover:bg-violet-100 border border-violet-200 text-[11px] font-extrabold text-violet-800 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-violet-600" /> 4 W+
                  </span>
                  <span>
                    {kpi.fourW} ({kpi.fourWPct}%)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openDetails(
                      '1–3 Worship Members',
                      `${kpi.midW} members`,
                      'from-emerald-500 to-teal-500',
                      memberStats.filter(
                        (x) => x.stats.attendanceTotal >= 1 && x.stats.attendanceTotal < 4
                      )
                    )
                  }
                  className="w-full flex items-center justify-between px-2 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-extrabold text-emerald-800 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> 1–3 W
                  </span>
                  <span>
                    {kpi.midW} ({kpi.total ? Math.round((kpi.midW / kpi.total) * 100) : 0}%)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openDetails(
                      '0 W Members',
                      `${kpi.zeroW} members`,
                      'from-rose-500 to-pink-500',
                      memberStats.filter((x) => x.stats.attendanceTotal === 0)
                    )
                  }
                  className="w-full flex items-center justify-between px-2 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-extrabold text-rose-700 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> 0 W
                  </span>
                  <span>
                    {kpi.zeroW} ({kpi.zeroWPct}%)
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 3. Preaching & Tithe Percentage Bars (4 cols on PC) */}
          <div className="lg:col-span-4 care-card rounded-3xl p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-amber-500 text-white flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800">Tithe &amp; Preaching %</h3>
                  <p className="text-[10px] font-semibold text-slate-400">
                    Click any bar to view list
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onJumpToMission('0w')}
                className="text-[11px] font-extrabold text-pink-600 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                Mission <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              {[
                {
                  label: 'Tithers',
                  count: kpi.tithePaid,
                  pct: kpi.tithePct,
                  bar: 'from-amber-400 to-orange-500',
                  onClick: () =>
                    openDetails(
                      'Tithers',
                      `${kpi.tithePaid} members`,
                      'from-amber-500 to-orange-500',
                      memberStats.filter((x) => x.stats.tithePaidAny)
                    ),
                },
                {
                  label: 'Non Tithers',
                  count: kpi.titheUnpaid,
                  pct: kpi.total ? Math.round((kpi.titheUnpaid / kpi.total) * 100) : 0,
                  bar: 'from-rose-400 to-pink-500',
                  onClick: () =>
                    openDetails(
                      'Non Tithers',
                      `${kpi.titheUnpaid} members`,
                      'from-rose-500 to-pink-500',
                      memberStats.filter((x) => !x.stats.tithePaidAny)
                    ),
                },
                {
                  label: 'Preaching 1~4d',
                  count: kpi.p1_4,
                  pct: kpi.total ? Math.round((kpi.p1_4 / kpi.total) * 100) : 0,
                  bar: 'from-sky-400 to-blue-500',
                  onClick: () =>
                    openDetails(
                      'Preaching 1~4 Days',
                      `${kpi.p1_4} members`,
                      'from-sky-500 to-blue-500',
                      memberStats.filter(
                        (x) => x.stats.preachingTotalDays >= 1 && x.stats.preachingTotalDays <= 4
                      )
                    ),
                },
                {
                  label: 'Preaching 5~12+d',
                  count: kpi.p5_8 + kpi.p9_12 + kpi.p12,
                  pct: kpi.total
                    ? Math.round(((kpi.p5_8 + kpi.p9_12 + kpi.p12) / kpi.total) * 100)
                    : 0,
                  bar: 'from-emerald-400 to-teal-500',
                  onClick: () =>
                    openDetails(
                      'Preaching 5+ Days',
                      `${kpi.p5_8 + kpi.p9_12 + kpi.p12} members`,
                      'from-emerald-500 to-teal-500',
                      memberStats.filter((x) => x.stats.preachingTotalDays >= 5)
                    ),
                },
                {
                  label: 'Preaching 0',
                  count: kpi.p0,
                  pct: kpi.total ? Math.round((kpi.p0 / kpi.total) * 100) : 0,
                  bar: 'from-slate-400 to-slate-500',
                  onClick: () =>
                    openDetails(
                      'Preaching 0',
                      `${kpi.p0} members`,
                      'from-slate-500 to-slate-600',
                      memberStats.filter((x) => x.stats.preachingTotalDays === 0)
                    ),
                },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={b.onClick}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold mb-0.5">
                    <span className="text-slate-700 group-hover:text-pink-600">{b.label}</span>
                    <span className="text-slate-800 font-extrabold">
                      {b.count} <span className="text-slate-500 font-bold">({b.pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 border border-slate-300/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${b.bar} transition-all duration-700`}
                      style={{ width: `${Math.max(b.pct, b.count > 0 ? 5 : 0)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ATTENDANCE & PREACHING CATEGORY / CODE ANALYTICS (Click any category or code!) */}
      {showCharts && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          <CodeBreakdownCard
            title="Attendance by Category & Code"
            subtitle="Tap any category or number code to inspect members"
            icon={<Award className="w-4 h-4" />}
            total={attCodeBreakdown.total}
            totalLabel="Check-ins"
            groups={attCodeBreakdown.groups}
            onSelectGroup={(g) =>
              openDetails(
                `Attendance · ${g.title}`,
                `${g.count} check-ins across ${g.memberCount} members`,
                'from-emerald-600 to-indigo-700',
                memberStats.filter(
                  (x) =>
                    x.stats.attendanceByGroup[
                      g.id as keyof typeof x.stats.attendanceByGroup
                    ] > 0
                )
              )
            }
            onSelectCode={(g, code, label) =>
              openDetails(
                `Attendance Code ${code}`,
                `${label} · ${g.title}`,
                'from-indigo-700 to-purple-700',
                memberStats.filter((x) => (x.stats.attendanceByCode[code] || 0) > 0)
              )
            }
          />

          <CodeBreakdownCard
            title="Preaching by Category & Code"
            subtitle="Tap any category or number code to inspect members"
            icon={<Megaphone className="w-4 h-4" />}
            total={preachCodeBreakdown.total}
            totalLabel="Sessions"
            groups={preachCodeBreakdown.groups}
            legacyCount={preachCodeBreakdown.legacyCount}
            legacyMembers={preachCodeBreakdown.legacyMembers}
            onSelectGroup={(g) =>
              openDetails(
                `Preaching · ${g.title}`,
                `${g.count} sessions across ${g.memberCount} members`,
                'from-sky-600 to-violet-700',
                memberStats.filter(
                  (x) =>
                    x.stats.preachingByGroup[
                      g.id as keyof typeof x.stats.preachingByGroup
                    ] > 0
                )
              )
            }
            onSelectCode={(g, code, label) =>
              openDetails(
                `Preaching Code ${code}`,
                `${label} · ${g.title}`,
                'from-sky-700 to-indigo-700',
                memberStats.filter((x) => (x.stats.preachingByCode[code] || 0) > 0)
              )
            }
          />
        </div>
      )}

      {/* COMPACT MONTH COMPARE STRIP (Last Month vs This Month) */}
      {showCompare && (
        <div className="care-card rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white flex items-center justify-center">
                <ArrowRightLeft className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  Month Compare ({formatMonthTitle(prevMonthKey).split(' ')[0]} →{' '}
                  {formatMonthTitle(monthKey).split(' ')[0]})
                </h3>
              </div>
            </div>
            <span className="text-[10px] font-bold text-slate-400">
              Tap any card to view members
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
            {compareMetrics.map((m) => {
              const diff = m.curr - m.prev;
              const maxVal = Math.max(1, m.prev, m.curr);
              return (
                <button
                  key={m.label}
                  type="button"
                  onClick={m.onClick}
                  className="rounded-2xl bg-white border border-purple-100 hover:border-pink-300 p-3 text-left space-y-2 transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-extrabold text-slate-700 uppercase truncate">
                      {m.label}
                    </span>
                    <DeltaPill diff={diff} invertGood={m.invertGood} />
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-extrabold text-slate-600">{m.prev}</span>
                    <span className="text-slate-500 font-bold text-xs">→</span>
                    <span className={`text-lg font-extrabold ${m.accent}`}>{m.curr}</span>
                  </div>
                  {/* Tiny animated dual-bar */}
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-slate-100 border border-slate-300/70 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-slate-300 transition-all duration-500"
                        style={{ width: `${Math.round((m.prev / maxVal) * 100)}%` }}
                      />
                    </div>
                    <div className="h-2 rounded-full bg-purple-50 border border-purple-200/70 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${m.bar} transition-all duration-700`}
                        style={{ width: `${Math.round((m.curr / maxVal) * 100)}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* PER-UNIT / GROUP / AREA BREAKDOWN (Canonical Format Order + Active Only toggle!) */}
      {showBreakdown && breakdown && breakdown.allRows.length > 0 && (
        <div className="care-card rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-violet-500" />
                {breakdown.title}
              </h3>
              <button
                type="button"
                onClick={() => setOnlyActiveBreakdown((v) => !v)}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-extrabold border transition-all cursor-pointer ${
                  onlyActiveBreakdown
                    ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                    : 'bg-slate-100 border-slate-400 text-slate-800'
                }`}
                title="Hide empty 0-member rows so only active Units/Groups show"
              >
                {onlyActiveBreakdown
                  ? `Active (${breakdown.activeCount}) · Show All (${breakdown.totalCount})`
                  : `Showing All (${breakdown.totalCount}) · Active Only (${breakdown.activeCount})`}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
              <CuteSelect
                value={breakdownSort}
                onChange={(v) => setBreakdownSort(v as BreakdownSort)}
                tone="violet"
                menuTitle="Sort Breakdown"
                menuMinWidth={175}
                options={[
                  { value: 'name', label: 'Format Order' },
                  { value: 'oneW', label: 'Most 1 W' },
                  { value: 'fourW', label: 'Most 4 W' },
                  { value: 'zeroW', label: 'Most 0 W' },
                  { value: 'tithe', label: 'Most Tithe' },
                  { value: 'preaching', label: 'Most Preaching' },
                  { value: 'visits', label: 'Most Visits' },
                  { value: 'elohim', label: 'Elohim Acad %' },
                  { value: 'preachAcad', label: 'Preach Acad %' },
                ]}
              />
            </div>
          </div>

          {dashView === 'cards' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {breakdownRows.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-white border border-purple-100 p-3.5 space-y-2.5 hover:border-pink-300 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-extrabold text-slate-800 truncate block">
                        {breakdown.kind === 'unit'
                          ? `${r.meta.ageCode} · G${r.meta.groupNum} · U${r.meta.unitNum}`
                          : breakdown.kind === 'group'
                          ? `${r.meta.ageCode} · Group ${r.meta.groupNum}`
                          : r.name}
                      </span>
                      {r.meta.areaName && (
                        <span className="text-[10px] font-bold text-slate-500 truncate block">
                          {r.meta.areaName}
                        </span>
                      )}
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-purple-100 border border-purple-300 text-violet-800 text-[11px] font-extrabold shrink-0">
                      {r.total}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-center text-[11px] font-extrabold">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 py-1.5 text-emerald-800">
                      {r.oneW}
                      <div className="text-[10px] font-bold text-emerald-700">1W</div>
                    </div>
                    <div className="rounded-xl bg-violet-50 border border-violet-200 py-1.5 text-violet-800">
                      {r.fourW}
                      <div className="text-[10px] font-bold text-violet-700">4W</div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 py-1.5 text-amber-800">
                      {r.tithePaid}
                      <div className="text-[10px] font-bold text-amber-700">Tithe</div>
                    </div>
                    <div className="rounded-xl bg-sky-50 border border-sky-200 py-1.5 text-sky-800">
                      {r.preachingDays}d
                      <div className="text-[10px] font-bold text-sky-700">Preach</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-purple-50">
                    <button
                      type="button"
                      onClick={() =>
                        openDetails(r.name, `${r.total} members`, 'from-pink-500 to-violet-500', r.subset)
                      }
                      className="text-[11px] font-bold text-violet-600 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onScopeChange({ ...scope, [breakdown.levelKey]: r.id })}
                      className="text-[11px] font-bold text-pink-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      Open <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <StickyTableScroll className="rounded-2xl border border-amber-300/70 bg-white">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 border-amber-400/70 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 uppercase text-[10px]">
                    {breakdown.kind === 'area' ? (
                      <>
                        <th className="py-2.5 px-2.5 text-left font-extrabold">Main Zion</th>
                        <th className="py-2.5 px-2.5 text-left font-extrabold">Zion</th>
                      </>
                    ) : (
                      <>
                        <th className="py-2.5 px-2 text-left font-extrabold">Main Zion</th>
                        <th className="py-2.5 px-2 text-left font-extrabold">Zion</th>
                        <th className="py-2.5 px-2 text-center font-extrabold">Age</th>
                        <th className="py-2.5 px-2 text-center font-extrabold">Group</th>
                        {breakdown.kind === 'unit' && (
                          <th className="py-2.5 px-2 text-center font-extrabold">Unit</th>
                        )}
                      </>
                    )}
                    <th className="py-2.5 px-2 text-center font-extrabold">Members</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-emerald-300">1 W</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-violet-200">4 W</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-rose-300">0 W</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-amber-300">Tithe</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-sky-300">Preaching</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-pink-300">Visit</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-indigo-200">Elohim</th>
                    <th className="py-2.5 px-2 text-center font-extrabold text-teal-200">P.Acad</th>
                    <th className="py-2.5 px-2 text-right font-extrabold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdownRows.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-purple-100 hover:bg-amber-50/40"
                    >
                      {breakdown.kind === 'area' ? (
                        <>
                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-pink-50 border border-pink-300 text-pink-800 font-extrabold text-[11px]">
                              {r.meta.projectName}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 font-extrabold text-slate-800 whitespace-nowrap">
                            {r.name}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-pink-50 border border-pink-300 text-pink-800 font-extrabold text-[11px]">
                              {r.meta.projectName}
                            </span>
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-violet-50 border border-violet-300 text-violet-800 font-extrabold text-[11px]">
                              {r.meta.areaName}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center whitespace-nowrap">
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-300 text-sky-900 font-extrabold text-[11px]">
                              {r.meta.ageCode}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-400 text-amber-900 font-extrabold text-[11px]">
                              {r.meta.groupNum}
                            </span>
                          </td>
                          {breakdown.kind === 'unit' && (
                            <td className="py-2 px-2 text-center whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-400 text-emerald-900 font-extrabold text-[11px]">
                                {r.meta.unitNum}
                              </span>
                            </td>
                          )}
                        </>
                      )}
                      <td className="py-2.5 px-2 text-center font-extrabold text-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(r.name, `${r.total} members`, 'from-pink-500 to-violet-500', r.subset)
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.total}
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-emerald-600 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(
                              `${r.name} · 1 W`,
                              `${r.oneW} members`,
                              'from-emerald-500 to-teal-500',
                              r.subset.filter((x) => x.stats.is1W)
                            )
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.oneW}{' '}
                          <span className="text-[10px] text-slate-400">({r.oneWPct}%)</span>{' '}
                          <MiniDiff diff={r.oneWDiff} />
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-violet-600 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(
                              `${r.name} · 4 W`,
                              `${r.fourW} members`,
                              'from-violet-500 to-purple-600',
                              r.subset.filter((x) => x.stats.is4W)
                            )
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.fourW}{' '}
                          <span className="text-[10px] text-slate-400">({r.fourWPct}%)</span>{' '}
                          <MiniDiff diff={r.fourWDiff} />
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-rose-500">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(
                              `${r.name} · 0 W`,
                              `${r.zeroW} members`,
                              'from-rose-500 to-pink-500',
                              r.subset.filter((x) => x.stats.attendanceTotal === 0)
                            )
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.zeroW}
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-amber-600 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(
                              `${r.name} · Tithers`,
                              `${r.tithePaid} members`,
                              'from-amber-500 to-orange-500',
                              r.subset.filter((x) => x.stats.tithePaidAny)
                            )
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.tithePaid}{' '}
                          <span className="text-[10px] text-slate-400">({r.tithePct}%)</span>{' '}
                          <MiniDiff diff={r.titheDiff} />
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-sky-600 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(
                              `${r.name} · Preaching`,
                              `${r.preachingDays} total days`,
                              'from-sky-500 to-blue-600',
                              r.subset.filter((x) => x.stats.preachingTotalDays > 0)
                            )
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.preachingDays}d <MiniDiff diff={r.preachingDiff} />
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-rose-600 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            openDetails(
                              `${r.name} · Visited`,
                              `${r.visitedMembers} members`,
                              'from-rose-500 to-pink-600',
                              r.subset.filter((x) => x.stats.visitedAny)
                            )
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {r.visitedMembers} <MiniDiff diff={r.visitsDiff} />
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-indigo-600 whitespace-nowrap">
                        {r.elohimAvgPct}%
                      </td>
                      <td className="py-2.5 px-2 text-center font-extrabold text-teal-600 whitespace-nowrap">
                        {r.preachAcadAvgPct}%
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              openDetails(
                                r.name,
                                `${r.total} members`,
                                'from-pink-500 to-violet-500',
                                r.subset
                              )
                            }
                            className="px-2 py-1 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 text-[10px] font-extrabold cursor-pointer"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() => onScopeChange({ ...scope, [breakdown.levelKey]: r.id })}
                            className="inline-flex items-center text-pink-600 hover:underline font-extrabold text-[11px] cursor-pointer"
                          >
                            Open <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </StickyTableScroll>
          )}
        </div>
      )}

      {/* CLICK-TO-INSPECT DETAIL MODAL (Always centered on Phone & PC via portal!) */}
      {detailModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10150] flex items-center justify-center p-3 sm:p-4 bg-slate-900/55"
            onClick={() => setDetailModal(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-2xl max-h-[86dvh] flex flex-col rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop"
              onClick={(e) => e.stopPropagation()}
            >
            <div
              className={`bg-gradient-to-r ${detailModal.accent} text-white px-5 py-4 flex items-center justify-between gap-3`}
            >
              <div>
                <h3 className="text-base font-extrabold">{detailModal.title}</h3>
                <p className="text-xs opacity-90 font-semibold">{detailModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="p-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-purple-100 bg-purple-50/40">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  placeholder="Search name / Life No..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto care-scroll divide-y divide-purple-50">
              {filteredDetailItems.length === 0 ? (
                <p className="py-10 text-center text-xs font-bold text-slate-400">
                  No members in this category.
                </p>
              ) : (
                filteredDetailItems.map(({ member, stats, academy }) => (
                  <div
                    key={member.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-pink-50/30"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => emitOpenMemberProfile(member)}
                        className="text-sm font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-full block cursor-pointer"
                        title={`Open full profile for ${member.name}`}
                      >
                        {member.name}
                      </button>
                      <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailModal(null);
                          emitCareJump('input', 'attendance');
                        }}
                        className="px-2 py-0.5 rounded-lg bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-700 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Attendance Input"
                      >
                        W:{stats.attendanceTotal}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailModal(null);
                          emitCareJump('input', 'tithe');
                        }}
                        className={`p-1 rounded-full border cursor-pointer transition-colors ${
                          stats.tithePaidAny
                            ? 'bg-emerald-100 hover:bg-emerald-200 border-emerald-500 text-emerald-700'
                            : 'bg-rose-100 hover:bg-rose-200 border-rose-500 text-rose-700'
                        }`}
                        title={`${stats.tithePaidAny ? 'Tither' : 'Non Tither'} · Open Tithe Input`}
                      >
                        {stats.tithePaidAny ? (
                          <Check className="w-3 h-3 stroke-[3]" />
                        ) : (
                          <X className="w-3 h-3 stroke-[3]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailModal(null);
                          emitCareJump('input', 'preaching');
                        }}
                        className="px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Preaching Input"
                      >
                        P:{stats.preachingTotalDays}d
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailModal(null);
                          emitCareJump('input', 'visit');
                        }}
                        className="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Visit Input"
                      >
                        V:{stats.visitsCount}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailModal(null);
                          emitCareJump('input', 'elohim');
                        }}
                        className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Elohim Academy Input"
                      >
                        EA:{academy.elohimPct}%
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailModal(null);
                          emitCareJump('input', 'preaching_academy');
                        }}
                        className="px-2 py-0.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-700 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Preaching Academy Input"
                      >
                        PA:{academy.preachingPct}%
                      </button>
                      {member.phone && (
                        <a
                          href={`tel:${member.phone}`}
                          className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

/* Animated Compact Circular KPI Card */
const RingKpiCard: React.FC<{
  title: string;
  value: number;
  pct: number;
  subtitle: string;
  delta?: number;
  deltaSuffix?: string;
  invertGood?: boolean;
  color: string;
  track: string;
  icon: React.ReactNode;
  onClick: () => void;
}> = React.memo(({
  title,
  value,
  pct,
  subtitle,
  delta,
  deltaSuffix = '',
  invertGood = false,
  color,
  track,
  icon,
  onClick,
}) => {
  const r = 20;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, pct)) / 100) * circ;

  return (
    <button
      type="button"
      onClick={onClick}
      className="care-card rounded-2xl p-3 text-left hover:border-pink-300 hover:-translate-y-0.5 transition-all cursor-pointer flex items-center justify-between gap-2"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          {icon}
          <span className="text-[10px] font-extrabold text-slate-600 uppercase truncate">
            {title}
          </span>
        </div>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-2xl font-extrabold text-slate-800 leading-none">{value}</span>
          {typeof delta === 'number' && (
            <DeltaPill diff={delta} invertGood={invertGood} suffix={deltaSuffix} />
          )}
        </div>
        <p className="text-[10px] font-bold text-slate-500 truncate mt-1">{subtitle}</p>
      </div>

      {/* Circular Gauge */}
      <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
        <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
          <circle cx="24" cy="24" r={r} fill="none" stroke={track} strokeWidth="5" />
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="ring-transition"
          />
        </svg>
        <span className="absolute text-[10px] font-extrabold text-slate-800">{pct}%</span>
      </div>
    </button>
  );
});

/* Animated Multi-Segment Worship Donut Circle */
const WorshipDonut: React.FC<{ total: number; fourW: number; midW: number; zeroW: number }> = React.memo(({
  total,
  fourW,
  midW,
  zeroW,
}) => {
  const r = 36;
  const circ = 2 * Math.PI * r;
  const safeTotal = Math.max(1, total);
  const seg4 = (fourW / safeTotal) * circ;
  const segMid = (midW / safeTotal) * circ;
  const seg0 = (zeroW / safeTotal) * circ;

  return (
    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 92 92">
        <circle cx="46" cy="46" r={r} fill="none" stroke="#F3E8FF" strokeWidth="10" />
        {fourW > 0 && (
          <circle
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke="#7C3AED"
            strokeWidth="10"
            strokeDasharray={`${seg4} ${circ - seg4}`}
            strokeDashoffset={0}
            className="ring-transition"
          />
        )}
        {midW > 0 && (
          <circle
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke="#10B981"
            strokeWidth="10"
            strokeDasharray={`${segMid} ${circ - segMid}`}
            strokeDashoffset={-seg4}
            className="ring-transition"
          />
        )}
        {zeroW > 0 && (
          <circle
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke="#F43F5E"
            strokeWidth="10"
            strokeDasharray={`${seg0} ${circ - seg0}`}
            strokeDashoffset={-(seg4 + segMid)}
            className="ring-transition"
          />
        )}
      </svg>
      <div className="absolute text-center">
        <div className="text-base font-extrabold text-slate-800 leading-none">{total}</div>
        <div className="text-[10px] font-extrabold text-slate-600 uppercase mt-0.5">Total</div>
      </div>
    </div>
  );
});

const DeltaPill: React.FC<{ diff: number; invertGood?: boolean; suffix?: string }> = React.memo(({
  diff,
  invertGood = false,
  suffix = '',
}) => {
  if (diff === 0) {
    return (
      <span className="care-delta-neutral inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold leading-none shadow-xs">
        <Minus className="w-3 h-3 stroke-[2.5]" />0
      </span>
    );
  }
  const isPositive = diff > 0;
  const isGood = invertGood ? !isPositive : isPositive;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold leading-none shadow-xs ${
        isGood ? 'care-delta-good' : 'care-delta-bad'
      }`}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3 h-3 stroke-[2.5]" />
      ) : (
        <ArrowDownRight className="w-3 h-3 stroke-[2.5]" />
      )}
      {isPositive ? `+${diff}` : diff}
      {suffix}
    </span>
  );
});

const MiniDiff: React.FC<{ diff: number }> = React.memo(({ diff }) => {
  if (diff === 0) return null;
  return (
    <span
      className={`text-[10px] font-extrabold ${
        diff > 0 ? 'text-emerald-700' : 'text-rose-700'
      }`}
    >
      ({diff > 0 ? `+${diff}` : diff})
    </span>
  );
});
