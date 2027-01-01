import { useEffect, useSyncExternalStore } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { CustomStudySubjectDef, StudyCategoryDef } from '../types/care';
import { ELOHIM_SECTIONS, PREACHING_ACADEMY_SECTIONS } from './academies';

export interface StudySubjectOption {
  academy: string; // 'elohim' | 'preachingAcademy' | custom category id
  academyLabel: string;
  academyShortLabel: string;
  sectionId: string;
  sectionLabel: string;
  subjectKey: string;
  subjectLabel: string;
  searchText: string;
  isCustom?: boolean;
  customDocId?: string;
}

export const BUILT_IN_STUDY_CATEGORIES: StudyCategoryDef[] = [
  { id: 'elohim', label: 'Elohim Academy', shortLabel: 'Elohim', builtIn: true },
  { id: 'preachingAcademy', label: 'Preaching Academy', shortLabel: 'P.Acad', builtIn: true },
];

export const ALL_STUDY_SUBJECTS: StudySubjectOption[] = [
  ...ELOHIM_SECTIONS.flatMap((sec) =>
    sec.items.map((item) => ({
      academy: 'elohim',
      academyLabel: 'Elohim Academy',
      academyShortLabel: 'Elohim',
      sectionId: sec.id,
      sectionLabel: sec.label,
      subjectKey: item.key,
      subjectLabel: item.label,
      searchText: `elohim academy ${sec.label} ${sec.shortLabel} ${item.key} ${item.label}`.toLowerCase(),
      isCustom: false,
    }))
  ),
  ...PREACHING_ACADEMY_SECTIONS.flatMap((sec) =>
    sec.items.map((item) => ({
      academy: 'preachingAcademy',
      academyLabel: 'Preaching Academy',
      academyShortLabel: 'P.Acad',
      sectionId: sec.id,
      sectionLabel: sec.label,
      subjectKey: item.key,
      subjectLabel: item.label,
      searchText: `preaching academy ${sec.label} ${sec.shortLabel} ${item.key} ${item.label}`.toLowerCase(),
      isCustom: false,
    }))
  ),
];

function makeSectionShortBadge(sectionLabel: string): string {
  const clean = sectionLabel.trim();
  if (!clean) return 'NEW';
  const numMatch = clean.match(/\b(\d+)\b/);
  if (/level/i.test(clean) && numMatch) return `L${numMatch[1]}`;
  if (/book/i.test(clean) && numMatch) return `B${numMatch[1]}`;
  if (clean.length <= 6) return clean.toUpperCase();
  const initials = clean
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 4);
  return numMatch ? `${initials}${numMatch[1]}`.slice(0, 6) : initials || 'NEW';
}

/* ================================================================
   Shared real-time Firestore subscription (singleton across app!)
   Automatically propagates new categories & subjects everywhere.
   ================================================================ */
interface CatalogSnapshot {
  customCategories: StudyCategoryDef[];
  customSubjects: CustomStudySubjectDef[];
  categories: StudyCategoryDef[];
  subjects: StudySubjectOption[];
  countsByCategory: Record<string, number>;
  loadedCategories: boolean;
  loadedSubjects: boolean;
}

function buildSnapshot(
  customCategories: StudyCategoryDef[],
  customSubjects: CustomStudySubjectDef[],
  loadedCategories: boolean,
  loadedSubjects: boolean
): CatalogSnapshot {
  const catMap = new Map<string, StudyCategoryDef>();
  BUILT_IN_STUDY_CATEGORIES.forEach((c) => catMap.set(c.id, c));
  customCategories
    .slice()
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .forEach((c) => {
      if (!catMap.has(c.id)) {
        catMap.set(c.id, { ...c, builtIn: false });
      }
    });

  // Auto-discover any category referenced by a custom subject even if its category doc wasn't loaded/created
  customSubjects.forEach((sub) => {
    if (sub.categoryId && !catMap.has(sub.categoryId)) {
      catMap.set(sub.categoryId, {
        id: sub.categoryId,
        label: sub.categoryLabel || sub.categoryId,
        shortLabel: (sub.categoryLabel || sub.categoryId).slice(0, 10),
        builtIn: false,
      });
    }
  });

  const categories = Array.from(catMap.values());

  const customOptions: StudySubjectOption[] = customSubjects
    .slice()
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .map((sub) => {
      const cat = catMap.get(sub.categoryId);
      const academyLabel = cat?.label || sub.categoryLabel || sub.categoryId;
      const academyShortLabel = cat?.shortLabel || academyLabel.slice(0, 10);
      const sectionLabel = sub.sectionLabel || 'Custom';
      const sectionId = makeSectionShortBadge(sectionLabel);
      return {
        academy: sub.categoryId,
        academyLabel,
        academyShortLabel,
        sectionId,
        sectionLabel,
        subjectKey: sub.subjectKey,
        subjectLabel: sub.subjectLabel,
        searchText:
          `${academyLabel} ${academyShortLabel} ${sectionLabel} ${sectionId} ${sub.subjectKey} ${sub.subjectLabel}`.toLowerCase(),
        isCustom: true,
        customDocId: sub.id,
      };
    });

  const subjects = [...ALL_STUDY_SUBJECTS, ...customOptions];
  const countsByCategory: Record<string, number> = {};
  categories.forEach((c) => {
    countsByCategory[c.id] = 0;
  });
  subjects.forEach((s) => {
    countsByCategory[s.academy] = (countsByCategory[s.academy] || 0) + 1;
  });

  return {
    customCategories,
    customSubjects,
    categories,
    subjects,
    countsByCategory,
    loadedCategories,
    loadedSubjects,
  };
}

