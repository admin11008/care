export type HierarchyLevel = 'project' | 'area' | 'age' | 'group' | 'unit';

export const HIERARCHY_LEVELS: HierarchyLevel[] = [
  'project',
  'area',
  'age',
  'group',
  'unit',
];

export const LEVEL_LABELS: Record<HierarchyLevel, { singular: string; plural: string; example: string }> = {
  project: { singular: 'Main Zion', plural: 'Main Zions', example: 'Nellore' },
  area: { singular: 'Zion', plural: 'Zions', example: 'Muthukur' },
  age: { singular: 'Age Group', plural: 'Age Groups', example: 'Adult Male' },
  group: { singular: 'Group', plural: 'Groups', example: 'Group 1' },
  unit: { singular: 'Unit', plural: 'Units', example: 'Unit 1' },
};

export interface ProjectNode {
  id: string;
  name: string;
  color?: string;
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface AreaNode {
  id: string;
  projectId: string;
  name: string;
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface AgeNode {
  id: string;
  projectId: string;
  areaId: string;
  name: string;
  code?: string; // Immutable identity code e.g. AM, AF, YM, ..., PR.F
  orderIndex?: number; // Immutable canonical sort index (1..10)
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface GroupNode {
  id: string;
  projectId: string;
  areaId: string;
  ageId: string;
  name: string;
  code?: string; // Immutable identity code e.g. G1..G10 (stays G1 even if renamed to "Paul")
  orderIndex?: number; // Immutable canonical sort index (1..10)
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface UnitNode {
  id: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  name: string;
  code?: string; // Immutable identity code e.g. U1..U3 (stays U1 even if renamed to "Raju")
  orderIndex?: number; // Immutable canonical sort index (1..3)
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface MemberLocation {
  lat: number;
  lng: number;
  label?: string;
}

export interface MemberPhoto {
  fileId: string;
  fileName: string; // Saved in Google Drive with Member Name (e.g. "Tiragati Baby.jpg")
  url: string; // Full view URL (Drive)
  thumbnailUrl?: string; // Fast thumbnail URL
  folderId?: string;
  folderName?: string; // "Care (App)"
  mimeType?: string;
  size?: number;
  uploadedAt?: number;
  uploadedBy?: string;
}

export interface DriveConfig {
  webAppUrl: string;
  secretKey: string;
  folderName: string; // Default: "Care (App)"
  ownerEmail: string; // Default: "admin11008@gmail.com"
  folderId?: string;
  folderUrl?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface Member {
  id: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  name: string;
  lifeNumber?: string; // Alphanumeric Life Number connected to Member (e.g. "SNI-1042")
  position?: string;   // Overseer, Group Leader, Unit Leader, etc.
  title?: string;      // Elder, Elder(ess), Missionary, Deacon, Deacon(ess)
  memo?: string;       // Unlimited member memo (opened in fullscreen modal)
  photo?: MemberPhoto; // Member photo stored in Google Drive folder "Care (App)"
  order?: number; // Numeric order within Unit (1, 2, 3...)
  phone?: string;
  location?: MemberLocation;  // Location 1 (preserves all existing pins!)
  location2?: MemberLocation; // Location 2
  location3?: MemberLocation; // Location 3
  notes?: string;
  active?: boolean;
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface LeaderAssignment {
  level: HierarchyLevel;
  nodeId: string;
  nodeName: string;
  projectId?: string;
  areaId?: string;
  ageId?: string;
  groupId?: string;
}

export type UserRole = 'admin' | 'leader' | 'member' | 'pending';

export type InputWindowMode =
  | 'full_past'
  | 'selected_dates'
  | 'selected_month'
  | 'only_this_month'
  | 'last_and_this_week'
  | 'this_week'
  | 'today';

export interface InputWindowRule {
  mode: InputWindowMode;
  startDate?: string; // YYYY-MM-DD (used when mode === 'selected_dates')
  endDate?: string;   // YYYY-MM-DD (used when mode === 'selected_dates')
  monthKey?: string;  // YYYY-MM (used when mode === 'selected_month')
  updatedAt?: number;
  updatedBy?: string;
}

export interface CareUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  canAddMembers: boolean;
  canSignSJ?: boolean;
  canSignTeacher?: boolean;
  canSignLeader?: boolean;
  canSignOV?: boolean;
  assignments: LeaderAssignment[];
  lifeNumberViewMemberIds?: string[]; // Admin-granted specific member IDs (within assignments) for unmasked Life Number view
  linkedMemberId?: string; // Attached member record ID in `members` collection
  linkedMemberName?: string; // Cached display name from the attached member record
  inputRule?: InputWindowRule; // Optional per-leader override (inherits global config/inputWindow)
  status: 'active' | 'inactive';
  lastActiveAt?: number;
  createdAt?: number;
}

export type AttendanceSlot = 'T' | 'S1' | 'S2' | 'S3';

export type AttendanceCellValue = number | boolean | null;

export interface AttendanceDayEntry {
  T?: AttendanceCellValue;
  S1?: AttendanceCellValue;
  S2?: AttendanceCellValue;
  S3?: AttendanceCellValue;
}

export type PreachingCellValue = number | boolean | null;

export interface PreachingDayEntry {
  M?: PreachingCellValue;
  A?: PreachingCellValue;
  E?: PreachingCellValue;
}

export interface VisitLogItem {
  id: string;
  visitor1: string;
  visitor2: string;
  visitor3: string;
  unityVisit: boolean;
  subject: string; // Free-text visit notes
  studySubjectKey?: string;
  studySubjectLabel?: string;
  studyCategory?: string;
  studySectionLabel?: string;
  studyDate?: string;
  studyPreacherName?: string;
  linkedStudyId?: string;
  savedAt?: number;
}

export interface VisitWeekEntry {
  visitor1: string;
  visitor2: string;
  visitor3: string;
  unityVisit: boolean;
  subject: string; // Free-text visit notes (backwards compatible)
  studySubjectKey?: string;
  studySubjectLabel?: string;
  studyCategory?: string;
  studySectionLabel?: string;
  studyDate?: string;
  studyPreacherName?: string;
  linkedStudyId?: string;
  savedAt?: number;
  /** Multiple visits recorded in the same week (Visit #1, #2, #3, ...) */
  entries?: VisitLogItem[];
}

export interface MemberMonthRecord {
  id: string; // `${monthKey}_${memberId}`
  monthKey: string; // YYYY-MM
  memberId: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  attendance: Record<string, AttendanceDayEntry>; // key = YYYY-MM-DD
  sabbathSchool?: Record<string, boolean>; // key = W1..W5 (weekly Sabbath School tick)
  reasonNonattendance?: string;
  reasonAttendance?: string;
  tithe: Record<string, boolean>; // key = W1..W5
  preaching: Record<string, PreachingDayEntry>; // key = '1'..'31'
  visits?: Record<string, VisitWeekEntry>; // key = W1..W5
  updatedAt?: number;
  updatedBy?: string;
  updatedByName?: string;
}

export type AcademySlotKey =
  | 'm1'
  | 'm2'
  | 'm3'
  | 'teacher'
  | 'leader'
  | 'sj'
  | 'ov';

export interface AcademyRoleRoster {
  teacherMemberIds: string[];
  leaderMemberIds: string[];
  sjMemberIds: string[];
  ovMemberIds: string[];
  updatedAt?: number;
  updatedBy?: string;
}

export interface AcademySlotData {
  name: string;
  checked: boolean;
  checkedAt?: number | null;
}

export type AcademySubjectSlots = Partial<Record<AcademySlotKey, AcademySlotData>>;

export interface MemberAcademyRecord {
  memberId: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  elohim?: Record<string, AcademySubjectSlots>; // L1_S1..L5_S10, SM_S1..SM_S20
  preachingAcademy?: Record<string, AcademySubjectSlots>; // B1..B12
  updatedAt?: number;
  updatedBy?: string;
  updatedByName?: string;
}

export type MainTab =
  | 'home'
  | 'analytics'
  | 'dashboard'
  | 'input'
  | 'mission'
  | 'members'
  | 'cultivate'
  | 'admin';

export type CultivateSubTab = 'personal_recommendation';

export type RecommendationStatus = 'pending' | 'approved' | 'rejected';

export interface PositionRecommendation {
  id: string;
  memberId: string;
  memberName: string;
  lifeNumber?: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  currentPosition?: string;
  currentTitle?: string;
  appliedPosition: string;
  appliedTitle?: string;
  targetAreaName?: string;
  targetGroup?: string;
  targetUnit?: string;
  qualifications?: string[];
  strengths?: string;
  reason: string;
  status: RecommendationStatus;
  recommendedByUid: string;
  recommendedByName: string;
  adminNote?: string;
  reviewedAt?: number;
  reviewedBy?: string;
  reviewedByName?: string;
  createdAt?: number;
  updatedAt?: number;
}

export type TargetPeriod = 'monthly' | 'weekly' | 'selected_days';

export interface StudyCategoryDef {
  id: string;
  label: string;
  shortLabel?: string;
  builtIn?: boolean;
  createdAt?: number;
  createdBy?: string;
}

export interface CustomStudySubjectDef {
  id: string;
  categoryId: string;
  categoryLabel?: string;
  sectionLabel: string;
  subjectKey: string;
  subjectLabel: string;
  createdAt?: number;
  createdBy?: string;
}

export interface TargetTaskItem {
  id: string;
  type: 'visit' | 'study';
  title?: string; // Optional visit label or subject summary
  date?: string; // YYYY-MM-DD optional
  academy?: string;
  academyLabel?: string;
  sectionLabel?: string;
  subjectKey?: string;
  subjectLabel?: string;
  done: boolean;
  doneAt?: number;
  linkedStudyId?: string;
  linkedWeekKey?: string;
}

export interface StudyEntry {
  id: string;
  memberId: string;
  memberName: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  academy: string;
  academyLabel?: string;
  sectionLabel?: string;
  subjectKey: string;
  subjectLabel: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  preacherId?: string;
  preacherName?: string;
  note?: string;
  source?: 'study' | 'target';
  createdAt?: number;
  createdBy?: string;
  updatedAt?: number;
  updatedBy?: string;
  updatedByName?: string;
}

export type AttendanceSubView = 'input' | 'focus' | 'target';

export type AttendanceFocusBucket = '1w' | '2w' | '3w' | '4w';

export interface AttendanceTargetEntry {
  id: string; // `${monthKey}_${memberId}`
  monthKey: string; // YYYY-MM
  memberId: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  goalWorship?: number; // 1..4 optional target goal
  period?: TargetPeriod; // defaults to 'monthly'
  weekKey?: string; // e.g. 'W1'..'W5' when period === 'weekly'
  startDate?: string; // YYYY-MM-DD when period === 'selected_days'
  endDate?: string; // YYYY-MM-DD when period === 'selected_days'
  tasks?: TargetTaskItem[];
  note: string; // Leader note (0..1000 chars)
  createdAt?: number;
  createdBy?: string;
  updatedAt?: number;
  updatedBy?: string;
  updatedByName?: string;
}

export type CategoryTargetKey =
  | 'sabbath_school'
  | 'tithe'
  | 'preaching'
  | 'elohim'
  | 'preaching_academy'
  | 'study'
  | 'visit';

export type CategorySubView = 'input' | 'focus' | 'target';

export interface CategorySubViewRequest {
  view: CategorySubView;
  focusBucket?: string;
  targetPeriodFilter?: 'all' | 'W1' | 'W2' | 'W3' | 'W4' | 'W5' | 'selected_days';
  innerView?: string;
  ts: number;
}

export interface CategoryTargetEntry {
  id: string; // `${category}_${monthKey}_${memberId}`
  category: CategoryTargetKey;
  monthKey: string; // YYYY-MM
  memberId: string;
  projectId: string;
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
  goalValue?: number; // 1..100 (weeks, days, or %)
  period?: TargetPeriod; // defaults to 'monthly'
  weekKey?: string; // e.g. 'W1'..'W5' when period === 'weekly'
  startDate?: string; // YYYY-MM-DD when period === 'selected_days'
  endDate?: string; // YYYY-MM-DD when period === 'selected_days'
  tasks?: TargetTaskItem[];
  note: string; // Leader note (0..1000 chars)
  createdAt?: number;
  createdBy?: string;
  updatedAt?: number;
  updatedBy?: string;
  updatedByName?: string;
}

export type InputSubTab =
  | 'attendance'
  | 'sabbath_school'
  | 'tithe'
  | 'preaching'
  | 'elohim'
  | 'preaching_academy'
  | 'study'
  | 'visit';

export interface HierarchyState {
  projects: ProjectNode[];
  areas: AreaNode[];
  ages: AgeNode[];
  groups: GroupNode[];
  units: UnitNode[];
  members: Member[];
}
