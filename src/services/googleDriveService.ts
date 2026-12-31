import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { DriveConfig, MemberPhoto } from '../types/care';
import { createRateLimiter, sanitizeFileName, validateImageFile } from '../utils/security';

export const DEFAULT_DRIVE_FOLDER_NAME = 'Care (App)';
export const DEFAULT_DRIVE_OWNER_EMAIL = 'admin11008@gmail.com';
const DRIVE_CONFIG_CACHE_KEY = 'care_drive_config_cache';
const uploadLimiter = createRateLimiter(12, 60_000); // Max 12 uploads/min per client

async function getCurrentIdToken(): Promise<string> {
  try {
    return (await auth.currentUser?.getIdToken()) || '';
  } catch {
    return '';
  }
}

export const APPS_SCRIPT_CODE = `/**
 * Care App — Google Drive Uploader (Google Apps Script Web App)
 * Deploy under: admin11008@gmail.com | Folder: Care (App)
 */
var CARE_FOLDER_NAME = 'Care (App)';
var SECRET_KEY = ''; // Optional: must match Admin -> Drive Storage secret key

function getOrCreateFolder_(name, parent) {
  var search = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (search.hasNext()) return search.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function sanitizeFileName_(name) {
  return String(name || 'Care_File')
    .replace(/[\\\\/:*?"<>|]+/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim()
    .slice(0, 140) || 'Care_File';
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  var folder = getOrCreateFolder_(CARE_FOLDER_NAME, null);
  return jsonOut_({
    ok: true,
    service: 'Care Drive Uploader',
    folderName: CARE_FOLDER_NAME,
    folderId: folder.getId(),
    folderUrl: folder.getUrl()
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(raw);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('CARE_SECRET') || SECRET_KEY;
    if (expectedSecret && String(data.secret || '') !== String(expectedSecret)) {
      return jsonOut_({ ok: false, error: 'Unauthorized: Secret key mismatch.' });
    }

    var action = String(data.action || 'upload');
    var rootName = sanitizeFileName_(data.folderName || CARE_FOLDER_NAME);
    var rootFolder = getOrCreateFolder_(rootName, null);

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        folderName: rootName,
        folderId: rootFolder.getId(),
        folderUrl: rootFolder.getUrl(),
        ownerEmail: Session.getEffectiveUser().getEmail()
      });
    }

    if (action === 'delete') {
      var delId = String(data.fileId || '').trim();
      if (!delId) return jsonOut_({ ok: false, error: 'Missing fileId.' });
      try { DriveApp.getFileById(delId).setTrashed(true); } catch (err) {}
      return jsonOut_({ ok: true, deletedFileId: delId });
    }

    if (action === 'upload') {
      var base64 = String(data.base64 || '');
      if (!base64) return jsonOut_({ ok: false, error: 'Missing file data (base64).' });

      var mimeType = String(data.mimeType || 'image/jpeg');
      var fileName = sanitizeFileName_(data.fileName || 'Member Photo.jpg');
      var subFolder = data.subFolder ? getOrCreateFolder_(sanitizeFileName_(data.subFolder), rootFolder) : rootFolder;

      var existingId = String(data.existingFileId || '').trim();
      if (existingId) {
        try { DriveApp.getFileById(existingId).setTrashed(true); } catch (err) {}
      }

      var decoded = Utilities.base64Decode(base64);
      var blob = Utilities.newBlob(decoded, mimeType, fileName);
      var file = subFolder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

      var fileId = file.getId();
      return jsonOut_({
        ok: true,
        fileId: fileId,
        fileName: fileName,
        mimeType: mimeType,
        size: file.getSize(),
        folderName: rootName,
        folderId: subFolder.getId(),
        folderUrl: rootFolder.getUrl(),
        url: 'https://drive.google.com/file/d/' + fileId + '/view',
        thumbnailUrl: 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w400'
      });
    }

    return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`;

export function buildMemberPhotoFileName(memberName: string, mimeType = 'image/jpeg'): string {
  const cleanName = sanitizeFileName(memberName, 'Member', 110);
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : 'jpg';
  return `${cleanName}.${ext}`;
}

