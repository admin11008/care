import type { AcademySlotKey, MemberAcademyRecord } from '../types/care';

export const ACADEMY_SLOT_KEYS: AcademySlotKey[] = ['m1', 'm2', 'm3', 'sj', 'ov'];

export interface AcademySectionDef {
  id: string;
  label: string;
  shortLabel: string;
  items: { key: string; label: string }[];
}

export const ELOHIM_SECTIONS: AcademySectionDef[] = [
  {
    id: 'L1',
    label: 'Level 1',
    shortLabel: 'L1',
    items: [
      { key: 'L1_S1', label: '1-1 The Secret of the Forgiveness of Sins and Christ Ahnsahnghong' },
      { key: 'L1_S2', label: '1-2 The Savior of Each Age and the New Name' },
      { key: 'L1_S3', label: '1-3 The Tree of Life and Christ Ahnsahnghong' },
      { key: 'L1_S4', label: '1-4 Jerusalem Mother' },
      { key: 'L1_S5', label: '1-5 Heavenly Family and Earthly Family' },
      { key: 'L1_S6', label: '1-6 Keep the Sabbath Day Holy' },
      { key: 'L1_S7', label: '1-7 Passover, the Way to Eternal Life' },
      { key: 'L1_S8', label: '1-8 Cross-Reverence Is Idolatry' },
      { key: 'L1_S9', label: '1-9 Be Baptized Immediately' },
      { key: 'L1_S10', label: '1-10 The Bible Is Fact' },
    ],
  },
  {
    id: 'L2',
    label: 'Level 2',
    shortLabel: 'L2',
    items: [
      { key: 'L2_S1', label: '2-1 Whom Does the Bible Testify About?' },
      { key: 'L2_S2', label: '2-2 King David and Christ Ahnsahnghong' },
      { key: 'L2_S3', label: '2-3 God Who Built Zion' },
      { key: 'L2_S4', label: '2-4 Heavenly Wedding Banquet' },
      { key: 'L2_S5', label: "2-5 The History of Abraham's Family" },
      { key: 'L2_S6', label: '2-6 The Prophecy of Daniel 2, 7' },
      { key: 'L2_S7', label: '2-7 The Prophecy of Revelation 13' },
      { key: 'L2_S8', label: '2-8 The Prophecy of Revelation 17, 18' },
      { key: 'L2_S9', label: '2-9 The Law of Tithe' },
      { key: 'L2_S10', label: '2-10 The City of Refuge and the Earth' },
    ],
  },
  {
    id: 'L3',
    label: 'Level 3',
    shortLabel: 'L3',
    items: [
      { key: 'L3_S1', label: '3-1 The Trinity' },
      { key: 'L3_S2', label: '3-2 The Order of Melchizedek' },
      { key: 'L3_S3', label: '3-3 Mother, the Source of the Water of Life' },
      { key: 'L3_S4', label: '3-4 Weeds and Wheat' },
      { key: 'L3_S5', label: "3-5 The Church Bought With God's Own Blood" },
      { key: 'L3_S6', label: '3-6 What Is the Gospel?' },
      { key: 'L3_S7', label: '3-7 You Shall Have No Other Gods Before Me' },
      { key: 'L3_S8', label: "3-8 The Work of God's putting a Seal" },
      { key: 'L3_S9', label: '3-9 The Book of Life' },
      { key: 'L3_S10', label: '3-10 The Soul Exists' },
    ],
  },
  {
    id: 'L4',
    label: 'Level 4',
    shortLabel: 'L4',
    items: [
      { key: 'L4_S1', label: '4-1 The Church Established by the Root of David' },
      { key: 'L4_S2', label: '4-2 The Last Adam and Christ Ahnsahnghong' },
      { key: 'L4_S3', label: '4-3 The Bible Is a Book of Prophecy' },
      { key: 'L4_S4', label: '4-4 What Day of the Week Is the Biblical Sabbath?' },
      { key: 'L4_S5', label: '4-5 The True Meaning of the Passover' },
      { key: 'L4_S6', label: '4-6 The Law of Moses and the Law of Christ' },
      { key: 'L4_S7', label: '4-7 Moses and Jesus (Meaning of the Cross)' },
      { key: 'L4_S8', label: '4-8 Who Are False Prophets?' },
      { key: 'L4_S9', label: '4-9 Blessings Through Tithing' },
      { key: 'L4_S10', label: '4-10 About Food' },
    ],
  },
  {
    id: 'L5',
    label: 'Level 5',
    shortLabel: 'L5',
    items: [
      { key: 'L5_S1', label: '5-1 The Words of God Are Absolute' },
      { key: 'L5_S2', label: '5-2 Apart From Me, You Can Do Nothing' },
      { key: 'L5_S3', label: '5-3 The Commands of God and the Rules of Men' },
      { key: 'L5_S4', label: '5-4 Watch Out for False Prophets' },
      { key: 'L5_S5', label: '5-5 The Reign of God and the Reign of the Devil' },
      { key: 'L5_S6', label: '5-6 The Law of Life and the Law of Death' },
      { key: 'L5_S7', label: "5-7 Jesus' Second Coming and the Last Judgment" },
      { key: 'L5_S8', label: '5-8 Coming on the Clouds' },
      { key: 'L5_S9', label: '5-9 The Lesson From the Fig Tree' },
      { key: 'L5_S10', label: "5-10 God's Coming From the East" },
    ],
  },
  {
    id: 'SM1',
    label: 'Staff of Moses · Part 1',
    shortLabel: 'SM Part 1',
    items: [
      { key: 'SM_S1', label: '1-1 Two Meanings of the Wife of Christ' },
      { key: 'SM_S2', label: '1-2 False Insistence: The Bride in Rev 22:17 Indicates the Church [Saints]' },
      { key: 'SM_S3', label: '1-3 False Insistence: The Bride of the Lamb in Rev 19:7 Indicates the Church [Saints]' },
      { key: 'SM_S4', label: '1-4 False Insistence: The "Us" in Ge 1:26 Refers to the Triune God' },
      { key: 'SM_S5', label: '1-5 False Insistence: God Cannot Be Two because the Bible Says God Is One' },
      { key: 'SM_S6', label: '1-6 False Insistence: God Cannot Come as a Man' },
      { key: 'SM_S7', label: '1-7 False Insistence: Christ Should Perform Miraculous Signs' },
      { key: 'SM_S8', label: '1-8 False Insistence: They Cannot Believe in God because They Cannot See Him' },
      { key: 'SM_S9', label: '1-9 False Insistence: The Bible Is Just a Book Written by Men' },
      { key: 'SM_S10', label: '1-10 False Insistence: We Can Be Saved Only by Faith' },
    ],
  },
  {
    id: 'SM2',
    label: 'Staff of Moses · Part 2',
    shortLabel: 'SM Part 2',
    items: [
      { key: 'SM_S11', label: "2-1 False Insistence: Deeds Have Nothing to Do with Salvation Just as in the Case of the Robber on Jesus' Right Side" },
      { key: 'SM_S12', label: '2-2 History of the Abolishment of the Passover of the New Covenant' },
      { key: 'SM_S13', label: '2-3 Origin of Sunday Service' },
      { key: 'SM_S14', label: "2-4 False Insistence: Sunday Service Is Based on Jesus' Resurrection and the Holy Spirit's Descent" },
      { key: 'SM_S15', label: '2-5 False Insistence: The Early Church Worshiped and Gave Offerings on Sunday' },
      { key: 'SM_S16', label: "2-6 False Insistence: The Early Church Kept Sunday as the Lord's Day" },
      { key: 'SM_S17', label: '2-7 False Insistence: The Early Church Had the Holy Supper on Sunday' },
      { key: 'SM_S18', label: '2-8 False Insistence: The Sabbath and the Feasts Were Abolished (Quoting Hos 2:11)' },
      { key: 'SM_S19', label: '2-9 False Insistence: The Sabbath and the Feasts Were Abolished (Quoting Col 2:16)' },
      { key: 'SM_S20', label: '2-10 False Insistence: The Sabbath and the Feasts Were Abolished (Quoting Gal 4:10)' },
    ],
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
