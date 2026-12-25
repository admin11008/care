import React, { useMemo } from 'react';
import { useCare } from '../context/CareContext';
import {
  computeMemberStats,
  formatMonthTitle,
  getDaysInMonth,
  getMonthWeeks,
} from '../utils/calendar';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  ChevronRight,
  Coins,
  Flame,
  HeartHandshake,
  Megaphone,
  Minus,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';

interface DashboardViewProps {
  scope: ScopeSelection;
  onScopeChange: (next: ScopeSelection) => void;
  onJumpToMission: (bucketId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  scope,
  onScopeChange,
  onJumpToMission,
}) => {
  const {
    monthKey,
    prevMonthKey,
    scopedHierarchy,
    recordsByMember,
    prevRecordsByMember,
  } = useCare();

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);
  const prevWeeks = useMemo(() => getMonthWeeks(prevMonthKey), [prevMonthKey]);
  const prevDaysInMonth = useMemo(() => getDaysInMonth(prevMonthKey), [prevMonthKey]);

  const members = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const memberStats = useMemo(
    () =>
      members.map((m) => ({
        member: m,
        stats: computeMemberStats(recordsByMember[m.id], weeks, daysInMonth),
        prevStats: computeMemberStats(prevRecordsByMember[m.id], prevWeeks, prevDaysInMonth),
      })),
    [members, recordsByMember, prevRecordsByMember, weeks, daysInMonth, prevWeeks, prevDaysInMonth]
  );

  const summarize = (list: typeof memberStats, usePrev: boolean) => {
    const total = list.length;
    let oneW = 0;
    let fourW = 0;
    let zeroW = 0;
    let totalAttendance = 0;
    let tithePaid = 0;
    let preachingActive = 0;
    let preachingDays = 0;

    list.forEach((item) => {
      const s = usePrev ? item.prevStats : item.stats;
      if (s.attendanceTotal === 0) zeroW += 1;
      if (s.is1W) oneW += 1;
      if (s.is4W) fourW += 1;
      totalAttendance += s.attendanceTotal;
      if (s.tithePaidAny) tithePaid += 1;
      if (s.preachingTotalDays > 0) preachingActive += 1;
      preachingDays += s.preachingTotalDays;
    });

    return {
      total,
      oneW,
      fourW,
      zeroW,
      totalAttendance,
      tithePaid,
      titheUnpaid: total - tithePaid,
      preachingActive,
      preachingDays,
      oneWPct: total ? Math.round((oneW / total) * 100) : 0,
      fourWPct: total ? Math.round((fourW / total) * 100) : 0,
      tithePct: total ? Math.round((tithePaid / total) * 100) : 0,
    };
  };

  const kpi = useMemo(() => summarize(memberStats, false), [memberStats]);
  const prevKpi = useMemo(() => summarize(memberStats, true), [memberStats]);

  // Weekly counts dashboard (This Week / 1 W / 4 W / Tithe)
  const weeklyData = useMemo(() => {
    return weeks.map((w, idx) => {
      let thisWeek = 0;
      let cum1W = 0;
      let cum4W = 0;
      let titheCount = 0;
      memberStats.forEach(({ member, stats }) => {
        const c = stats.weeklyAttendanceCounts[idx] ?? 0;
        if (c > 0) thisWeek += 1;
        let cum = 0;
        for (let j = 0; j <= idx; j++) cum += stats.weeklyAttendanceCounts[j] ?? 0;
        if (cum >= 1) cum1W += 1;
        if (cum >= 4) cum4W += 1;
        if (recordsByMember[member.id]?.tithe?.[w.weekKey]) titheCount += 1;
      });
      return { week: w, thisWeek, cum1W, cum4W, titheCount };
    });
  }, [weeks, memberStats, recordsByMember]);

  const maxWeeklyMembers = Math.max(1, ...weeklyData.map((d) => d.thisWeek));

  // Child Breakdown (e.g. Group Leader sees Each Unit; Area Leader sees Each Age, etc.)
  const breakdown = useMemo(() => {
    const computeRow = (id: string, name: string, subset: typeof memberStats) => {
      const curr = summarize(subset, false);
      const prev = summarize(subset, true);
      return {
        id,
        name,
        total: curr.total,
        oneW: curr.oneW,
        oneWDiff: curr.oneW - prev.oneW,
        fourW: curr.fourW,
        fourWDiff: curr.fourW - prev.fourW,
        zeroW: curr.zeroW,
        tithePaid: curr.tithePaid,
        titheDiff: curr.tithePaid - prev.tithePaid,
        preachingDays: curr.preachingDays,
        preachingDiff: curr.preachingDays - prev.preachingDays,
      };
    };

    if (scope.unitId !== 'all') return null;

    if (scope.groupId !== 'all') {
      const units = scopedHierarchy.units.filter((u) => u.groupId === scope.groupId);
      if (units.length <= 1) return null;
      return {
        title: 'Each Unit Dashboard',
        levelKey: 'unitId' as const,
        rows: units.map((u) =>
          computeRow(
            u.id,
            u.name,
            memberStats.filter((x) => x.member.unitId === u.id)
          )
        ),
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
        return {
          title: 'Each Unit Dashboard',
          levelKey: 'unitId' as const,
          rows: units.map((u) =>
            computeRow(
              u.id,
              u.name,
              memberStats.filter((x) => x.member.unitId === u.id)
            )
          ),
        };
      }
    }

    if (visibleGroups.length > 1 && scope.ageId !== 'all') {
      return {
        title: 'Each Group Dashboard',
        levelKey: 'groupId' as const,
        rows: visibleGroups.map((g) =>
          computeRow(
            g.id,
            g.name,
            memberStats.filter((x) => x.member.groupId === g.id)
          )
        ),
      };
    }

    const visibleUnits = scopedHierarchy.units.filter(
      (u) =>
        (scope.projectId === 'all' || u.projectId === scope.projectId) &&
        (scope.areaId === 'all' || u.areaId === scope.areaId) &&
        (scope.ageId === 'all' || u.ageId === scope.ageId)
    );
    if (visibleUnits.length > 1) {
      return {
        title: 'Units Overview',
        levelKey: 'unitId' as const,
        rows: visibleUnits.map((u) =>
          computeRow(
            u.id,
            u.name,
            memberStats.filter((x) => x.member.unitId === u.id)
          )
        ),
      };
    }

    return null;
  }, [scope, scopedHierarchy, memberStats]);

  const compareMetrics = [
    {
      label: '1 W',
      prev: prevKpi.oneW,
      curr: kpi.oneW,
      invertGood: false,
      accent: 'text-emerald-600',
    },
    {
      label: '4 W',
      prev: prevKpi.fourW,
      curr: kpi.fourW,
      invertGood: false,
      accent: 'text-violet-600',
    },
    {
      label: '0 W',
      prev: prevKpi.zeroW,
      curr: kpi.zeroW,
      invertGood: true,
      accent: 'text-rose-600',
    },
    {
      label: 'Tithe',
      prev: prevKpi.tithePaid,
      curr: kpi.tithePaid,
      invertGood: false,
      accent: 'text-amber-600',
    },
    {
      label: 'Non Tithers',
      prev: prevKpi.titheUnpaid,
      curr: kpi.titheUnpaid,
      invertGood: true,
      accent: 'text-pink-600',
    },
    {
      label: 'Preaching Days',
      prev: prevKpi.preachingDays,
      curr: kpi.preachingDays,
      invertGood: false,
      accent: 'text-sky-600',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Hero Monthly KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          title="Members"
          value={kpi.total}
          subtitle={`${kpi.totalAttendance} total check-ins`}
          icon={<Users className="w-5 h-5" />}
          gradient="from-pink-500 to-rose-500"
        />
        <KpiCard
          title="1 W"
          value={kpi.oneW}
          subtitle={`${kpi.oneWPct}% · last mo: ${prevKpi.oneW}`}
          delta={kpi.oneW - prevKpi.oneW}
          icon={<Sparkles className="w-5 h-5" />}
          gradient="from-emerald-500 to-teal-500"
        />
        <KpiCard
          title="4 W"
          value={kpi.fourW}
          subtitle={`${kpi.fourWPct}% · last mo: ${prevKpi.fourW}`}
          delta={kpi.fourW - prevKpi.fourW}
          icon={<Award className="w-5 h-5" />}
          gradient="from-violet-500 to-purple-600"
        />
        <KpiCard
          title="Tithe"
          value={kpi.tithePaid}
          subtitle={`${kpi.tithePct}% · ${kpi.titheUnpaid} pending`}
          delta={kpi.tithePaid - prevKpi.tithePaid}
          icon={<Coins className="w-5 h-5" />}
          gradient="from-amber-500 to-orange-500"
        />
      </div>

      {/* Secondary Mission & Preaching Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => onJumpToMission('0w')}
          className="care-card rounded-3xl p-4 flex items-center justify-between hover:border-rose-300 transition-all text-left cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase">0 W (Need Care)</p>
              <div className="flex items-center gap-2">
                <p className="text-2xl font-extrabold text-rose-600">{kpi.zeroW}</p>
                <DeltaPill diff={kpi.zeroW - prevKpi.zeroW} invertGood />
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-rose-500 group-hover:translate-x-0.5 transition-all" />
        </button>

        <div className="care-card rounded-3xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase">Preaching Active</p>
              <div className="flex items-center gap-2">
                <p className="text-2xl font-extrabold text-sky-600">
                  {kpi.preachingActive}{' '}
                  <span className="text-xs font-bold text-slate-400">
                    ({kpi.preachingDays}d)
                  </span>
                </p>
                <DeltaPill diff={kpi.preachingDays - prevKpi.preachingDays} suffix="d" />
              </div>
            </div>
          </div>
          <Flame className="w-6 h-6 text-amber-400" />
        </div>

        <button
          type="button"
          onClick={() => onJumpToMission('tithe0')}
          className="care-card rounded-3xl p-4 flex items-center justify-between hover:border-amber-300 transition-all text-left cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase">Non Tithers</p>
              <div className="flex items-center gap-2">
                <p className="text-2xl font-extrabold text-amber-600">{kpi.titheUnpaid}</p>
                <DeltaPill diff={kpi.titheUnpaid - prevKpi.titheUnpaid} invertGood />
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all" />
        </button>
      </div>

      {/* Last Month vs This Month Compare Status */}
      <div className="care-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white flex items-center justify-center">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-800">
                Month Compare Status
              </h3>
              <p className="text-xs text-slate-400 font-semibold">
                {formatMonthTitle(prevMonthKey)} vs {formatMonthTitle(monthKey)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600">
              Last: {formatMonthTitle(prevMonthKey).split(' ')[0]}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-pink-100 text-pink-700">
              This: {formatMonthTitle(monthKey).split(' ')[0]}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {compareMetrics.map((m) => {
            const diff = m.curr - m.prev;
            return (
              <div
                key={m.label}
                className="rounded-2xl bg-white border border-purple-100 p-3 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold text-slate-500 uppercase truncate">
                    {m.label}
                  </span>
                  <DeltaPill diff={diff} invertGood={m.invertGood} />
                </div>
                <div className="flex items-baseline justify-between pt-1">
                  <div>
                    <div className="text-[9px] font-bold text-slate-400 uppercase">Last</div>
                    <div className="text-base font-extrabold text-slate-400">{m.prev}</div>
                  </div>
                  <span className="text-slate-300 font-bold">→</span>
                  <div className="text-right">
                    <div className="text-[9px] font-bold text-pink-400 uppercase">This</div>
                    <div className={`text-xl font-extrabold ${m.accent}`}>{m.curr}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Weekly Count Dashboard */}
      <div className="care-card rounded-3xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-pink-500 to-violet-500 text-white flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-800">Weekly Count Dashboard</h3>
              <p className="text-xs text-slate-400 font-medium">
                This Week / Cumulative 1 W / Cumulative 4 W &amp; Weekly Tithe
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {weeklyData.map(({ week, thisWeek, cum1W, cum4W, titheCount }, idx) => {
            const barColors = [
              'from-pink-500 to-rose-400',
              'from-violet-500 to-purple-400',
              'from-sky-500 to-blue-400',
              'from-emerald-500 to-teal-400',
              'from-amber-500 to-orange-400',
            ];
            const pct = Math.round((thisWeek / maxWeeklyMembers) * 100);
            return (
              <div
                key={week.weekKey}
                className="rounded-2xl bg-white border border-purple-100 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">{week.label}</span>
                  <span className="text-[10px] font-bold text-slate-400">{week.rangeLabel}</span>
                </div>

                <div className="h-2.5 w-full rounded-full bg-purple-50 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${
                      barColors[idx % barColors.length]
                    } transition-all duration-500`}
                    style={{ width: `${Math.max(pct, thisWeek > 0 ? 12 : 0)}%` }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-1 pt-1 text-center">
                  <div className="rounded-xl bg-sky-50/80 py-1.5">
                    <div className="text-xs font-extrabold text-sky-700">{thisWeek}</div>
                    <div className="text-[8px] font-bold text-sky-600 uppercase">Wk</div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/80 py-1.5">
                    <div className="text-xs font-extrabold text-emerald-700">{cum1W}</div>
                    <div className="text-[8px] font-bold text-emerald-600 uppercase">1W</div>
                  </div>
                  <div className="rounded-xl bg-violet-50/80 py-1.5">
                    <div className="text-xs font-extrabold text-violet-700">{cum4W}</div>
                    <div className="text-[8px] font-bold text-violet-600 uppercase">4W</div>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 py-1.5">
                    <div className="text-xs font-extrabold text-amber-700">{titheCount}</div>
                    <div className="text-[8px] font-bold text-amber-600 uppercase">Tithe</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Unit / Per-Group Breakdown Dashboard */}
      {breakdown && breakdown.rows.length > 0 && (
        <div className="care-card rounded-3xl p-5">
          <h3 className="text-base font-extrabold text-slate-800 mb-3 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-500" />
            {breakdown.title}
          </h3>
          <div className="overflow-x-auto care-scroll">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-purple-100 text-slate-400 uppercase text-[10px]">
                  <th className="py-2.5 px-3 text-left font-extrabold">Name</th>
                  <th className="py-2.5 px-2 text-center font-extrabold">Members</th>
                  <th className="py-2.5 px-2 text-center font-extrabold text-emerald-600">1 W</th>
                  <th className="py-2.5 px-2 text-center font-extrabold text-violet-600">4 W</th>
                  <th className="py-2.5 px-2 text-center font-extrabold text-rose-500">0 W</th>
                  <th className="py-2.5 px-2 text-center font-extrabold text-amber-600">Tithe</th>
                  <th className="py-2.5 px-2 text-center font-extrabold text-sky-600">
                    Preaching Days
                  </th>
                  <th className="py-2.5 px-2 text-right font-extrabold">Open</th>
                </tr>
              </thead>
              <tbody>
                {breakdown.rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onScopeChange({ ...scope, [breakdown.levelKey]: r.id })}
                    className="border-b border-purple-50 hover:bg-pink-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-3 font-extrabold text-slate-800">{r.name}</td>
                    <td className="py-3 px-2 text-center font-bold text-slate-600">{r.total}</td>
                    <td className="py-3 px-2 text-center font-extrabold text-emerald-600">
                      <span>{r.oneW}</span>{' '}
                      <MiniDiff diff={r.oneWDiff} />
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-violet-600">
                      <span>{r.fourW}</span>{' '}
                      <MiniDiff diff={r.fourWDiff} />
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-rose-500">{r.zeroW}</td>
                    <td className="py-3 px-2 text-center font-extrabold text-amber-600">
                      <span>{r.tithePaid}</span>{' '}
                      <MiniDiff diff={r.titheDiff} />
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-sky-600">
                      <span>{r.preachingDays}</span>{' '}
                      <MiniDiff diff={r.preachingDiff} />
                    </td>
                    <td className="py-3 px-2 text-right">
                      <span className="inline-flex items-center text-pink-500 font-bold">
                        View <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const DeltaPill: React.FC<{ diff: number; invertGood?: boolean; suffix?: string }> = ({
  diff,
  invertGood = false,
  suffix = '',
}) => {
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[10px] font-extrabold">
        <Minus className="w-2.5 h-2.5" />0
      </span>
    );
  }
  const isPositive = diff > 0;
  const isGood = invertGood ? !isPositive : isPositive;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
        isGood ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'
      }`}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {isPositive ? `+${diff}` : diff}
      {suffix}
    </span>
  );
};

const MiniDiff: React.FC<{ diff: number }> = ({ diff }) => {
  if (diff === 0) return null;
  return (
    <span
      className={`text-[10px] font-extrabold ${
        diff > 0 ? 'text-emerald-500' : 'text-rose-500'
      }`}
    >
      ({diff > 0 ? `+${diff}` : diff})
    </span>
  );
};

const KpiCard: React.FC<{
  title: string;
  value: number;
  subtitle: string;
  delta?: number;
  icon: React.ReactNode;
  gradient: string;
}> = ({ title, value, subtitle, delta, icon, gradient }) => (
  <div className="care-card rounded-3xl p-4 sm:p-5 relative overflow-hidden">
    <div className="flex items-start justify-between mb-3">
      <div
        className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-md`}
      >
        {icon}
      </div>
      {typeof delta === 'number' && <DeltaPill diff={delta} />}
    </div>
    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{title}</p>
    <p className="text-3xl font-extrabold text-slate-800 mt-0.5">{value}</p>
    <p className="text-[11px] font-semibold text-slate-500 mt-1">{subtitle}</p>
  </div>
);
