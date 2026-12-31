/**
 * Centralized client-side security helpers for Care.
 * Defense-in-depth alongside Firestore Rules, Storage Rules, and Apps Script token checks.
 */

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;
export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw limit

const DANGEROUS_EXTENSIONS = [
  '.exe', '.sh', '.php', '.phtml', '.js', '.mjs', '.cjs', '.ts',
  '.html', '.htm', '.svg', '.xml', '.bat', '.cmd', '.ps1', '.vbs',
  '.jar', '.py', '.rb', '.pl', '.dll', '.so',
];

/**
 * Strips path traversal sequences, null bytes, control characters, and illegal filename chars.
 */
export function sanitizeFileName(raw: string, fallback = 'Care_File', maxLen = 110): string {
  const cleaned = String(raw || '')
    .replace(/\0/g, '')
    .replace(/\.\.+/g, '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Checks real file binary magic bytes to defeat spoofed MIME types / renamed executables.
 */
async function matchesImageMagicBytes(file: File): Promise<boolean> {
  try {
    const slice = file.slice(0, 12);
    const buf = new Uint8Array(await slice.arrayBuffer());
    if (buf.length < 12) return false;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) {
      return true;
    }
    // WebP: RIFF....WEBP
    if (
      buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
      buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function validateImageFile(
  file: File
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!file) return { ok: false, error: 'No file selected.' };

  if (file.size <= 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return { ok: false, error: 'Image is too large (maximum 10 MB).' };
  }

  const lowerName = (file.name || '').toLowerCase();
  if (DANGEROUS_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    return { ok: false, error: 'Unsupported file type. Only JPG, PNG, and WebP images are allowed.' };
  }

  const mimeOk = ALLOWED_IMAGE_MIME_TYPES.includes(
    file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
  );
  if (!mimeOk) {
    return { ok: false, error: 'Only JPG, PNG, and WebP images are allowed (SVG/HTML blocked).' };
  }

  const dotIdx = lowerName.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = lowerName.slice(dotIdx);
    if (!ALLOWED_IMAGE_EXTENSIONS.includes(ext as (typeof ALLOWED_IMAGE_EXTENSIONS)[number])) {
      return { ok: false, error: 'Only .jpg, .jpeg, .png, and .webp image files are allowed.' };
    }
  }

  const magicOk = await matchesImageMagicBytes(file);
  if (!magicOk) {
    return { ok: false, error: 'Invalid or corrupted image file signature.' };
  }

  return { ok: true };
}

/**
 * Validates external URLs to allow only http/https and block javascript:, data:, vbscript:.
 */
export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Protects CSV / Google Sheets exports against formula injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Generates a lightweight random suffix suitable for collision-free filenames.
 */
export function generateSafeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Client-side sliding-window rate limiter to throttle rapid spam/retry submissions.
 */
export function createRateLimiter(maxCalls: number, windowMs: number) {
  const timestamps: number[] = [];
  return {
    allow(): boolean {
      const now = Date.now();
      while (timestamps.length > 0 && now - timestamps[0] > windowMs) {
        timestamps.shift();
      }
      if (timestamps.length >= maxCalls) return false;
      timestamps.push(now);
      return true;
    },
    retryAfterSeconds(): number {
      if (timestamps.length === 0) return 0;
      const elapsed = Date.now() - timestamps[0];
      return Math.max(1, Math.ceil((windowMs - elapsed) / 1000));
    },
  };
}

/**
 * Converts unknown errors into safe, user-facing messages without leaking stack traces or internals.
 */
export function toSafeErrorMessage(err: unknown, fallback = 'Action could not be completed. Please try again.'): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code || '');
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid email or password. Please check and try again.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'Unable to create account with this email address.';
    }
    if (code === 'auth/weak-password') {
      return 'Password is too weak. Please use at least 8 characters.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in window was closed before completing.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error. Please check your internet connection.';
    }
    if (code === 'permission-denied') {
      return 'You do not have permission to perform this action.';
    }
  }
  return fallback;
}
