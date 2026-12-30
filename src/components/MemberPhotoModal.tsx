import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Member, MemberPhoto } from '../types/care';
import {
  buildMemberPhotoFileName,
  DEFAULT_DRIVE_FOLDER_NAME,
  DEFAULT_DRIVE_OWNER_EMAIL,
  deleteFromCareDrive,
  fetchDriveConfig,
  getMemberPhotoDisplayUrl,
  uploadMemberPhotoToDrive,
} from '../services/googleDriveService';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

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
  const [folderName, setFolderName] = useState(DEFAULT_DRIVE_FOLDER_NAME);
  const [ownerEmail, setOwnerEmail] = useState(DEFAULT_DRIVE_OWNER_EMAIL);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setPreviewUrl(null);
    setError(null);
    setUploading(false);
    setRemoving(false);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    fetchDriveConfig().then((cfg) => {
      setDriveReady(Boolean(cfg && cfg.webAppUrl?.trim()));
      if (cfg?.folderName) setFolderName(cfg.folderName);
      if (cfg?.ownerEmail) setOwnerEmail(cfg.ownerEmail);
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

  const targetFileName = buildMemberPhotoFileName(member.name, 'image/jpeg');
  const existingUrl = getMemberPhotoDisplayUrl(member.photo, 1200);
  const shownImage = previewUrl || existingUrl;

  const handleFilePicked = (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('Image is too large (max 20 MB).');
      return;
    }
    if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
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
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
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
      setError(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setRemoving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-5 bg-indigo-950/75"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading && !removing) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 px-4 py-3.5 flex items-center justify-between gap-2 shrink-0 border-b-2 border-amber-400">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold truncate flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-amber-300 shrink-0" />
              {member.name}
            </h3>
            <p className="text-[11px] font-bold text-amber-200/90 truncate flex items-center gap-1.5">
              {member.lifeNumber ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 text-amber-100 text-[10px]">
                  {member.lifeNumber}
                </span>
              ) : null}
              <span>Photo · Google Drive</span>
            </p>
          </div>
          <button
            type="button"
            disabled={uploading || removing}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-100 cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto care-scroll space-y-3.5">
          {/* Drive Destination Badge */}
          <div className="rounded-2xl bg-purple-50 border border-purple-200 px-3 py-2 flex items-start gap-2 text-[11px]">
            <HardDrive className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold text-indigo-950 truncate">
                Folder: <span className="text-violet-700">{folderName}</span> ({ownerEmail})
              </p>
              <p className="font-bold text-slate-600 truncate">
                Save name: <span className="text-emerald-700">{targetFileName}</span>
              </p>
            </div>
            {driveReady === true && (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            )}
          </div>

          {driveReady === false && canEdit && (
            <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 px-3 py-2.5 text-[11px] font-bold text-amber-900">
              Google Drive upload setup incomplete.{' '}
              {isAdmin
                ? 'Open Admin → Drive Storage to paste your Apps Script Web App URL (1-minute setup).'
                : 'Ask Admin to connect Google Drive (Care (App)) in Admin → Drive Storage.'}
            </div>
          )}

          {/* Photo Preview */}
          <div className="relative rounded-2xl border-2 border-dashed border-purple-300 bg-slate-50 flex items-center justify-center overflow-hidden min-h-[210px] max-h-[300px]">
            {shownImage ? (
              <img
                src={shownImage}
                alt={member.name}
                referrerPolicy="no-referrer"
                className="w-full max-h-[296px] object-contain"
              />
            ) : (
              <div className="text-center p-6">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-purple-100 border-2 border-purple-300 flex items-center justify-center text-violet-700 mb-2">
                  <ImagePlus className="w-8 h-8" />
                </div>
                <p className="text-xs font-extrabold text-slate-700">No photo added yet</p>
                <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                  Photo will save automatically as &ldquo;{targetFileName}&rdquo;
                </p>
              </div>
            )}
          </div>

          {/* Saved file link */}
          {member.photo?.url && !selectedFile && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-[11px]">
              <span className="font-bold text-emerald-900 truncate">
                Saved as: <strong>{member.photo.fileName}</strong>
              </span>
              <a
                href={member.photo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-extrabold text-sky-700 hover:underline shrink-0"
              >
                Open in Drive
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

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
        <div className="px-4 py-3 bg-purple-50/70 border-t-2 border-purple-200 flex items-center justify-between gap-2 shrink-0">
          {canEdit && member.photo ? (
            <button
              type="button"
              disabled={uploading || removing}
              onClick={handleRemove}
              className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-400 text-rose-700 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {removing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              Remove
            </button>
          ) : (
            <span />
          )}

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
                    Saving to Drive...
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    Save to Drive
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
