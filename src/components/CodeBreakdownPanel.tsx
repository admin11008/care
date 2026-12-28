import React from 'react';
import { ATTENDANCE_CODE_GROUPS } from '../utils/attendanceCodes';
import { PREACHING_CODE_GROUPS } from '../utils/preachingCodes';
import type { MemberMonthlyStats } from '../utils/calendar';

export interface CodeCategoryTotals {
  id: string;
  title: string;
  count: number;
  memberCount: number;
  pct: number;
  headerCls: string;
  badgeCls: string;
  barCls: string;
  codes: { code: number; label: string; count: number; memberCount: number }[];
}

export function buildAttendanceBreakdown(
  items: { stats: MemberMonthlyStats }[]
): { total: number; groups: CodeCategoryTotals[] } {
  const codeCounts = new Map<number, number>();
  const codeMembers = new Map<number, number>();
  const groupCounts: Record<string, number> = { full: 0, partial: 0, other_church: 0, individual: 0 };
  const groupMembers: Record<string, number> = { full: 0, partial: 0, other_church: 0, individual: 0 };
  let total = 0;

  for (const { stats } of items) {
    total += stats.attendanceTotal;
    if (stats.attendanceByGroup.full > 0) {
      groupCounts.full += stats.attendanceByGroup.full;
      groupMembers.full += 1;
    }
    if (stats.attendanceByGroup.partial > 0) {
      groupCounts.partial += stats.attendanceByGroup.partial;
      groupMembers.partial += 1;
    }
    if (stats.attendanceByGroup.other_church > 0) {
      groupCounts.other_church += stats.attendanceByGroup.other_church;
      groupMembers.other_church += 1;
    }
    if (stats.attendanceByGroup.individual > 0) {
      groupCounts.individual += stats.attendanceByGroup.individual;
      groupMembers.individual += 1;
    }
    for (const [k, v] of Object.entries(stats.attendanceByCode)) {
      const code = Number(k);
      codeCounts.set(code, (codeCounts.get(code) || 0) + v);
      codeMembers.set(code, (codeMembers.get(code) || 0) + 1);
    }
  }

  const barMap: Record<string, string> = {
    full: 'from-emerald-500 to-teal-500',
    partial: 'from-amber-400 to-orange-500',
    other_church: 'from-sky-500 to-blue-600',
    individual: 'from-violet-500 to-purple-600',
  };

  const groups: CodeCategoryTotals[] = ATTENDANCE_CODE_GROUPS.map((g) => ({
    id: g.id,
    title: g.title,
    count: groupCounts[g.id] || 0,
    memberCount: groupMembers[g.id] || 0,
    pct: total > 0 ? Math.round(((groupCounts[g.id] || 0) / total) * 100) : 0,
    headerCls: g.headerCls,
    badgeCls: g.badgeCls,
    barCls: barMap[g.id] || 'from-indigo-500 to-purple-600',
    codes: g.options
      .map((opt) => ({
        code: opt.code,
        label: opt.label,
        count: codeCounts.get(opt.code) || 0,
        memberCount: codeMembers.get(opt.code) || 0,
      }))
      .filter((c) => c.count > 0),
  }));

  return { total, groups };
}

export function buildPreachingBreakdown(
  items: { stats: MemberMonthlyStats }[]
): { total: number; legacyCount: number; legacyMembers: number; groups: CodeCategoryTotals[] } {
  const codeCounts = new Map<number, number>();
  const codeMembers = new Map<number, number>();
  const groupCounts: Record<string, number> = {
    preaching: 0,
    education: 0,
    worship: 0,
    admin: 0,
    temple: 0,
  };
  const groupMembers: Record<string, number> = {
    preaching: 0,
    education: 0,
    worship: 0,
    admin: 0,
    temple: 0,
  };
  let legacyCount = 0;
  let legacyMembers = 0;
  let total = 0;

  for (const { stats } of items) {
    total += stats.preachingTotalSessions;
    for (const key of ['preaching', 'education', 'worship', 'admin', 'temple'] as const) {
      if (stats.preachingByGroup[key] > 0) {
        groupCounts[key] += stats.preachingByGroup[key];
        groupMembers[key] += 1;
      }
    }
    if (stats.preachingByGroup.legacy > 0) {
      legacyCount += stats.preachingByGroup.legacy;
      legacyMembers += 1;
    }
    for (const [k, v] of Object.entries(stats.preachingByCode)) {
      const code = Number(k);
      codeCounts.set(code, (codeCounts.get(code) || 0) + v);
      codeMembers.set(code, (codeMembers.get(code) || 0) + 1);
    }
  }

  const barMap: Record<string, string> = {
    preaching: 'from-sky-500 to-blue-600',
    education: 'from-emerald-500 to-teal-500',
    worship: 'from-violet-500 to-purple-600',
    admin: 'from-amber-400 to-orange-500',
    temple: 'from-rose-500 to-pink-600',
  };

  const groups: CodeCategoryTotals[] = PREACHING_CODE_GROUPS.map((g) => ({
    id: g.id,
    title: g.title,
    count: groupCounts[g.id] || 0,
    memberCount: groupMembers[g.id] || 0,
    pct: total > 0 ? Math.round(((groupCounts[g.id] || 0) / total) * 100) : 0,
    headerCls: g.headerCls,
    badgeCls: g.badgeCls,
    barCls: barMap[g.id] || 'from-indigo-500 to-purple-600',
    codes: g.options
      .map((opt) => ({
        code: opt.code,
        label: opt.label,
        count: codeCounts.get(opt.code) || 0,
        memberCount: codeMembers.get(opt.code) || 0,
      }))
      .filter((c) => c.count > 0),
  }));

  return { total, legacyCount, legacyMembers, groups };
}

