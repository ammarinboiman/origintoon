/**
 * ตรวจโฆษณา / สแปม / ช่องทางติดต่อ ด้วยกฎ (regex) — ไม่เรียก AI ไม่เสียโควตา
 *
 * จับ: ลิงก์ เว็บไซต์ อีเมล เบอร์โทร LINE ID / @handle โซเชียล และวลีโฆษณา/พนัน
 * เป็นเพียงตัวช่วยชี้จุดให้แอดมิน (ไฮไลต์สีฟ้าในหน้า Preview) ไม่ใช่ตัวตัดสิน
 * ส่วนการตัดสินตามบริบท (เช่น เป็นแค่ฉากในนิยายหรือเป็นโฆษณาจริง) ยังเป็นหน้าที่ของแอดมิน/AI
 */

export type SpamKind = "link" | "email" | "phone" | "line" | "social" | "ad";

export const SPAM_KIND_LABEL: Record<SpamKind, string> = {
  link: "ลิงก์/เว็บไซต์",
  email: "อีเมล",
  phone: "เบอร์โทร",
  line: "LINE ID",
  social: "โซเชียล/แชท",
  ad: "ข้อความโฆษณา/พนัน",
};

interface SpamRule {
  kind: SpamKind;
  pattern: string;
}

const TLD =
  "(?:com|net|org|info|biz|xyz|online|site|shop|store|club|vip|top|live|link|win|bet|asia|co\\.th|in\\.th|or\\.th|ac\\.th|go\\.th|th|me|io|cc|tv|ly|gl|app|dev)";

const RULES: SpamRule[] = [
  // ลิงก์: มี scheme, www. หรือชื่อโดเมน + นามสกุลที่พบบ่อย
  { kind: "link", pattern: "https?:\\/\\/[^\\s<>\"'）)」』]+" },
  { kind: "link", pattern: "\\bwww\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)+[^\\s<>\"'）)」』]*" },
  {
    kind: "link",
    pattern: `\\b[a-z0-9][a-z0-9-]{1,62}\\.${TLD}\\b(?:\\/[^\\s<>"'）)」』]*)?`,
  },
  {
    kind: "link",
    pattern:
      "\\b(?:bit\\.ly|tinyurl\\.com|lin\\.ee|line\\.me|t\\.me|wa\\.me|discord\\.gg|fb\\.me|m\\.me)\\/[^\\s<>\"'）)」』]+",
  },

  // อีเมล
  { kind: "email", pattern: "[a-z0-9._%+-]+@[a-z0-9-]+(?:\\.[a-z0-9-]+)+" },

  // เบอร์โทรไทย: 0x-xxx-xxxx / 0xx-xxx-xxxx / 0xxxxxxxxx / +66...
  {
    kind: "phone",
    pattern:
      "(?<![\\d])(?:\\+?66[\\s.-]?|0)[689]\\d[\\s.-]?\\d{3}[\\s.-]?\\d{4}(?![\\d])",
  },
  {
    kind: "phone",
    pattern: "(?<![\\d])0[2-7]\\d?[\\s.-]\\d{3}[\\s.-]\\d{3,4}(?![\\d])",
  },

  // LINE ID: "ไลน์ xxx" "line id: xxx" "@xxxx" (LINE OA)
  {
    kind: "line",
    pattern:
      "(?:ไลน์|ไอดีไลน์|แอดไลน์|ทักไลน์|\\bline\\s*(?:id|official)?)\\s*[:：=\\-]?\\s*@?[a-z0-9._-]{3,}",
  },
  { kind: "line", pattern: "(?<![\\w@.])@[a-z][a-z0-9._-]{3,}(?![\\w@])" },

  // โซเชียล/แชท
  {
    kind: "social",
    pattern:
      "(?:facebook|fb|instagram|ig|tiktok|twitter|telegram|tg|discord|whatsapp|youtube|เฟซบุ๊ก|เฟสบุ๊ค|เฟซบุค|อินสตาแกรม|ติ๊กต็อก|เทเลแกรม)\\s*[:：]\\s*@?[a-z0-9._-]{3,}",
  },

  // วลีโฆษณา / ชวนติดต่อ / พนัน
  {
    kind: "ad",
    pattern:
      "(?:ทักแชท|ทักไลน์|ทักอินบ็อกซ์|ทักอินบ๊อกซ์|ทักมาได้|ทักมาเลย|สนใจติดต่อ|สนใจสอบถาม|ติดต่อสอบถาม|สั่งซื้อได้ที่|สั่งซื้อได้เลย|ฝากร้าน|แจกฟรี|โปรโมชั่น|โปรโมชัน|คลิกลิงก์|คลิกที่ลิงก์|กดลิงก์|สมัครสมาชิกฟรี|รับโบนัส|ฝากถอน|ฝากขั้นต่ำ|เว็บตรง|ทางเข้าเล่น|คาสิโนออนไลน์|บาคาร่า|แทงบอล|สล็อต|หวยออนไลน์|\\binbox\\b|\\bdm me\\b|\\bwhatsapp me\\b|\\bcontact us\\b|\\bclick here\\b|\\bpromo code\\b|\\bcasino\\b|\\bbaccarat\\b|\\bjoin now\\b)",
  },
];

