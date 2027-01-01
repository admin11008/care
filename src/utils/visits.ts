import type { VisitLogItem, VisitWeekEntry } from '../types/care';

export function makeVisitItemId(): string {
  return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyVisitItem(): VisitLogItem {
  return {
    id: makeVisitItemId(),
    visitor1: '',
    visitor2: '',
    visitor3: '',
    unityVisit: false,
    subject: '',
    studySubjectKey: '',
    studySubjectLabel: '',
    studyCategory: '',
    studySectionLabel: '',
    studyDate: '',
    studyPreacherName: '',
    linkedStudyId: '',
    savedAt: 0,
  };
}

export function normalizeVisitItem(raw: Partial<VisitLogItem>, fallbackId?: string): VisitLogItem {
  return {
    id: String(raw.id || fallbackId || makeVisitItemId()).slice(0, 64),
    visitor1: String(raw.visitor1 || '').trim(),
    visitor2: String(raw.visitor2 || '').trim(),
    visitor3: String(raw.visitor3 || '').trim(),
    unityVisit: Boolean(raw.unityVisit),
    subject: String(raw.subject || '').trim(),
    studySubjectKey: String(raw.studySubjectKey || '').trim().slice(0, 64),
    studySubjectLabel: String(raw.studySubjectLabel || '').trim().slice(0, 240),
    studyCategory: String(raw.studyCategory || '').trim().slice(0, 64),
    studySectionLabel: String(raw.studySectionLabel || '').trim().slice(0, 120),
    studyDate: String(raw.studyDate || '').trim().slice(0, 10),
    studyPreacherName: String(raw.studyPreacherName || '').trim().slice(0, 120),
    linkedStudyId: String(raw.linkedStudyId || '').trim().slice(0, 128),
    savedAt: typeof raw.savedAt === 'number' && raw.savedAt > 0 ? raw.savedAt : 0,
  };
}

export function getVisitMissingParts(item: Partial<VisitLogItem>): string[] {
  const missing: string[] = [];
  const hasVisitorOrUnity =
    Boolean(item.visitor1?.trim()) ||
    Boolean(item.visitor2?.trim()) ||
    Boolean(item.visitor3?.trim()) ||
    Boolean(item.unityVisit);
  if (!hasVisitorOrUnity) missing.push('1 Visitor or Unity Visit');
  if (!item.studySubjectKey?.trim() && !item.studySubjectLabel?.trim()) {
    missing.push('Subject');
  }
  if (!item.subject?.trim()) missing.push('Notes');
  return missing;
}

export function isVisitItemComplete(item: Partial<VisitLogItem>): boolean {
  return getVisitMissingParts(item).length === 0;
}

export function hasVisitItemAnyContent(item?: Partial<VisitLogItem> | null): boolean {
  if (!item) return false;
  return (
    Boolean(item.visitor1?.trim()) ||
    Boolean(item.visitor2?.trim()) ||
    Boolean(item.visitor3?.trim()) ||
    Boolean(item.unityVisit) ||
    Boolean(item.subject?.trim()) ||
    Boolean(item.studySubjectKey?.trim()) ||
    Boolean(item.studySubjectLabel?.trim()) ||
    Boolean(item.linkedStudyId?.trim())
  );
}

/**
 * Returns all visit items stored in a week cell.
 * 100% backward-compatible with legacy single-visit documents.
 */
export function getVisitWeekItems(entry?: VisitWeekEntry | null): VisitLogItem[] {
  if (!entry) return [];
  if (Array.isArray(entry.entries)) {
    return entry.entries.map((it, idx) => normalizeVisitItem(it, `legacy_${idx}`));
  }
  if (hasVisitItemAnyContent(entry)) {
    return [normalizeVisitItem(entry, 'legacy_0')];
  }
  return [];
}

/**
 * Counts total visits & unity visits recorded in a single week.
 */
export function getVisitWeekCounts(entry?: VisitWeekEntry | null): {
  total: number;
  unity: number;
  hasAny: boolean;
} {
  const items = getVisitWeekItems(entry).filter((it) => hasVisitItemAnyContent(it));
  let unity = 0;
  for (const it of items) {
    if (it.unityVisit) unity += 1;
  }
  return { total: items.length, unity, hasAny: items.length > 0 };
}

/**
 * Builds a Firestore-safe VisitWeekEntry that keeps `entries` as canonical
 * AND mirrors item #1 onto top-level legacy fields with explicit '' clears.
 */
export function buildVisitWeekEntry(rawItems: VisitLogItem[]): VisitWeekEntry {
  const cleaned = rawItems
    .filter((it) => hasVisitItemAnyContent(it))
    .map((it) => {
      const norm = normalizeVisitItem(it);
      return {
        ...norm,
        savedAt: isVisitItemComplete(norm) ? (norm.savedAt && norm.savedAt > 0 ? norm.savedAt : Date.now()) : 0,
      };
    });

  const primary = cleaned[0] || createEmptyVisitItem();

  return {
    visitor1: primary.visitor1,
    visitor2: primary.visitor2,
    visitor3: primary.visitor3,
    unityVisit: primary.unityVisit,
    subject: primary.subject,
    studySubjectKey: primary.studySubjectKey || '',
    studySubjectLabel: primary.studySubjectLabel || '',
    studyCategory: primary.studyCategory || '',
    studySectionLabel: primary.studySectionLabel || '',
    studyDate: primary.studyDate || '',
    studyPreacherName: primary.studyPreacherName || '',
    linkedStudyId: primary.linkedStudyId || '',
    savedAt: primary.savedAt || 0,
    entries: cleaned,
  };
}
