import type { AcademySlotKey, MemberAcademyRecord } from '../types/care';

export const ACADEMY_SLOT_KEYS: AcademySlotKey[] = ['m1', 'm2', 'm3', 'sj', 'ov'];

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
