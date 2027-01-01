import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AcademySlotKey, HierarchyState, Member } from '../types/care';
import type { AcademySectionDef } from '../utils/academies';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { MemberAvatar } from './MemberAvatar';
import { CompactSearch } from './CompactSearch';
import { CuteSelect } from './CuteSelect';
import { PaginationBar, usePagination } from './PaginationBar';
import { StickyTableScroll } from './StickyTableScroll';
import { ArrowUpDown, Award, ClipboardList, PenTool, X } from 'lucide-react';

export interface SignedLogItem {
  id: string;
  member: Member;
  secId: string;
  secShort: string;
  secLabel: string;
  itemKey: string;
  itemLabel: string;
  slotKey: AcademySlotKey;
  slotShort: string;
  signerName: string;
  checkedAt: number;
  inMonth: boolean;
}

interface SignerRow {
  key: string;
  signerName: string;
  matchedMember?: Member;
  totalSigned: number;
  m1Count: number;
  m2Count: number;
  m3Count: number;
  teacherCount: number;
  leaderCount: number;
  sjCount: number;
  ovCount: number;
  uniqueMembers: number;
  uniqueSubjects: number;
  totalSubjects: number;
  pct: number;
  secCounts: Record<string, number>;
  lastLog?: SignedLogItem;
  logs: SignedLogItem[];
}

const SLOT_BADGES: Record<AcademySlotKey, { short: string; cls: string }> = {
  m1: { short: 'M1', cls: 'bg-pink-100 border-pink-300 text-pink-900' },
  m2: { short: 'M2', cls: 'bg-violet-100 border-violet-300 text-violet-900' },
  m3: { short: 'M3', cls: 'bg-sky-100 border-sky-300 text-sky-900' },
  teacher: { short: 'TCH', cls: 'bg-cyan-100 border-cyan-400 text-cyan-950' },
  leader: { short: 'LDR', cls: 'bg-indigo-100 border-indigo-400 text-indigo-950' },
  sj: { short: 'S/J', cls: 'bg-amber-100 border-amber-400 text-amber-950' },
  ov: { short: 'OV', cls: 'bg-emerald-100 border-emerald-400 text-emerald-900' },
};