let cachedSnapshot: CatalogSnapshot = buildSnapshot([], [], false, false);
const listeners = new Set<(snap: CatalogSnapshot) => void>();
let unsubCats: (() => void) | null = null;
let unsubSubs: (() => void) | null = null;
let currentCats: StudyCategoryDef[] = [];
let currentSubs: CustomStudySubjectDef[] = [];
let catsLoaded = false;
let subsLoaded = false;

function notifyListeners() {
  cachedSnapshot = buildSnapshot(currentCats, currentSubs, catsLoaded, subsLoaded);
  listeners.forEach((fn) => fn(cachedSnapshot));
}

function ensureSubscribed() {
  if (unsubCats && unsubSubs) return;
  try {
    unsubCats = onSnapshot(
      collection(db, 'studyCategories'),
      (snap) => {
        currentCats = snap.docs.map((d) => {
          const data = d.data() as Omit<StudyCategoryDef, 'id'>;
          return { ...data, id: d.id };
        });
        catsLoaded = true;
        notifyListeners();
      },
      () => {
        catsLoaded = true;
        notifyListeners();
      }
    );
    unsubSubs = onSnapshot(
      collection(db, 'studySubjects'),
      (snap) => {
        currentSubs = snap.docs.map((d) => {
          const data = d.data() as Omit<CustomStudySubjectDef, 'id'>;
          return { ...data, id: d.id };
        });
        subsLoaded = true;
        notifyListeners();
      },
      () => {
        subsLoaded = true;
        notifyListeners();
      }
    );
  } catch {
    catsLoaded = true;
    subsLoaded = true;
  }
}

export function resetStudyCatalogCache(): void {
  if (unsubCats) {
    unsubCats();
    unsubCats = null;
  }
  if (unsubSubs) {
    unsubSubs();
    unsubSubs = null;
  }
  currentCats = [];
  currentSubs = [];
  catsLoaded = false;
  subsLoaded = false;
  cachedSnapshot = buildSnapshot([], [], false, false);
}

export function findStudySubject(subjectKey?: string): StudySubjectOption | undefined {
  if (!subjectKey) return undefined;
  return cachedSnapshot.subjects.find((s) => s.subjectKey === subjectKey);
}

export function getStudyCategoryLabel(categoryId: string, fallback?: string): string {
  const found = cachedSnapshot.categories.find((c) => c.id === categoryId);
  return found?.label || fallback || categoryId;
}

function subscribeStore(listener: () => void): () => void {
  ensureSubscribed();
  const wrapped = () => listener();
  listeners.add(wrapped);
  return () => {
    listeners.delete(wrapped);
  };
}

function subscribeNoop(): () => void {
  return () => {};
}

function getStoreSnapshot(): CatalogSnapshot {
  return cachedSnapshot;
}

export function useStudyCatalog(enabled = true) {
  const snap = useSyncExternalStore(
    enabled ? subscribeStore : subscribeNoop,
    getStoreSnapshot,
    getStoreSnapshot
  );

  useEffect(() => {
    if (enabled) ensureSubscribed();
  }, [enabled]);

  return {
    categories: snap.categories,
    customCategories: snap.customCategories,
    customSubjects: snap.customSubjects,
    subjects: snap.subjects,
    countsByCategory: snap.countsByCategory,
    totalCount: snap.subjects.length,
    loading: enabled && (!snap.loadedCategories || !snap.loadedSubjects),
    findSubject: (subjectKey?: string) =>
      subjectKey ? snap.subjects.find((s) => s.subjectKey === subjectKey) : undefined,
    getCategoryLabel: (categoryId: string, fallback?: string) => {
      const found = snap.categories.find((c) => c.id === categoryId);
      return found?.label || fallback || categoryId;
    },
    getCategoryShortLabel: (categoryId: string, fallback?: string) => {
      const found = snap.categories.find((c) => c.id === categoryId);
      return found?.shortLabel || found?.label || fallback || categoryId;
    },
  };
}