export interface SpamMatch {
  start: number;
  end: number;
  kind: SpamKind;
  text: string;
}

export interface SpamAlert {
  hasSpam: boolean;
  count: number;
  /** นับแยกตามชนิด เรียงจากมากไปน้อย */
  kinds: { kind: SpamKind; label: string; count: number }[];
  /** ตัวอย่างที่พบ (ไม่เกิน 6 รายการ ตัดให้สั้น) */
  samples: { kind: SpamKind; text: string }[];
  /** ข้อความสำหรับแสดงบนป้ายเตือน */
  headline: string;
}

/** ตรวจทีละกฎแล้วรวมผล เพื่อให้รู้ว่าแต่ละช่วงตรงกับกฎชนิดไหน และตัดช่วงที่ซ้อนกันออก */
export function findSpam(text: string, limit = 2000): SpamMatch[] {
  if (!text) return [];
  const found: SpamMatch[] = [];

  RULES.forEach((rule) => {
    const regex = new RegExp(rule.pattern, "giu");
    for (const match of text.matchAll(regex)) {
      const start = match.index ?? 0;
      const raw = match[0];
      // ตัดเครื่องหมายท้ายประโยคที่ไม่ใช่ส่วนของลิงก์/อีเมล
      const cleaned = raw.replace(/[.,;:!?。、，]+$/u, "");
      if (!cleaned) continue;
      found.push({
        start,
        end: start + cleaned.length,
        kind: rule.kind,
        text: cleaned,
      });
      if (found.length >= limit * 2) break;
    }
  });

  // เรียงตามตำแหน่ง แล้วตัดช่วงซ้อน (ยึดช่วงที่เริ่มก่อน/ยาวกว่า)
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: SpamMatch[] = [];
  for (const item of found) {
    const last = merged[merged.length - 1];
    if (last && item.start < last.end) continue;
    merged.push(item);
    if (merged.length >= limit) break;
  }
  return merged;
}

function shorten(text: string, max = 40): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

export function scanSpam(text: string): SpamAlert {
  const matches = findSpam(text);
  if (matches.length === 0) {
    return { hasSpam: false, count: 0, kinds: [], samples: [], headline: "" };
  }

  const tally = new Map<SpamKind, number>();
  for (const m of matches) tally.set(m.kind, (tally.get(m.kind) ?? 0) + 1);
  const kinds = [...tally.entries()]
    .map(([kind, count]) => ({ kind, label: SPAM_KIND_LABEL[kind], count }))
    .sort((a, b) => b.count - a.count);

  const seen = new Set<string>();
  const samples: { kind: SpamKind; text: string }[] = [];
  for (const m of matches) {
    const key = `${m.kind}:${m.text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    samples.push({ kind: m.kind, text: shorten(m.text) });
    if (samples.length >= 6) break;
  }

  const summary = kinds
    .slice(0, 3)
    .map((k) => `${k.label} ×${k.count}`)
    .join(", ");

  return {
    hasSpam: true,
    count: matches.length,
    kinds,
    samples,
    headline: `พบโฆษณา/ช่องทางติดต่อ ${matches.length.toLocaleString("en-US")} จุด: ${summary}${
      kinds.length > 3 ? " และอื่นๆ" : ""
    }`,
  };
}
