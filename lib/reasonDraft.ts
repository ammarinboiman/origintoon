/**
 * ช่วยแอดมินเขียน "เหตุผล" ตอนปฏิเสธ/ลบ — ใช้เทมเพลต + ผลสแกนด้วยกฎ (คำหยาบ / ภาษาอื่น / โฆษณา-ลิงก์)
 * ไม่เรียก AI และไม่ใช้โควตา ข้อความทั้งหมดเป็นแค่ร่าง แอดมินแก้ได้ก่อนส่งเสมอ
 */

export type ReasonAction = "reject" | "delete" | "comment";

export interface ReasonSignals {
  profanity?: { hasProfanity: boolean; count: number; items: { word: string; count: number }[] } | null;
  language?: { hasForeign: boolean; items: { label: string }[] } | null;
  spam?: { hasSpam: boolean; count: number; samples: { text: string }[] } | null;
}

export interface QuickReason {
  label: string;
  text: string;
}

function quote(words: string[], max = 3): string {
  return words
    .slice(0, max)
    .map((w) => `“${w}”`)
    .join(" ");
}

/** สร้างบรรทัดเหตุผลจากผลสแกนอัตโนมัติ (คืนค่าว่างถ้าไม่พบอะไร) */
export function buildSignalReasons(
  signals: ReasonSignals,
  action: ReasonAction
): string[] {
  const tail =
    action === "reject"
      ? "กรุณาแก้ไขแล้วส่งเข้ามาใหม่"
      : action === "delete"
        ? "จึงจำเป็นต้องลบออกจากระบบ"
        : "จึงลบความคิดเห็นนี้ออก";
  const lines: string[] = [];

  if (signals.profanity?.hasProfanity) {
    const words = signals.profanity.items.map((i) => i.word);
    lines.push(
      `พบคำหยาบหรือคำไม่สุภาพในเนื้อหา ${signals.profanity.count.toLocaleString("en-US")} จุด${
        words.length ? ` เช่น ${quote(words)}` : ""
      } — ${tail}`
    );
  }

  if (signals.language?.hasForeign) {
    const labels = signals.language.items.map((i) => i.label);
    lines.push(
      `พบข้อความภาษาอื่นนอกเหนือจากไทย/อังกฤษ${
        labels.length ? ` (${labels.slice(0, 3).join(", ")})` : ""
      } ซึ่งแพลตฟอร์มยังไม่รองรับ — ${tail}`
    );
  }

  if (signals.spam?.hasSpam) {
    const samples = signals.spam.samples.map((s) => s.text);
    lines.push(
      `พบลิงก์ / เบอร์โทร / LINE ID / ข้อความโฆษณาในเนื้อหา${
        samples.length ? ` เช่น ${quote(samples, 2)}` : ""
      } ซึ่งไม่อนุญาตให้ใส่ในผลงานบนแพลตฟอร์ม — ${tail}`
    );
  }

  return lines;
}

const REJECT_REASONS: QuickReason[] = [
  { label: "ลิขสิทธิ์", text: "เนื้อหามีความเสี่ยงละเมิดลิขสิทธิ์ กรุณายืนยันสิทธิ์ในการเผยแพร่หรือปรับเนื้อหา" },
  { label: "เนื้อหาไม่เหมาะสม", text: "เนื้อหาไม่เหมาะสมหรือขัดต่อนโยบายของแพลตฟอร์ม กรุณาปรับแก้ก่อนส่งใหม่" },
  { label: "ข้อมูลไม่ครบ", text: "ข้อมูลไม่ครบถ้วน (เช่น ชื่อเรื่อง/เรื่องย่อ/ปก/ชื่อตอน) กรุณากรอกให้ครบแล้วส่งใหม่" },
  { label: "คุณภาพคำแปล", text: "คุณภาพคำแปลหรือการเรียบเรียงยังไม่ถึงเกณฑ์ที่อ่านรู้เรื่อง กรุณาตรวจทานแล้วส่งใหม่" },
  { label: "ซ้ำกับของเดิม", text: "ผลงาน/ตอนนี้ซ้ำกับรายการที่มีอยู่แล้วในระบบ" },
  { label: "ไม่ใช่เนื้อหานิยาย", text: "เนื้อหาไม่ใช่เนื้อหานิยายตามที่แพลตฟอร์มรองรับ" },
  { label: "ป้าย 18+ ไม่ตรง", text: "ป้ายจัดเรตเนื้อหา (18+) ไม่ตรงกับเนื้อหาจริง กรุณาแก้ไขให้ถูกต้อง" },
];

const DELETE_REASONS: QuickReason[] = [
  { label: "ละเมิดลิขสิทธิ์", text: "เนื้อหาละเมิดลิขสิทธิ์หรือไม่มีสิทธิ์ในการเผยแพร่" },
  { label: "ขัดนโยบาย", text: "เนื้อหาขัดต่อนโยบายและข้อกำหนดการใช้งานของแพลตฟอร์ม" },
  { label: "ตามคำขอเจ้าของ", text: "ลบตามคำขอของเจ้าของผลงาน" },
  { label: "เนื้อหาซ้ำ", text: "เนื้อหาซ้ำกับรายการที่มีอยู่แล้วในระบบ" },
];

const COMMENT_REASONS: QuickReason[] = [
  { label: "คำหยาบ/ไม่สุภาพ", text: "ใช้ถ้อยคำหยาบคายหรือไม่สุภาพ" },
  { label: "สแปม/โฆษณา", text: "เป็นสแปมหรือโฆษณา" },
  { label: "โจมตีบุคคล", text: "โจมตีหรือดูหมิ่นบุคคลอื่น" },
  { label: "สปอยล์", text: "เปิดเผยเนื้อหาสำคัญของเรื่อง (สปอยล์) โดยไม่มีการแจ้งเตือน" },
  { label: "ไม่เกี่ยวข้อง", text: "ไม่เกี่ยวข้องกับผลงาน" },
];

export function quickReasonsFor(action: ReasonAction): QuickReason[] {
  return action === "reject"
    ? REJECT_REASONS
    : action === "delete"
      ? DELETE_REASONS
      : COMMENT_REASONS;
}

/** ต่อข้อความใหม่ท้ายเหตุผลเดิม (ไม่ซ้ำ และไม่เกินความยาวที่กำหนด) */
export function appendReason(
  current: string,
  addition: string,
  maxLength = 2000
): string {
  const add = addition.trim();
  if (!add || current.includes(add)) return current;
  const base = current.trimEnd();
  const next = base ? `${base}\n${add}` : add;
  return next.length > maxLength ? current : next;
}
