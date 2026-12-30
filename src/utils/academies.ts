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

export const PREACHING_ACADEMY_SECTIONS: AcademySectionDef[] = [
  {
    id: 'B1',
    label: 'Book 1',
    shortLabel: 'B1',
    items: [
      { key: 'B1_S1', label: '1-1 God Refers to Himself as "Us"' },
      { key: 'B1_S2', label: '1-2 God the Mother Testified by All Creatures' },
      { key: 'B1_S3', label: '1-3 God the Father & God the Mother' },
      { key: 'B1_S4', label: '1-4 Spirit & Bride' },
      { key: 'B1_S5', label: '1-5 Elohim & God the Mother' },
      { key: 'B1_S6', label: '1-6 God the Father and Mother Working Together since the Creation' },
      { key: 'B1_S7', label: '1-7 Bride in the Heavenly Wedding Banquet' },
      { key: 'B1_S8', label: '1-8 Why Do They Not Know God the Mother?' },
      { key: 'B1_S9', label: '1-9 The Bible Testifies that the Sabbath Is Saturday' },
      { key: 'B1_S10', label: '1-10 Jesus and the Apostles Kept the Sabbath Day' },
    ],
  },
  {
    id: 'B2',
    label: 'Book 2',
    shortLabel: 'B2',
    items: [
      { key: 'B2_S1', label: '2-1 The Sabbath Day Must Be Kept until the End of the Age' },
      { key: 'B2_S2', label: '2-2 The Ten Commandments & the Sabbath Day' },
      { key: 'B2_S3', label: '2-3 The Old Covenant Sabbath & the New Covenant Sabbath' },
      { key: 'B2_S4', label: '2-4 Those Who Take Away the Sabbath and Add Sunday' },
      { key: 'B2_S5', label: '2-5 Sunday Worship, a Different Gospel' },
      { key: 'B2_S6', label: '2-6 Sunday Law & Sun-god Worship' },
      { key: 'B2_S7', label: '2-7 Goal of Faith & the Passover' },
      { key: 'B2_S8', label: '2-8 The Last Supper & the Passover' },
      { key: 'B2_S9', label: '2-9 Jesus and the Apostles Kept the Passover' },
      { key: 'B2_S10', label: '2-10 The Old Covenant Passover & the New Covenant Passover' },
    ],
  },
  {
    id: 'B3',
    label: 'Book 3',
    shortLabel: 'B3',
    items: [
      { key: 'B3_S1', label: '3-1 Melchizedek & the Passover' },
      { key: 'B3_S2', label: '3-2 God’s People & the Passover of the New Covenant' },
      { key: 'B3_S3', label: '3-3 Everlasting Covenant & Judgment Day' },
      { key: 'B3_S4', label: '3-4 The Last Disaster & the Blood of the Passover Lamb' },
      { key: 'B3_S5', label: '3-5 The Passover That Destroys Other Gods' },
      { key: 'B3_S6', label: '3-6 The Passover That Enables Us to Love God with All Our Heart' },
      { key: 'B3_S7', label: '3-7 The Church of God' },
      { key: 'B3_S8', label: '3-8 Regulation of Veil' },
      { key: 'B3_S9', label: '3-9 The Second Commandment & the Cross' },
      { key: 'B3_S10', label: '3-10 Church History & Introduction of the Cross' },
    ],
  },
  {
    id: 'B4',
    label: 'Book 4',
    shortLabel: 'B4',
    items: [
      { key: 'B4_S1', label: '4-1 Origin of Christmas' },
      { key: 'B4_S2', label: '4-2 Origin of Christmas & Church History' },
      { key: 'B4_S3', label: '4-3 Easter & Wrong Customs' },
      { key: 'B4_S4', label: '4-4 Law of Christ' },
      { key: 'B4_S5', label: '4-5 Those Who Keep God’s Commandments' },
      { key: 'B4_S6', label: '4-6 Ten Commandments & Feasts' },
      { key: 'B4_S7', label: '4-7 Zion Where God’s Feasts Are Celebrated' },
      { key: 'B4_S8', label: '4-8 Name of the Holy Spirit' },
      { key: 'B4_S9', label: '4-9 Jesus’ Second Coming Before the Last Judgment' },
      { key: 'B4_S10', label: '4-10 Days of Noah & Days of Lot' },
    ],
  },
  {
    id: 'B5',
    label: 'Book 5',
    shortLabel: 'B5',
    items: [
      { key: 'B5_S1', label: '5-1 Reasons for Jesus’ Second Coming in the Flesh' },
      { key: 'B5_S2', label: '5-2 The Perfect Reformation' },
      { key: 'B5_S3', label: '5-3 The Root of David' },
      { key: 'B5_S4', label: '5-4 God Coming as a Stumbling Stone' },
      { key: 'B5_S5', label: '5-5 Jesus’ Life & Environment' },
      { key: 'B5_S6', label: '5-6 God’s People Who Have Overcome Satan’s Temptations and Received Christ' },
      { key: 'B5_S7', label: '5-7 Life as Strangers & Heavenly Home' },
      { key: 'B5_S8', label: '5-8 Angels Who Sinned & Human Beings' },
      { key: 'B5_S9', label: '5-9 Parable of the One Hundred Sheep' },
      { key: 'B5_S10', label: '5-10 Jesus’ Soul & Our Souls' },
    ],
  },
  {
    id: 'B6',
    label: 'Book 6',
    shortLabel: 'B6',
    items: [
      { key: 'B6_S1', label: '6-1 The Trinity' },
      { key: 'B6_S2', label: '6-2 The Savior of Each Age & the New Name' },
      { key: 'B6_S3', label: "6-3 Jesus' Second Coming & the Last Judgment" },
      { key: 'B6_S4', label: '6-4 Coming on the Clouds' },
      { key: 'B6_S5', label: '6-5 The Lesson From the Fig Tree' },
      { key: 'B6_S6', label: '6-6 The Tree of Life and Christ Ahnsahnghong' },
      { key: 'B6_S7', label: '6-7 King David and Christ Ahnsahnghong' },
      { key: 'B6_S8', label: '6-8 God Who Built Zion' },
      { key: 'B6_S9', label: '6-9 The Order of Melchizedek' },
      { key: 'B6_S10', label: '6-10 The Secret of the Forgiveness of Sins and Christ Ahnsahnghong' },
    ],
  },
  {
    id: 'B7',
    label: 'Book 7',
    shortLabel: 'B7',
    items: [
      { key: 'B7_S1', label: '7-1 Heavenly Family & Earthly Family' },
      { key: 'B7_S2', label: '7-2 Jerusalem Mother' },
      { key: 'B7_S3', label: '7-3 Heavenly Wedding Banquet' },
      { key: 'B7_S4', label: "7-4 The History of Abraham's Family" },
      { key: 'B7_S5', label: '7-5 Mother, the Source of the Water of Life' },
      { key: 'B7_S6', label: '7-6 Weeds and Wheat' },
      { key: 'B7_S7', label: '7-7 What Is the Gospel?' },
      { key: 'B7_S8', label: '7-8 Whom Does the Bible Testify About?' },
      { key: 'B7_S9', label: '7-9 The Bible Is Fact' },
      { key: 'B7_S10', label: '7-10 The Bible Is a Book of Prophecy' },
    ],
  },
  {
    id: 'B8',
    label: 'Book 8',
    shortLabel: 'B8',
    items: [
      { key: 'B8_S1', label: '8-1 Keep the Sabbath Day Holy' },
      { key: 'B8_S2', label: '8-2 Passover' },
      { key: 'B8_S3', label: '8-3 The Work of God’s Putting a Seal' },
      { key: 'B8_S4', label: '8-4 God’s Coming From the East' },
      { key: 'B8_S5', label: '8-5 Cross-Reverence Is Idolatry' },
      { key: 'B8_S6', label: '8-6 Be Baptized Immediately' },
      { key: 'B8_S7', label: '8-7 The City of Refuge and the Earth' },
      { key: 'B8_S8', label: '8-8 The Law of Tithe' },
      { key: 'B8_S9', label: '8-9 The Book of Life' },
      { key: 'B8_S10', label: '8-10 The Soul Exists' },
    ],
  },
];

const PREACHING_ACADEMY_KEY_SET = new Set(
  PREACHING_ACADEMY_SECTIONS.flatMap((s) => s.items.map((it) => it.key))
);

export const ELOHIM_TOTAL_SUBJECTS = 70; // 5 levels * 10 + Staff of Moses Part 1 (10) + Part 2 (10)
export const ELOHIM_TOTAL_SLOTS = ELOHIM_TOTAL_SUBJECTS * 5; // 350

export const PREACHING_ACADEMY_TOTAL_SUBJECTS = 80; // 8 books * 10
export const PREACHING_ACADEMY_TOTAL_SLOTS = PREACHING_ACADEMY_TOTAL_SUBJECTS * 5; // 400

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
    Object.entries(record.preachingAcademy).forEach(([key, slots]) => {
      if (!slots || !PREACHING_ACADEMY_KEY_SET.has(key)) return;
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
