import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { createPortal } from 'react-dom';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import { formatLifeNumber } from '../utils/lifeNumber';
import {
  createRecommendation,
  deleteRecommendation,
  reviewRecommendation,
  updateRecommendation,
} from '../services/careService';
import type { Member, PositionRecommendation, RecommendationStatus } from '../types/care';
import { MEMBER_POSITION_OPTIONS, MEMBER_TITLE_OPTIONS } from '../utils/memberMeta';
import { getMemberHierarchyFields } from '../utils/scope';
import { stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { MemberSearchPicker } from './MemberSearchPicker';
import { CuteSelect } from './CuteSelect';
import { CompactSearch } from './CompactSearch';
import { StickyTableScroll } from './StickyTableScroll';
import {
  Award,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  LayoutGrid,
  Pencil,
  Plus,
  Sprout,
  Table2,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';

interface CultivateViewProps {
  scope: ScopeSelection;
}

const QUALIFICATION_OPTIONS = [
  '4W Attendance',
  'Tithe Faithful',
  'Active Preaching',
  'Elohim Academy',
  'Preaching Academy',
  'Care & Visit',
  'Unity & Humility',
  'Oversees Members Well',
] as const;

function formatDateTime(ts?: number): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function statusMeta(status: RecommendationStatus): {
  label: string;
  cls: string;
  icon: React.ReactNode;
} {
  if (status === 'approved') {
    return {
      label: 'Approved',
      cls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
      icon: <CheckCircle2 className="w-3 h-3" />,
    };
  }
  if (status === 'rejected') {
    return {
      label: 'Rejected',
      cls: 'bg-rose-100 border-rose-500 text-rose-800',
      icon: <XCircle className="w-3 h-3" />,
    };
  }
  return {
    label: 'Pending',
    cls: 'bg-amber-100 border-amber-500 text-amber-900',
    icon: <Clock className="w-3 h-3" />,
  };
}

export const CultivateView: React.FC<CultivateViewProps> = ({ scope }) => {
  const { careUser, scopedHierarchy, fullHierarchy } = useCare();
  const isAdmin = careUser?.role === 'admin';

  const [recs, setRecs] = useState<PositionRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RecommendationStatus>('all');
  const [positionFilter, setPositionFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Form modal state (Create / Edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<PositionRecommendation | null>(null);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [appliedPosition, setAppliedPosition] = useState<string>(MEMBER_POSITION_OPTIONS[6]); // Unit Leader default
  const [appliedTitle, setAppliedTitle] = useState<string>('');
  const [targetAreaName, setTargetAreaName] = useState('');
  const [targetGroup, setTargetGroup] = useState('');
  const [targetUnit, setTargetUnit] = useState('');
  const [qualifications, setQualifications] = useState<string[]>([]);
  const [strengths, setStrengths] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Review / Detail modal state
  const [viewingRec, setViewingRec] = useState<PositionRecommendation | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') return;
    const q = query(collection(db, 'recommendations'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Omit<PositionRecommendation, 'id'>),
          id: d.id,
        }));
        setRecs(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return () => unsub();
  }, [careUser]);

  const scopedMemberIds = useMemo(() => {
    const members = filterMembersByScope(scopedHierarchy.members, scope);
    return new Set(members.map((m) => m.id));
  }, [scopedHierarchy.members, scope]);

  const memberById = useMemo(() => {
    const map = new Map<string, Member>();
    fullHierarchy.members.forEach((m) => map.set(m.id, m));
    return map;
  }, [fullHierarchy.members]);

  const filteredRecs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recs.filter((r) => {
      if (scope.projectId || scope.areaId || scope.ageId || scope.groupId || scope.unitId) {
        if (!scopedMemberIds.has(r.memberId)) return false;
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (positionFilter !== 'all' && r.appliedPosition !== positionFilter) return false;
      if (q) {
        const visibleLife = formatLifeNumber(r.lifeNumber, careUser, r.memberId);
        const hay = `${r.memberName} ${visibleLife} ${r.appliedPosition} ${r.appliedTitle || ''} ${r.recommendedByName} ${r.targetAreaName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recs, scope, scopedMemberIds, statusFilter, positionFilter, search]);

  const stats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    recs.forEach((r) => {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'approved') approved += 1;
      else if (r.status === 'rejected') rejected += 1;
    });
    return { total: recs.length, pending, approved, rejected };
  }, [recs]);

  const openCreateForm = () => {
    setEditingRec(null);
    setSelectedMember(null);
    setAppliedPosition('Unit Leader');
    setAppliedTitle('');
    setTargetAreaName('');
    setTargetGroup('');
    setTargetUnit('');
    setQualifications([]);
    setStrengths('');
    setReason('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (rec: PositionRecommendation) => {
    setEditingRec(rec);
    setSelectedMember(memberById.get(rec.memberId) || null);
    setAppliedPosition(rec.appliedPosition);
    setAppliedTitle(rec.appliedTitle || '');
    setTargetAreaName(rec.targetAreaName || '');
    setTargetGroup(rec.targetGroup || '');
    setTargetUnit(rec.targetUnit || '');
    setQualifications(rec.qualifications || []);
    setStrengths(rec.strengths || '');
    setReason(rec.reason || '');
    setFormError('');
    setFormOpen(true);
  };

  const toggleQual = (q: string) => {
    setQualifications((prev) =>
      prev.includes(q) ? prev.filter((x) => x !== q) : [...prev, q]
    );
  };

  const handleMemberPick = (m: Member | null) => {
    setSelectedMember(m);
    if (m) {
      const f = getMemberHierarchyFields(m, fullHierarchy);
      if (!targetAreaName && f.area && f.area !== '—') setTargetAreaName(f.area);
      if (!targetGroup && f.group && f.group !== '—') setTargetGroup(stripPrefixNum(f.group));
      if (!targetUnit && f.unit && f.unit !== '—') setTargetUnit(stripPrefixNum(f.unit));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser) return;
    if (!editingRec && !selectedMember) {
      setFormError('Please select a member from the list.');
      return;
    }
    if (!appliedPosition.trim()) {
      setFormError('Please choose the Position to apply for.');
      return;
    }
    if (!reason.trim()) {
      setFormError('Please enter the recommendation reason.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editingRec) {
        await updateRecommendation(editingRec.id, {
          appliedPosition,
          appliedTitle,
          targetAreaName,
          targetGroup,
          targetUnit,
          qualifications,
          strengths,
          reason,
        });
      } else if (selectedMember) {
        await createRecommendation(
          {
            member: selectedMember,
            appliedPosition,
            appliedTitle,
            targetAreaName,
            targetGroup,
            targetUnit,
            qualifications,
            strengths,
            reason,
          },
          careUser
        );
      }
      setFormOpen(false);
      flashToast(
        editingRec
          ? `Updated recommendation for ${editingRec.memberName}!`
          : `Sent ${selectedMember?.name || ''} → ${appliedPosition} to Admin! Position updates automatically in Members Table once approved.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save recommendation.');
    } finally {
      setSaving(false);
    }
  };

  const openReviewModal = (rec: PositionRecommendation) => {
    setViewingRec(rec);
    setAdminNote(rec.adminNote || '');
  };

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!viewingRec || !careUser || !isAdmin) return;
    setReviewing(true);
    try {
      await reviewRecommendation(
        viewingRec,
        decision,
        adminNote,
        careUser,
        decision === 'approved' // Always auto-apply Position & Title on approval!
      );
      flashToast(
        decision === 'approved'
          ? `Approved! ${viewingRec.memberName}'s Position updated to "${viewingRec.appliedPosition}" in Members Table.`
          : `Rejected recommendation for ${viewingRec.memberName}.`
      );
      setViewingRec(null);
    } finally {
      setReviewing(false);
    }
  };

  const handleDelete = async (rec: PositionRecommendation) => {
    if (!confirm(`Delete recommendation for "${rec.memberName}" (${rec.appliedPosition})?`)) return;
    await deleteRecommendation(rec.id);
    if (viewingRec?.id === rec.id) setViewingRec(null);
  };

  const canModifyRec = (rec: PositionRecommendation) =>
    isAdmin || (rec.recommendedByUid === careUser?.uid && rec.status === 'pending');

  const selectedHierarchy = selectedMember
    ? getMemberHierarchyFields(selectedMember, fullHierarchy)
    : null;

  return (
    <div className="space-y-3">
      {toastMsg && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-100 border-2 border-emerald-500 text-emerald-950 text-xs font-extrabold flex items-center justify-between gap-2 shadow-sm">
          <span>✓ {toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="text-emerald-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* Header Banner */}
      <div className="care-card rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-gradient-to-r from-emerald-950 via-teal-900 to-indigo-950 border-2 border-amber-400/70">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border-2 border-amber-300/70 flex items-center justify-center shrink-0">
            <Sprout className="w-6 h-6 text-amber-200" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black tracking-wide" style={{ color: '#FFFFFF' }}>
              Personal Recommendation
            </h2>
            <p className="text-[11px] font-bold text-amber-200/90">
              Cultivate · Position Application &amp; Leadership Recommendation Format
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="care-btn-primary px-4 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Recommendation
        </button>
      </div>

      {/* Compact KPI Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'all' as const, label: 'Total', count: stats.total, active: 'bg-indigo-950 text-amber-200 border-amber-400', idle: 'bg-white text-indigo-950 border-purple-200' },
          { id: 'pending' as const, label: 'Pending', count: stats.pending, active: 'bg-amber-500 text-white border-amber-600', idle: 'bg-amber-50 text-amber-900 border-amber-400' },
          { id: 'approved' as const, label: 'Approved', count: stats.approved, active: 'bg-emerald-600 text-white border-emerald-700', idle: 'bg-emerald-50 text-emerald-900 border-emerald-400' },
          { id: 'rejected' as const, label: 'Rejected', count: stats.rejected, active: 'bg-rose-600 text-white border-rose-700', idle: 'bg-rose-50 text-rose-800 border-rose-400' },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setStatusFilter(chip.id)}
            className={`px-3 py-1 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              statusFilter === chip.id ? `${chip.active} shadow-xs` : `${chip.idle} hover:brightness-95`
            }`}
          >
            <span>{chip.label}</span>
            <span className="tabular-nums font-black">{chip.count}</span>
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <CompactSearch
          value={search}
          onChange={setSearch}
          placeholder="Search member, position, leader..."
        />

        <CuteSelect
          value={positionFilter}
          onChange={setPositionFilter}
          tone="emerald"
          size="xs"
          options={[
            { value: 'all', label: 'All Positions' },
            ...MEMBER_POSITION_OPTIONS.map((p) => ({ value: p, label: p })),
          ]}
        />

        <div className="ml-auto inline-flex items-center rounded-xl border border-purple-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'table'
                ? 'bg-indigo-950 text-amber-200'
                : 'text-slate-600 hover:bg-purple-50'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'cards'
                ? 'bg-indigo-950 text-amber-200'
                : 'text-slate-600 hover:bg-purple-50'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Cards
          </button>
        </div>
      </div>

      {/* Empty State */}
      {!loading && filteredRecs.length === 0 && (
        <div className="care-card rounded-3xl p-10 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 border-2 border-emerald-400 flex items-center justify-center">
            <FileText className="w-7 h-7 text-emerald-800" />
          </div>
          <p className="text-sm font-extrabold text-indigo-950">
            No position recommendations yet
          </p>
          <p className="text-xs font-semibold text-slate-600">
            Click <strong>New Recommendation</strong> to submit a personal recommendation for a position.
          </p>
          <button
            type="button"
            onClick={openCreateForm}
            className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Recommendation
          </button>
        </div>
      )}

      {/* TABLE VIEW */}
      {!loading && filteredRecs.length > 0 && viewMode === 'table' && (
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
          <StickyTableScroll>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gradient-to-r from-indigo-950 via-teal-900 to-emerald-950 text-amber-50">
                  <th className="sticky left-0 z-30 bg-indigo-950 px-3 py-2.5 text-left font-extrabold sticky-col-shadow min-w-[160px]">
                    Member
                  </th>
                  <th className="px-3 py-2.5 text-left font-extrabold whitespace-nowrap">Current Position</th>
                  <th className="px-3 py-2.5 text-left font-extrabold whitespace-nowrap">Applied Position</th>
                  <th className="px-3 py-2.5 text-left font-extrabold whitespace-nowrap">Target</th>
                  <th className="px-3 py-2.5 text-left font-extrabold whitespace-nowrap">Recommended By</th>
                  <th className="px-3 py-2.5 text-center font-extrabold whitespace-nowrap">Date</th>
                  <th className="px-3 py-2.5 text-center font-extrabold whitespace-nowrap">Status</th>
                  <th className="px-3 py-2.5 text-center font-extrabold whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecs.map((rec, idx) => {
                  const st = statusMeta(rec.status);
                  const memberObj = memberById.get(rec.memberId);
                  const targetParts = [rec.targetAreaName, rec.targetGroup ? `G${rec.targetGroup}` : '', rec.targetUnit ? `U${rec.targetUnit}` : ''].filter(Boolean);
                  return (
                    <tr key={rec.id} className="border-b border-purple-50 hover:bg-emerald-50/40">
                      <td className="sticky left-0 z-20 bg-white px-3 py-2.5 border-r border-purple-100 sticky-col-shadow">
                        <div className="flex items-center gap-2">
                          <span className="min-w-[22px] h-5 px-1 rounded-md bg-purple-50 border border-purple-200 text-indigo-900 text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => memberObj && emitOpenMemberProfile(memberObj)}
                              className="font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-[140px] block cursor-pointer"
                            >
                              {rec.memberName}
                            </button>
                            {rec.lifeNumber && (
                              <span className="text-[10px] font-bold text-teal-700">
                                {formatLifeNumber(rec.lifeNumber, careUser, rec.memberId)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 font-bold whitespace-nowrap">
                        {rec.currentPosition || '—'}
                        {rec.currentTitle ? ` · ${rec.currentTitle}` : ''}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-100 border border-violet-400 text-violet-900 font-extrabold text-[11px]">
                          <Award className="w-3 h-3" />
                          {rec.appliedPosition}
                        </span>
                        {rec.appliedTitle && (
                          <span className="ml-1 inline-flex px-1.5 py-0.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-900 font-extrabold text-[10px]">
                            {rec.appliedTitle}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 font-bold whitespace-nowrap">
                        {targetParts.length > 0 ? targetParts.join(' · ') : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 font-bold whitespace-nowrap">
                        {rec.recommendedByName || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-center text-slate-600 font-semibold whitespace-nowrap tabular-nums">
                        {formatDateTime(rec.createdAt)}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 text-[10px] font-extrabold ${st.cls}`}>
                          {st.icon}
                          {st.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openReviewModal(rec)}
                            title={isAdmin ? 'View / Review' : 'View Details'}
                            className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canModifyRec(rec) && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(rec)}
                                title="Edit"
                                className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-400 text-amber-800 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(rec)}
                                title="Delete"
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-400 text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </StickyTableScroll>
        </div>
      )}

      {/* CARDS VIEW */}
      {!loading && filteredRecs.length > 0 && viewMode === 'cards' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredRecs.map((rec) => {
            const st = statusMeta(rec.status);
            const memberObj = memberById.get(rec.memberId);
            return (
              <div key={rec.id} className="care-card rounded-3xl p-4 space-y-2.5 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => memberObj && emitOpenMemberProfile(memberObj)}
                      className="text-sm font-black text-indigo-950 hover:text-violet-700 hover:underline text-left truncate block cursor-pointer"
                    >
                      {rec.memberName}
                    </button>
                    <p className="text-[11px] font-bold text-slate-500">
                      {rec.currentPosition || 'No position'} →{' '}
                      <span className="text-violet-800 font-extrabold">{rec.appliedPosition}</span>
                      {rec.appliedTitle ? ` (${rec.appliedTitle})` : ''}
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 text-[10px] font-extrabold shrink-0 ${st.cls}`}>
                    {st.icon}
                    {st.label}
                  </span>
                </div>

                {rec.qualifications && rec.qualifications.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {rec.qualifications.map((q) => (
                      <span
                        key={q}
                        className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-900 text-[10px] font-extrabold"
                      >
                        ✓ {q}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs font-medium text-slate-700 line-clamp-2 flex-1">
                  {rec.reason}
                </p>

                <div className="flex items-center justify-between pt-2 border-t border-purple-100 text-[10px] font-bold text-slate-500">
                  <span>By {rec.recommendedByName} · {formatDateTime(rec.createdAt)}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openReviewModal(rec)}
                      className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-300 text-indigo-900 font-extrabold cursor-pointer hover:bg-indigo-100"
                    >
                      {isAdmin && rec.status === 'pending' ? 'Review' : 'Open'}
                    </button>
                    {canModifyRec(rec) && (
                      <button
                        type="button"
                        onClick={() => handleDelete(rec)}
                        className="p-1 rounded-lg bg-rose-50 border border-rose-300 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT RECOMMENDATION FORM MODAL */}
      {formOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <form
              onSubmit={handleSubmit}
              className="w-full max-w-2xl my-auto rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Modal Header */}
              <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-950 via-teal-900 to-emerald-950 border-b-2 border-amber-400/70 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5">
                  <Award className="w-5 h-5 text-amber-300" />
                  <div>
                    <h3 className="text-base font-black leading-tight" style={{ color: '#FFFFFF' }}>
                      {editingRec ? 'Edit Recommendation' : 'Personal Recommendation Form'}
                    </h3>
                    <p className="text-[10px] font-bold text-amber-200">
                      Cultivate · Apply for Leadership Position
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
                {formError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-100 border border-rose-400 text-rose-800 text-xs font-extrabold">
                    {formError}
                  </div>
                )}

                {/* Step 1: Member Selection */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                    1. Select Member *
                  </label>
                  {editingRec ? (
                    <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-extrabold text-indigo-950">
                      {editingRec.memberName}
                      {editingRec.lifeNumber ? ` (${formatLifeNumber(editingRec.lifeNumber, careUser, editingRec.memberId)})` : ''}
                    </div>
                  ) : (
                    <MemberSearchPicker
                      value={selectedMember?.name || ''}
                      onSelect={handleMemberPick}
                      members={fullHierarchy.members}
                      hierarchy={fullHierarchy}
                      placeholder="Type Name / Life Number / Phone..."
                      tone="emerald"
                      compact={false}
                    />
                  )}

                  {selectedMember && selectedHierarchy && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-extrabold">
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 border border-emerald-400 text-emerald-900">
                        {selectedHierarchy.area}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-pink-100 border border-pink-400 text-pink-900">
                        {selectedHierarchy.age}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-violet-100 border border-violet-400 text-violet-900">
                        G{stripPrefixNum(selectedHierarchy.group)}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-sky-100 border border-sky-400 text-sky-900">
                        U{stripPrefixNum(selectedHierarchy.unit)}
                      </span>
                      {selectedMember.position && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-900">
                          Now: {selectedMember.position}
                        </span>
                      )}
                      {selectedMember.title && (
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-100 border border-indigo-400 text-indigo-900">
                          {selectedMember.title}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Step 2: Applied Position & Title */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                      2. Position to Apply *
                    </label>
                    <CuteSelect
                      value={appliedPosition}
                      onChange={setAppliedPosition}
                      tone="violet"
                      options={MEMBER_POSITION_OPTIONS.map((p) => ({ value: p, label: p }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                      Title (Optional)
                    </label>
                    <CuteSelect
                      value={appliedTitle}
                      onChange={setAppliedTitle}
                      tone="amber"
                      options={[
                        { value: '', label: '— No Change / None —' },
                        ...MEMBER_TITLE_OPTIONS.map((t) => ({ value: t, label: t })),
                      ]}
                    />
                  </div>
                </div>

                {/* Step 3: Target Assignment */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-slate-600">
                      Target Zion
                    </label>
                    <input
                      type="text"
                      value={targetAreaName}
                      onChange={(e) => setTargetAreaName(e.target.value)}
                      placeholder="e.g. Nellore"
                      className="w-full px-2.5 py-2 rounded-xl border text-xs font-bold outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-slate-600">
                      Target Group
                    </label>
                    <input
                      type="text"
                      value={targetGroup}
                      onChange={(e) => setTargetGroup(e.target.value)}
                      placeholder="e.g. 1"
                      className="w-full px-2.5 py-2 rounded-xl border text-xs font-bold outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-slate-600">
                      Target Unit
                    </label>
                    <input
                      type="text"
                      value={targetUnit}
                      onChange={(e) => setTargetUnit(e.target.value)}
                      placeholder="e.g. 2"
                      className="w-full px-2.5 py-2 rounded-xl border text-xs font-bold outline-none"
                    />
                  </div>
                </div>

                {/* Step 4: Qualifications Checklist */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                    3. Faith &amp; Qualifications Checklist
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUALIFICATION_OPTIONS.map((q) => {
                      const active = qualifications.includes(q);
                      return (
                        <button
                          key={q}
                          type="button"
                          onClick={() => toggleQual(q)}
                          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer transition-all ${
                            active
                              ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                              : 'bg-slate-50 border-purple-200 text-slate-700 hover:border-emerald-400'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {q}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 5: Strengths */}
                <div className="space-y-1">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                    4. Strengths &amp; Contributions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={strengths}
                    onChange={(e) => setStrengths(e.target.value)}
                    placeholder="Preaching zeal, caring heart, humility, academy progress..."
                    className="w-full px-3 py-2 rounded-xl border-2 border-purple-200 focus:border-violet-500 text-xs font-semibold outline-none resize-y"
                  />
                </div>

                {/* Step 6: Recommendation Reason */}
                <div className="space-y-1">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                    5. Recommendation Reason / Details *
                  </label>
                  <textarea
                    rows={4}
                    maxLength={5000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Write clearly why this member is recommended for this position..."
                    className="w-full px-3 py-2 rounded-xl border-2 border-purple-200 focus:border-violet-500 text-xs font-semibold outline-none resize-y"
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-purple-50 border-t border-purple-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-slate-700 cursor-pointer hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Submitting...' : editingRec ? 'Save Changes' : 'Submit Recommendation'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* VIEW / ADMIN REVIEW MODAL */}
      {viewingRec &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <div className="w-full max-w-xl my-auto rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
              <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/70 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5">
                  <UserCheck className="w-5 h-5 text-amber-300" />
                  <div>
                    <h3 className="text-base font-black leading-tight" style={{ color: '#FFFFFF' }}>
                      {viewingRec.memberName}
                    </h3>
                    <p className="text-[10px] font-bold text-amber-200">
                      Personal Recommendation · {formatDateTime(viewingRec.createdAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingRec(null)}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 font-extrabold ${statusMeta(viewingRec.status).cls}`}>
                    {statusMeta(viewingRec.status).icon}
                    {statusMeta(viewingRec.status).label}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">
                    Recommended by <strong className="text-indigo-950">{viewingRec.recommendedByName}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-purple-50 border border-purple-200">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-500">Current Position</p>
                    <p className="font-extrabold text-slate-800">
                      {viewingRec.currentPosition || '—'}
                      {viewingRec.currentTitle ? ` · ${viewingRec.currentTitle}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-violet-700">Applied Position</p>
                    <p className="font-black text-violet-900">
                      {viewingRec.appliedPosition}
                      {viewingRec.appliedTitle ? ` · ${viewingRec.appliedTitle}` : ''}
                    </p>
                  </div>
                  {(viewingRec.targetAreaName || viewingRec.targetGroup || viewingRec.targetUnit) && (
                    <div className="col-span-2 pt-1.5 border-t border-purple-200/70">
                      <p className="text-[10px] font-bold uppercase text-slate-500">Target Assignment</p>
                      <p className="font-extrabold text-indigo-950">
                        {[
                          viewingRec.targetAreaName,
                          viewingRec.targetGroup ? `Group ${viewingRec.targetGroup}` : '',
                          viewingRec.targetUnit ? `Unit ${viewingRec.targetUnit}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  )}
                </div>

                {viewingRec.qualifications && viewingRec.qualifications.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-extrabold uppercase text-slate-500">Qualifications</p>
                    <div className="flex flex-wrap gap-1">
                      {viewingRec.qualifications.map((q) => (
                        <span
                          key={q}
                          className="px-2 py-0.5 rounded-lg bg-emerald-100 border border-emerald-400 text-emerald-900 text-[10px] font-extrabold"
                        >
                          ✓ {q}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {viewingRec.strengths && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-extrabold uppercase text-slate-500">Strengths</p>
                    <p className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 whitespace-pre-wrap font-semibold text-slate-800">
                      {viewingRec.strengths}
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <p className="text-[10px] font-extrabold uppercase text-slate-500">Recommendation Reason</p>
                  <p className="p-3 rounded-xl bg-slate-50 border border-purple-200 whitespace-pre-wrap font-semibold text-slate-800">
                    {viewingRec.reason}
                  </p>
                </div>

                {viewingRec.reviewedAt && (
                  <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-900">
                    Reviewed by <strong>{viewingRec.reviewedByName}</strong> on{' '}
                    {formatDateTime(viewingRec.reviewedAt)}
                    {viewingRec.adminNote && (
                      <p className="mt-1 text-slate-700 font-semibold whitespace-pre-wrap">
                        Remark: {viewingRec.adminNote}
                      </p>
                    )}
                  </div>
                )}

                {isAdmin && (
                  <div className="pt-2 border-t-2 border-amber-200 space-y-2.5">
                    <label className="text-[10px] font-extrabold uppercase text-indigo-950 block">
                      Admin Review Note
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder="Optional remark for approval or rejection..."
                      className="w-full px-3 py-2 rounded-xl border-2 border-purple-200 text-xs font-semibold outline-none"
                    />
                    <p className="text-[10px] font-extrabold uppercase text-emerald-800">
                      ✓ Approving automatically updates Position{viewingRec.appliedTitle ? ' & Title' : ''} in Members Table!
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={reviewing}
                        onClick={() => handleDecision('approved')}
                        className="flex-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve &amp; Update Position
                      </button>
                      <button
                        type="button"
                        disabled={reviewing}
                        onClick={() => handleDecision('rejected')}
                        className="flex-1 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
