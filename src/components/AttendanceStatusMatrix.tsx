import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { Member, MemberMonthRecord } from '../types/care';
import {
  computeMemberStats,
  getDaysInMonth,
  getMonthWeeks,
  parseMonthKey,
  shiftMonthKey,
} from '../utils/calendar';
import { fastCacheSync } from '../utils/fastCache';
import { getAgeShortCode } from '../utils/ordering';

type WedgeKey = 'AM' | 'AF' | 'YM' | 'YF' | 'SM' | 'SF';
type MatrixMetric = 'cum1w' | 'week' | 'cum4w';
type AgeGrouping = 'all10' | 'core6';

interface WedgeConfig {
  key: WedgeKey;
  label: string;
  shortLabel: string;
  startDeg: number;
  endDeg: number;
  fillActive: string;
  fillMuted: string;
  badgeCls: string;
  tx: number;
  ty: number;
  // Optional micro label positioned just outside the center box
  lx: number;
  ly: number;
  lRot?: number;
  lText: string;
  lColor: string;
}

const WEDGES: WedgeConfig[] = [
  {
    key: 'AM',
    label: 'Adult M',
    shortLabel: 'AM',
    startDeg: 210,
    endDeg: 270,
    fillActive: '#9EC5FE',
    fillMuted: '#DCEBFF',
    badgeCls: 'bg-blue-700 text-white border-blue-800',
    tx: 70,
    ty: 33,
    lx: 74,
    ly: 60,
    lText: 'Adult M',
    lColor: '#1E40AF',
  },
  {
    key: 'AF',
    label: 'Adult F',
    shortLabel: 'AF',
    startDeg: 270,
    endDeg: 330,
    fillActive: '#F7B7C4',
    fillMuted: '#FBE1E6',
    badgeCls: 'bg-rose-700 text-white border-rose-800',
    tx: 112,
    ty: 33,
    lx: 108,
    ly: 60,
    lText: 'Adult F',
    lColor: '#9F1239',
  },
  {
    key: 'YF',
    label: 'Youth F',
    shortLabel: 'YF',
    startDeg: 330,
    endDeg: 30,
    fillActive: '#C2EABA',
    fillMuted: '#E5F6E1',
    badgeCls: 'bg-emerald-700 text-white border-emerald-800',
    tx: 151,
    ty: 82,
    lx: 132,
    ly: 90,
    lRot: 90,
    lText: 'YF',
    lColor: '#166534',
  },
  {
    key: 'SF',
    label: 'Student F',
    shortLabel: 'SF',
    startDeg: 30,
    endDeg: 90,
    fillActive: '#FDE0B5',
    fillMuted: '#FEF0DC',
    badgeCls: 'bg-orange-600 text-white border-orange-700',
    tx: 112,
    ty: 137,
    lx: 108,
    ly: 125,
    lText: 'Stud F',
    lColor: '#9A3412',
  },
  {
    key: 'SM',
    label: 'Student M',
    shortLabel: 'SM',
    startDeg: 90,
    endDeg: 150,
    fillActive: '#FBE59C',
    fillMuted: '#FDF2CE',
    badgeCls: 'bg-amber-600 text-white border-amber-700',
    tx: 70,
    ty: 137,
    lx: 74,
    ly: 125,
    lText: 'Stud M',
    lColor: '#92400E',
  },
  {
    key: 'YM',
    label: 'Youth M',
    shortLabel: 'YM',
    startDeg: 150,
    endDeg: 210,
    fillActive: '#B7E1C4',
    fillMuted: '#DEF2E4',
    badgeCls: 'bg-green-700 text-white border-green-800',
    tx: 29,
    ty: 82,
    lx: 48,
    ly: 90,
    lRot: -90,
    lText: 'YM',
    lColor: '#14532D',
  },
];

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function wedgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const p1 = polar(cx, cy, r, startDeg);
  const p2 = polar(cx, cy, r, endDeg);
  return `M ${cx} ${cy} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 1 ${p2.x.toFixed(
    2
  )} ${p2.y.toFixed(2)} Z`;
}