interface CodeCategoryStripProps {
  groups: CodeCategoryTotals[];
  legacyCount?: number;
  onSelectGroup?: (groupId: string) => void;
}

/** Compact live total pill strip shown right under KPI cards in AttendanceView & PreachingView */
export const CodeCategoryStrip: React.FC<CodeCategoryStripProps> = React.memo(
  ({ groups, legacyCount = 0, onSelectGroup }) => (
    <div className="flex flex-wrap items-center gap-2">
      {groups.map((g) => (
        <button
          key={g.id}
          type="button"
          onClick={() => onSelectGroup?.(g.id)}
          disabled={!onSelectGroup}
          className={`px-3 py-1.5 rounded-2xl border flex items-center gap-2 text-xs font-extrabold transition-all ${
            onSelectGroup ? 'cursor-pointer hover:brightness-95' : 'cursor-default'
          } ${g.headerCls}`}
        >
          <span className="truncate">{g.title}</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums border ${g.badgeCls}`}
          >
            {g.count}
          </span>
          <span className="text-[10px] font-bold opacity-80 tabular-nums">
            {g.memberCount}m · {g.pct}%
          </span>
        </button>
      ))}
      {legacyCount > 0 && (
        <div className="px-3 py-1.5 rounded-2xl border border-emerald-400 bg-emerald-50 text-emerald-900 flex items-center gap-2 text-xs font-extrabold">
          <span>Old ✓</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums bg-emerald-600 text-white">
            {legacyCount}
          </span>
        </div>
      )}
    </div>
  )
);

interface CodeBreakdownCardProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  total: number;
  totalLabel: string;
  groups: CodeCategoryTotals[];
  legacyCount?: number;
  legacyMembers?: number;
  onSelectGroup?: (group: CodeCategoryTotals) => void;
  onSelectCode?: (group: CodeCategoryTotals, code: number, label: string) => void;
}

/** Full interactive category & per-code breakdown card for Dashboard & Summary views */
export const CodeBreakdownCard: React.FC<CodeBreakdownCardProps> = React.memo(
  ({
    title,
    subtitle,
    icon,
    total,
    totalLabel,
    groups,
    legacyCount = 0,
    legacyMembers = 0,
    onSelectGroup,
    onSelectCode,
  }) => {
    const legacyPct = total > 0 ? Math.round((legacyCount / total) * 100) : 0;

    return (
      <div className="care-card rounded-3xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-950 via-purple-900 to-amber-700 text-amber-200 flex items-center justify-center shrink-0">
              {icon}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-800 truncate">{title}</h3>
              {subtitle && (
                <p className="text-[10px] font-bold text-slate-500 truncate">{subtitle}</p>
              )}
            </div>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-400 text-center shrink-0">
            <div className="text-sm font-extrabold text-indigo-950 leading-none tabular-nums">
              {total}
            </div>
            <div className="text-[9px] font-bold text-amber-800 uppercase mt-0.5">{totalLabel}</div>
          </div>
        </div>

        <div className="space-y-2.5">
          {groups.map((g) => (
            <div
              key={g.id}
              className="rounded-2xl border border-purple-100 bg-white p-2.5 space-y-2"
            >
              <button
                type="button"
                disabled={!onSelectGroup}
                onClick={() => onSelectGroup?.(g)}
                className={`w-full text-left ${onSelectGroup ? 'cursor-pointer group' : 'cursor-default'}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-extrabold mb-1">
                  <span className="text-slate-800 group-hover:text-violet-700 truncate">
                    {g.title}
                  </span>
                  <span className="tabular-nums shrink-0 text-slate-800">
                    {g.count}{' '}
                    <span className="text-[10px] font-bold text-slate-500">
                      ({g.memberCount} mem · {g.pct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 border border-slate-300/70 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${g.barCls} transition-all duration-500`}
                    style={{ width: `${Math.max(g.pct, g.count > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </button>

              {g.codes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {g.codes.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      disabled={!onSelectCode}
                      onClick={() => onSelectCode?.(g, c.code, c.label)}
                      title={`${c.code}: ${c.label} (${c.count} entries · ${c.memberCount} members)`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-extrabold transition-all ${
                        onSelectCode ? 'cursor-pointer hover:scale-[1.03]' : 'cursor-default'
                      } ${g.headerCls}`}
                    >
                      <span
                        className={`px-1 rounded text-[10px] font-extrabold tabular-nums ${g.badgeCls}`}
                      >
                        {c.code}
                      </span>
                      <span className="truncate max-w-[125px]">{c.label}</span>
                      <span className="tabular-nums font-black">{c.count}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

          {legacyCount > 0 && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-2.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-emerald-900 mb-1">
                <span>Old Checkboxes (✓)</span>
                <span className="tabular-nums">
                  {legacyCount}{' '}
                  <span className="text-[10px] font-bold text-emerald-700">
                    ({legacyMembers} mem · {legacyPct}%)
                  </span>
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-emerald-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600"
                  style={{ width: `${Math.max(legacyPct, 4)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);
