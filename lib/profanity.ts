/**
 * ตรวจคำหยาบ (ไทย / อังกฤษ / จีน) เพื่อไฮไลต์ในหน้า Preview ของแอดมิน
 *
 * หลักการ: ใช้รายการคำ + regex ที่ระวังคำที่ "มีคำหยาบเป็นส่วนหนึ่ง" ของคำปกติ
 * เช่น ห่า (ห่าง/ห่าน), สัส (สัสดี), แม่ง (แม่งาน), เชี่ย (เชี่ยวชาญ/น้ำเชี่ยว)
 * ภาษาไทยไม่มีช่องว่างคั่นคำ จึงเลี่ยงคำสั้นที่กำกวมมาก (เช่น "กู", "หี" ที่ติดกับตัวอักษรอื่น)
 * เป็นเพียงตัวช่วยชี้จุดให้แอดมิน ไม่ใช่ตัวตัดสิน — ปรับรายการได้ที่ไฟล์นี้
 */

const NOT_THAI = "(?<![\\u0E00-\\u0E7F])";
const NOT_THAI_AFTER = "(?![\\u0E00-\\u0E7F])";
const NOT_THAI_CONSONANT_AFTER = "(?![\\u0E01-\\u0E2E])";

const THAI_PATTERNS = [
  "เหี้ย",
  "ควย",
  "เย็ด",
  "เชี่ย(?!ว)",
  "สัส(?!ดี)",
  "แม่ง(?!าน)",
  "มึง",
  `ห่า${NOT_THAI_CONSONANT_AFTER}`,
  "ตอแหล",
  "ระยำ",
  "ส้นตีน",
  "ชาติหมา",
  "กระหรี่",
  "อีดอก",
  "ดอกทอง",
  "ไอ้สัตว์",
  "อีสัตว์",
  "ไอ้เวร",
  "อีเวร",
  "ไอ้หมา",
  "อีหมา",
  "ไอ้ควาย",
  "ไอ้ฟาย",
  "ปากหมา",
  "ชิบหาย",
  "ฉิบหาย",
  "สถุล",
  "แตด",
  "จิ๋ม",
  `${NOT_THAI}หี${NOT_THAI_AFTER}`,
];

const ENGLISH_PATTERNS = [
  "\\bmotherfuck\\w*",
  "\\bfuck\\w*",
  "\\bbullshit\\w*",
  "\\bshit\\w*",
  "\\bbitch\\w*",
  "\\basshole\\w*",
  "\\bass\\b",
  "\\bdick(?:head)?s?\\b",
  "\\bcunt\\w*",
  "\\bbastard\\w*",
  "\\bpussy\\b",
  "\\bwhore\\w*",
  "\\bslut\\w*",
  "\\bwank\\w*",
  "\\bnigger\\w*",
  "\\bfaggot\\w*",
];

const CHINESE_PATTERNS = [
  "他妈的",
  "他媽的",
  "妈的",
  "媽的",
  "操你",
  "我操",
  "肏",
  "傻逼",
  "傻屄",
  "傻B",
  "煞笔",
  "草泥马",
  "草泥馬",
  "王八蛋",
  "狗日的",
  "婊子",
  "贱人",
  "賤人",
  "卧槽",
  "臥槽",
  "滚蛋",
  "滾蛋",
];

const PROFANITY_SOURCE = [
  ...THAI_PATTERNS,
  ...ENGLISH_PATTERNS,
  ...CHINESE_PATTERNS,
].join("|");

export interface ProfanityMatch {
  start: number;
  end: number;
  word: string;
}

export interface ProfanityAlert {
  hasProfanity: boolean;
  count: number;
  /** คำที่พบ เรียงจากพบบ่อยสุด (สูงสุด 8 คำ) */
  items: { word: string; count: number }[];
  /** ข้อความสำหรับแสดงบนป้ายเตือน */
  headline: string;
}

/** หาตำแหน่งคำหยาบทั้งหมดในข้อความ (ใช้ regex ใหม่ทุกครั้งเพื่อไม่ให้ lastIndex ค้าง) */
export function findProfanity(text: string, limit = 5000): ProfanityMatch[] {
  if (!text) return [];
  const regex = new RegExp(PROFANITY_SOURCE, "giu");
  const matches: ProfanityMatch[] = [];
  for (const match of text.matchAll(regex)) {
    const start = match.index ?? 0;
    matches.push({ start, end: start + match[0].length, word: match[0] });
    if (matches.length >= limit) break;
  }
  return matches;
}

export function scanProfanity(text: string): ProfanityAlert {
  const matches = findProfanity(text);
  if (matches.length === 0) {
    return { hasProfanity: false, count: 0, items: [], headline: "" };
  }

  const tally = new Map<string, number>();
  for (const match of matches) {
    const key = match.word.toLowerCase();
    tally.set(key, (tally.get(key) ?? 0) + 1);
  }
  const items = [...tally.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const preview = items
    .slice(0, 3)
    .map((item) => `“${item.word}” ×${item.count}`)
    .join(", ");

  return {
    hasProfanity: true,
    count: matches.length,
    items,
    headline: `พบคำหยาบ ${matches.length.toLocaleString("en-US")} จุด: ${preview}${
      items.length > 3 ? " และอื่นๆ" : ""
    }`,
  };
}