export function getMemberPhotoDisplayUrl(
  photo: MemberPhoto | undefined,
  size: 128 | 256 | 400 | 1200 = 256
): string | null {
  if (!photo) return null;
  if (photo.fileId) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(photo.fileId)}&sz=w${size}`;
  }
  return photo.thumbnailUrl || photo.url || null;
}

export function getCachedDriveConfig(): DriveConfig | null {
  try {
    const raw = localStorage.getItem(DRIVE_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DriveConfig;
    if (parsed && typeof parsed.webAppUrl === 'string') return parsed;
  } catch {}
  return null;
}

export async function fetchDriveConfig(): Promise<DriveConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'config', 'drive'));
    if (!snap.exists()) return null;
    const cfg = snap.data() as DriveConfig;
    try {
      localStorage.setItem(DRIVE_CONFIG_CACHE_KEY, JSON.stringify(cfg));
    } catch {}
    return cfg;
  } catch {
    return getCachedDriveConfig();
  }
}

export async function saveDriveConfig(
  input: Omit<DriveConfig, 'updatedAt' | 'updatedBy'>,
  uid: string
): Promise<DriveConfig> {
  const clean: DriveConfig = {
    webAppUrl: input.webAppUrl.trim(),
    secretKey: input.secretKey.trim(),
    folderName: input.folderName.trim() || DEFAULT_DRIVE_FOLDER_NAME,
    ownerEmail: input.ownerEmail.trim() || DEFAULT_DRIVE_OWNER_EMAIL,
    ...(input.folderId ? { folderId: input.folderId } : {}),
    ...(input.folderUrl ? { folderUrl: input.folderUrl } : {}),
    updatedAt: Date.now(),
    updatedBy: uid,
  };
  await setDoc(doc(db, 'config', 'drive'), clean, { merge: false });
  try {
    localStorage.setItem(DRIVE_CONFIG_CACHE_KEY, JSON.stringify(clean));
  } catch {}
  return clean;
}

export interface DrivePingResult {
  ok: boolean;
  folderName?: string;
  folderId?: string;
  folderUrl?: string;
  ownerEmail?: string;
  error?: string;
}

export async function testDriveConnection(config: Pick<DriveConfig, 'webAppUrl' | 'secretKey' | 'folderName'>): Promise<DrivePingResult> {
  const url = config.webAppUrl.trim();
  if (!url || !url.startsWith('https://')) {
    return { ok: false, error: 'Please paste a valid https:// Google Apps Script Web App URL.' };
  }
  try {
    const idToken = await getCurrentIdToken();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'ping',
        idToken,
        origin: typeof window !== 'undefined' ? window.location.origin : '',
        secret: config.secretKey || '',
        folderName: config.folderName || DEFAULT_DRIVE_FOLDER_NAME,
      }),
    });
    const data = (await res.json()) as DrivePingResult;
    return data;
  } catch {
    return {
      ok: false,
      error: 'Could not reach Google Apps Script URL. Please verify the deployment URL.',
    };
  }
}

/**
 * Compresses an uploaded image file to a crisp, lightweight JPEG so mobile 4G uploads are fast.
 */
export async function compressImageToBase64(
  file: File,
  maxDimension = 900,
  quality = 0.84
): Promise<{ base64: string; mimeType: string; size: number; dataUrl: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  // Load into an Image element and resize on Canvas
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format. Please choose JPG, PNG, or WebP.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable in this browser.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const outDataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = outDataUrl.split(',')[1] || '';
  const size = Math.round((base64.length * 3) / 4);
  return { base64, mimeType: 'image/jpeg', size, dataUrl: outDataUrl };
}

export async function fileToBase64(file: File): Promise<{ base64: string; mimeType: string; size: number }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.split(',')[1] || '';
  return {
    base64,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
  };
}

export interface DriveUploadRequest {
  fileName: string; // Saved directly with this name in Google Drive!
  base64: string;
  mimeType: string;
  subFolder?: string; // Optional subfolder inside "Care (App)"
  existingFileId?: string; // If provided, replaces/trashes the previous file cleanly
  uploadedBy?: string;
}

export interface DriveUploadResult {
  fileId: string;
  fileName: string;
  url: string;
  thumbnailUrl: string;
  folderId: string;
  folderName: string;
  folderUrl: string;
  mimeType: string;
  size: number;
  uploadedAt: number;
}

/**
 * Reusable uploader for ALL Care app uploads (Member photos & future uploads).
 * Saves directly to admin11008@gmail.com's Google Drive inside folder "Care (App)".
 */
export async function uploadToCareDrive(req: DriveUploadRequest): Promise<DriveUploadResult> {
  if (!uploadLimiter.allow()) {
    throw new Error(
      `Too many uploads. Please wait ${uploadLimiter.retryAfterSeconds()}s and try again.`
    );
  }
  const cfg = await fetchDriveConfig();
  if (!cfg || !cfg.webAppUrl?.trim()) {
    throw new Error(
      'Google Drive is not connected yet. Admin can connect it in Admin → Drive Storage.'
    );
  }

  const idToken = await getCurrentIdToken();
  const res = await fetch(cfg.webAppUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'upload',
      idToken,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      secret: cfg.secretKey || '',
      folderName: cfg.folderName || DEFAULT_DRIVE_FOLDER_NAME,
      subFolder: req.subFolder ? sanitizeFileName(req.subFolder, '', 80) : '',
      fileName: sanitizeFileName(req.fileName, 'Member.jpg', 120),
      mimeType: req.mimeType,
      base64: req.base64,
      existingFileId: req.existingFileId || '',
    }),
  });

  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    fileId?: string;
    fileName?: string;
    url?: string;
    thumbnailUrl?: string;
    folderId?: string;
    folderName?: string;
    folderUrl?: string;
    mimeType?: string;
    size?: number;
  };

  if (!data.ok || !data.fileId) {
    throw new Error(data.error || 'Upload to Google Drive failed.');
  }

  return {
    fileId: data.fileId,
    fileName: data.fileName || req.fileName,
    url: data.url || `https://drive.google.com/file/d/${data.fileId}/view`,
    thumbnailUrl:
      data.thumbnailUrl || `https://drive.google.com/thumbnail?id=${data.fileId}&sz=w400`,
    folderId: data.folderId || '',
    folderName: data.folderName || cfg.folderName || DEFAULT_DRIVE_FOLDER_NAME,
    folderUrl: data.folderUrl || '',
    mimeType: data.mimeType || req.mimeType,
    size: Number(data.size || 0),
    uploadedAt: Date.now(),
  };
}

