import { ELOHIM_SECTIONS, PREACHING_ACADEMY_SECTIONS } from './academies';

export interface StudySubjectOption {
  academy: 'elohim' | 'preachingAcademy';
  academyLabel: string;
  sectionId: string;
  sectionLabel: string;
  subjectKey: string;
  subjectLabel: string;
  searchText: string;
}

export const ALL_STUDY_SUBJECTS: StudySubjectOption[] = [
  ...ELOHIM_SECTIONS.flatMap((sec) =>
    sec.items.map((item) => ({
      academy: 'elohim' as const,
      academyLabel: 'Elohim Academy',
      sectionId: sec.id,
      sectionLabel: sec.label,
      subjectKey: item.key,
      subjectLabel: item.label,
      searchText: `elohim academy ${sec.label} ${sec.shortLabel} ${item.key} ${item.label}`.toLowerCase(),
    }))
  ),
  ...PREACHING_ACADEMY_SECTIONS.flatMap((sec) =>
    sec.items.map((item) => ({
      academy: 'preachingAcademy' as const,
      academyLabel: 'Preaching Academy',
      sectionId: sec.id,
      sectionLabel: sec.label,
      subjectKey: item.key,
      subjectLabel: item.label,
      searchText: `preaching academy ${sec.label} ${sec.shortLabel} ${item.key} ${item.label}`.toLowerCase(),
    }))
  ),
];

export function findStudySubject(subjectKey?: string): StudySubjectOption | undefined {
  if (!subjectKey) return undefined;
  return ALL_STUDY_SUBJECTS.find((s) => s.subjectKey === subjectKey);
}
