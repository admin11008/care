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

export interface ReasonOption {
  code: string;
  mainItem: string;
  label: string;
}

export interface ReasonCategoryGroup {
  id: string;
  title: string;
  headerCls: string;
  badgeCls: string;
  options: ReasonOption[];
}

export const NON_ATTENDANCE_REASON_GROUPS: ReasonCategoryGroup[] = [
  {
    id: 'unable_to_visit',
    title: 'Unable to Visit',
    headerCls: 'bg-sky-900 text-sky-50',
    badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
    options: [
      { code: '201', mainItem: 'Time', label: 'No time to visit him/her' },
      { code: '202', mainItem: 'Distance', label: 'Moving to another region' },
      { code: '203', mainItem: 'Distance', label: 'Living far away from Zion' },
      { code: '204', mainItem: 'Phone', label: 'Changing his/her phone number' },
    ],
  },
  {
    id: 'word',
    title: 'Word',
    headerCls: 'bg-indigo-950 text-indigo-50',
    badgeCls: 'bg-indigo-100 border-indigo-400 text-indigo-900',
    options: [
      { code: '211', mainItem: 'Lack of Interest', label: 'Rejecting religion itself' },
      { code: '212', mainItem: 'Lack of Interest', label: 'Distrust in the Bible' },
      { code: '213', mainItem: 'Lack of Interest', label: 'Lack of faith in God' },
      { code: '214', mainItem: 'Lack of Interest', label: 'Denying the existence of the soul' },
      { code: '215', mainItem: 'Lack of Interest', label: 'Having no hope for salvation' },
      { code: '216', mainItem: 'Lack of Discernment', label: "Lack of understanding of God's word" },
      { code: '217', mainItem: 'Lack of Discernment', label: 'Unable to understand the basic truths' },
      { code: '218', mainItem: 'Lack of Discernment', label: 'Unable to reject false doctrines' },
      {
        code: '219',
        mainItem: 'Lack of Discernment',
        label: 'Blind rejection toward the fact that our church is different from other churches',
      },
      { code: '220', mainItem: 'Lack of Guidance', label: "The leader's lack of ability to teach God's word" },
    ],
  },
  {
    id: 'persecution',
    title: 'Persecution',
    headerCls: 'bg-rose-950 text-rose-50',
    badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
    options: [
      { code: '231', mainItem: 'Spouse', label: 'Hating religion itself' },
      { code: '232', mainItem: 'Spouse', label: 'Having another religion' },
      { code: '233', mainItem: 'Spouse', label: 'Hating Christian denominations' },
      {
        code: '234',
        mainItem: 'Spouse',
        label: 'Thinking he/she has been neglectful of his/her family since he/she received the truth',
      },
      { code: '235', mainItem: 'Spouse', label: 'Persecution occurred while preaching to his/her spouse.' },
      { code: '236', mainItem: 'Parents & Siblings', label: 'Hating religion itself' },
      { code: '237', mainItem: 'Parents & Siblings', label: 'Having other religions' },
      { code: '238', mainItem: 'Parents & Siblings', label: 'Hating Christian denominations' },
      {
        code: '239',
        mainItem: 'Parents & Siblings',
        label: 'Thinking that he/she has been neglectful of his/her family since he/she received the truth',
      },
      {
        code: '240',
        mainItem: 'Parents & Siblings',
        label: 'Persecution occurred while preaching to his/her parents or siblings.',
      },
      { code: '241', mainItem: 'Parents & Siblings', label: "Persecution from his/her spouse's parents" },
    ],
  },
  {
    id: 'slander_hindrance',
    title: 'Slander / Hindrance',
    headerCls: 'bg-amber-900 text-amber-50',
    badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
    options: [
      { code: '251', mainItem: 'Neighbors', label: 'Persecution from relatives' },
      { code: '252', mainItem: 'Neighbors', label: 'Persecution from neighbors' },
      { code: '253', mainItem: 'Neighbors', label: 'Persecution from colleagues and friends' },
      { code: '254', mainItem: 'Other Religion', label: 'Persecution from his/her previous church' },
      { code: '255', mainItem: 'Other Religion', label: 'Persecution from other churches' },
      { code: '256', mainItem: 'Media', label: 'Slander through Internet resources' },
      { code: '257', mainItem: 'Media', label: 'Slander through TV and publications' },
      { code: '258', mainItem: 'Media', label: 'Slander through fliers' },
    ],
  },
  {
    id: 'temptation',
    title: 'Temptation',
    headerCls: 'bg-purple-950 text-purple-50',
    badgeCls: 'bg-purple-100 border-purple-400 text-purple-900',
    options: [
      { code: '271', mainItem: 'Personal Character', label: 'Due to his/her character' },
      { code: '272', mainItem: 'Personal Character', label: 'Due to anxieties of life' },
      { code: '273', mainItem: 'Personal Character', label: 'Due to resistance toward group/unit systems' },
      { code: '274', mainItem: 'Personal Character', label: 'Due to the lust of the flesh' },
      { code: '275', mainItem: 'Personal Character', label: 'Due to the deceitfulness of wealth' },
      { code: '276', mainItem: 'Personal Character', label: 'Due to discord with his/her spouse' },
      { code: '277', mainItem: 'Interpersonal Relationship', label: 'Due to discord with other members' },
      { code: '278', mainItem: 'Interpersonal Relationship', label: 'Due to discord with his/her unit leader' },
      { code: '279', mainItem: 'Interpersonal Relationship', label: 'Due to discord with his/her group leader' },
      { code: '280', mainItem: 'Interpersonal Relationship', label: 'Due to discord with pastoral staff wives' },
      { code: '281', mainItem: 'Interpersonal Relationship', label: 'Due to discord with the overseer' },
      {
        code: '282',
        mainItem: 'Interpersonal Relationship',
        label: 'Due to a financial guarantee for other members or a material transaction with them',
      },
      { code: '283', mainItem: 'Lack of Understanding', label: 'Due to a title or position' },
      {
        code: '284',
        mainItem: 'Lack of Understanding',
        label: 'Due to a feeling of pressure or resistance toward regular worship services',
      },
      {
        code: '285',
        mainItem: 'Lack of Understanding',
        label: 'Due to a feeling of pressure or resistance toward an exhortation to attend worship',
      },
      { code: '286', mainItem: 'Lack of Understanding', label: 'Due to tithes and offerings' },
      { code: '287', mainItem: 'Lack of Understanding', label: 'Due to disappointment about the small size of the church' },
    ],
  },
  {
    id: 'circumstances',
    title: 'Circumstances',
    headerCls: 'bg-emerald-950 text-emerald-50',
    badgeCls: 'bg-emerald-100 border-emerald-400 text-emerald-900',
    options: [
      { code: '301', mainItem: 'Personal Affairs', label: 'Childbirth' },
      { code: '302', mainItem: 'Personal Affairs', label: 'Time gap due to the change of his/her manager/leader' },
      { code: '303', mainItem: 'Personal Affairs', label: 'Health deterioration' },
      { code: '304', mainItem: 'Personal Affairs', label: 'Participation in sexual immorality and a sacrifice to demons' },
      { code: '305', mainItem: 'Personal Affairs', label: 'His/her working hours overlap with worship times.' },
      { code: '306', mainItem: 'Personal Affairs', label: 'Going on a vacation or business trip, or traveling somewhere' },
      { code: '307', mainItem: 'Personal Affairs', label: 'Family event' },
      { code: '308', mainItem: 'Personal Affairs', label: 'Attending classes at school' },
    ],
  },
  {
    id: 'other',
    title: 'Other',
    headerCls: 'bg-slate-900 text-slate-50',
    badgeCls: 'bg-slate-200 border-slate-400 text-slate-900',
    options: [
      { code: '311', mainItem: 'Other', label: 'Unknown' },
      { code: '312', mainItem: 'Other', label: 'Write other reasons.' },
      { code: '313', mainItem: 'Other', label: 'Not applicable' },
    ],
  },
];

