/**
 * ช่วยแอดมินเขียน "เหตุผล" ตอนปฏิเสธ/ลบ — ใช้เทมเพลต + ผลสแกนด้วยกฎ (คำหยาบ / ภาษาอื่น / โฆษณา-ลิงก์)
 * ไม่เรียก AI และไม่ใช้โควตา ข้อความทั้งหมดเป็นแค่ร่าง แอดมินแก้ได้ก่อนส่งเสมอ
 */

// changes = ขอให้แก้ไข (Ticket ยังเปิดอยู่ ผู้เขียนแก้แล้วส่งกลับเข้า Ticket เดิม)
export type ReasonAction = "reject" | "delete" | "comment" | "changes";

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
      : action === "changes"
        ? "กรุณาแก้ไขส่วนนี้แล้วกดส่งกลับเข้ามาใหม่"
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

const CHANGES_REASONS: QuickReason[] = [
  { label: "คำหยาบ", text: "พบคำหยาบหรือคำไม่สุภาพในเนื้อหา กรุณาแก้ไขหรือเปลี่ยนถ้อยคำให้เหมาะสม แล้วส่งกลับมาใหม่" },
  { label: "ภาษาอื่น", text: "พบข้อความภาษาอื่นนอกเหนือจากไทย/อังกฤษ ซึ่งแพลตฟอร์มยังไม่รองรับ กรุณาแปลหรือนำออก แล้วส่งกลับมาใหม่" },
  { label: "ลิงก์/โฆษณา", text: "พบลิงก์ เบอร์โทร LINE ID หรือข้อความโฆษณา ซึ่งไม่อนุญาตให้ใส่ในผลงาน กรุณานำออก แล้วส่งกลับมาใหม่" },
  { label: "คำผิด/ตรวจทาน", text: "มีคำผิด การสะกด หรือประโยคที่อ่านไม่รู้เรื่องหลายจุด กรุณาตรวจทานทั้งตอน แล้วส่งกลับมาใหม่" },
  { label: "คุณภาพคำแปล", text: "คุณภาพคำแปลหรือการเรียบเรียงยังไม่ถึงเกณฑ์ที่อ่านรู้เรื่อง กรุณาปรับปรุง แล้วส่งกลับมาใหม่" },
  { label: "เนื้อหาสั้นเกินไป", text: "เนื้อหาสั้นเกินไปหรือยังไม่สมบูรณ์ กรุณาเพิ่มเนื้อหาให้ครบตอน แล้วส่งกลับมาใหม่" },
  { label: "จัดย่อหน้า/รูปแบบ", text: "การจัดย่อหน้าและรูปแบบข้อความอ่านยาก (เช่น ติดกันเป็นก้อน/เว้นบรรทัดผิดปกติ) กรุณาจัดรูปแบบใหม่ แล้วส่งกลับมาใหม่" },
  { label: "ชื่อตอน/เลขตอน", text: "ชื่อตอนหรือหมายเลขตอนไม่ถูกต้อง/ไม่ตรงกับเนื้อหา กรุณาแก้ไขให้ถูกต้อง แล้วส่งกลับมาใหม่" },
  { label: "ชื่อเรื่อง/ผู้แต่ง", text: "ชื่อเรื่องหรือชื่อผู้แต่งไม่ถูกต้อง/ไม่ครบถ้วน กรุณาแก้ไขให้ถูกต้อง แล้วส่งกลับมาใหม่" },
  { label: "เรื่องย่อ", text: "เรื่องย่อยังไม่ชัดเจนหรือไม่ครบถ้วน กรุณาปรับปรุงเรื่องย่อ แล้วส่งกลับมาใหม่" },
  { label: "ภาพปก", text: "ภาพปกไม่เหมาะสม ไม่ชัดเจน หรือมีความเสี่ยงด้านลิขสิทธิ์ กรุณาเปลี่ยนภาพปก แล้วส่งกลับมาใหม่" },
  { label: "ป้าย 18+ ไม่ตรง", text: "ป้ายจัดเรตเนื้อหา (18+) ไม่ตรงกับเนื้อหาจริง กรุณาแก้ไขให้ถูกต้อง แล้วส่งกลับมาใหม่" },
  { label: "ลิขสิทธิ์", text: "เนื้อหามีความเสี่ยงละเมิดลิขสิทธิ์ กรุณายืนยันสิทธิ์ในการเผยแพร่หรือปรับเนื้อหา แล้วส่งกลับมาใหม่" },
  { label: "เนื้อหาไม่เหมาะสม", text: "เนื้อหาบางส่วนไม่เหมาะสมหรือขัดต่อนโยบายของแพลตฟอร์ม กรุณาปรับแก้ แล้วส่งกลับมาใหม่" },
  { label: "ข้อมูลไม่ครบ", text: "ข้อมูลไม่ครบถ้วน กรุณากรอกให้ครบ แล้วส่งกลับมาใหม่" },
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
    : action === "changes"
      ? CHANGES_REASONS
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
