/**
 * สแกนภาษา/ชุดอักษรในข้อความ เพื่อแจ้งแอดมิน "ก่อน" อนุมัติ
 * ภาษาที่อนุญาต: ไทย, อังกฤษ (อักษรละติน) — ภาษาจีน (Han) ถูกแจ้งเตือนด้วย
 * ตรวจจากชุดอักษร Unicode ของข้อความทั้งหมด (ไม่ตัดความยาว) จึงไม่ขึ้นกับ AI
 * ข้อจำกัด: ภาษาที่ใช้อักษรละติน (อินโดนีเซีย/สเปน ฯลฯ) แยกจากอังกฤษด้วยชุดอักษรไม่ได้
 *          ระบบจึงตรวจเฉพาะที่มีตัวอักษรเฉพาะ (เช่น เวียดนาม, é ñ ü ß) และให้ AI ช่วยตรวจส่วนที่เหลือ
 */

import { findProfanity } from "@/lib/profanity";
import { findSpam } from "@/lib/spamScan";

export interface LanguageAlertItem {
  code: string;
  label: string;
  count: number;
  /** สัดส่วนของตัวอักษร (letters) ทั้งหมด หน่วย % ปัดทศนิยม 1 ตำแหน่ง */
  percent: number;
  samples: string[];
}

export interface LanguageAlert {
  hasForeign: boolean;
  items: LanguageAlertItem[];
  scannedLetters: number;
  /** ข้อความสั้นสำหรับแสดงบนป้ายเตือน */
  headline: string;
}

interface ScriptRule {
  code: string;
  label: string;
  pattern: RegExp; // ตรวจทีละตัวอักษร
  run: RegExp; // ดึงตัวอย่างเป็นช่วง
}

function rule(code: string, label: string, script: string): ScriptRule {
  return {
    code,
    label,
    pattern: new RegExp(`\\p{Script=${script}}`, "u"),
    run: new RegExp(
      `\\p{Script=${script}}[\\p{Script=${script}}\\s'’\\-.,!?]{0,40}`,
      "gu"
    ),
  };
}

const FOREIGN_RULES: ScriptRule[] = [
  rule("zh", "จีน/คันจิ (อักษรฮั่น)", "Han"),
  rule("ja-kana", "ญี่ปุ่น (ฮิรางานะ/คาตาคานะ)", "Hiragana"),
  rule("ja-kana", "ญี่ปุ่น (ฮิรางานะ/คาตาคานะ)", "Katakana"),
  rule("ko", "เกาหลี (ฮันกึล)", "Hangul"),
  rule("ru", "รัสเซีย/ซีริลลิก", "Cyrillic"),
  rule("ar", "อาหรับ", "Arabic"),
  rule("he", "ฮีบรู", "Hebrew"),
  rule("hi", "เทวนาครี (ฮินดี ฯลฯ)", "Devanagari"),
  rule("bn", "เบงกาลี", "Bengali"),
  rule("ta", "ทมิฬ", "Tamil"),
  rule("lo", "ลาว", "Lao"),
  rule("km", "เขมร", "Khmer"),
  rule("my", "พม่า", "Myanmar"),
  rule("el", "กรีก", "Greek"),
  rule("ka", "จอร์เจีย", "Georgian"),
  rule("hy", "อาร์เมเนีย", "Armenian"),
  rule("si", "สิงหล", "Sinhala"),
  rule("bo", "ทิเบต", "Tibetan"),
];

const THAI = /\p{Script=Thai}/u;
const LATIN = /\p{Script=Latin}/u;
const LETTER = /\p{L}/u;
// อักษรละตินที่ใช้เฉพาะเวียดนาม
const VIETNAMESE_ONLY = /[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴỶỸ]/;
// อักษรละตินมีเครื่องหมายที่ไม่ใช่เวียดนาม (สเปน/ฝรั่งเศส/เยอรมัน/โปรตุเกส ฯลฯ)
const LATIN_DIACRITIC = /[àáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿßœÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞŸŒ]/;

