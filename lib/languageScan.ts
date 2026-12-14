/**
 * สแกนภาษา/ชุดอักษรในข้อความ เพื่อแจ้งแอดมิน "ก่อน" อนุมัติ
 * ภาษาที่อนุญาต: ไทย, อังกฤษ (อักษรละติน), จีน (Han)
 * ตรวจจากชุดอักษร Unicode ของข้อความทั้งหมด (ไม่ตัดความยาว) จึงไม่ขึ้นกับ AI
 * ข้อจำกัด: ภาษาที่ใช้อักษรละติน (อินโดนีเซีย/สเปน ฯลฯ) แยกจากอังกฤษด้วยชุดอักษรไม่ได้
 *          ระบบจึงตรวจเฉพาะที่มีตัวอักษรเฉพาะ (เช่น เวียดนาม, é ñ ü ß) และให้ AI ช่วยตรวจส่วนที่เหลือ
 */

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
const HAN = /\p{Script=Han}/u;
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

    if (THAI.test(ch) || HAN.test(ch)) continue;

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
    ? `พบภาษาอื่นนอกเหนือไทย/อังกฤษ/จีน: ${items
        .slice(0, 3)
        .map((item) => `${item.label.split(" (")[0]} ${item.count.toLocaleString("en-US")} ตัวอักษร`)
        .join(", ")}${items.length > 3 ? " และอื่นๆ" : ""}`
    : "";

  return { hasForeign, items, scannedLetters: letters, headline };
}

export interface TextSegment {
  text: string;
  foreign: boolean;
}

const FOREIGN_RUN =
  /(?:(?!\p{Script=Thai}|\p{Script=Latin}|\p{Script=Han})[\p{L}\p{M}])+/gu;

/** แบ่งข้อความเป็นช่วงปกติ/ช่วงที่เป็นอักษรต่างภาษา เพื่อไฮไลต์ในหน้า Preview ของแอดมิน */
export function splitForeignSegments(text: string, maxSegments = 2000): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  let foundCount = 0;
  for (const match of text.matchAll(FOREIGN_RUN)) {
    const index = match.index ?? 0;
    if (foundCount >= maxSegments) break;
    if (index > last) segments.push({ text: text.slice(last, index), foreign: false });
    segments.push({ text: match[0], foreign: true });
    last = index + match[0].length;
    foundCount += 1;
  }
  if (last < text.length) segments.push({ text: text.slice(last), foreign: false });
  return segments;
}
