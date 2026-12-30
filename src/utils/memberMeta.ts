export const MEMBER_POSITION_OPTIONS = [
  'Overseer',
  "Overseer's Wife",
  'Assistant Overseer',
  "Assistant Overseer's Wife",
  'Group Leader',
  'Temporary Group Leader',
  'Unit Leader',
  'Temporary Unit Leader',
  'Co-Worker',
  'Evangelist',
  'Irregular Evangelist',
] as const;

export const MEMBER_TITLE_OPTIONS = [
  'Elder',
  'Elder(ess)',
  'Missionary',
  'Deacon',
  'Deacon(ess)',
] as const;

/**
 * Attendance reason dropdown lists — ready to populate as soon as the user provides their exact options.
 * Keeping them as centralized arrays makes updating them a 1-file edit.
 */
export const NON_ATTENDANCE_REASONS: string[] = [];
export const ATTENDANCE_REASONS: string[] = [];
