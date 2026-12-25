import React, { useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { toggleTitheWeek } from '../services/careService';
import type { Member } from '../types/care';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { getMemberPathLabel } from '../utils/scope';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { ArrowUpDown, Check, Coins, Filter, Search } from 'lucide-react';

interface TitheViewProps {
  scope: ScopeSelection;
}

type TitheFilter = 'all' | 'paid' | 'unpaid';
type SortBy = 'name_asc' | 'name_desc' | 'weeks_desc' | 'weeks_asc';

export const TitheView: React.FC<TitheViewProps> = ({ scope }) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy, recordsByMember } = useCare();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TitheFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name_asc');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);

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

    if (filter === 'paid') list = list.filter((r) => r.stats.tithePaidAny);
    if (filter === 'unpaid') list = list.filter((r) => !r.stats.tithePaidAny);

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      if (sortBy === 'weeks_desc') return b.stats.titheWeeksPaid - a.stats.titheWeeksPaid;
      return a.stats.titheWeeksPaid - b.stats.titheWeeksPaid;
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth, search, filter, sortBy, fullHierarchy]);

  const summary = useMemo(() => {
    const paidCount = rows.filter((r) => r.stats.tithePaidAny).length;
    const unpaidCount = rows.length - paidCount;
    const perWeek = weeks.map((w) =>
      rows.filter((r) => Boolean(r.record?.tithe?.[w.weekKey])).length
    );
    return { paidCount, unpaidCount, perWeek };
  }, [rows, weeks]);

  const handleToggle = async (member: Member, weekKey: string, current: boolean) => {
    if (!careUser) return;
    const k = `${member.id}_${weekKey}`;
    setBusyKey(k);
    try {
      await toggleTitheWeek(monthKey, member, weekKey, !current, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-amber-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">Total Members</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-0.5">{rows.length}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-emerald-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">Chesaru (Paid)</p>
          <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">{summary.paidCount}</p>
        </div>
        <div className="care-card rounded-2xl p-3.5 border-l-4 border-l-rose-500">
          <p className="text-[11px] font-bold text-slate-400 uppercase">Cheyaledu (0)</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-0.5">{summary.unpaidCount}</p>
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
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-amber-400"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-amber-500 hidden sm:block" />
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as TitheFilter)}
              className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 outline-none"
            >
              <option value="all">All Status</option>
              <option value="paid">Chesaru (Paid)</option>
              <option value="unpaid">Cheyaledu (Tithe 0)</option>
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
            <option value="weeks_desc">Most Weeks Paid</option>
            <option value="weeks_asc">Least Weeks Paid</option>
          </select>
        </div>
      </div>

      {/* Tithe Table */}
      <div className="care-card rounded-3xl overflow-hidden">
        <div className="overflow-x-auto care-scroll">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 text-white">
                <th className="sticky left-0 z-20 bg-amber-500 px-4 py-3 text-left font-extrabold min-w-[165px] sticky-col-shadow">
                  <div className="flex items-center gap-1.5">
                    <Coins className="w-4 h-4" />
                    Member
                  </div>
                </th>
                {weeks.map((w) => (
                  <th key={w.weekKey} className="px-3 py-2.5 text-center font-extrabold min-w-[88px]">
                    <div>{w.label}</div>
                    <div className="text-[10px] font-semibold opacity-85">{w.rangeLabel}</div>
                  </th>
                ))}
                <th className="px-3 py-3 text-center font-extrabold min-w-[70px]">Weeks</th>
                <th className="px-3 py-3 text-center font-extrabold min-w-[130px]">Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={weeks.length + 3} className="py-10 text-center text-slate-400 font-semibold">
                    No members match the current filter.
                  </td>
                </tr>
              ) : (
                rows.map(({ member, record, stats }) => (
                  <tr
                    key={member.id}
                    className="border-b border-purple-50 hover:bg-amber-50/40 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white/95 backdrop-blur px-4 py-3 border-r border-purple-100 sticky-col-shadow">
                      <p className="font-extrabold text-slate-800 truncate max-w-[155px]">
                        {member.name}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-400 truncate max-w-[155px]">
                        {fullHierarchy.units.find((u) => u.id === member.unitId)?.name || ''}
                      </p>
                    </td>

                    {weeks.map((w) => {
                      const checked = Boolean(record?.tithe?.[w.weekKey]);
                      const busy = busyKey === `${member.id}_${w.weekKey}`;
                      return (
                        <td key={w.weekKey} className="px-2 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggle(member, w.weekKey, checked)}
                            className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center mx-auto transition-all cursor-pointer ${
                              checked
                                ? 'bg-gradient-to-br from-emerald-500 to-teal-500 border-emerald-500 text-white shadow-sm scale-105'
                                : 'bg-white border-slate-200 hover:border-amber-300'
                            } ${busy ? 'opacity-50' : ''}`}
                          >
                            {checked && <Check className="w-4 h-4 stroke-[3]" />}
                          </button>
                        </td>
                      );
                    })}

                    <td className="px-3 py-2.5 text-center font-extrabold text-sm text-amber-700">
                      {stats.titheWeeksPaid}
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      {stats.tithePaidAny ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-extrabold">
                          ✓ Chesaru
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-600 text-[11px] font-extrabold">
                          ✕ Cheyaledu
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-amber-50/90 border-t-2 border-amber-200 font-extrabold text-amber-900">
                  <td className="sticky left-0 z-10 bg-amber-50 px-4 py-2.5 border-r border-amber-200 sticky-col-shadow">
                    Weekly Paid Count
                  </td>
                  {summary.perWeek.map((cnt, idx) => (
                    <td key={idx} className="px-2 py-2.5 text-center text-emerald-700">
                      {cnt}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-center">—</td>
                  <td className="px-3 py-2.5 text-center text-[11px]">
                    <span className="text-emerald-700">{summary.paidCount} Paid</span>
                    {' · '}
                    <span className="text-rose-600">{summary.unpaidCount} No</span>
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