function normName(s?: string): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatStamp(ts?: number | null): string {
  if (!ts) return '';
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

type SortBy = 'total_desc' | 'members_desc' | 'subjects_desc' | 'recent_desc' | 'name_asc';

interface AcademySignersPanelProps {
  title: string;
  gradClass: string;
  logs: SignedLogItem[];
  sections: AcademySectionDef[];
  fullHierarchy: HierarchyState;
  onOpenMemberCard: (memberId: string, secId: string) => void;
}

export const AcademySignersPanel: React.FC<AcademySignersPanelProps> = ({
  title,
  gradClass,
  logs,
  sections,
  fullHierarchy,
  onOpenMemberCard,
}) => {
  const [search, setSearch] = useState('');
  const [slotFilter, setSlotFilter] = useState<'all' | AcademySlotKey>('all');
  const [secFilter, setSecFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortBy>('total_desc');
  const [selectedSignerKey, setSelectedSignerKey] = useState<string | null>(null);
  const [modalSlot, setModalSlot] = useState<'all' | AcademySlotKey>('all');
  const [modalQuery, setModalQuery] = useState('');

  const totalSubjects = useMemo(
    () => sections.reduce((sum, s) => sum + s.items.length, 0),
    [sections]
  );

  const membersByNormName = useMemo(() => {
    const map = new Map<string, Member>();
    fullHierarchy.members.forEach((m) => {
      if (m.deleted) return;
      const k = normName(m.name);
      if (k && !map.has(k)) map.set(k, m);
    });
    return map;
  }, [fullHierarchy.members]);

  const rows = useMemo<SignerRow[]>(() => {
    const grouped = new Map<string, { displayName: string; logs: SignedLogItem[] }>();
    logs.forEach((log) => {
      if (slotFilter !== 'all' && log.slotKey !== slotFilter) return;
      if (secFilter && log.secId !== secFilter) return;
      const display = (log.signerName || '').trim() || 'Unknown Signer';
      const key = normName(display) || '__unknown__';
      const bucket = grouped.get(key) || { displayName: display, logs: [] };
      bucket.logs.push(log);
      grouped.set(key, bucket);
    });

    const list: SignerRow[] = [];
    grouped.forEach((bucket, key) => {
      const sortedLogs = bucket.logs.slice().sort((a, b) => b.checkedAt - a.checkedAt);
      let m1Count = 0;
      let m2Count = 0;
      let m3Count = 0;
      let teacherCount = 0;
      let leaderCount = 0;
      let sjCount = 0;
      let ovCount = 0;
      const memberIds = new Set<string>();
      const subjKeys = new Set<string>();
      const secCounts: Record<string, number> = {};

      sortedLogs.forEach((l) => {
        if (l.slotKey === 'm1') m1Count += 1;
        else if (l.slotKey === 'm2') m2Count += 1;
        else if (l.slotKey === 'm3') m3Count += 1;
        else if (l.slotKey === 'teacher') teacherCount += 1;
        else if (l.slotKey === 'leader') leaderCount += 1;
        else if (l.slotKey === 'sj') sjCount += 1;
        else if (l.slotKey === 'ov') ovCount += 1;
        memberIds.add(l.member.id);
        subjKeys.add(l.itemKey);
        secCounts[l.secId] = (secCounts[l.secId] || 0) + 1;
      });

      const pct = totalSubjects > 0 ? Math.round((subjKeys.size / totalSubjects) * 100) : 0;
      list.push({
        key,
        signerName: bucket.displayName,
        matchedMember: membersByNormName.get(key),
        totalSigned: sortedLogs.length,
        m1Count,
        m2Count,
        m3Count,
        teacherCount,
        leaderCount,
        sjCount,
        ovCount,
        uniqueMembers: memberIds.size,
        uniqueSubjects: subjKeys.size,
        totalSubjects,
        pct,
        secCounts,
        lastLog: sortedLogs[0],
        logs: sortedLogs,
      });
    });

    const q = search.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (r) =>
            r.signerName.toLowerCase().includes(q) ||
            r.logs.some(
              (l) =>
                l.member.name.toLowerCase().includes(q) ||
                l.itemLabel.toLowerCase().includes(q)
            )
        )
      : list;

    return filtered.sort((a, b) => {
      if (sortBy === 'name_asc') return a.signerName.localeCompare(b.signerName);
      if (sortBy === 'members_desc') return b.uniqueMembers - a.uniqueMembers || b.totalSigned - a.totalSigned;
      if (sortBy === 'subjects_desc') return b.uniqueSubjects - a.uniqueSubjects || b.totalSigned - a.totalSigned;
      if (sortBy === 'recent_desc') return (b.lastLog?.checkedAt || 0) - (a.lastLog?.checkedAt || 0);
      return b.totalSigned - a.totalSigned || b.uniqueMembers - a.uniqueMembers;
    });
  }, [logs, slotFilter, secFilter, search, sortBy, totalSubjects, membersByNormName]);

  const summary = useMemo(() => {
    let totalSigned = 0;
    let m1 = 0;
    let m2 = 0;
    let m3 = 0;
    let tch = 0;
    let ldr = 0;
    let sj = 0;
    let ov = 0;
    const perSec: Record<string, number> = {};
    rows.forEach((r) => {
      totalSigned += r.totalSigned;
      m1 += r.m1Count;
      m2 += r.m2Count;
      m3 += r.m3Count;
      tch += r.teacherCount;
      ldr += r.leaderCount;
      sj += r.sjCount;
      ov += r.ovCount;
      sections.forEach((s) => {
        perSec[s.id] = (perSec[s.id] || 0) + (r.secCounts[s.id] || 0);
      });
    });
    const top = rows.reduce<SignerRow | null>(
      (best, cur) => (!best || cur.totalSigned > best.totalSigned ? cur : best),
      null
    );
    return { count: rows.length, totalSigned, m1, m2, m3, tch, ldr, sj, ov, perSec, top };
  }, [rows, sections]);

  const resetKey = `${slotFilter}|${secFilter}|${search}|${sortBy}|${logs.length}`;
  const pagination = usePagination(rows, 25, resetKey);

  const selectedSigner = useMemo(
    () => (selectedSignerKey ? rows.find((r) => r.key === selectedSignerKey) || null : null),
    [selectedSignerKey, rows]
  );

  const modalLogs = useMemo(() => {
    if (!selectedSigner) return [];
    const q = modalQuery.trim().toLowerCase();
    return selectedSigner.logs.filter((l) => {
      if (modalSlot !== 'all' && l.slotKey !== modalSlot) return false;
      if (!q) return true;
      return (
        l.member.name.toLowerCase().includes(q) ||
        l.itemLabel.toLowerCase().includes(q) ||
        l.secShort.toLowerCase().includes(q)
      );
    });
  }, [selectedSigner, modalSlot, modalQuery]);

  return (
    <div className="space-y-2.5">
      {/* Header Summary Card */}
      <div className="care-card rounded-2xl p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${gradClass} flex items-center justify-center shadow-xs shrink-0`}>
              <PenTool className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-indigo-950 truncate">
                {title} · Signed By Table
              </h3>
              <p className="text-[11px] font-semibold text-slate-500">
                Separate list grouped by signer name · Click any row to view full signed records
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black tabular-nums">
            <span className="px-2.5 py-1 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950">
              Signers: {summary.count}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800">
              Total Signed: {summary.totalSigned}
            </span>
            {summary.top && (
              <span className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 inline-flex items-center gap-1">
                <Award className="w-3 h-3 text-amber-600" />
                Top: {summary.top.signerName} ({summary.top.totalSigned})
              </span>
            )}
          </div>
        </div>

        {/* Filter & Search Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <CompactSearch
            value={search}
            onChange={setSearch}
            placeholder="Search signer, member, subject..."
            focusRingClass="focus:border-violet-400"
          />

          <div className="flex flex-wrap items-center gap-1">
            {(['all', 'm1', 'm2', 'm3', 'teacher', 'leader', 'sj', 'ov'] as const).map((sk) => (
              <button
                key={sk}
                type="button"
                onClick={() => setSlotFilter(sk)}
                className={`px-2 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                  slotFilter === sk
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
                }`}
              >
                {sk === 'all' ? 'All Slots' : SLOT_BADGES[sk].short}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 ml-auto">
            <ArrowUpDown className="w-3 h-3 text-violet-500" />
            <CuteSelect
              value={sortBy}
              onChange={(v) => setSortBy(v as SortBy)}
              tone="violet"
              size="xs"
              menuTitle="Sort Signers"
              options={[
                { value: 'total_desc', label: 'Most Signed' },
                { value: 'members_desc', label: 'Most Members' },
                { value: 'subjects_desc', label: 'Most Subjects' },
                { value: 'recent_desc', label: 'Latest Signed' },
                { value: 'name_asc', label: 'Name A → Z' },
              ]}
            />
          </div>
        </div>

        {/* Section Filter Chips */}
        {sections.length > 1 && (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setSecFilter('')}
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-black cursor-pointer ${
                !secFilter
                  ? 'bg-amber-400 border-amber-500 text-indigo-950'
                  : 'bg-purple-50 border-purple-200 text-slate-600 hover:border-amber-400'
              }`}
            >
              All Sections ({sections.length})
            </button>
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSecFilter(secFilter === s.id ? '' : s.id)}
                className={`px-2 py-0.5 rounded-lg border text-[10px] font-black cursor-pointer ${
                  secFilter === s.id
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-white border-purple-200 text-indigo-900 hover:border-amber-400'
                }`}
              >
                {s.shortLabel} ({summary.perSec[s.id] || 0})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Royal Sticky Grouped Table */}
      <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
        <StickyTableScroll>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-teal-900 text-amber-50 border-b-2 border-amber-400/70">
                <th className="sticky left-0 z-30 bg-indigo-950 px-3 py-2.5 text-left font-extrabold min-w-[175px] sm:min-w-[210px] sticky-col-shadow">
                  # · Signed By ({summary.count})
                </th>
                <th className="px-2.5 py-2.5 text-center font-extrabold min-w-[78px] border-l border-white/20">
                  Signed
                </th>
                <th className="px-2.5 py-2.5 text-center font-extrabold min-w-[76px] border-l border-white/20">
                  Members
                </th>
                <th className="px-3 py-2.5 text-center font-extrabold min-w-[115px] border-l border-white/20">
                  Subjects %
                </th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">M1</th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">M2</th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">M3</th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">TCH</th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">LDR</th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">S/J</th>
                <th className="px-2 py-2.5 text-center font-extrabold min-w-[44px] border-l border-white/20">OV</th>
                <th className="px-2.5 py-2.5 text-center font-extrabold min-w-[110px] border-l border-white/20">
                  Last Signed
                </th>
                {sections.map((s) => (
                  <th
                    key={s.id}
                    className="px-2 py-2.5 text-center font-extrabold min-w-[52px] border-l border-white/15"
                    title={s.label}
                  >
                    {s.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-purple-100">
              {pagination.pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={12 + sections.length}
                    className="py-10 text-center text-slate-400 font-bold"
                  >
                    No signed records match the current filter.
                  </td>
                </tr>
              ) : (
                pagination.pageItems.map((row, idx) => (
                  <tr
                    key={row.key}
                    onClick={() => {
                      setSelectedSignerKey(row.key);
                      setModalSlot('all');
                      setModalQuery('');
                    }}
                    className="hover:bg-amber-50/45 cursor-pointer transition-colors"
                  >
                    <td className="sticky left-0 z-20 bg-white px-3 py-2 border-r border-purple-100 sticky-col-shadow">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="min-w-[22px] h-5 px-1 rounded-md bg-purple-50 border border-purple-200 text-indigo-900 text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0">
                          {pagination.startIdx + idx + 1}
                        </span>
                        {row.matchedMember ? (
                          <MemberAvatar
                            name={row.matchedMember.name}
                            photo={row.matchedMember.photo}
                            size="xs"
                          />
                        ) : (
                          <span className="w-6 h-6 rounded-full bg-teal-100 border border-teal-300 text-teal-900 text-[10px] font-black flex items-center justify-center shrink-0">
                            {row.signerName.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-extrabold text-indigo-950 truncate max-w-[140px] sm:max-w-[170px]">
                            {row.signerName}
                          </p>
                          <p className="text-[9px] font-bold text-slate-500">
                            Click to view {row.totalSigned} logs
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-center border-l border-purple-100">
                      <span className="px-2 py-0.5 rounded-lg bg-teal-50 border border-teal-300 text-teal-900 font-black tabular-nums">
                        {row.totalSigned}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-center border-l border-purple-100 font-black text-indigo-950 tabular-nums">
                      {row.uniqueMembers}
                    </td>
                    <td className="px-3 py-2 text-center border-l border-purple-100">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-black tabular-nums">
                        <span className="text-slate-600">{row.uniqueSubjects}/{row.totalSubjects}</span>
                        <span className="text-emerald-700">{row.pct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-purple-100 overflow-hidden mt-0.5">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500"
                          style={{ width: `${Math.min(100, row.pct)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-pink-700 tabular-nums">{row.m1Count || '—'}</td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-violet-700 tabular-nums">{row.m2Count || '—'}</td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-sky-700 tabular-nums">{row.m3Count || '—'}</td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-cyan-800 tabular-nums">{row.teacherCount || '—'}</td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-indigo-800 tabular-nums">{row.leaderCount || '—'}</td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-amber-700 tabular-nums">{row.sjCount || '—'}</td>
                    <td className="px-2 py-2 text-center border-l border-purple-100 font-extrabold text-emerald-700 tabular-nums">{row.ovCount || '—'}</td>
                    <td className="px-2.5 py-2 text-center border-l border-purple-100 text-[10px] font-bold text-slate-600 whitespace-nowrap">
                      {row.lastLog?.checkedAt ? formatStamp(row.lastLog.checkedAt) : '—'}
                    </td>
                    {sections.map((s) => {
                      const c = row.secCounts[s.id] || 0;
                      return (
                        <td
                          key={s.id}
                          className={`px-2 py-2 text-center border-l border-purple-100 font-black tabular-nums ${
                            c > 0 ? 'bg-emerald-50/60 text-emerald-800' : 'text-slate-300'
                          }`}
                        >
                          {c || '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-indigo-50 border-t-2 border-indigo-200 font-black text-indigo-950">
                  <td className="sticky left-0 z-20 bg-indigo-50 px-3 py-2.5 border-r border-indigo-200 sticky-col-shadow">
                    TOTAL ({summary.count} signers)
                  </td>
                  <td className="px-2.5 py-2.5 text-center border-l border-indigo-200 tabular-nums">
                    {summary.totalSigned}
                  </td>
                  <td className="px-2.5 py-2.5 text-center border-l border-indigo-200 text-slate-500">—</td>
                  <td className="px-3 py-2.5 text-center border-l border-indigo-200 text-slate-500">—</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-pink-800 tabular-nums">{summary.m1}</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-violet-800 tabular-nums">{summary.m2}</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-sky-800 tabular-nums">{summary.m3}</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-cyan-900 tabular-nums">{summary.tch}</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-indigo-900 tabular-nums">{summary.ldr}</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-amber-800 tabular-nums">{summary.sj}</td>
                  <td className="px-2 py-2.5 text-center border-l border-indigo-200 text-emerald-800 tabular-nums">{summary.ov}</td>
                  <td className="px-2.5 py-2.5 text-center border-l border-indigo-200 text-slate-500">—</td>
                  {sections.map((s) => (
                    <td key={s.id} className="px-2 py-2.5 text-center border-l border-indigo-200 tabular-nums">
                      {summary.perSec[s.id] || 0}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </StickyTableScroll>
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
        sizeOptions={[15, 25, 50]}
      />

      {/* Signer Full History Modal */}
      {selectedSigner &&
        createPortal(
          <div
            className="fixed inset-0 z-[10160] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-3"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedSignerKey(null);
            }}
          >
            <div className="w-full max-w-2xl max-h-[88dvh] rounded-3xl bg-white border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
              <div className={`px-4 py-3 bg-gradient-to-r ${gradClass} border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0`}>
                <div className="min-w-0 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-amber-300 shrink-0" />
                  <div className="min-w-0">
                    <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
                      Signed by: {selectedSigner.signerName}
                    </h3>
                    <p className="text-[10px] font-bold text-amber-100/90">
                      {selectedSigner.totalSigned} records · {selectedSigner.uniqueMembers} members · {selectedSigner.uniqueSubjects}/{selectedSigner.totalSubjects} subjects ({selectedSigner.pct}%)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSignerKey(null)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-purple-50/60 border-b border-purple-100 flex flex-wrap items-center gap-1.5 shrink-0">
                <CompactSearch
                  value={modalQuery}
                  onChange={setModalQuery}
                  placeholder="Search member or subject..."
                  focusRingClass="focus:border-violet-400"
                />
                {(['all', 'm1', 'm2', 'm3', 'teacher', 'leader', 'sj', 'ov'] as const).map((sk) => (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => setModalSlot(sk)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                      modalSlot === sk
                        ? 'bg-indigo-950 border-amber-400 text-amber-200'
                        : 'bg-white border-purple-200 text-slate-600'
                    }`}
                  >
                    {sk === 'all' ? 'All' : SLOT_BADGES[sk].short}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto care-scroll divide-y divide-purple-100">
                {modalLogs.length === 0 ? (
                  <p className="py-10 text-center text-xs font-bold text-slate-400">
                    No matching signed records.
                  </p>
                ) : (
                  modalLogs.map((log) => (
                    <div
                      key={log.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-amber-50/40"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {log.checkedAt > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-400 text-amber-950 text-[9px] font-black tabular-nums">
                              {formatStamp(log.checkedAt)}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 border border-indigo-300 text-indigo-900 text-[9px] font-black">
                            {log.secShort}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${SLOT_BADGES[log.slotKey].cls}`}>
                            {log.slotShort}
                          </span>
                        </div>
                        <p className="text-xs font-black text-indigo-950 truncate">{log.itemLabel}</p>
                        <button
                          type="button"
                          onClick={() => emitOpenMemberProfile(log.member)}
                          className="text-[11px] font-extrabold text-teal-800 hover:text-violet-700 hover:underline cursor-pointer"
                        >
                          Member: {log.member.name}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSignerKey(null);
                          onOpenMemberCard(log.member.id, log.secId);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-amber-50 border border-purple-200 hover:border-amber-400 text-[10px] font-black text-indigo-950 cursor-pointer shrink-0"
                      >
                        Open
                      </button>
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
