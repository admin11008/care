import React, { useMemo } from 'react';
import { useCare } from '../context/CareContext';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import {
  Award,
  BarChart3,
  Coins,
  Flame,
  HeartHandshake,
  Megaphone,
  Sparkles,
  TrendingUp,
  Users,
  ChevronRight,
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
  const { monthKey, scopedHierarchy, recordsByMember } = useCare();
  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);

  const members = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const memberStats = useMemo(
    () =>
      members.map((m) => ({
        member: m,
        stats: computeMemberStats(recordsByMember[m.id], weeks, daysInMonth),
      })),
    [members, recordsByMember, weeks, daysInMonth]
  );

  const kpi = useMemo(() => {
    const total = memberStats.length;
    let oneW = 0;
    let fourW = 0;
    let zeroW = 0;
    let totalAttendance = 0;
    let tithePaid = 0;
    let preachingActive = 0;
    let preachingDays = 0;

    memberStats.forEach(({ stats }) => {
      if (stats.attendanceTotal === 0) zeroW += 1;
      if (stats.is1W) oneW += 1;
      if (stats.is4W) fourW += 1;
      totalAttendance += stats.attendanceTotal;
      if (stats.tithePaidAny) tithePaid += 1;
      if (stats.preachingTotalDays > 0) preachingActive += 1;
      preachingDays += stats.preachingTotalDays;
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
  }, [memberStats]);

  // Weekly counts dashboard
  const weeklyData = useMemo(() => {
    return weeks.map((w, idx) => {
      let uniqueMembers = 0;
      let totalTimes = 0;
      let titheCount = 0;
      memberStats.forEach(({ member, stats }) => {
        const c = stats.weeklyAttendanceCounts[idx] ?? 0;
        if (c > 0) uniqueMembers += 1;
        totalTimes += c;
        if (recordsByMember[member.id]?.tithe?.[w.weekKey]) titheCount += 1;
      });
      return { week: w, uniqueMembers, totalTimes, titheCount };
    });
  }, [weeks, memberStats, recordsByMember]);

  const maxWeeklyTimes = Math.max(1, ...weeklyData.map((d) => d.totalTimes));

  // Child Breakdown (e.g. Group Leader sees Each Unit; Area Leader sees Each Age, etc.)
  const breakdown = useMemo(() => {
    const computeRow = (id: string, name: string, subset: typeof memberStats) => {
      const total = subset.length;
      const oneW = subset.filter((x) => x.stats.is1W).length;
      const fourW = subset.filter((x) => x.stats.is4W).length;
      const zeroW = subset.filter((x) => x.stats.attendanceTotal === 0).length;
      const tithePaid = subset.filter((x) => x.stats.tithePaidAny).length;
      const preachingDays = subset.reduce((s, x) => s + x.stats.preachingTotalDays, 0);
      return { id, name, total, oneW, fourW, zeroW, tithePaid, preachingDays };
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

    // If user only has 1 group in scope (e.g., Group Leader), show Each Unit directly!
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

  return (
    <div className="space-y-5">
      {/* Hero Monthly KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          title="Total Members"
          value={kpi.total}
          subtitle={`${kpi.totalAttendance} total check-ins`}
          icon={<Users className="w-5 h-5" />}
          gradient="from-pink-500 to-rose-500"
        />
        <KpiCard
          title="1 Worship (1 W)"
          value={kpi.oneW}
          subtitle={`${kpi.oneWPct}% · ≥1 attendance`}
          icon={<Sparkles className="w-5 h-5" />}
          gradient="from-emerald-500 to-teal-500"
        />
        <KpiCard
          title="4 Worship (4 W)"
          value={kpi.fourW}
          subtitle={`${kpi.fourWPct}% · 4+ attendances`}
          icon={<Award className="w-5 h-5" />}
          gradient="from-violet-500 to-purple-600"
        />
        <KpiCard
          title="Tithe Chesaru"
          value={kpi.tithePaid}
          subtitle={`${kpi.tithePct}% paid · ${kpi.titheUnpaid} pending`}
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
              <p className="text-xs font-bold text-slate-400 uppercase">0 Worship (Need Care)</p>
              <p className="text-2xl font-extrabold text-rose-600">{kpi.zeroW}</p>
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
              <p className="text-2xl font-extrabold text-sky-600">
                {kpi.preachingActive}{' '}
                <span className="text-xs font-bold text-slate-400">
                  ({kpi.preachingDays} days)
                </span>
              </p>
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
              <p className="text-xs font-bold text-slate-400 uppercase">Tithe 0 (Cheyaledu)</p>
              <p className="text-2xl font-extrabold text-amber-600">{kpi.titheUnpaid}</p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all" />
        </button>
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
                Unique members attended, total times attended, and weekly tithe
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {weeklyData.map(({ week, uniqueMembers, totalTimes, titheCount }, idx) => {
            const barColors = [
              'from-pink-500 to-rose-400',
              'from-violet-500 to-purple-400',
              'from-sky-500 to-blue-400',
              'from-emerald-500 to-teal-400',
              'from-amber-500 to-orange-400',
            ];
            const pct = Math.round((totalTimes / maxWeeklyTimes) * 100);
            return (
              <div
                key={week.weekKey}
                className="rounded-2xl bg-white border border-purple-100 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">{week.label}</span>
                  <span className="text-[10px] font-bold text-slate-400">{week.rangeLabel}</span>
                </div>

                {/* Progress bar */}
                <div className="h-2.5 w-full rounded-full bg-purple-50 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${barColors[idx % barColors.length]} transition-all duration-500`}
                    style={{ width: `${Math.max(pct, totalTimes > 0 ? 12 : 0)}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-1 pt-1 text-center">
                  <div className="rounded-xl bg-emerald-50/80 py-1.5">
                    <div className="text-sm font-extrabold text-emerald-700">{uniqueMembers}</div>
                    <div className="text-[9px] font-bold text-emerald-600 uppercase">Members</div>
                  </div>
                  <div className="rounded-xl bg-pink-50/80 py-1.5">
                    <div className="text-sm font-extrabold text-pink-600">{totalTimes}</div>
                    <div className="text-[9px] font-bold text-pink-500 uppercase">Times</div>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 py-1.5">
                    <div className="text-sm font-extrabold text-amber-700">{titheCount}</div>
                    <div className="text-[9px] font-bold text-amber-600 uppercase">Tithe</div>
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
                  <th className="py-2.5 px-2 text-center font-extrabold text-amber-600">
                    Tithe Paid
                  </th>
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
                      {r.oneW}
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-violet-600">
                      {r.fourW}
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-rose-500">{r.zeroW}</td>
                    <td className="py-3 px-2 text-center font-extrabold text-amber-600">
                      {r.tithePaid}
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-sky-600">
                      {r.preachingDays}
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

const KpiCard: React.FC<{
  title: string;
  value: number;
  subtitle: string;
  icon: React.ReactNode;
  gradient: string;
}> = ({ title, value, subtitle, icon, gradient }) => (
  <div className="care-card rounded-3xl p-4 sm:p-5 relative overflow-hidden">
    <div
      className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-md mb-3`}
    >
      {icon}
    </div>
    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{title}</p>
    <p className="text-3xl font-extrabold text-slate-800 mt-0.5">{value}</p>
    <p className="text-[11px] font-semibold text-slate-500 mt-1">{subtitle}</p>
  </div>
);