function mapAgeToWedge(age: { name: string; code?: string } | undefined, grouping: AgeGrouping): WedgeKey | null {
  if (!age) return null;
  const code = getAgeShortCode(age).toUpperCase();
  if (code === 'AM') return 'AM';
  if (code === 'AF') return 'AF';
  if (code === 'YM') return 'YM';
  if (code === 'YF') return 'YF';
  if (code === 'SM') return 'SM';
  if (code === 'SF') return 'SF';
  if (grouping === 'all10') {
    if (code === 'EL.M' || code === 'PR.M') return 'SM';
    if (code === 'EL.F' || code === 'PR.F') return 'SF';
  }
  return null;
}

interface WeekCellData {
  total: number;
  byWedge: Record<WedgeKey, number>;
  membersAll: Member[];
  membersByWedge: Record<WedgeKey, Member[]>;
}

interface MonthRowData {
  monthKey: string;
  monthNum: number;
  year: number;
  weeksLabel: string[];
  cells: (WeekCellData | null)[]; // always length 5
}

interface AttendanceStatusMatrixProps {
  members: Member[];
  onInspect?: (title: string, subtitle: string, gradient: string, members: Member[]) => void;
}

export const AttendanceStatusMatrix: React.FC<AttendanceStatusMatrixProps> = React.memo(
  ({ members, onInspect }) => {
    const {
      careUser,
      monthKey,
      prevMonthKey,
      fullHierarchy,
      recordsByMember,
      prevRecordsByMember,
    } = useCare();
    const [metric, setMetric] = useState<MatrixMetric>('cum1w');
    const [grouping, setGrouping] = useState<AgeGrouping>('all10');

    const prev2MonthKey = useMemo(() => shiftMonthKey(monthKey, -2), [monthKey]);
    const [prev2Records, setPrev2Records] = useState<Record<string, MemberMonthRecord>>(() =>
      fastCacheSync.getRecords(prev2MonthKey)
    );

    // Lazily fetch month-2 records (cached in fastCacheSync — zero slowdown!)
    useEffect(() => {
      const cached = fastCacheSync.getRecords(prev2MonthKey);
      setPrev2Records(cached);
      if (!careUser || careUser.status === 'inactive') return;
      let cancelled = false;
      const q = query(collection(db, 'records'), where('monthKey', '==', prev2MonthKey));
      getDocs(q)
        .then((snap) => {
          if (cancelled) return;
          const map: Record<string, MemberMonthRecord> = {};
          snap.docs.forEach((d) => {
            const data = d.data() as MemberMonthRecord;
            map[data.memberId] = { ...data, id: d.id };
          });
          setPrev2Records(map);
          fastCacheSync.setRecords(prev2MonthKey, map);
        })
        .catch(() => {
          // Silently keep cache
        });
      return () => {
        cancelled = true;
      };
    }, [prev2MonthKey, careUser]);

    const ageById = useMemo(() => {
      const map = new Map<string, { name: string; code?: string }>();
      fullHierarchy.ages.forEach((a) => map.set(a.id, a));
      return map;
    }, [fullHierarchy.ages]);

    // Pre-assign each scoped member to its wedge key
    const memberWedges = useMemo(() => {
      const byWedge: Record<WedgeKey, number> = { AM: 0, AF: 0, YM: 0, YF: 0, SM: 0, SF: 0 };
      const mapped: { member: Member; wedge: WedgeKey }[] = [];
      members.forEach((m) => {
        const w = mapAgeToWedge(ageById.get(m.ageId), grouping);
        if (!w) return;
        byWedge[w] += 1;
        mapped.push({ member: m, wedge: w });
      });
      return { byWedge, mapped, total: mapped.length };
    }, [members, ageById, grouping]);

    const monthRows: MonthRowData[] = useMemo(() => {
      const specs: { key: string; records: Record<string, MemberMonthRecord> }[] = [
        { key: prev2MonthKey, records: prev2Records },
        { key: prevMonthKey, records: prevRecordsByMember },
        { key: monthKey, records: recordsByMember },
      ];

      return specs.map(({ key, records }) => {
        const { year, monthIndex } = parseMonthKey(key);
        const weeks = getMonthWeeks(key);
        const days = getDaysInMonth(key);

        const cells: (WeekCellData | null)[] = Array.from({ length: 5 }, (_, wIdx) => {
          if (wIdx >= weeks.length) return null;
          const byWedge: Record<WedgeKey, number> = { AM: 0, AF: 0, YM: 0, YF: 0, SM: 0, SF: 0 };
          const membersByWedge: Record<WedgeKey, Member[]> = {
            AM: [],
            AF: [],
            YM: [],
            YF: [],
            SM: [],
            SF: [],
          };
          const membersAll: Member[] = [];

          memberWedges.mapped.forEach(({ member, wedge }) => {
            const stats = computeMemberStats(records[member.id], weeks, days);
            let attended = false;
            if (metric === 'week') {
              attended = (stats.weeklyAttendanceCounts[wIdx] ?? 0) >= 1;
            } else {
              let cum = 0;
              for (let j = 0; j <= wIdx; j++) cum += stats.weeklyAttendanceCounts[j] ?? 0;
              attended = metric === 'cum4w' ? cum >= 4 : cum >= 1;
            }
            if (attended) {
              byWedge[wedge] += 1;
              membersByWedge[wedge].push(member);
              membersAll.push(member);
            }
          });

          return {
            total: membersAll.length,
            byWedge,
            membersAll,
            membersByWedge,
          };
        });

        return {
          monthKey: key,
          monthNum: monthIndex + 1,
          year,
          weeksLabel: weeks.map((w) => w.label),
          cells,
        };
      });
    }, [
      prev2MonthKey,
      prev2Records,
      prevMonthKey,
      prevRecordsByMember,
      monthKey,
      recordsByMember,
      memberWedges.mapped,
      metric,
    ]);

    const currentYear = parseMonthKey(monthKey).year;

    const renderDelta = (delta: number, x: number, y: number, fontSize = 8.5) => {
      if (delta === 0) {
        return (
          <text
            x={x}
            y={y}
            textAnchor="middle"
            fontSize={fontSize}
            fontWeight="800"
            fill="#475569"
          >
            0
          </text>
        );
      }
      const isUp = delta > 0;
      return (
        <text
          x={x}
          y={y}
          textAnchor="middle"
          fontSize={fontSize}
          fontWeight="900"
          fill={isUp ? '#1D4ED8' : '#DC2626'}
        >
          {isUp ? '▲' : '▼'} {Math.abs(delta)}
        </text>
      );
    };

    const metricLabel =
      metric === 'cum1w' ? 'Cum 1W' : metric === 'week' ? 'This Week' : 'Cum 4W';

    return (
      <div className="care-card rounded-3xl overflow-hidden border-2 border-amber-400/60 shadow-md">
        {/* Royal Matrix Header with Starting Total Legend */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-900 px-3 sm:px-4 py-2.5 border-b-2 border-amber-400 flex flex-col xl:flex-row xl:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 style={{ color: '#FFFFFF' }} className="text-sm sm:text-base font-black tracking-wide">
              Attendance Status
            </h3>
            <span className="px-2 py-0.5 rounded-lg bg-white/15 border border-amber-300/60 text-amber-200 text-[10px] font-extrabold">
              {currentYear} Starting No
            </span>
            {/* Color Legend Pills matching Circle Wedges */}
            <div className="flex flex-wrap items-center gap-1">
              {WEDGES.map((w) => (
                <span
                  key={w.key}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold ${w.badgeCls}`}
                  title={
                    grouping === 'all10' && (w.key === 'SM' || w.key === 'SF')
                      ? `${w.label} (incl. Elem & Pre-School)`
                      : w.label
                  }
                >
                  <span>{w.shortLabel}</span>
                  <span className="px-1 rounded bg-white text-slate-900 tabular-nums leading-tight">
                    {memberWedges.byWedge[w.key]}
                  </span>
                </span>
              ))}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-300 text-indigo-950 text-[10px] font-black tabular-nums">
                Total {memberWedges.total}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Metric switcher */}
            <div className="inline-flex bg-white/10 p-0.5 rounded-xl border border-white/20">
              {(
                [
                  ['cum1w', 'Cum 1W'],
                  ['week', 'Weekly'],
                  ['cum4w', 'Cum 4W'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMetric(id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer transition-all ${
                    metric === id
                      ? 'bg-amber-300 text-indigo-950 shadow-xs'
                      : 'text-amber-100/85 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {/* Age grouping toggle */}
            <div className="inline-flex bg-white/10 p-0.5 rounded-xl border border-white/20">
              {(
                [
                  ['all10', 'All 10'],
                  ['core6', 'AM–SF'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGrouping(id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer transition-all ${
                    grouping === id
                      ? 'bg-white text-indigo-950 shadow-xs'
                      : 'text-amber-100/85 hover:text-white'
                  }`}
                  title={
                    id === 'all10'
                      ? 'Includes EL.M/PR.M inside SM & EL.F/PR.F inside SF'
                      : 'Shows strictly Adult M/F, Youth M/F, Student M/F'
                  }
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3-Month × 5-Week Circle Matrix (Horizontally scrollable on small phones) */}
        <div className="overflow-x-auto care-scroll bg-[#f7f3ea]/60">
          <div className="min-w-[820px]">
            {/* Week Column Header Row */}
            <div className="grid grid-cols-[64px_repeat(5,minmax(0,1fr))] bg-purple-100/70 border-b border-amber-300/70 text-[11px] font-extrabold text-indigo-950">
              <div className="px-2 py-1.5 text-center border-r border-amber-300/50 text-[10px] text-slate-600">
                {metricLabel}
              </div>
              {['1st Week', '2nd Week', '3rd Week', '4th Week', '5th Week'].map((wk, i) => (
                <div
                  key={wk}
                  className={`py-1.5 text-center ${i < 4 ? 'border-r border-amber-300/40' : ''}`}
                >
                  {wk}
                </div>
              ))}
            </div>

            {/* 3 Month Rows: Month-2, Month-1, Current Month (with comparisons!) */}
            {monthRows.map((row, rowIdx) => {
              const isCurrent = rowIdx === 2;
              const prevRow = monthRows[1];
              const prev2Row = monthRows[0];

              return (
                <div
                  key={row.monthKey}
                  className={`grid grid-cols-[64px_repeat(5,minmax(0,1fr))] items-center ${
                    isCurrent
                      ? 'bg-gradient-to-r from-amber-50/80 via-white to-purple-50/70 border-t-2 border-indigo-900/40'
                      : rowIdx === 1
                      ? 'bg-white/70 border-t-2 border-slate-400/50'
                      : 'bg-slate-100/70'
                  }`}
                >
                  {/* Month/Year Label Cell */}
                  <div className="px-2 py-3 flex flex-col items-center justify-center border-r border-amber-300/50 h-full">
                    {isCurrent && (
                      <span className="text-[8px] font-extrabold uppercase tracking-tight text-indigo-800 bg-amber-200/80 px-1.5 py-0.5 rounded mb-1">
                        Compare
                      </span>
                    )}
                    <span
                      className={`text-lg font-black leading-none tabular-nums ${
                        isCurrent ? 'text-indigo-950' : 'text-slate-600'
                      }`}
                    >
                      {String(row.monthNum).padStart(2, '0')}
                    </span>
                    <span
                      className={`text-[10px] font-bold mt-0.5 tabular-nums ${
                        isCurrent ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      {row.year}
                    </span>
                  </div>

                  {/* 5 Weekly Circles */}
                  {row.cells.map((cell, wIdx) => {
                    if (!cell) {
                      return (
                        <div
                          key={wIdx}
                          className={`p-2 text-center text-[11px] font-bold text-slate-400 ${
                            wIdx < 4 ? 'border-r border-amber-300/25' : ''
                          }`}
                        >
                          —
                        </div>
                      );
                    }

                    const prevCell = prevRow.cells[wIdx];
                    const prev2Cell = prev2Row.cells[wIdx];

                    return (
                      <div
                        key={wIdx}
                        className={`p-1.5 sm:p-2 flex items-center justify-center ${
                          wIdx < 4 ? 'border-r border-amber-300/30' : ''
                        }`}
                      >
                        <svg
                          viewBox="0 0 180 180"
                          className={`w-full max-w-[162px] h-auto select-none transition-transform duration-200 ${
                            isCurrent ? 'drop-shadow-sm hover:scale-[1.03]' : 'opacity-85'
                          }`}
                        >
                          {/* 6 Colored Wedges */}
                          {WEDGES.map((w) => {
                            const val = cell.byWedge[w.key];
                            const d1 = prevCell ? val - prevCell.byWedge[w.key] : 0;
                            const d2 = prev2Cell ? val - prev2Cell.byWedge[w.key] : 0;

                            return (
                              <g
                                key={w.key}
                                onClick={() =>
                                  onInspect?.(
                                    `${row.monthNum}/${row.year} · ${wIdx + 1} Week · ${w.label}`,
                                    `${metricLabel} · ${val} members attended`,
                                    'from-indigo-700 via-purple-700 to-amber-600',
                                    cell.membersByWedge[w.key]
                                  )
                                }
                                className={onInspect ? 'cursor-pointer hover:opacity-90' : ''}
                              >
                                <path
                                  d={wedgePath(90, 90, 86, w.startDeg, w.endDeg)}
                                  fill={isCurrent ? w.fillActive : w.fillMuted}
                                  stroke={isCurrent ? '#475569' : '#94A3B8'}
                                  strokeWidth={isCurrent ? 1.1 : 0.8}
                                />
                                {/* Wedge Main Number */}
                                <text
                                  x={w.tx}
                                  y={isCurrent ? w.ty - 2 : w.ty + 6}
                                  textAnchor="middle"
                                  fontSize={isCurrent ? 13 : 12.5}
                                  fontWeight="900"
                                  fill={isCurrent ? '#0F172A' : '#475569'}
                                >
                                  {val}
                                </text>
                                {/* Dual Comparison Triangles (only on current month!) */}
                                {isCurrent && renderDelta(d1, w.tx, w.ty + 9, 8.2)}
                                {isCurrent && renderDelta(d2, w.tx, w.ty + 18.5, 8.2)}
                                {/* Micro label around center square */}
                                {w.lRot ? (
                                  <text
                                    x={w.lx}
                                    y={w.ly}
                                    textAnchor="middle"
                                    fontSize="6.5"
                                    fontWeight="800"
                                    fill={w.lColor}
                                    opacity={isCurrent ? 0.9 : 0.6}
                                    transform={`rotate(${w.lRot} ${w.lx} ${w.ly})`}
                                  >
                                    {w.lText}
                                  </text>
                                ) : (
                                  <text
                                    x={w.lx}
                                    y={w.ly}
                                    textAnchor="middle"
                                    fontSize="6.2"
                                    fontWeight="800"
                                    fill={w.lColor}
                                    opacity={isCurrent ? 0.9 : 0.6}
                                  >
                                    {w.lText}
                                  </text>
                                )}
                              </g>
                            );
                          })}

                          {/* Center White Total Box */}
                          <g
                            onClick={() =>
                              onInspect?.(
                                `${row.monthNum}/${row.year} · ${wIdx + 1} Week · All Ages`,
                                `${metricLabel} · ${cell.total} total members attended`,
                                'from-indigo-950 via-purple-800 to-amber-700',
                                cell.membersAll
                              )
                            }
                            className={onInspect ? 'cursor-pointer' : ''}
                          >
                            <rect
                              x="54"
                              y="63"
                              width="72"
                              height="54"
                              rx="6"
                              fill="#FFFFFF"
                              stroke={isCurrent ? '#312E81' : '#94A3B8'}
                              strokeWidth={isCurrent ? 1.8 : 1.1}
                            />
                            <text
                              x="90"
                              y={isCurrent ? 88 : 96}
                              textAnchor="middle"
                              fontSize="19"
                              fontWeight="900"
                              fill={isCurrent ? '#0F172A' : '#475569'}
                            >
                              {cell.total}
                            </text>
                            {isCurrent &&
                              renderDelta(prevCell ? cell.total - prevCell.total : 0, 90, 101, 9)}
                            {isCurrent &&
                              renderDelta(prev2Cell ? cell.total - prev2Cell.total : 0, 90, 111.5, 9)}
                          </g>

                          {/* Crisp Outer Ring Border */}
                          <circle
                            cx="90"
                            cy="90"
                            r="86"
                            fill="none"
                            stroke={isCurrent ? '#312E81' : '#94A3B8'}
                            strokeWidth={isCurrent ? 1.6 : 1}
                            pointerEvents="none"
                          />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* Tiny helper note */}
        <div className="px-3.5 py-1.5 bg-white/80 border-t border-amber-200/70 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-slate-600">
          <span>
            Top triangle = vs <strong>{String(parseMonthKey(prevMonthKey).monthIndex + 1).padStart(2, '0')}/{parseMonthKey(prevMonthKey).year}</strong> · Bottom triangle = vs <strong>{String(parseMonthKey(prev2MonthKey).monthIndex + 1).padStart(2, '0')}/{parseMonthKey(prev2MonthKey).year}</strong>
          </span>
          <span className="text-violet-700">Tap any wedge or center box to view members</span>
        </div>
      </div>
    );
  }
);
