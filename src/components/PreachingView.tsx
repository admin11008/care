import React, { useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { togglePreachingSlot } from '../services/careService';
import type { Member } from '../types/care';
import {
  computeMemberStats,
  getDaysInMonth,
  getMonthWeeks,
  parseMonthKey,
} from '../utils/calendar';
import { getMemberPathLabel } from '../utils/scope';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { ArrowUpDown, Check, Filter, Megaphone, Moon, Search, Sun, Sunset } from 'lucide-react';

interface PreachingViewProps {
  scope: ScopeSelection;
}

type PreachingFilter = 'all' | '0' | '1-4' | '5-8' | '9-12' | '12+';
type SortBy = 'name_asc' | 'name_desc' | 'days_desc' | 'sessions_desc';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const PreachingView: React.FC<PreachingViewProps> = ({ scope }) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy, recordsByMember } = useCare();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PreachingFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name_asc');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);
  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const { year, monthIndex } = useMemo(() => parseMonthKey(monthKey), [monthKey]);

  const dayColumns = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1;
      const dow = new Date(year, monthIndex, day).getDay();
      return { day, letter: DAY_LETTERS[dow], isWeekend: dow === 0 || dow === 6 };
    });
  }, [daysInMonth, year, monthIndex]);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const rows = useMemo(() => {
    let list = scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const stats = computeMemberStats(record, weeks, daysInMonth);
      return { member, record, stats };
    });

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        ({ member }) =>
          member.name.toLowerCase().includes(q) ||
          getMemberPathLabel(member, fullHierarchy).toLowerCase().includes(q)
      );
    }

    if (filter === '0') list = list.filter((r) => r.stats.preachingTotalDays === 0);
    if (filter === '1-4')
      list = list.filter((r) => r.stats.preachingTotalDays >= 1 && r.stats.preachingTotalDays <= 4);
    if (filter === '5-8')
      list = list.filter((r) => r.stats.preachingTotalDays >= 5 && r.stats.preachingTotalDays <= 8);
    if (filter === '9-12')
      list = list.filter((r) => r.stats.preachingTotalDays >= 9 && r.stats.preachingTotalDays <= 12);
    if (filter === '12+') list = list.filter((r) => r.stats.preachingTotalDays > 12);

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      if (sortBy === 'days_desc') return b.stats.preachingTotalDays - a.stats.preachingTotalDays;
      return b.stats.preachingTotalSessions - a.stats.preachingTotalSessions;
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth, search, filter, sortBy, fullHierarchy]);

  const totals = useMemo(() => {
    let m = 0;
    let a = 0;
    let e = 0;
    let days = 0;
    rows.forEach(({ stats }) => {
      m += stats.preachingMorning;
      a += stats.preachingAfternoon;
      e += stats.preachingEvening;
      days += stats.preachingTotalDays;
    });
    return { m, a, e, days };
  }, [rows]);

  const handleToggle = async (member: Member, day: number, slot: 'M' | 'A' | 'E', current: boolean) => {
    if (!careUser) return;
    const key = `${member.id}_${day}_${slot}`;
    setBusyKey(key);
    try {
      await togglePreachingSlot(monthKey, member, day, slot, !current, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-amber-400">
          <p className="text-[11px] font-bold text-slate-400 uppercase flex items-center gap-1">
            <Sun className="w-3.5 h-3.5 text-amber-500" /> Morning Total
          </p>
          <p className="text-2xl font-extrabold text-amber-600 mt-0.5">{totals.m}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-sky-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase flex items-center gap-1">
            <Sunset className="w-3.5 h-3.5 text-sky-500" /> Afternoon Total
          </p>
          <p className="text-2xl font-extrabold text-sky-600 mt-0.5">{totals.a}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-violet-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase flex items-center gap-1">
            <Moon className="w-3.5 h-3.5 text-violet-500" /> Evening Total
          </p>
          <p className="text-2xl font-extrabold text-violet-600 mt-0.5">{totals.e}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-pink-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">Total Days</p>
          <p className="text-2xl font-extrabold text-pink-600 mt-0.5">{totals.days}</p>
        </div>
      </div>

      {/* Controls */}
      <div className="care-card rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-sky-400"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-sky-500 hidden sm:block" />
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as PreachingFilter)}
              className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 outline-none"
            >
              <option value="all">All Preaching</option>
              <option value="0">Preaching 0</option>
              <option value="1-4">Preaching 1~4 days</option>
              <option value="5-8">Preaching 5~8 days</option>
              <option value="9-12">Preaching 9~12 days</option>
              <option value="12+">Preaching 12+ days</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="px-2.5 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 outline-none"
          >
            <option value="name_asc">Name A → Z</option>
            <option value="name_desc">Name Z → A</option>
            <option value="days_desc">Most Days</option>
            <option value="sessions_desc">Most Sessions</option>
          </select>
        </div>
      </div>

      {/* Preaching 3-Row-Per-Member Table */}
      <div className="care-card rounded-3xl overflow-hidden">
        <div className="overflow-x-auto care-scroll">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-sky-500 via-indigo-500 to-violet-500 text-white">
                <th className="sticky left-0 z-20 bg-sky-600 px-3 py-3 text-left font-extrabold min-w-[140px] sticky-col-shadow">
                  <div className="flex items-center gap-1.5">
                    <Megaphone className="w-4 h-4" />
                    Member
                  </div>
                </th>
                <th className="sticky left-[140px] z-20 bg-indigo-600 px-2.5 py-3 text-left font-extrabold min-w-[82px]">
                  Session
                </th>
                {dayColumns.map((col) => (
                  <th
                    key={col.day}
                    className={`px-1 py-2 text-center font-extrabold min-w-[30px] ${
                      col.isWeekend ? 'bg-white/15' : ''
                    }`}
                  >
                    <div>{col.day}</div>
                    <div className="text-[9px] font-semibold opacity-80">{col.letter}</div>
                  </th>
                ))}
                <th className="px-2.5 py-2 text-center font-extrabold bg-violet-700/80 min-w-[68px]">
                  Row Total
                </th>
                <th className="px-2.5 py-2 text-center font-extrabold bg-pink-600/90 min-w-[76px]">
                  Total Days
                </th>
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={daysInMonth + 4}
                    className="py-10 text-center text-slate-400 font-semibold"
                  >
                    No members match the current filter.
                  </td>
                </tr>
              ) : (
                rows.map(({ member, record, stats }) => {
                  const sessionRows: {
                    slot: 'M' | 'A' | 'E';
                    label: string;
                    total: number;
                    activeColor: string;
                    rowBg: string;
                    badgeColor: string;
                  }[] = [
                    {
                      slot: 'M',
                      label: 'Morning',
                      total: stats.preachingMorning,
                      activeColor: 'bg-amber-500 border-amber-500',
                      rowBg: 'bg-amber-50/25',
                      badgeColor: 'text-amber-700 bg-amber-100/80',
                    },
                    {
                      slot: 'A',
                      label: 'Afternoon',
                      total: stats.preachingAfternoon,
                      activeColor: 'bg-sky-500 border-sky-500',
                      rowBg: 'bg-sky-50/25',
                      badgeColor: 'text-sky-700 bg-sky-100/80',
                    },
                    {
                      slot: 'E',
                      label: 'Evening',
                      total: stats.preachingEvening,
                      activeColor: 'bg-violet-500 border-violet-500',
                      rowBg: 'bg-violet-50/25',
                      badgeColor: 'text-violet-700 bg-violet-100/80',
                    },
                  ];

                  return sessionRows.map((sr, sIdx) => (
                    <tr
                      key={`${member.id}-${sr.slot}`}
                      className={`${sr.rowBg} ${
                        sIdx === 2 ? 'border-b-2 border-purple-200' : 'border-b border-purple-50'
                      }`}
                    >
                      {sIdx === 0 && (
                        <td
                          rowSpan={3}
                          className="sticky left-0 z-10 bg-white/95 backdrop-blur px-3 py-2 border-r border-purple-100 align-middle sticky-col-shadow"
                        >
                          <p className="font-extrabold text-slate-800 truncate max-w-[125px]">
                            {member.name}
                          </p>
                          <p className="text-[10px] font-semibold text-slate-400 truncate max-w-[125px]">
                            {fullHierarchy.units.find((u) => u.id === member.unitId)?.name || ''}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1 text-[9px] font-bold">
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                              M:{stats.preachingMorning}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                              A:{stats.preachingAfternoon}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700">
                              E:{stats.preachingEvening}
                            </span>
                          </div>
                        </td>
                      )}

                      <td className="sticky left-[140px] z-10 bg-white/95 backdrop-blur px-2.5 py-1.5 border-r border-purple-100 font-bold text-[11px] text-slate-600">
                        {sr.label}
                      </td>

                      {dayColumns.map((col) => {
                        const checked = Boolean(record?.preaching?.[String(col.day)]?.[sr.slot]);
                        const busy = busyKey === `${member.id}_${col.day}_${sr.slot}`;
                        return (
                          <td
                            key={col.day}
                            className={`px-0.5 py-1 text-center ${
                              col.isWeekend ? 'bg-purple-50/40' : ''
                            }`}
                          >
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggle(member, col.day, sr.slot, checked)}
                              className={`w-5 h-5 rounded-md border flex items-center justify-center mx-auto transition-all cursor-pointer ${
                                checked
                                  ? `${sr.activeColor} text-white shadow-xs`
                                  : 'bg-white border-slate-200 hover:border-sky-300'
                              } ${busy ? 'opacity-50' : ''}`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </button>
                          </td>
                        );
                      })}

                      <td className="px-2 py-1 text-center font-extrabold border-l border-purple-100">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] ${sr.badgeColor}`}>
                          {sr.total}
                        </span>
                      </td>

                      {sIdx === 0 && (
                        <td
                          rowSpan={3}
                          className="px-2 py-2 text-center align-middle bg-pink-50/40 border-l border-pink-100"
                        >
                          <div className="text-lg font-extrabold text-pink-600">
                            {stats.preachingTotalDays}
                          </div>
                          <div className="text-[10px] font-bold text-slate-400">days</div>
                        </td>
                      )}
                    </tr>
                  ));
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
