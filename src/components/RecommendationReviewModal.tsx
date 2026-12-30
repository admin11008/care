import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Clock, UserCheck, X, XCircle } from 'lucide-react';
import type { CareUser, PositionRecommendation } from '../types/care';
import { reviewRecommendation } from '../services/careService';

interface RecommendationReviewModalProps {
  rec: PositionRecommendation | null;
  careUser: CareUser | null;
  isAdmin: boolean;
  onClose: () => void;
  onReviewed?: (decision: 'approved' | 'rejected', rec: PositionRecommendation) => void;
}

function formatShortDate(ts?: number): string {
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

export const RecommendationReviewModal: React.FC<RecommendationReviewModalProps> = ({
  rec,
  careUser,
  isAdmin,
  onClose,
  onReviewed,
}) => {
  const [adminNote, setAdminNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAdminNote(rec?.adminNote || '');
  }, [rec?.id, rec?.adminNote]);

  if (!rec) return null;

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!careUser || !isAdmin) return;
    setBusy(true);
    try {
      await reviewRecommendation(
        rec,
        decision,
        adminNote,
        careUser,
        decision === 'approved' // Always auto-apply Position & Title on approval!
      );
      onReviewed?.(decision, rec);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[130] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-xl my-auto rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/70 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-amber-300" />
            <div>
              <h3 className="text-base font-black leading-tight" style={{ color: '#FFFFFF' }}>
                {rec.memberName}
              </h3>
              <p className="text-[10px] font-bold text-amber-200">
                Position Recommendation · {formatShortDate(rec.createdAt)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 font-extrabold ${
                rec.status === 'approved'
                  ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                  : rec.status === 'rejected'
                  ? 'bg-rose-100 border-rose-500 text-rose-800'
                  : 'bg-amber-100 border-amber-500 text-amber-900'
              }`}
            >
              {rec.status === 'approved' ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : rec.status === 'rejected' ? (
                <XCircle className="w-3 h-3" />
              ) : (
                <Clock className="w-3 h-3" />
              )}
              {rec.status === 'approved'
                ? 'Approved'
                : rec.status === 'rejected'
                ? 'Rejected'
                : 'Pending Admin Approval'}
            </span>
            <span className="text-[11px] font-bold text-slate-600">
              By <strong className="text-indigo-950">{rec.recommendedByName}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-purple-50 border border-purple-200">
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-500">Current Position</p>
              <p className="font-extrabold text-slate-800">
                {rec.currentPosition || '—'}
                {rec.currentTitle ? ` · ${rec.currentTitle}` : ''}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-violet-700">Applied Position</p>
              <p className="font-black text-violet-900">
                {rec.appliedPosition}
                {rec.appliedTitle ? ` · ${rec.appliedTitle}` : ''}
              </p>
            </div>
            {(rec.targetAreaName || rec.targetGroup || rec.targetUnit) && (
              <div className="col-span-2 pt-1.5 border-t border-purple-200/70">
                <p className="text-[10px] font-bold uppercase text-slate-500">Target Assignment</p>
                <p className="font-extrabold text-indigo-950">
                  {[
                    rec.targetAreaName,
                    rec.targetGroup ? `Group ${rec.targetGroup}` : '',
                    rec.targetUnit ? `Unit ${rec.targetUnit}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            )}
          </div>

          {rec.qualifications && rec.qualifications.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-extrabold uppercase text-slate-500">Qualifications</p>
              <div className="flex flex-wrap gap-1">
                {rec.qualifications.map((q) => (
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

          {rec.strengths && (
            <div className="space-y-1">
              <p className="text-[10px] font-extrabold uppercase text-slate-500">Strengths</p>
              <p className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 whitespace-pre-wrap font-semibold text-slate-800">
                {rec.strengths}
              </p>
            </div>
          )}

          <div className="space-y-1">
            <p className="text-[10px] font-extrabold uppercase text-slate-500">Recommendation Reason</p>
            <p className="p-3 rounded-xl bg-slate-50 border border-purple-200 whitespace-pre-wrap font-semibold text-slate-800">
              {rec.reason}
            </p>
          </div>

          {rec.reviewedAt && (
            <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-900">
              Reviewed by <strong>{rec.reviewedByName}</strong> on {formatShortDate(rec.reviewedAt)}
              {rec.adminNote && (
                <p className="mt-1 text-slate-700 font-semibold whitespace-pre-wrap">
                  Remark: {rec.adminNote}
                </p>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="pt-2 border-t-2 border-amber-200 space-y-2.5">
              <p className="text-[10px] font-extrabold uppercase text-emerald-800">
                ✓ Approving automatically updates Position{rec.appliedTitle ? ' & Title' : ''} in Members Table!
              </p>
              <textarea
                rows={2}
                maxLength={1000}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Optional admin remark..."
                className="w-full px-3 py-2 rounded-xl border-2 border-purple-200 text-xs font-semibold outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision('approved')}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve &amp; Update Position
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision('rejected')}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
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
  );
};
