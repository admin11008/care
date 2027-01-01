import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { Member, MemberLocation, StudyEntry } from '../types/care';
import { useStudyCatalog } from '../utils/studySubjects';
import { formatLifeNumber } from '../utils/lifeNumber';
import { TargetStudyModal } from './StudyAndVisitModals';
import { RichNoteContent } from './RichNoteEditor';
import {
  ACADEMY_SLOT_KEYS,
  computeAcademySummary,
  ELOHIM_SECTIONS,
  ELOHIM_TOTAL_SUBJECTS,
  PREACHING_ACADEMY_SECTIONS,
  PREACHING_ACADEMY_TOTAL_SUBJECTS,
  type AcademySectionDef,
} from '../utils/academies';
import { computeMemberStats, formatMonthTitle, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { getAttendanceCodeMeta } from '../utils/attendanceCodes';
import { getPreachingCodeMeta } from '../utils/preachingCodes';
import { getVisitWeekItems } from '../utils/visits';
import { MemberAvatar } from './MemberAvatar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  Coins,
  Crown,
  GraduationCap,
  HeartHandshake,
  IdCard,
  MapPin,
  Megaphone,
  Phone,
  X,
} from 'lucide-react';

interface MemberProfileModalProps {
  open: boolean;
  member: Member | null;
  orderNumber?: number;
  isAdmin: boolean;
  canManage: boolean;
  onOpenPhoto?: (member: Member) => void;
  onOpenLocation?: (member: Member, field: 'location' | 'location2' | 'location3', label: string) => void;
  onClose: () => void;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  open,
  member,
  isAdmin,
  canManage,
  onOpenPhoto,
  onOpenLocation,
  onClose,
}) => {
  const { careUser, monthKey, fullHierarchy, recordsByMember, academiesByMember, allUsers } = useCare();
  const { categories, totalCount: totalStudySubjects, getCategoryShortLabel } = useStudyCatalog(open);
  const [memberStudies, setMemberStudies] = useState<StudyEntry[]>([]);
  const [studyModalOpen, setStudyModalOpen] = useState(false);

  useEffect(() => {
    if (!open || !member) return;
    const q = query(collection(db, 'studies'), where('memberId', '==', member.id));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<StudyEntry, 'id'>), id: d.id }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            return (b.createdAt || 0) - (a.createdAt || 0);
          });
        setMemberStudies(list);
      },
      () => {}
    );
    return () => unsub();
  }, [open, member]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const data = useMemo(() => {
    if (!member) return null;
    const days = getDaysInMonth(monthKey);
    const weeks = getMonthWeeks(monthKey);
    const rec = recordsByMember[member.id];
    const stats = computeMemberStats(rec, weeks, days);
    const acad = academiesByMember[member.id];
    const acadSummary = computeAcademySummary(acad);
    const linkedUsers = allUsers.filter((u) => u.linkedMemberId === member.id);

    const calcSection = (mode: 'elohim' | 'preachingAcademy', section: AcademySectionDef) => {
      const store = acad?.[mode] || {};
      let checkedSlots = 0;
      const totalSlots = section.items.length * ACADEMY_SLOT_KEYS.length;
      section.items.forEach((it) => {
        const s = store[it.key];
        if (!s) return;
        ACADEMY_SLOT_KEYS.forEach((k) => {
          if (s[k]?.checked && s[k]?.name?.trim()) checkedSlots += 1;
        });
      });
      const pct = totalSlots > 0 ? Math.round((checkedSlots / totalSlots) * 100) : 0;
      return { id: section.id, label: section.label, checkedSlots, totalSlots, pct };
    };

    return {
      weeks,
      rec,
      stats,
      acadSummary,
      linkedUsers,
      elohimSections: ELOHIM_SECTIONS.map((s) => calcSection('elohim', s)),
      preachAcadSections: PREACHING_ACADEMY_SECTIONS.map((s) => calcSection('preachingAcademy', s)),
    };
  }, [member, monthKey, recordsByMember, academiesByMember, allUsers]);

  const studyStats = useMemo(() => {
    const doneKeys = new Set<string>();
    const byCat: Record<string, number> = {};
    const seenByCat = new Map<string, Set<string>>();
    memberStudies.forEach((s) => {
      doneKeys.add(s.subjectKey);
      let set = seenByCat.get(s.academy);
      if (!set) {
        set = new Set<string>();
        seenByCat.set(s.academy, set);
      }
      set.add(s.subjectKey);
    });
    seenByCat.forEach((set, catId) => {
      byCat[catId] = set.size;
    });
    const doneCount = doneKeys.size;
    const pct = totalStudySubjects > 0 ? Math.round((doneCount / totalStudySubjects) * 100) : 0;
    return { doneCount, pct, byCat, totalSessions: memberStudies.length };
  }, [memberStudies, totalStudySubjects]);

  if (!open || !member || !data) return null;

  const { weeks, rec, stats, acadSummary, linkedUsers, elohimSections, preachAcadSections } = data;
  const ssWeeksCount = weeks.reduce((sum, w) => sum + (rec?.sabbathSchool?.[w.weekKey] ? 1 : 0), 0);
  const worshipStatus = stats.is4W ? '4 W' : stats.is1W ? '1 W' : '0 W';
  const worshipColor = stats.is4W
    ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
    : stats.is1W
    ? 'bg-amber-100 border-amber-500 text-amber-900'
    : 'bg-rose-100 border-rose-400 text-rose-800';

  const locations: { field: 'location' | 'location2' | 'location3'; label: string; loc?: MemberLocation }[] = [
    { field: 'location', label: 'Location 1', loc: member.location },
    { field: 'location2', label: 'Location 2', loc: member.location2 },
    { field: 'location3', label: 'Location 3', loc: member.location3 },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[10150] bg-indigo-950/80 flex items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full h-full sm:h-[94dvh] sm:max-w-6xl sm:rounded-3xl bg-[#f7f3ea] border-0 sm:border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
        {/* Royal Fullscreen Header */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 px-4 sm:px-6 py-4 flex items-center justify-between gap-3 border-b-2 border-amber-400 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => onOpenPhoto?.(member)}
              className={`shrink-0 ${onOpenPhoto ? 'cursor-pointer hover:scale-105 transition-transform' : ''}`}
              title={onOpenPhoto ? 'View / Manage Photo' : member.name}
            >
              <MemberAvatar
                name={member.name}
                photo={member.photo}
                size="lg"
                className="w-14 h-14 border-2 border-amber-300"
              />
            </button>
            <div className="min-w-0">
              <h2
                style={{ color: '#FFFFFF' }}
                className="text-lg sm:text-xl font-extrabold truncate flex items-center gap-2"
              >
                <span className="truncate">{member.name}</span>
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {member.lifeNumber && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-400/25 border border-teal-200/80 text-teal-100 text-[11px] font-extrabold">
                    <IdCard className="w-3 h-3" />
                    {formatLifeNumber(member.lifeNumber, careUser, member.id)}
                  </span>
                )}
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${worshipColor}`}>
                  {worshipStatus}
                </span>
                {linkedUsers.map((lu) => (
                  <span
                    key={lu.uid}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/25 border border-amber-300 text-amber-100 text-[10px] font-extrabold"
                    title={isAdmin ? `Linked login: ${lu.email}` : 'Linked account'}
                  >
                    <Crown className="w-3 h-3" />
                    {lu.role === 'admin' ? 'Admin' : 'Leader'}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto care-scroll p-4 sm:p-6 space-y-5">
          {/* Structure, Contact & Locations */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="care-card rounded-2xl p-4 space-y-2 lg:col-span-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700">
                Structure &amp; Details
              </p>
              <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} alwaysShow />
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {member.phone ? (
                  <a
                    href={`tel:${member.phone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 border border-emerald-500 text-emerald-900 text-xs font-extrabold hover:bg-emerald-200"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {member.phone}
                  </a>
                ) : (
                  <span className="text-xs font-bold text-slate-500">No phone saved</span>
                )}
                {member.position && (
                  <span className="px-2.5 py-1 rounded-xl bg-indigo-100 border border-indigo-400 text-indigo-900 text-xs font-extrabold">
                    {member.position}
                  </span>
                )}
                {member.title && (
                  <span className="px-2.5 py-1 rounded-xl bg-rose-100 border border-rose-400 text-rose-900 text-xs font-extrabold">
                    {member.title}
                  </span>
                )}
                {member.notes && (
                  <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900">
                    {member.notes}
                  </span>
                )}
              </div>
              {member.memo && (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-50/70 border border-amber-300 text-xs font-semibold text-slate-800 whitespace-pre-wrap">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 mb-0.5">
                    Memo
                  </p>
                  {member.memo}
                </div>
              )}
            </div>

            <div className="care-card rounded-2xl p-4 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                Saved Locations
              </p>
              <div className="flex flex-wrap gap-1.5">
                {locations.map((item) =>
                  item.loc ? (
                    <div key={item.field} className="inline-flex items-center gap-1">
                      <a
                        href={`https://www.google.com/maps?q=${item.loc.lat},${item.loc.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-100 border border-sky-400 text-sky-900 text-[11px] font-extrabold hover:bg-sky-200"
                      >
                        <MapPin className="w-3 h-3 text-rose-600" />
                        {item.label}
                      </a>
                      {canManage && onOpenLocation && (
                        <button
                          type="button"
                          onClick={() => onOpenLocation(member, item.field, item.label)}
                          className="px-1.5 py-1 rounded-lg bg-white border border-purple-200 text-[10px] font-extrabold text-violet-700 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  ) : canManage && onOpenLocation ? (
                    <button
                      key={item.field}
                      type="button"
                      onClick={() => onOpenLocation(member, item.field, item.label)}
                      className="px-2.5 py-1 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-[11px] font-extrabold cursor-pointer"
                    >
                      + {item.label}
                    </button>
                  ) : null
                )}
                {!canManage && !locations.some((x) => x.loc) && (
                  <span className="text-xs font-bold text-slate-500">No pins added</span>
                )}
              </div>
            </div>
          </div>

          {/* Selected Month KPI Cards */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-950 mb-2">
              {formatMonthTitle(monthKey)} — Overall Status
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              <div className="care-card rounded-2xl p-3.5 text-center">
                <CalendarCheck2 className="w-4 h-4 mx-auto text-violet-700 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Worship</p>
                <p className="text-2xl font-extrabold text-indigo-950">{stats.attendanceTotal}</p>
                <p className="text-[10px] font-extrabold text-violet-700">{worshipStatus}</p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <GraduationCap className="w-4 h-4 mx-auto text-purple-700 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Sabbath S.</p>
                <p className="text-2xl font-extrabold text-purple-900">{ssWeeksCount}</p>
                <p className="text-[10px] font-extrabold text-purple-700">/{weeks.length} wks</p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <Coins className="w-4 h-4 mx-auto text-amber-600 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Tithe</p>
                <p className="text-2xl font-extrabold text-amber-700">{stats.titheWeeksPaid}</p>
                <p className={`text-[10px] font-extrabold ${stats.tithePaidAny ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {stats.tithePaidAny ? 'Tither' : 'Non Tither'}
                </p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <Megaphone className="w-4 h-4 mx-auto text-sky-600 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Preaching</p>
                <p className="text-2xl font-extrabold text-sky-800">{stats.preachingTotalDays}</p>
                <p className="text-[10px] font-bold text-slate-600">
                  M:{stats.preachingMorning} A:{stats.preachingAfternoon} E:{stats.preachingEvening}
                </p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <HeartHandshake className="w-4 h-4 mx-auto text-rose-600 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Visits</p>
                <p className="text-2xl font-extrabold text-rose-700">{stats.visitsCount}</p>
                <p className="text-[10px] font-extrabold text-violet-700">
                  {stats.unityVisitsCount} Unity
                </p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <GraduationCap className="w-4 h-4 mx-auto text-pink-600 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Elohim Acad</p>
                <p className="text-2xl font-extrabold text-pink-700">{acadSummary.elohimPct}%</p>
                <p className="text-[10px] font-bold text-slate-600">
                  {acadSummary.elohimCompleted}/{ELOHIM_TOTAL_SUBJECTS} subj
                </p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <BookOpen className="w-4 h-4 mx-auto text-emerald-600 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Preach Acad</p>
                <p className="text-2xl font-extrabold text-emerald-700">{acadSummary.preachingPct}%</p>
                <p className="text-[10px] font-bold text-slate-600">
                  {acadSummary.preachingCompleted}/{PREACHING_ACADEMY_TOTAL_SUBJECTS} subj
                </p>
              </div>
              <div className="care-card rounded-2xl p-3.5 text-center">
                <GraduationCap className="w-4 h-4 mx-auto text-amber-600 mb-1" />
                <p className="text-[10px] font-extrabold text-slate-500 uppercase">Study</p>
                <p className="text-2xl font-extrabold text-amber-700">{studyStats.pct}%</p>
                <p className="text-[10px] font-bold text-slate-600">
                  {studyStats.doneCount}/{totalStudySubjects} subj
                </p>
              </div>
            </div>
          </div>

          {/* Weekly Record Breakdown */}
          <div className="care-card rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 bg-indigo-950 text-amber-50 text-xs font-extrabold flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-300" />
              Weekly Record — {formatMonthTitle(monthKey)}
            </div>
            <div className="overflow-x-auto care-scroll">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-purple-50 border-b border-purple-200 text-indigo-950">
                    <th className="px-3 py-2 text-left font-extrabold">Week</th>
                    <th className="px-3 py-2 text-center font-extrabold">Attendance (T / S1 / S2 / S3)</th>
                    <th className="px-3 py-2 text-center font-extrabold">Sabbath S.</th>
                    <th className="px-3 py-2 text-center font-extrabold">Tithe</th>
                    <th className="px-3 py-2 text-left font-extrabold">Visit &amp; Visitors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-100">
                  {weeks.map((w) => {
                    const tithePaid = Boolean(rec?.tithe?.[w.weekKey]);
                    const visitItems = getVisitWeekItems(rec?.visits?.[w.weekKey]);
                    const slots: { label: string; date: string | null; key: 'T' | 'S1' | 'S2' | 'S3'; shortDate: string }[] = [
                      { label: 'T', date: w.tuesdayDate, key: 'T', shortDate: w.tuesdayDisplay },
                      { label: 'S1', date: w.saturdayDate, key: 'S1', shortDate: w.saturdayDisplay },
                      { label: 'S2', date: w.saturdayDate, key: 'S2', shortDate: w.saturdayDisplay },
                      { label: 'S3', date: w.saturdayDate, key: 'S3', shortDate: w.saturdayDisplay },
                    ];
                    return (
                      <tr key={w.weekKey} className="bg-white">
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <p className="font-extrabold text-indigo-950">{w.label}</p>
                          <p className="text-[10px] font-bold text-slate-500">{w.rangeLabel}</p>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                            {slots.map((slot) => {
                              const raw = slot.date ? rec?.attendance?.[slot.date]?.[slot.key] : null;
                              const meta = getAttendanceCodeMeta(raw);
                              return (
                                <span
                                  key={slot.label}
                                  title={`${slot.label} · ${slot.shortDate}${meta ? ` · ${meta.code} ${meta.option.label}` : ''}`}
                                  className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ${
                                    meta
                                      ? meta.group.cellCls
                                      : 'bg-slate-50 border-slate-200 text-slate-400'
                                  }`}
                                >
                                  {slot.label}: {meta ? meta.code : '—'}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-lg font-extrabold text-xs ${
                              rec?.sabbathSchool?.[w.weekKey]
                                ? 'bg-purple-100 border border-purple-500 text-purple-800'
                                : 'bg-slate-50 border border-slate-200 text-slate-400'
                            }`}
                          >
                            {rec?.sabbathSchool?.[w.weekKey] ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-lg font-extrabold text-xs ${
                              tithePaid
                                ? 'bg-emerald-100 border border-emerald-500 text-emerald-700'
                                : 'bg-rose-50 border border-rose-300 text-rose-600'
                            }`}
                          >
                            {tithePaid ? '✓' : '✕'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {visitItems.length > 0 ? (
                            <div className="space-y-1.5">
                              {visitItems.map((visit, vIdx) => {
                                const visitors = [visit.visitor1, visit.visitor2, visit.visitor3]
                                  .filter((x): x is string => Boolean(x && x.trim()));
                                return (
                                  <div
                                    key={visit.id || vIdx}
                                    className={`space-y-0.5 ${
                                      vIdx > 0 ? 'pt-1.5 border-t border-purple-100' : ''
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-1">
                                      {visitItems.length > 1 && (
                                        <span className="px-1 py-0.5 rounded bg-indigo-100 text-indigo-900 text-[9px] font-black">
                                          #{vIdx + 1}
                                        </span>
                                      )}
                                      {visitors.map((v, idx) => (
                                        <span
                                          key={idx}
                                          className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-800 text-[10px] font-extrabold"
                                        >
                                          {v}
                                        </span>
                                      ))}
                                      {visit.unityVisit && (
                                        <span className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-400 text-violet-800 text-[10px] font-extrabold">
                                          Unity
                                        </span>
                                      )}
                                    </div>
                                    {visit.studySubjectLabel && (
                                      <p className="text-[10px] font-extrabold text-indigo-800">
                                        {visit.studySectionLabel ? `[${visit.studySectionLabel}] ` : ''}
                                        {visit.studySubjectLabel}
                                      </p>
                                    )}
                                    {visit.subject && (
                                      <RichNoteContent text={visit.subject} compact />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-slate-400 font-bold">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Code Breakdowns */}
          {(stats.attendanceTotal > 0 || stats.preachingTotalSessions > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {stats.attendanceTotal > 0 && (
                <div className="care-card rounded-2xl p-4 space-y-2">
                  <p className="text-xs font-extrabold text-indigo-950">Attendance Codes</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(stats.attendanceByCode).map(([codeStr, cnt]) => {
                      const meta = getAttendanceCodeMeta(Number(codeStr));
                      return (
                        <span
                          key={codeStr}
                          className="px-2 py-1 rounded-xl bg-violet-50 border border-violet-300 text-[11px] font-extrabold text-violet-900"
                        >
                          {codeStr} {meta ? `· ${meta.option.label}` : ''}: <strong>{cnt}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              {stats.preachingTotalSessions > 0 && (
                <div className="care-card rounded-2xl p-4 space-y-2">
                  <p className="text-xs font-extrabold text-indigo-950">Preaching Codes</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(stats.preachingByCode).map(([codeStr, cnt]) => {
                      const meta = getPreachingCodeMeta(Number(codeStr));
                      return (
                        <span
                          key={codeStr}
                          className="px-2 py-1 rounded-xl bg-sky-50 border border-sky-300 text-[11px] font-extrabold text-sky-900"
                        >
                          {codeStr} {meta ? `· ${meta.option.label}` : ''}: <strong>{cnt}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Academy Progress Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="care-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-pink-600" />
                  Elohim Academy
                </p>
                <span className="text-xs font-extrabold text-pink-700">{acadSummary.elohimPct}%</span>
              </div>
              <div className="space-y-1.5">
                {elohimSections.map((sec) => (
                  <div key={sec.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-700">{sec.label}</span>
                      <span className="text-slate-500">
                        {sec.checkedSlots}/{sec.totalSlots} ({sec.pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-purple-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-pink-500 to-violet-600 transition-all"
                        style={{ width: `${sec.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="care-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-emerald-600" />
                  Preaching Academy
                </p>
                <span className="text-xs font-extrabold text-emerald-700">{acadSummary.preachingPct}%</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {preachAcadSections.map((sec) => (
                  <div key={sec.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-slate-700 truncate">{sec.label}</span>
                      <span className="text-slate-500">{sec.pct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-emerald-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-500 transition-all"
                        style={{ width: `${sec.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Study Progress & Recent Sessions Card */}
          <div className="care-card rounded-2xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-amber-600" />
                Study Progress (All Subjects)
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-amber-800 tabular-nums">
                  {studyStats.doneCount}/{totalStudySubjects} ({studyStats.pct}%) · {studyStats.totalSessions} logs
                </span>
                {careUser && (
                  <button
                    type="button"
                    onClick={() => setStudyModalOpen(true)}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-500 text-indigo-950 text-[10px] font-black cursor-pointer shrink-0"
                  >
                    + Study
                  </button>
                )}
              </div>
            </div>
            <div className="h-2 rounded-full bg-amber-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-900 via-purple-700 to-amber-500 transition-all"
                style={{ width: `${studyStats.pct}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => (
                <span
                  key={c.id}
                  className="px-2 py-0.5 rounded-lg bg-purple-50 border border-purple-200 text-[10px] font-black text-indigo-950 tabular-nums"
                >
                  {c.label}: {studyStats.byCat[c.id] || 0}
                </span>
              ))}
            </div>
            {memberStudies.length > 0 ? (
              <div className="divide-y divide-purple-100 max-h-48 overflow-y-auto care-scroll rounded-xl border border-purple-100 bg-white">
                {memberStudies.slice(0, 12).map((st) => (
                  <div key={st.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 flex-1">
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[9px] font-black mr-1.5">
                        {st.date}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-900 text-[9px] font-black mr-1.5">
                        {getCategoryShortLabel(st.academy, st.academyLabel)} · {st.sectionLabel || st.subjectKey}
                      </span>
                      <span className="font-extrabold text-indigo-950">{st.subjectLabel}</span>
                    </div>
                    {st.preacherName && (
                      <span className="text-[10px] font-bold text-teal-800 shrink-0">
                        by {st.preacherName}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] font-semibold text-slate-400">
                No study sessions recorded yet.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t-2 border-amber-400/60 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-500">
            {isAdmin ? 'Admin Full View' : 'Protected View'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer"
          >
            Close Profile
          </button>
        </div>
      </div>
      {studyModalOpen && careUser && (
        <TargetStudyModal
          open={true}
          member={member}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          source="study"
          subtitle="Connects live to Input → Study"
          confirmLabel="Save Study"
          onSaved={async () => {}}
          onClose={() => setStudyModalOpen(false)}
        />
      )}
    </div>,
    document.body
  );
};
