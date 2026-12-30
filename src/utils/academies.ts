import type { AcademySlotKey, MemberAcademyRecord } from '../types/care';

export const ACADEMY_SLOT_KEYS: AcademySlotKey[] = ['m1', 'm2', 'm3', 'sj', 'ov'];

export interface AcademySectionDef {
  id: string;
  label: string;
  shortLabel: string;
  items: { key: string; label: string }[];
}

export const ELOHIM_SECTIONS: AcademySectionDef[] = [
  ...Array.from({ length: 5 }, (_, lvlIdx) => ({
    id: `L${lvlIdx + 1}`,
    label: `Level ${lvlIdx + 1}`,
    shortLabel: `L${lvlIdx + 1}`,
    items: Array.from({ length: 10 }, (_, sIdx) => ({
      key: `L${lvlIdx + 1}_S${sIdx + 1}`,
      label: `Subject ${sIdx + 1}`,
    })),
  })),
  {
    id: 'SM',
    label: 'Staff of Moses',
    shortLabel: 'Staff of Moses',
    items: Array.from({ length: 20 }, (_, sIdx) => ({
      key: `SM_S${sIdx + 1}`,
      label: `Subject ${sIdx + 1}`,
    })),
  },
];

export const PREACHING_ACADEMY_SECTIONS: AcademySectionDef[] = Array.from({ length: 12 }, (_, bIdx) => ({
  id: `B${bIdx + 1}`,
  label: `Book ${bIdx + 1}`,
  shortLabel: `B${bIdx + 1}`,
  items: Array.from({ length: 10 }, (_, sIdx) => ({
    key: `B${bIdx + 1}_S${sIdx + 1}`,
    label: `Subject ${sIdx + 1}`,
  })),
}));

export const ELOHIM_TOTAL_SUBJECTS = 70; // 5 levels * 10 + Staff of Moses * 20
export const ELOHIM_TOTAL_SLOTS = ELOHIM_TOTAL_SUBJECTS * 5; // 350

export const PREACHING_ACADEMY_TOTAL_SUBJECTS = 120; // 12 books * 10
export const PREACHING_ACADEMY_TOTAL_SLOTS = PREACHING_ACADEMY_TOTAL_SUBJECTS * 5; // 600

export interface AcademySummary {
  elohimChecks: number;
  elohimCompleted: number;
  elohimPct: number;
  preachingChecks: number;
  preachingCompleted: number;
  preachingPct: number;
}

export function computeAcademySummary(record?: MemberAcademyRecord): AcademySummary {
  let elohimChecks = 0;
  let elohimCompleted = 0;
  if (record?.elohim) {
    Object.values(record.elohim).forEach((slots) => {
      if (!slots) return;
      let c = 0;
      ACADEMY_SLOT_KEYS.forEach((k) => {
        if (slots[k]?.checked) c += 1;
      });
      elohimChecks += c;
      if (c === 5) elohimCompleted += 1;
    });
  }

  let preachingChecks = 0;
  let preachingCompleted = 0;
  if (record?.preachingAcademy) {
    Object.values(record.preachingAcademy).forEach((slots) => {
      if (!slots) return;
      let c = 0;
      ACADEMY_SLOT_KEYS.forEach((k) => {
        if (slots[k]?.checked) c += 1;
      });
      preachingChecks += c;
      if (c === 5) preachingCompleted += 1;
    });
  }

  return {
    elohimChecks,
    elohimCompleted,
    elohimPct: Math.min(100, Math.round((elohimChecks / ELOHIM_TOTAL_SLOTS) * 100)),
    preachingChecks,
    preachingCompleted,
    preachingPct: Math.min(
      100,
      Math.round((preachingChecks / PREACHING_ACADEMY_TOTAL_SLOTS) * 100)
    ),
  };
}