export async function deleteFromCareDrive(fileId: string): Promise<void> {
  if (!fileId) return;
  const cfg = await fetchDriveConfig();
  if (!cfg || !cfg.webAppUrl?.trim()) return;
  try {
    const idToken = await getCurrentIdToken();
    await fetch(cfg.webAppUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'delete',
        idToken,
        origin: typeof window !== 'undefined' ? window.location.origin : '',
        secret: cfg.secretKey || '',
        folderName: cfg.folderName || DEFAULT_DRIVE_FOLDER_NAME,
        fileId,
      }),
    });
  } catch {
    // Soft-fail so Firestore photo removal always completes smoothly
  }
}

export async function uploadMemberPhotoToDrive(
  memberName: string,
  file: File,
  existingFileId?: string,
  uploadedBy?: string
): Promise<MemberPhoto> {
  const validation = await validateImageFile(file);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const compressed = await compressImageToBase64(file, 900, 0.84);
  const fileName = buildMemberPhotoFileName(memberName, compressed.mimeType);
  const result = await uploadToCareDrive({
    fileName,
    base64: compressed.base64,
    mimeType: compressed.mimeType,
    existingFileId,
    uploadedBy,
  });

  return {
    fileId: result.fileId,
    fileName: result.fileName,
    url: result.url,
    thumbnailUrl: result.thumbnailUrl,
    folderId: result.folderId,
    folderName: result.folderName,
    mimeType: result.mimeType,
    size: result.size,
    uploadedAt: result.uploadedAt,
    ...(uploadedBy ? { uploadedBy } : {}),
  };
}