export const NON_ATTENDANCE_REASON_MAP = new Map<string, { category: string; mainItem: string; label: string; badgeCls: string }>();
NON_ATTENDANCE_REASON_GROUPS.forEach((g) => {
  g.options.forEach((o) => {
    NON_ATTENDANCE_REASON_MAP.set(o.code, {
      category: g.title,
      mainItem: o.mainItem,
      label: o.label,
      badgeCls: g.badgeCls,
    });
  });
});

export const NON_ATTENDANCE_REASONS: string[] = NON_ATTENDANCE_REASON_GROUPS.flatMap((g) =>
  g.options.map((o) => o.code)
);

/** Ready to populate when user shares the "Reason for Attendance" list */
export const ATTENDANCE_REASON_GROUPS: ReasonCategoryGroup[] = [];
export const ATTENDANCE_REASONS: string[] = [];

export function getReasonCodeMeta(
  value: string | undefined,
  groups: ReasonCategoryGroup[]
): { code: string; label: string; category: string; mainItem: string; badgeCls: string } | null {
  if (!value || !value.trim()) return null;
  const code = value.trim().split(/[\s:]/)[0];
  for (const g of groups) {
    const opt = g.options.find((o) => o.code === code);
    if (opt) {
      return {
        code: opt.code,
        label: opt.label,
        category: g.title,
        mainItem: opt.mainItem,
        badgeCls: g.badgeCls,
      };
    }
  }
  return null;
}
