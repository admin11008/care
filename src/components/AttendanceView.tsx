import React, { useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { toggleAttendanceSlot } from '../services/careService';
import type { AttendanceSlot, Member } from '../types/care';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { getMemberPathLabel } from '../utils/scope';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import {
  ArrowUpDown,
  CalendarCheck2,
  Check,
  Filter,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';

interface AttendanceViewProps {
  scope: ScopeSelection;
}

type AttendanceFilter = 'all' | '0w' | '1w_plus' | '4w_plus' | 'exact_1' | 'exact_2' | 'exact_3';
type SortBy = 'name_asc' | 'name_desc' | 'total_desc' | 'total_asc';

export const AttendanceView: React.FC<AttendanceViewProps> = ({ scope }) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy, recordsByMember } = useCare();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AttendanceFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name_asc');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const rows = useMemo(() => {
    return scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const stats = computeMemberStats(record, weeks, daysInMonth);
      return { member, record, stats };
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth]);

  const filteredRows = useMemo(() => {
    let list = rows;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        ({ member }) =>
          member.name.toLowerCase().includes(q) ||
          getMemberPathLabel(member, fullHierarchy).toLowerCase().includes(q)
      );
    }
    if (filter === '0w') list = list.filter((r) => r.stats.attendanceTotal === 0);
    if (filter === '1w_plus') list = list.filter((r) => r.stats.is1W);
    if (filter === '4w_plus') list = list.filter((r) => r.stats.is4W);
    if (filter === 'exact_1') list = list.filter((r) => r.stats.attendanceTotal === 1);
    if (filter === 'exact_2') list = list.filter((r) => r.stats.attendanceTotal === 2);
    if (filter === 'exact_3') list = list.filter((r) => r.stats.attendanceTotal === 3);

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      if (sortBy === 'total_desc') return b.stats.attendanceTotal - a.stats.attendanceTotal;
      return a.stats.attendanceTotal - b.stats.attendanceTotal;
    });
  }, [rows, search, filter, sortBy, fullHierarchy]);

  // Weekly & monthly aggregates (across filtered rows)
  const weeklySummary = useMemo(() => {
    return weeks.map((w, idx) => {
      let uniqueMembers = 0;
      let totalSessions = 0;
      filteredRows.forEach(({ stats }) => {
        const c = stats.weeklyAttendanceCounts[idx] ?? 0;
        if (c > 0) uniqueMembers += 1;
        totalSessions += c;
      });
      return { week: w, uniqueMembers, totalSessions };
    });
  }, [weeks, filteredRows]);

  const totals = useMemo(() => {
    let oneW = 0;
    let fourW = 0;
    let zeroW = 0;
    let grandSessions = 0;
    filteredRows.forEach(({ stats }) => {
      if (stats.attendanceTotal === 0) zeroW += 1;
      if (stats.is1W) oneW += 1;
      if (stats.is4W) fourW += 1;
      grandSessions += stats.attendanceTotal;
    });
    return { oneW, fourW, zeroW, grandSessions };
  }, [filteredRows]);

  const handleToggle = async (member: Member, dateStr: string, slot: AttendanceSlot, current: boolean) => {
    if (!careUser) return;
    const key = `${member.id}_${dateStr}_${slot}`;
    setBusyKey(key);
    try {
      await toggleAttendanceSlot(monthKey, member, dateStr, slot, !current, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  const weekBgPalette = [
    'bg-pink-50/70 border-pink-100',
    'bg-violet-50/70 border-violet-100',
    'bg-sky-50/70 border-sky-100',
    'bg-emerald-50/70 border-emerald-100',
    'bg-amber-50/70 border-amber-100',
  ];

  const weekHeaderPalette = [
    'bg-gradient-to-r from-pink-500 to-rose-500 text-white',
    'bg-gradient-to-r from-violet-500 to-purple-500 text-white',
    'bg-gradient-to-r from-sky-500 to-blue-500 text-white',
    'bg-gradient-to-r from-emerald-500 to-teal-500 text-white',
    'bg-gradient-to-r from-amber-500 to-orange-500 text-white',
  ];

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-pink-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">Members Shown</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-0.5">{filteredRows.length}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-emerald-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">1 W (≥1 Worship)</p>
          <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">{totals.oneW}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-violet-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">4 W (4+ Worship)</p>
          <p className="text-2xl font-extrabold text-violet-600 mt-0.5">{totals.fourW}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-amber-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">Total Check-ins</p>
          <p className="text-2xl font-extrabold text-amber-600 mt-0.5">{totals.grandSessions}</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="care-card rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-pink-500 hidden sm:block" />
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as AttendanceFilter)}
              className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 outline-none focus:border-pink-400"
            >
              <option value="all">All Worship</option>
              <option value="0w">0 Worship</option>
              <option value="1w_plus">1 W (≥1 Attendance)</option>
              <option value="4w_plus">4 W (4+ Attendance)</option>
              <option value="exact_1">Exact 1 Worship</option>
              <option value="exact_2">Exact 2 Worship</option>
              <option value="exact_3">Exact 3 Worship</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-slate-400 hidden sm:inline">
            T=Tue · S1=Sat M · S2=Sat A · S3=Sat E
          </span>
          <div className="flex items-center gap-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 outline-none"
            >
              <option value="name_asc">Name A → Z</option>
              <option value="name_desc">Name Z → A</option>
              <option value="total_desc">Most Attended</option>
              <option value="total_asc">Least Attended</option>
            </select>
          </div>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="care-card rounded-3xl overflow-hidden">
        <div className="overflow-x-auto care-scroll">
          <table className="w-full border-collapse text-xs">
            <thead>
              {/* Row 1: Week Group Headers */}
              <tr>
                <th
                  rowSpan={3}
                  className="sticky left-0 z-20 bg-white/95 backdrop-blur px-4 py-3 text-left font-extrabold text-slate-800 border-b border-r border-purple-100 min-w-[165px] sticky-col-shadow"
                >
                  <div className="flex items-center gap-1.5">
                    <CalendarCheck2 className="w-4 h-4 text-pink-500" />
                    Member
                  </div>
                </th>
                {weeks.map((w, idx) => (
                  <th
                    key={w.weekKey}
                    colSpan={4}
                    className={`px-2 py-2 text-center font-extrabold tracking-wide border-r border-white/40 ${
                      weekHeaderPalette[idx % weekHeaderPalette.length]
                    }`}
                  >
                    {w.label}
                  </th>
                ))}
                <th
                  rowSpan={3}
                  className="px-3 py-3 text-center font-extrabold text-violet-800 bg-violet-100/80 border-b border-l border-purple-200 min-w-[74px]"
                >
                  Total
                </th>
                <th
                  rowSpan={3}
                  className="px-3 py-3 text-center font-extrabold text-pink-800 bg-pink-100/80 border-b border-l border-pink-200 min-w-[78px]"
                >
                  Status
                </th>
              </tr>

              {/* Row 2: T, S1, S2, S3 */}
              <tr>
                {weeks.map((w, idx) => {
                  const bg = weekBgPalette[idx % weekBgPalette.length];
                  return (
                    <React.Fragment key={`${w.weekKey}-slots`}>
                      <th className={`px-1.5 py-1.5 text-center font-extrabold text-rose-600 border-b ${bg}`}>
                        T
                      </th>
                      <th className={`px-1.5 py-1.5 text-center font-extrabold text-violet-700 border-b ${bg}`}>
                        S1
                      </th>
                      <th className={`px-1.5 py-1.5 text-center font-extrabold text-sky-700 border-b ${bg}`}>
                        S2
                      </th>
                      <th className={`px-1.5 py-1.5 text-center font-extrabold text-emerald-700 border-b border-r ${bg}`}>
                        S3
                      </th>
                    </React.Fragment>
                  );
                })}
              </tr>

              {/* Row 3: Dates */}
              <tr>
                {weeks.map((w, idx) => {
                  const bg = weekBgPalette[idx % weekBgPalette.length];
                  return (
                    <React.Fragment key={`${w.weekKey}-dates`}>
                      <th className={`px-1 py-1 text-center text-[10px] font-bold text-slate-500 border-b whitespace-nowrap ${bg}`}>
                        {w.tuesdayDisplay}
                      </th>
                      <th
                        colSpan={3}
                        className={`px-1 py-1 text-center text-[10px] font-bold text-slate-500 border-b border-r whitespace-nowrap ${bg}`}
                      >
                        {w.saturdayDisplay}
                      </th>
                    </React.Fragment>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={weeks.length * 4 + 3}
                    className="py-10 text-center text-slate-400 font-semibold"
                  >
                    No members match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ member, record, stats }) => (
                  <tr
                    key={member.id}
                    className="hover:bg-pink-50/40 transition-colors border-b border-purple-50"
                  >
                    <td className="sticky left-0 z-10 bg-white/95 backdrop-blur px-4 py-2.5 border-r border-purple-100 sticky-col-shadow">
                      <p className="font-extrabold text-slate-800 truncate max-w-[155px]">
                        {member.name}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-400 truncate max-w-[155px]">
                        {fullHierarchy.units.find((u) => u.id === member.unitId)?.name || ''}
                      </p>
                    </td>

                    {weeks.map((w, wIdx) => {
                      const tueVal = Boolean(w.tuesdayDate && record?.attendance?.[w.tuesdayDate]?.T);
                      const satEntry = w.saturdayDate ? record?.attendance?.[w.saturdayDate] : undefined;
                      const s1Val = Boolean(satEntry?.S1);
                      const s2Val = Boolean(satEntry?.S2);
                      const s3Val = Boolean(satEntry?.S3);
                      const bg = weekBgPalette[wIdx % weekBgPalette.length];

                      return (
                        <React.Fragment key={`${member.id}-${w.weekKey}`}>
                          <SlotCell
                            active={tueVal}
                            disabled={!w.tuesdayDate}
                            busy={busyKey === `${member.id}_${w.tuesdayDate}_T`}
                            color="bg-rose-500 border-rose-500"
                            cellClass={bg}
                            onClick={() =>
                              w.tuesdayDate && handleToggle(member, w.tuesdayDate, 'T', tueVal)
                            }
                          />
                          <SlotCell
                            active={s1Val}
                            disabled={!w.saturdayDate}
                            busy={busyKey === `${member.id}_${w.saturdayDate}_S1`}
                            color="bg-violet-500 border-violet-500"
                            cellClass={bg}
                            onClick={() =>
                              w.saturdayDate && handleToggle(member, w.saturdayDate, 'S1', s1Val)
                            }
                          />
                          <SlotCell
                            active={s2Val}
                            disabled={!w.saturdayDate}
                            busy={busyKey === `${member.id}_${w.saturdayDate}_S2`}
                            color="bg-sky-500 border-sky-500"
                            cellClass={bg}
                            onClick={() =>
                              w.saturdayDate && handleToggle(member, w.saturdayDate, 'S2', s2Val)
                            }
                          />
                          <SlotCell
                            active={s3Val}
                            disabled={!w.saturdayDate}
                            busy={busyKey === `${member.id}_${w.saturdayDate}_S3`}
                            color="bg-emerald-500 border-emerald-500"
                            cellClass={`${bg} border-r`}
                            onClick={() =>
                              w.saturdayDate && handleToggle(member, w.saturdayDate, 'S3', s3Val)
                            }
                          />
                        </React.Fragment>
                      );
                    })}

                    {/* Total */}
                    <td className="px-3 py-2.5 text-center font-extrabold text-sm text-violet-700 bg-violet-50/40 border-l border-purple-100">
                      {stats.attendanceTotal}
                    </td>

                    {/* 1 W / 4 W Badge */}
                    <td className="px-2 py-2.5 text-center bg-pink-50/30 border-l border-pink-100">
                      {stats.is4W ? (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-violet-500 to-pink-500 text-white text-[10px] font-extrabold shadow-xs">
                          <Sparkles className="w-2.5 h-2.5" />4 W
                        </span>
                      ) : stats.is1W ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                          1 W
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[10px] font-bold">
                          0 W
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {/* Weekly Totals Footer */}
            {filteredRows.length > 0 && (
              <tfoot>
                <tr className="bg-purple-50/90 border-t-2 border-purple-200 font-extrabold text-slate-700">
                  <td className="sticky left-0 z-10 bg-purple-50 px-4 py-2.5 border-r border-purple-200 sticky-col-shadow">
                    <div className="flex items-center gap-1.5 text-[11px] text-violet-800">
                      <Users className="w-3.5 h-3.5" />
                      Weekly Members / Times
                    </div>
                  </td>
                  {weeklySummary.map(({ week, uniqueMembers, totalSessions }) => (
                    <td
                      key={`sum-${week.weekKey}`}
                      colSpan={4}
                      className="px-2 py-2 text-center border-r border-purple-200"
                    >
                      <span className="text-emerald-700">{uniqueMembers} mem</span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-pink-600">{totalSessions} times</span>
                    </td>
                  ))}
                  <td className="px-3 py-2 text-center text-violet-800 bg-violet-100/80">
                    {totals.grandSessions}
                  </td>
                  <td className="px-2 py-2 text-center text-[10px] text-pink-700 bg-pink-100/70">
                    {totals.oneW} (1W) · {totals.fourW} (4W)
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};

const SlotCell: React.FC<{
  active: boolean;
  disabled: boolean;
  busy: boolean;
  color: string;
  cellClass: string;
  onClick: () => void;
}> = ({ active, disabled, busy, color, cellClass, onClick }) => (
  <td className={`px-1 py-2 text-center ${cellClass}`}>
    {disabled ? (
      <span className="text-slate-300 text-[10px]">—</span>
    ) : (
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center mx-auto transition-all cursor-pointer ${
          active
            ? `${color} text-white shadow-sm scale-105`
            : 'bg-white border-slate-200 hover:border-pink-300'
        } ${busy ? 'opacity-50' : ''}`}
      >
        {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
      </button>
    )}
  </td>
);