/** ถ้าพบตัวอักษรเฉพาะน้อยกว่านี้ จะถือเป็นตัวอักษรเดี่ยวๆ (เช่น ชื่อ/คำยืม) แต่ยังแจ้งเป็น "เล็กน้อย" */
const MIN_LATIN_DIACRITIC_TO_FLAG = 6;

function collectSamples(text: string, run: RegExp, limit = 3): string[] {
  const samples: string[] = [];
  for (const match of text.matchAll(run)) {
    const sample = match[0].replace(/\s+/g, " ").trim().slice(0, 40);
    if (sample && !samples.includes(sample)) samples.push(sample);
    if (samples.length >= limit) break;
  }
  return samples;
}

function collectLatinSamples(text: string, pattern: RegExp, limit = 3): string[] {
  const samples: string[] = [];
  const words = text.match(/[\p{Script=Latin}'’\-]+/gu) ?? [];
  for (const word of words) {
    if (pattern.test(word) && !samples.includes(word)) {
      samples.push(word.slice(0, 40));
      if (samples.length >= limit) break;
    }
  }
  return samples;
}

export function scanLanguages(text: string): LanguageAlert {
  const counts = new Map<string, { label: string; count: number; rule?: ScriptRule }>();
  let letters = 0;
  let vietnamese = 0;
  let latinDiacritic = 0;

  for (const ch of text) {
    if (!LETTER.test(ch)) continue;
    letters += 1;

    if (THAI.test(ch)) continue;

    if (LATIN.test(ch)) {
      if (VIETNAMESE_ONLY.test(ch)) vietnamese += 1;
      else if (LATIN_DIACRITIC.test(ch)) latinDiacritic += 1;
      continue;
    }

    const matched = FOREIGN_RULES.find((r) => r.pattern.test(ch));
    const code = matched?.code ?? "other";
    const label = matched?.label ?? "ภาษา/อักษรอื่นที่ไม่รู้จัก";
    const entry = counts.get(code) ?? { label, count: 0, rule: matched };
    entry.count += 1;
    counts.set(code, entry);
  }

  const items: LanguageAlertItem[] = [];
  const percentOf = (count: number) =>
    letters > 0 ? Math.round((count / letters) * 1000) / 10 : 0;

  for (const [code, entry] of counts) {
    const samples =
      code === "ja-kana"
        ? collectSamples(
            text,
            /[\p{Script=Hiragana}\p{Script=Katakana}ー][\p{Script=Hiragana}\p{Script=Katakana}ー\s]{0,40}/gu
          )
        : entry.rule
          ? collectSamples(text, entry.rule.run)
          : collectSamples(text, /[^\p{Script=Thai}\p{Script=Latin}\p{Script=Han}\P{L}]+/gu);
    items.push({
      code,
      label: entry.label,
      count: entry.count,
      percent: percentOf(entry.count),
      samples,
    });
  }

  if (vietnamese > 0) {
    items.push({
      code: "vi",
      label: "เวียดนาม (อักษรละติน)",
      count: vietnamese,
      percent: percentOf(vietnamese),
      samples: collectLatinSamples(text, VIETNAMESE_ONLY),
    });
  }

  if (latinDiacritic >= MIN_LATIN_DIACRITIC_TO_FLAG) {
    items.push({
      code: "latin-other",
      label: "ภาษาอื่นที่ใช้อักษรละติน (เช่น สเปน/ฝรั่งเศส/เยอรมัน/โปรตุเกส)",
      count: latinDiacritic,
      percent: percentOf(latinDiacritic),
      samples: collectLatinSamples(text, LATIN_DIACRITIC),
    });
  }

  items.sort((a, b) => b.count - a.count);

  const hasForeign = items.length > 0;
  const headline = hasForeign
    ? `พบภาษาอื่นนอกเหนือไทย/อังกฤษ: ${items
        .slice(0, 3)
        .map((item) => `${item.label.split(" (")[0]} ${item.count.toLocaleString("en-US")} ตัวอักษร`)
        .join(", ")}${items.length > 3 ? " และอื่นๆ" : ""}`
    : "";

  return { hasForeign, items, scannedLetters: letters, headline };
}

export type SegmentKind = "normal" | "foreign" | "spam" | "profanity";

export interface TextSegment {
  text: string;
  /** true เมื่อเป็นอักษรต่างภาษา (รวมจีน) — คงไว้เพื่อโค้ดเดิม */
  foreign: boolean;
  kind: SegmentKind;
}

// อักษรที่ไม่ใช่ไทย/ละติน (รวมจีน/Han) = ต่างภาษา
const FOREIGN_RUN =
  /(?:(?!\p{Script=Thai}|\p{Script=Latin})[\p{L}\p{M}])+/gu;

// คำอักษรละตินที่มีตัวอักษรเฉพาะเวียดนาม หรือมีเครื่องหมายกำกับเสียง
const LATIN_WORD = /[\p{Script=Latin}'’\-]+/gu;

function markRange(marks: Uint8Array, start: number, end: number, value: number) {
  for (let i = start; i < end && i < marks.length; i += 1) {
    if (value > marks[i]) marks[i] = value;
  }
}

/**
 * แบ่งข้อความเป็นช่วงปกติ / ต่างภาษา (ส้ม) / โฆษณา-ลิงก์-ช่องทางติดต่อ (ฟ้า) / คำหยาบ (แดง) เพื่อไฮไลต์ในหน้า Preview ของแอดมิน
 * ลำดับความสำคัญเมื่อซ้อนกัน: คำหยาบ > โฆษณา/ติดต่อ > ต่างภาษา
 */
export function splitFlaggedSegments(text: string, maxSegments = 4000): TextSegment[] {
  if (!text) return [];

  // 0 = ปกติ, 1 = ต่างภาษา, 2 = โฆษณา/ติดต่อ, 3 = คำหยาบ
  const marks = new Uint8Array(text.length);

  for (const match of text.matchAll(FOREIGN_RUN)) {
    const index = match.index ?? 0;
    markRange(marks, index, index + match[0].length, 1);
  }

  // ภาษาละตินอื่น: เวียดนามไฮไลต์เสมอ, สเปน/ฝรั่งเศส/เยอรมัน ฯลฯ ไฮไลต์เมื่อพบมากพอ (ตรงกับกฎเตือน)
  let diacriticCount = 0;
  for (const ch of text) if (LATIN_DIACRITIC.test(ch)) diacriticCount += 1;
  const highlightDiacritic = diacriticCount >= MIN_LATIN_DIACRITIC_TO_FLAG;
  for (const match of text.matchAll(LATIN_WORD)) {
    const word = match[0];
    const isVietnamese = VIETNAMESE_ONLY.test(word);
    if (isVietnamese || (highlightDiacritic && LATIN_DIACRITIC.test(word))) {
      const index = match.index ?? 0;
      markRange(marks, index, index + word.length, 1);
    }
  }

  for (const hit of findSpam(text)) {
    markRange(marks, hit.start, hit.end, 2);
  }

  for (const hit of findProfanity(text)) {
    markRange(marks, hit.start, hit.end, 3);
  }

  const kinds: SegmentKind[] = ["normal", "foreign", "spam", "profanity"];
  const segments: TextSegment[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i += 1) {
    if (i === text.length || marks[i] !== marks[start]) {
      const kind = kinds[marks[start]];
      segments.push({ text: text.slice(start, i), foreign: kind === "foreign", kind });
      start = i;
      if (segments.length >= maxSegments && i < text.length) {
        segments.push({ text: text.slice(i), foreign: false, kind: "normal" });
        break;
      }
    }
  }
  return segments;
}

/** ชื่อเดิม (เข้ากันได้กับโค้ดเก่า) */
export const splitForeignSegments = splitFlaggedSegments;
