import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCare } from '../context/CareContext';
import { formatLifeNumber } from '../utils/lifeNumber';
import type { Member, MemberPhoto } from '../types/care';
import {
  deleteFromCareDrive,
  fetchDriveConfig,
  getMemberPhotoDisplayUrl,
  uploadMemberPhotoToDrive,
} from '../services/googleDriveService';
import {
  Camera,
  Crop,
  Download,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PhotoEditorModal } from './PhotoEditorModal';
import { toSafeErrorMessage, validateImageFile } from '../utils/security';

interface MemberPhotoModalProps {
  open: boolean;
  member: Member;
  canEdit: boolean;
  isAdmin: boolean;
  actorUid?: string;
  onSavePhoto: (photo: MemberPhoto | null) => Promise<void>;
  onClose: () => void;
}

export const MemberPhotoModal: React.FC<MemberPhotoModalProps> = ({
  open,
  member,
  canEdit,
  isAdmin,
  actorUid,
  onSavePhoto,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [driveReady, setDriveReady] = useState<boolean | null>(null);
  const { careUser } = useCare();
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editorSourceUrl, setEditorSourceUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setPreviewUrl(null);
    setError(null);
    setUploading(false);
    setRemoving(false);
    setEditorSourceUrl(null);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    fetchDriveConfig().then((cfg) => {
      setDriveReady(Boolean(cfg && cfg.webAppUrl?.trim()));
    });

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, member.id]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const existingUrl = getMemberPhotoDisplayUrl(member.photo, 1200);
  const shownImage = previewUrl || existingUrl;

  const handleFilePicked = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    const check = await validateImageFile(file);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    const objUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objUrl);
    // Open Crop & Background Editor automatically right after taking/choosing a photo!
    setEditorSourceUrl(objUrl);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setError(null);
    setUploading(true);
    try {
      const savedPhoto = await uploadMemberPhotoToDrive(
        member.name,
        selectedFile,
        member.photo?.fileId,
        actorUid
      );
      await onSavePhoto(savedPhoto);
      onClose();
    } catch (err) {
      setError(toSafeErrorMessage(err, 'Upload failed. Please try again.'));
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    if (!member.photo) return;
    setError(null);
    setRemoving(true);
    try {
      const oldFileId = member.photo.fileId;
      await onSavePhoto(null);
      if (oldFileId) {
        await deleteFromCareDrive(oldFileId);
      }
      onClose();
    } catch (err) {
      setError(toSafeErrorMessage(err, 'Could not remove photo. Please try again.'));
    } finally {
      setRemoving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10160] flex items-center justify-center p-3 sm:p-5 bg-indigo-950/75"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading && !removing) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 px-4 py-3.5 flex items-center justify-between gap-2 shrink-0 border-b-2 border-amber-400">
          <div className="min-w-0">
            <h3
              style={{ color: '#FFFFFF' }}
              className="text-base font-extrabold truncate flex items-center gap-2 tracking-wide"
            >
              <Camera className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">{member.name}</span>
            </h3>
            {member.lifeNumber ? (
              <span className="mt-1 inline-block px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/70 text-amber-100 text-[10px] font-extrabold">
                {formatLifeNumber(member.lifeNumber, careUser, member.id)}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            disabled={uploading || removing}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto care-scroll space-y-3.5">
          {driveReady === false && canEdit && (
            <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 px-3 py-2.5 text-[11px] font-bold text-amber-900">
              Storage setup incomplete.{' '}
              {isAdmin
                ? 'Open Admin → Drive Storage to connect.'
                : 'Please ask Admin to complete setup.'}
            </div>
          )}

          {/* Photo Preview */}
          <div
            className="relative rounded-2xl border-2 border-dashed border-purple-300 bg-slate-50 flex items-center justify-center overflow-hidden min-h-[220px] max-h-[320px] select-none"
            onContextMenu={(e) => {
              if (!isAdmin) e.preventDefault();
            }}
          >
            {shownImage ? (
              <>
                <img
                  src={shownImage}
                  alt={member.name}
                  draggable={isAdmin}
                  referrerPolicy="no-referrer"
                  className={`w-full max-h-[316px] object-contain ${
                    isAdmin ? '' : 'pointer-events-none select-none'
                  }`}
                />
                {!isAdmin && (
                  <div
                    className="absolute inset-0 z-10 bg-transparent"
                    aria-hidden="true"
                    onContextMenu={(e) => e.preventDefault()}
                  />
                )}
              </>
            ) : (
              <div className="text-center p-6">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-purple-100 border-2 border-purple-300 flex items-center justify-center text-violet-700 mb-2">
                  <ImagePlus className="w-8 h-8" />
                </div>
                <p className="text-xs font-extrabold text-slate-700">No photo added yet</p>
              </div>
            )}
          </div>

          {/* Pick / Camera Buttons */}
          {canEdit && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={uploading || removing}
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-3 py-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 border-2 border-violet-300 text-violet-900 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4" />
                  Take Photo
                </button>
                <button
                  type="button"
                  disabled={uploading || removing}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border-2 border-sky-300 text-sky-900 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4" />
                  Choose Photo
                </button>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border-2 border-rose-400 px-3 py-2 text-xs font-bold text-rose-800">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-purple-50/70 border-t-2 border-purple-200 flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-2">
            {canEdit && shownImage && (
              <button
                type="button"
                disabled={uploading || removing}
                onClick={() => setEditorSourceUrl(shownImage)}
                className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-500 text-amber-900 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Crop or change background"
              >
                <Crop className="w-3.5 h-3.5" />
                Edit
              </button>
            )}
            {canEdit && member.photo && (
              <button
                type="button"
                disabled={uploading || removing}
                onClick={handleRemove}
                className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-400 text-rose-700 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {removing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Remove
              </button>
            )}
            {isAdmin && member.photo?.fileId && !selectedFile && (
              <a
                href={`https://drive.google.com/uc?export=download&id=${encodeURIComponent(member.photo.fileId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-500 text-emerald-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                title="Download photo (Admin only)"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={uploading || removing}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-white border border-purple-200 text-slate-700 text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              Close
            </button>
            {canEdit && selectedFile && (
              <button
                type="button"
                disabled={uploading || removing || driveReady === false}
                onClick={handleUpload}
                className="care-btn-primary px-4 py-2 rounded-xl text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    Save Photo
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Crop & Background Editor Modal */}
      {editorSourceUrl && (
        <PhotoEditorModal
          open={true}
          imageUrl={editorSourceUrl}
          memberName={member.name}
          onCancel={() => setEditorSourceUrl(null)}
          onApply={(editedFile) => {
            if (previewUrl && previewUrl.startsWith('blob:') && previewUrl !== editorSourceUrl) {
              URL.revokeObjectURL(previewUrl);
            }
            const nextUrl = URL.createObjectURL(editedFile);
            setSelectedFile(editedFile);
            setPreviewUrl(nextUrl);
            setEditorSourceUrl(null);
          }}
        />
      )}
    </div>,
    document.body
  );
};
