import type { CareUser } from '../types/care';

/**
 * Masks the 6 digits immediately following the prefix code:
 *   "V02-141231-11395"   -> "V02-******-11395"
 *   "V02 -141231-11395"  -> "V02 -******-11395"
 *   "SNI-200101-1234"    -> "SNI-******-1234"
 * Non-standard formats still mask the first 6-digit run (or body) as "******".
 */
export function maskLifeNumber(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Standard: Prefix code + dash/slash + 6 digits + remainder
  const std = trimmed.match(/^([A-Za-z0-9]+\s*[-/]\s*)(\d{6})(.*)$/);
  if (std) return `${std[1]}******${std[3]}`;

  // Space-separated prefix code + 6 digits + remainder
  const spaced = trimmed.match(/^([A-Za-z]+\d*\s+)(\d{6})(.*)$/);
  if (spaced) return `${spaced[1]}******${spaced[3]}`;

  // Any run of 6 digits anywhere in the Life Number
  if (/\d{6}/.test(trimmed)) return trimmed.replace(/\d{6}/, '******');

  // Shorter non-standard fallback
  if (trimmed.length > 4) {
    return `${trimmed.slice(0, 2)}${'*'.repeat(Math.min(6, trimmed.length - 2))}`;
  }
  return '******';
}

/**
 * Returns true if `user` is allowed to see the full unmasked Life Number for `memberId`.
 * - Admins ALWAYS see every Life Number.
 * - Non-admins ONLY see full Life Numbers for member IDs explicitly granted by Admin.
 */
export function canViewLifeNumber(
  user: CareUser | null | undefined,
  memberId?: string | null
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!memberId) return false;
  return (
    Array.isArray(user.lifeNumberViewMemberIds) &&
    user.lifeNumberViewMemberIds.includes(memberId)
  );
}

/**
 * Formats a Life Number respecting the viewer's permission.
 * Returns the full value for Admin (or explicitly granted member), otherwise masked (`******`).
 */
export function formatLifeNumber(
  raw: string | null | undefined,
  user: CareUser | null | undefined,
  memberId?: string | null
): string {
  if (!raw || !raw.trim()) return '';
  if (canViewLifeNumber(user, memberId)) return raw.trim();
  return maskLifeNumber(raw);
}
