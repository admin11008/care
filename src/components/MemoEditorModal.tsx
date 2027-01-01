import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Loader2, Save, X } from 'lucide-react';

interface MemoEditorModalProps {
  open: boolean;
  memberName: string;
  lifeNumber?: string;
  initialMemo: string;
  canEdit: boolean;
  onSave: (memo: string) => Promise<void>;
  onClose: () => void;
}

export const MemoEditorModal: React.FC<MemoEditorModalProps> = ({
  open,
  memberName,
  lifeNumber,
  initialMemo,
  canEdit,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState(initialMemo);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(initialMemo);
    setError(null);
    setSaving(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, initialMemo]);

  if (!open) return null;

  const words = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save memo.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10150] bg-indigo-950/80 flex items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full h-[100dvh] sm:h-[92dvh] sm:max-w-4xl sm:rounded-3xl bg-[#faf6ee] border-0 sm:border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
        {/* Royal Fullscreen Header */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 px-4 sm:px-6 py-3.5 border-b-2 border-amber-400 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              style={{ color: '#FFFFFF' }}
              className="text-base sm:text-lg font-extrabold truncate flex items-center gap-2"
            >
              <FileText className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">{memberName} — Memo</span>
            </h3>
            <p className="text-[11px] font-bold text-amber-200 mt-0.5">
              {lifeNumber ? `${lifeNumber} · ` : ''}
              {draft.trim() ? `${words} words · ${draft.length} chars` : 'Unlimited writing'}
              {!canEdit ? ' · Read Only' : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Fullscreen Unlimited Memo Area */}
        <div className="flex-1 p-3 sm:p-5 flex flex-col min-h-0 gap-2">
          <textarea
            autoFocus={canEdit}
            readOnly={!canEdit}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write member memo / care notes here (no limit)..."
            className="w-full flex-1 p-4 rounded-2xl bg-white border-2 border-amber-300/80 focus:border-violet-500 text-sm sm:text-base font-semibold text-slate-800 leading-relaxed outline-none resize-none shadow-inner"
          />
          {error && (
            <div className="rounded-xl bg-rose-50 border-2 border-rose-400 px-3 py-2 text-xs font-bold text-rose-800">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t-2 border-amber-400/60 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {canEdit ? 'Cancel' : 'Close'}
          </button>
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 text-amber-300" />
                  Save Memo
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
