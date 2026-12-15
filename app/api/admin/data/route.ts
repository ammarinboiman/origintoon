import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminRequest } from "@/lib/adminServer";
import {
  parseTicketRequestDetails,
  ticketRequestLabelFromTitle,
} from "@/lib/ticketRequests";
import { ticketDetailsDigest } from "@/lib/ticketDigest";
import { novelContentDigest } from "@/lib/novelDigest";
import { scanLanguages, type LanguageAlert } from "@/lib/languageScan";
import { scanProfanity, type ProfanityAlert } from "@/lib/profanity";
import { scanSpam, type SpamAlert } from "@/lib/spamScan";

type ApprovalStatus = "pending" | "approved" | "rejected";
type AiRiskLevel = "low" | "medium" | "high";

interface AiScreeningResult {
  riskLevel: AiRiskLevel;
  statusLabel: string;
  copyrightSummary: string;
  legalRiskSummary: string;
  flags: string[];
  summary: string;
  checkedAt: string;
  /** ผลสแกนชุดอักษรของข้อความทั้งหมด (ภาษาที่อนุญาต: ไทย/อังกฤษ — จีนถูกแจ้งเตือนด้วย) — มีค่าเมื่อพบภาษาอื่น */
  languageAlert?: LanguageAlert | null;
  /** ผลสแกนคำหยาบ (ไทย/อังกฤษ/จีน) — มีค่าเมื่อพบคำหยาบ */
  profanityAlert?: ProfanityAlert | null;
  /** ผลสแกนโฆษณา/ลิงก์/เบอร์โทร/LINE ID ด้วย regex (ไม่ใช้ AI) — มีค่าเมื่อพบ */
  spamAlert?: SpamAlert | null;
  /** ภาษาอื่นที่ใช้อักษรละติน ซึ่ง AI สงสัยว่ามี (เช่น เวียดนาม อินโดนีเซีย) */
  otherLanguages?: string[];
}

interface ScreeningCacheEntry {
  expiresAt: number;
  result: AiScreeningResult;
}

const SCREENING_CACHE_TTL_MS = 15 * 60 * 1000;
const AUTO_SCREEN_CONCURRENCY = 3;
const screeningCache = new Map<string, ScreeningCacheEntry>();

type AdminAction =
  | { action: "approve_novel"; novelId: string }
  | { action: "reject_novel"; novelId: string; note: string }
  | { action: "request_novel_changes"; novelId: string; note: string }
  | { action: "approve_chapter"; chapterId: string }
  | { action: "reject_chapter"; chapterId: string; note: string }
  | { action: "request_chapter_changes"; chapterId: string; note: string }
  | { action: "delete_chapter"; chapterId: string; note: string }
  | { action: "delete_novel"; novelId: string; note: string }
  | { action: "delete_comment"; commentId: string; note: string }
  | { action: "reply_ticket"; ticketId: string; note: string }
  | {
      action: "process_ticket_request";
      ticketId: string;
      decision: "approve" | "reject" | "request_changes";
      note: string | null;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
}

function actionNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 2000 ? trimmed : null;
}

function optionalActionNote(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length > 2000) return undefined;
  return trimmed || null;
}

function firstRelation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function normalizeRiskLevel(value: unknown): AiRiskLevel {
  return value === "high" || value === "medium" || value === "low"
    ? value
    : "medium";
}

function defaultStatusLabel(riskLevel: AiRiskLevel): string {
  if (riskLevel === "high") return "สุ่มเสี่ยงสูง — ควรตรวจละเอียด";
  if (riskLevel === "medium") return "มีจุดสุ่มเสี่ยง — ควรระวัง";
  return "ผ่านการกรองเบื้องต้น";
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const startIndex = cleaned.indexOf("{");
  const endIndex = cleaned.lastIndexOf("}");
  const jsonSlice =
    startIndex !== -1 && endIndex !== -1 && endIndex > startIndex
      ? cleaned.slice(startIndex, endIndex + 1)
      : cleaned;

  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

function parseAiScreening(rawText: string): AiScreeningResult {
  const parsed = extractJsonObject(rawText);
  const riskLevel = normalizeRiskLevel(parsed.riskLevel);
  const flags = Array.isArray(parsed.flags)
    ? parsed.flags
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    riskLevel,
    statusLabel:
      typeof parsed.statusLabel === "string" && parsed.statusLabel.trim()
        ? parsed.statusLabel.trim()
        : defaultStatusLabel(riskLevel),
    copyrightSummary:
      typeof parsed.copyrightSummary === "string" && parsed.copyrightSummary.trim()
        ? parsed.copyrightSummary.trim()
        : "ไม่พบจุดคัดลอกหรือละเมิดลิขสิทธิ์ที่เด่นชัดเบื้องต้น แต่ควรให้แอดมินตรวจซ้ำ",
    legalRiskSummary:
      typeof parsed.legalRiskSummary === "string" && parsed.legalRiskSummary.trim()
        ? parsed.legalRiskSummary.trim()
        : "ไม่พบคำสุ่มเสี่ยงหรือประเด็นทางกฎหมายที่รุนแรงเบื้องต้น แต่ควรตรวจบริบทเพิ่มเติม",
    flags,
    summary:
      typeof parsed.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim()
        : "AI ตรวจกรองเบื้องต้นเสร็จสิ้น กรุณาให้แอดมินตัดสินใจขั้นสุดท้าย",
    checkedAt: new Date().toISOString(),
    otherLanguages: Array.isArray(parsed.otherLanguages)
      ? parsed.otherLanguages
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 5)
      : [],
  };
}

function buildFallbackScreening(reason: string): AiScreeningResult {
  return {
    riskLevel: "medium",
    statusLabel: "กรองอัตโนมัติไม่สำเร็จ — แนะนำให้แอดมินตรวจเอง",
    copyrightSummary: reason,
    legalRiskSummary:
      "ไม่สามารถสรุปผลจาก AI ได้ในรอบนี้ กรุณาตรวจสอบคำสุ่มเสี่ยงหรือผลทางกฎหมายด้วยตนเอง",
    flags: ["ตรวจกรองอัตโนมัติขัดข้องชั่วคราว"],
    summary:
      "ระบบผู้ช่วยกรอง AI ไม่สามารถประเมินรายการนี้ได้ครบถ้วน กรุณาตรวจสอบรายละเอียดก่อนอนุมัติหรือปฏิเสธ",
    checkedAt: new Date().toISOString(),
  };
}

function isValidModelName(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^models\//i, "");
  if (
    !trimmed ||
    trimmed.startsWith("AQ.") ||
    trimmed.startsWith("AIza") ||
    /\s/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function resolveFallbackApiKey(): string {
  const dedicatedFallback = process.env.GEMINI_FALLBACK_API_KEY?.trim() || "";
  if (dedicatedFallback) return dedicatedFallback;

  const legacyEnv = process.env.GEMINI_FALLBACK_MODEL?.trim() || "";
  if (legacyEnv.startsWith("AIza")) return legacyEnv;

  return "";
}

async function callGeminiModel(params: {
  apiKey: string;
  model: string;
  prompt: string;
}): Promise<{ text: string | null; status: number }> {
  const cleanModel = params.model.trim().replace(/^models\//i, "");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cleanModel
  )}:generateContent`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey.trim(),
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      contents: [{ parts: [{ text: params.prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("[AI Screening Gemini Error]", {
      model: cleanModel,
      status: res.status,
      error: errText.slice(0, 500),
    });
    return { text: null, status: res.status };
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  return {
    text: json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null,
    status: res.status,
  };
}

async function runAiScreeningCore(params: {
  cacheKey: string;
  contentDescription: string;
  languagePreScan: string;
}): Promise<AiScreeningResult> {
  const now = Date.now();
  const cached = screeningCache.get(params.cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.result;
  }

  const primaryApiKey =
    process.env.GEMINI_SCREEN_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "";
  const fallbackApiKey = resolveFallbackApiKey();

  if (!primaryApiKey && !fallbackApiKey) {
    return buildFallbackScreening(
      "ยังไม่ได้ตั้งค่า API Key สำหรับผู้ช่วยกรอง AI บนเซิร์ฟเวอร์"
    );
  }

  const primaryModel =
    isValidModelName(process.env.GEMINI_SCREEN_MODEL) ||
    isValidModelName(process.env.GEMINI_MODEL) ||
    "gemini-3.5-flash-lite";
  const fallbackModel =
    isValidModelName(process.env.GEMINI_FALLBACK_MODEL) || "";

  const prompt = [
    "คุณเป็นผู้ช่วยคัดกรองเบื้องต้นให้แอดมินแพลตฟอร์มนิยาย (ทำหน้าที่แจ้งเตือนและชี้จุดควรระวัง ไม่ใช่ผู้ตัดสินทางกฎหมายขั้นสุดท้าย)",
    "อ่านเนื้อหาให้ครบทุกส่วนที่ได้รับ แล้วประเมินตามหัวข้อต่อไปนี้ โดยอ้างอิงข้อความจริงในเนื้อหา อย่าเดา:",
    "1. copyrightSummary: แนวโน้มการคัดลอก/ละเมิดลิขสิทธิ์ เช่น คำพูด โครงเรื่อง ฉากสำคัญ หรือชื่อตัวละคร/สถานที่เฉพาะที่คล้ายผลงานที่มีอยู่ผิดปกติ รวมถึงเนื้อหาที่ดูเหมือนแปลหรือลอกมาตรงๆ",
    "2. legalRiskSummary: คำสุ่มเสี่ยง หมิ่นประมาท การพาดพิงบุคคล/องค์กร/เหตุการณ์จริง ความรุนแรงหรือเนื้อหาทางเพศที่เกินระดับ (โดยเฉพาะที่เกี่ยวกับผู้เยาว์), คำพูดสร้างความเกลียดชัง, วิธีการทำร้ายตัวเองหรือผู้อื่น, ข้อมูลส่วนบุคคลจริง, หรือเนื้อหาที่ขัดนโยบายแพลตฟอร์ม",
    "3. otherLanguages: ภาษาที่อนุญาตมีเพียง ไทย และอังกฤษ เท่านั้น (ภาษาจีนระบบสแกนอักษรให้แล้ว) ให้ตรวจหาภาษาอื่นที่ไม่ใช่ 2 ภาษานี้ โดยเฉพาะภาษาที่ใช้อักษรละติน (เช่น เวียดนาม อินโดนีเซีย มาเลย์ สเปน ฝรั่งเศส เยอรมัน หรือไทยเขียนด้วยอักษรโรมัน) ซึ่งตรวจด้วยชุดอักษรไม่ได้ ใส่เป็นรายการข้อความสั้นๆ เช่น \"อินโดนีเซีย: 'saya tidak tahu'\" ถ้าไม่พบให้ส่ง []",
    "   ชื่อเฉพาะ คำยืม หรือคำศัพท์ภาษาต่างประเทศเพียง 1-2 คำที่ใช้ตามบริบทนิยาย ไม่ต้องนับเป็นปัญหา ให้รายงานเฉพาะที่เป็นประโยค/วลี/ย่อหน้า หรือที่มีปริมาณมากผิดปกติ",
    "4. ข้อสังเกตอื่นที่แอดมินควรรู้ ใส่ใน flags: โฆษณา/ลิงก์/ID ติดต่อ (LINE, เบอร์โทร), ข้อความซ้ำๆ หรือสแปม, เนื้อหาไม่เกี่ยวกับนิยาย, ข้อความที่อ่านไม่รู้เรื่อง (เช่น แปลด้วยเครื่องผิดเพี้ยนมาก)",
    "",
    "ผลสแกนชุดอักษรอัตโนมัติ (ระบบสแกนข้อความทั้งหมดแล้ว ไม่ต้องตรวจซ้ำในส่วนนี้ แต่ให้นำไปประกอบการสรุป):",
    params.languagePreScan,
    "",
    "กำหนด riskLevel เป็น 'low' (ไม่พบจุดสุ่มเสี่ยงเด่นชัด), 'medium' (มีจุดควรระวัง/ตรวจสอบเพิ่มเติม), หรือ 'high' (สุ่มเสี่ยงสูงด้านลิขสิทธิ์หรือกฎหมาย)",
    "กำหนด statusLabel ให้สั้นกระชับเหมาะสม (เช่น 'ผ่านการกรองเบื้องต้น' เมื่อ riskLevel เป็น 'low' หรือระบุระดับความเสี่ยงที่ควรระวังเมื่อเป็น 'medium'/'high')",
    "flags: รายการจุดสังเกตแต่ละข้อให้สั้น (ไม่เกิน ~120 ตัวอักษร) พร้อมยกข้อความตัวอย่างสั้นๆ จากเนื้อหาประกอบเมื่อทำได้ สูงสุด 8 ข้อ เรียงจากสำคัญที่สุดก่อน",
    "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
    '{"riskLevel":"low|medium|high","statusLabel":"...","copyrightSummary":"...","legalRiskSummary":"...","otherLanguages":["..."],"flags":["..."],"summary":"..."}',
    "เขียนคำอธิบายทั้งหมดเป็นภาษาไทยที่กระชับ ชัดเจน และนำไปใช้ตรวจต่อได้จริง",
    "",
    params.contentDescription,
  ].join("\n");

  const activePrimaryKey = primaryApiKey || fallbackApiKey;
  let primaryAttempt = await callGeminiModel({
    apiKey: activePrimaryKey,
    model: primaryModel,
    prompt,
  });

  if (
    !primaryAttempt.text &&
    (primaryAttempt.status === 503 ||
      primaryAttempt.status === 429 ||
      primaryAttempt.status === 403) &&
    fallbackApiKey &&
    fallbackApiKey !== activePrimaryKey
  ) {
    primaryAttempt = await callGeminiModel({
      apiKey: fallbackApiKey,
      model: primaryModel,
      prompt,
    });
  }

  let rawText = primaryAttempt.text;

  if (!rawText && fallbackModel && fallbackModel !== primaryModel) {
    let fallbackAttempt = await callGeminiModel({
      apiKey: activePrimaryKey,
      model: fallbackModel,
      prompt,
    });

    if (
      !fallbackAttempt.text &&
      (fallbackAttempt.status === 503 ||
        fallbackAttempt.status === 429 ||
        fallbackAttempt.status === 403) &&
      fallbackApiKey &&
      fallbackApiKey !== activePrimaryKey
    ) {
      fallbackAttempt = await callGeminiModel({
        apiKey: fallbackApiKey,
        model: fallbackModel,
        prompt,
      });
    }

    rawText = fallbackAttempt.text;
  }

  if (!rawText) {
    return buildFallbackScreening(
      "เรียกใช้งานโมเดล AI สำหรับกรองเบื้องต้นไม่สำเร็จ"
    );
  }

  try {
    const result = parseAiScreening(rawText);
    screeningCache.set(params.cacheKey, {
      expiresAt: now + SCREENING_CACHE_TTL_MS,
      result,
    });
    return result;
  } catch {
    return buildFallbackScreening("ไม่สามารถแปลงรูปแบบผลลัพธ์จาก AI ได้");
  }
}

/** ตัดเนื้อหายาวให้เหลือ ต้น+กลาง+ท้าย แทนการตัดเฉพาะท้าย เพื่อให้ AI เห็นภาพรวมทั้งตอน */
function excerptForReview(text: string, max = 30000): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.4);
  const tail = Math.floor(max * 0.4);
  const middle = max - head - tail;
  const midStart = Math.floor((text.length - middle) / 2);
  return [
    text.slice(0, head),
    `\n[... ข้ามเนื้อหาบางส่วน (ทั้งหมด ${text.length.toLocaleString("en-US")} ตัวอักษร ส่งให้ตรวจเป็นช่วงต้น/กลาง/ท้าย) ...]\n`,
    text.slice(midStart, midStart + middle),
    `\n[... ข้ามเนื้อหาบางส่วน ...]\n`,
    text.slice(text.length - tail),
  ].join("");
}

function describeLanguageScan(alert: LanguageAlert): string {
  if (!alert.hasForeign) {
    return `ไม่พบอักษรนอกเหนือไทย/อังกฤษ (สแกน ${alert.scannedLetters.toLocaleString("en-US")} ตัวอักษร)`;
  }
  return alert.items
    .map(
      (item) =>
        `- ${item.label}: ${item.count} ตัวอักษร (${item.percent}%)${
          item.samples.length ? ` ตัวอย่าง: ${item.samples.join(" | ")}` : ""
        }`
    )
    .join("\n");
}

/** รวมผลสแกนภาษาเข้ากับผลจาก AI (ใช้ได้ทั้งผลปกติ ผลจากแคช และผลสำรองเมื่อ AI ขัดข้อง) */
function mergeLanguageAlert(
  base: AiScreeningResult,
  alert: LanguageAlert
): AiScreeningResult {
  const aiLanguages = base.otherLanguages ?? [];
  if (!alert.hasForeign && aiLanguages.length === 0) {
    return { ...base, languageAlert: null };
  }

  const languageFlags: string[] = [];
  if (alert.hasForeign) languageFlags.push(alert.headline);
  if (aiLanguages.length > 0) {
    languageFlags.push(
      `AI สงสัยว่ามีภาษาอื่นที่ใช้อักษรละติน: ${aiLanguages.join(" / ")}`
    );
  }

  const riskLevel: AiRiskLevel = base.riskLevel === "low" ? "medium" : base.riskLevel;
  const languageLabel = alert.hasForeign
    ? "พบภาษาอื่น — ตรวจก่อนอนุมัติ"
    : "AI สงสัยว่ามีภาษาอื่น — ตรวจก่อนอนุมัติ";

  return {
    ...base,
    riskLevel,
    statusLabel: base.riskLevel === "low" ? languageLabel : base.statusLabel,
    flags: [...languageFlags, ...base.flags].slice(0, 10),
    languageAlert: alert.hasForeign ? alert : null,
  };
}

async function runAutoAiScreening(params: {
  cacheKey: string;
  contentDescription: string;
  /** ข้อความที่ผู้ใช้เขียนทั้งหมด (ไม่ตัด) ใช้สแกนภาษา */
  scanText: string;
}): Promise<AiScreeningResult> {
  const languageAlert = scanLanguages(params.scanText);
  const profanityAlert = scanProfanity(params.scanText);
  const spamAlert = scanSpam(params.scanText);
  const languagePreScan = [
    describeLanguageScan(languageAlert),
    profanityAlert.hasProfanity
      ? `ผลสแกนคำหยาบอัตโนมัติ: ${profanityAlert.headline}`
      : "ผลสแกนคำหยาบอัตโนมัติ: ไม่พบคำหยาบจากรายการที่ระบบรู้จัก",
    spamAlert.hasSpam
      ? `ผลสแกนลิงก์/เบอร์โทร/LINE ID/ข้อความโฆษณาอัตโนมัติ (regex): ${spamAlert.headline} — ตัวอย่าง: ${spamAlert.samples
          .map((item) => item.text)
          .join(" | ")} (ให้ประเมินเพียงว่าเป็นส่วนหนึ่งของเนื้อเรื่องหรือเป็นโฆษณาจริง ไม่ต้องค้นหาซ้ำ)`
      : "ผลสแกนลิงก์/เบอร์โทร/LINE ID/ข้อความโฆษณาอัตโนมัติ (regex): ไม่พบ",
  ].join("\n");
  const result = await runAiScreeningCore({
    cacheKey: params.cacheKey,
    contentDescription: params.contentDescription,
    languagePreScan,
  });
  let merged = mergeLanguageAlert(result, languageAlert);

  if (spamAlert.hasSpam) {
    // พบลิงก์/ช่องทางติดต่อ → อย่างน้อยต้องเป็น "ควรระวัง" ให้แอดมินเห็นก่อนอนุมัติ
    merged = {
      ...merged,
      spamAlert,
      riskLevel: merged.riskLevel === "low" ? "medium" : merged.riskLevel,
      statusLabel:
        merged.riskLevel === "low"
          ? "พบลิงก์/ช่องทางติดต่อ — ตรวจก่อนอนุมัติ"
          : merged.statusLabel,
      flags: [spamAlert.headline, ...merged.flags].slice(0, 10),
    };
  } else {
    merged = { ...merged, spamAlert: null };
  }

  if (!profanityAlert.hasProfanity) return { ...merged, profanityAlert: null };
  return {
    ...merged,
    profanityAlert,
    flags: [profanityAlert.headline, ...merged.flags].slice(0, 10),
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runners = Array.from(
    { length: Math.min(concurrency, Math.max(items.length, 1)) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await worker(items[index]);
      }
    }
  );

  await Promise.all(runners);
  return results;
}

function digestText(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

const CHANGES_REQUEST_PREFIX =
  "กรุณาแก้ไขตามข้อเสนอแนะและส่งคำขออีกครั้ง: ";

async function syncNovelApprovalTicket(
  client: SupabaseClient,
  novelId: string,
  status: ApprovalStatus,
  adminNote: string | null,
  options: { requestChanges?: boolean } = {}
) {
  // ขอให้แก้ไข → Ticket ยัง pending แต่ติดสถานะ "ถูกขอให้แก้" เพื่อให้ผู้เขียนแก้ใน Ticket เดิมได้
  // (อนุมัติ/ปฏิเสธ → ล้างสถานะนี้ เพราะ Ticket ถูกปิดแล้ว)
  // ข้อความถึงผู้เขียนอยู่ที่ Ticket เดิม (admin_note) ไม่เปิดใบแจ้งเตือนใหม่
  const changeRequestFields = options.requestChanges
    ? {
        changes_requested_at: new Date().toISOString(),
        changes_requested_note: adminNote,
        changes_resubmitted_at: null,
      }
    : {
        changes_requested_at: null,
        changes_requested_note: null,
        changes_requested_digest: null,
        changes_resubmitted_at: null,
      };
  const { data, error } = await client
    .from("tickets")
    .update({
      status,
      admin_note:
        options.requestChanges && adminNote
          ? `${CHANGES_REQUEST_PREFIX}${adminNote}`
          : adminNote,
      updated_at: new Date().toISOString(),
      ...changeRequestFields,
    })
    .eq("type", "publish_novel")
    .eq("target_id", novelId)
    .eq("status", "pending")
    .select("id");

  return { error, updatedCount: data?.length ?? 0 };
}

/**
 * สถานะ "ขอให้แก้ไขแล้ว" (ยังเป็น pending และเปิด Ticket ค้างไว้)
 * - awaiting_author : แอดมินขอให้แก้แล้ว ผู้เขียนยังไม่แก้ → ห้ามอนุมัติ/ขอแก้ซ้ำ
 * - author_edited   : ผู้เขียนแก้เนื้อหาแล้ว (เทียบ digest กับตอนที่ขอให้แก้) → ตรวจซ้ำได้
 * (Ticket คำขอใช้ Ticket เดิมตลอด: ผู้เขียนส่งฉบับแก้ไขเข้า Ticket เดิมผ่าน /api/tickets/resubmit)
 * เทียบการแก้ด้วย digest ของเนื้อหา ไม่ต้องเรียก AI
 */
type ReviewState =
  | "awaiting_author"
  | "author_edited"
  | null;

function chapterContentDigest(chapter: {
  chapter_number: number;
  title: string | null;
  content: string | null;
}): string {
  return digestText(
    JSON.stringify([
      chapter.chapter_number,
      chapter.title ?? "",
      chapter.content ?? "",
    ])
  );
}

function contentReviewState(
  approvalStatus: ApprovalStatus,
  changesRequestedAt: string | null | undefined,
  storedDigest: string | null | undefined,
  currentDigest: string
): ReviewState {
  if (approvalStatus !== "pending" || !changesRequestedAt) return null;
  return storedDigest && storedDigest === currentDigest
    ? "awaiting_author"
    : "author_edited";
}

const CHANGES_ALREADY_REQUESTED_MESSAGE =
  "ขอให้แก้ไขรายการนี้ไปแล้ว กำลังรอผู้เขียนแก้ไข (ยังกดอนุมัติหรือขอแก้ซ้ำไม่ได้ จนกว่าผู้เขียนจะแก้ไข)";
const WAITING_FOR_AUTHOR_MESSAGE =
  "รายการนี้ยังรอผู้เขียนแก้ไขตามที่ขอ จึงยังอนุมัติไม่ได้ — ถ้าไม่ต้องการรอ ให้กดปฏิเสธ/ลบเพื่อปิด Ticket";
const ALREADY_APPROVED_MESSAGE = "รายการนี้ได้รับการอนุมัติไปแล้ว";

const CLEAR_CHANGE_REQUEST = {
  changes_requested_at: null,
  changes_requested_note: null,
  changes_requested_digest: null,
};

function parseAction(value: unknown): AdminAction | null {
  if (!isRecord(value) || typeof value.action !== "string") return null;

  switch (value.action) {
    case "approve_novel": {
      const novelId = nonEmptyString(value.novelId);
      return novelId ? { action: value.action, novelId } : null;
    }
    case "approve_chapter": {
      const chapterId = nonEmptyString(value.chapterId);
      return chapterId ? { action: value.action, chapterId } : null;
    }
    case "reject_novel":
    case "request_novel_changes":
    case "delete_novel": {
      const novelId = nonEmptyString(value.novelId);
      const note = actionNote(value.note);
      return novelId && note
        ? { action: value.action, novelId, note }
        : null;
    }
    case "reject_chapter": {
      const chapterId = nonEmptyString(value.chapterId);
      const note = actionNote(value.note);
      return chapterId && note
        ? { action: value.action, chapterId, note }
        : null;
    }
    case "request_chapter_changes": {
      const chapterId = nonEmptyString(value.chapterId);
      const note = actionNote(value.note);
      return chapterId && note
        ? { action: value.action, chapterId, note }
        : null;
    }
    case "delete_chapter": {
      const chapterId = nonEmptyString(value.chapterId);
      const note = actionNote(value.note);
      return chapterId && note
        ? { action: value.action, chapterId, note }
        : null;
    }
    case "delete_comment": {
      const commentId = nonEmptyString(value.commentId);
      const note = actionNote(value.note);
      return commentId && note
        ? { action: value.action, commentId, note }
        : null;
    }
    case "reply_ticket": {
      const ticketId = nonEmptyString(value.ticketId);
      const note = actionNote(value.note);
      return ticketId && note
        ? { action: value.action, ticketId, note }
        : null;
    }
    case "process_ticket_request": {
      const ticketId = nonEmptyString(value.ticketId);
      const note = optionalActionNote(value.note);
      const decision = value.decision;
      return ticketId &&
        note !== undefined &&
        (decision === "approve" || decision === "reject" || decision === "request_changes") &&
        (decision === "approve" || note !== null)
        ? { action: value.action, ticketId, decision, note }
        : null;
    }
    default:
      return null;
  }
}

function databaseError(message: string) {
  return NextResponse.json(
    { message: `ดำเนินการกับฐานข้อมูลไม่สำเร็จ: ${message}` },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

async function sendOneWayAdminNotice(
  client: SupabaseClient,
  params: {
    recipientUserId: string;
    targetId?: string | null;
    title: string;
    adminNote: string;
    status?: ApprovalStatus;
  }
): Promise<string | null> {
  if (params.targetId) {
    const { data: existingTickets, error: selectError } = await client
      .from("tickets")
      .select("id")
      .eq("target_id", params.targetId)
      .eq("status", "pending");

    if (selectError) return selectError.message;

    if (existingTickets && existingTickets.length > 0) {
      const ids = existingTickets.map((ticket) => ticket.id);
      const { error: updateError } = await client
        .from("tickets")
        .update({
          status: params.status || "rejected",
          admin_note: params.adminNote,
          updated_at: new Date().toISOString(),
        })
        .in("id", ids);

      return updateError?.message ?? null;
    }
  }

  const { error: insertError } = await client.from("tickets").insert({
    user_id: params.recipientUserId,
    type: "admin_notice",
    target_id: params.targetId ?? null,
    title: params.title,
    details: "ข้อความแจ้งเตือนทางเดียวจากผู้ดูแลระบบ",
    status: params.status || "rejected",
    admin_note: params.adminNote,
  });

  return insertError?.message ?? null;
}

export async function GET(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  const [novelsRes, chaptersRes, ticketsRes, commentsRes, usersRes] =
    await Promise.all([
      authorization.client
        .from("novels")
        .select(
          "id, provider_id, title, author, synopsis, cover_url, status, approval_status, is_nsfw, created_at, changes_requested_at, changes_requested_note, changes_requested_digest, providers(name, owner_id)"
        )
        .order("created_at", { ascending: false }),
      authorization.client
        .from("chapters")
        .select(
          "id, novel_id, chapter_number, title, content, approval_status, views, published_at, changes_requested_at, changes_requested_note, changes_requested_digest, novels(title)"
        )
        .order("published_at", { ascending: false }),
      authorization.client
        .from("tickets")
        .select(
          "id, user_id, type, target_id, title, details, status, admin_note, created_at, changes_requested_at, changes_requested_note, changes_requested_digest, profiles!tickets_user_id_fkey(display_name)"
        )
        .order("created_at", { ascending: false }),
      authorization.client
        .from("comments")
        .select(
          "id, user_id, novel_id, content, created_at, profiles(display_name), novels(title)"
        )
        .order("created_at", { ascending: false })
        .limit(50),
      authorization.client
        .from("profiles")
        .select("id, display_name, avatar_url, role, created_at")
        .order("created_at", { ascending: false }),
    ]);

  const error =
    novelsRes.error ??
    chaptersRes.error ??
    ticketsRes.error ??
    commentsRes.error ??
    usersRes.error;
  if (error) return databaseError(error.message);

  const normalizedNovels = (novelsRes.data ?? []).map((novel) => {
    const stored = novel as typeof novel & {
      changes_requested_digest?: string | null;
    };
    const reviewState = contentReviewState(
      novel.approval_status,
      novel.changes_requested_at,
      stored.changes_requested_digest,
      novelContentDigest(novel)
    );
    const rest = { ...novel } as Record<string, unknown>;
    Reflect.deleteProperty(rest, "changes_requested_digest");
    return {
      ...(rest as Omit<typeof novel, "providers">),
      providers: firstRelation(novel.providers),
      review_state: reviewState,
    };
  });

  const normalizedChapters = (chaptersRes.data ?? []).map((chapter) => {
    const stored = chapter as typeof chapter & {
      changes_requested_digest?: string | null;
    };
    const reviewState = contentReviewState(
      chapter.approval_status,
      chapter.changes_requested_at,
      stored.changes_requested_digest,
      chapterContentDigest({
        chapter_number: chapter.chapter_number,
        title: chapter.title,
        content: (chapter as { content?: string | null }).content ?? null,
      })
    );
    const rest = { ...chapter } as Record<string, unknown>;
    Reflect.deleteProperty(rest, "changes_requested_digest");
    return {
      ...(rest as Omit<typeof chapter, "novels">),
      novels: firstRelation(chapter.novels),
      review_state: reviewState,
    };
  });

  // Ticket คำขอ: เทียบ digest ของ details ตอนขอให้แก้ กับ details ปัจจุบัน (ผู้เขียนส่งฉบับแก้ไขเข้า Ticket เดิม)
  const normalizedTickets = (ticketsRes.data ?? []).map((ticket) => {
    const stored = ticket as typeof ticket & {
      changes_requested_digest?: string | null;
    };
    const reviewState = contentReviewState(
      ticket.type === "general" ? ticket.status : "approved",
      ticket.changes_requested_at,
      stored.changes_requested_digest,
      ticketDetailsDigest(ticket.details)
    );
    const rest = { ...ticket } as Record<string, unknown>;
    Reflect.deleteProperty(rest, "changes_requested_digest");
    return {
      ...(rest as Omit<typeof ticket, "profiles">),
      profiles: firstRelation(ticket.profiles),
      review_state: reviewState,
    };
  });

  type AutoScreenTask = {
    uiKey: string;
    cacheKey: string;
    contentDescription: string;
    scanText: string;
  };

  const pendingTasks: AutoScreenTask[] = [];

  const addTask = (
    uiKey: string,
    header: string[],
    bodyLabel: string,
    bodyText: string,
    scanParts: Array<string | null | undefined>
  ) => {
    const scanText = scanParts.filter(Boolean).join("\n");
    const contentDescription = [
      ...header,
      `${bodyLabel}\n${excerptForReview(bodyText)}`,
    ].join("\n");
    pendingTasks.push({
      uiKey,
      cacheKey: `${uiKey}:${digestText(contentDescription + scanText)}`,
      contentDescription,
      scanText,
    });
  };

  // รายการที่กำลังรอผู้เขียนแก้ (ยังไม่ได้แก้) ไม่ต้องกรองด้วย AI — กรองอีกครั้งเมื่อผู้เขียนแก้แล้วเท่านั้น
  const isWaitingForAuthor = (state: ReviewState) =>
    state === "awaiting_author";

  for (const novel of normalizedNovels) {
    if (novel.approval_status !== "pending") continue;
    if (isWaitingForAuthor(novel.review_state)) continue;
    addTask(
      `novel:${novel.id}`,
      [
        "ประเภท: ข้อมูลผลงานนิยาย (ชื่อเรื่องและเรื่องย่อ)",
        `ชื่อเรื่อง: ${novel.title}`,
        `ผู้เขียน/นามปากกา: ${novel.author || novel.providers?.name || "-"}`,
        `ป้าย 18+: ${novel.is_nsfw ? "ใช่" : "ไม่ใช่"}`,
      ],
      "เรื่องย่อ:",
      novel.synopsis || "(ไม่มีเรื่องย่อ)",
      [novel.title, novel.author, novel.synopsis]
    );
  }

  for (const chapter of normalizedChapters) {
    if (chapter.approval_status !== "pending") continue;
    if (isWaitingForAuthor(chapter.review_state)) continue;
    const rawChapter = chapter as { content?: string | null };
    addTask(
      `chapter:${chapter.id}`,
      [
        "ประเภท: เนื้อหาตอนนิยาย",
        `ชื่อเรื่อง: ${chapter.novels?.title || "-"}`,
        `ตอนที่: ${chapter.chapter_number}`,
        `ชื่อตอน: ${chapter.title || "-"}`,
      ],
      "เนื้อหา:",
      rawChapter.content || "",
      [chapter.title, rawChapter.content]
    );
  }

  for (const ticket of normalizedTickets) {
    if (ticket.type !== "general" || ticket.status !== "pending") continue;
    if (isWaitingForAuthor(ticket.review_state)) continue;
    const parsedRequest = parseTicketRequestDetails(ticket.details);

    if (parsedRequest?.kind === "manage_chapter") {
      addTask(
        `ticket:${ticket.id}`,
        [
          `ประเภท: คำขอ${parsedRequest.operation === "add" ? "เพิ่มตอน" : "แก้ไขตอน"}`,
          `ชื่อเรื่อง: ${parsedRequest.novelTitle}`,
          `ตอนที่: ${parsedRequest.chapterNumber}`,
          `ชื่อตอน: ${parsedRequest.chapterTitle || "-"}`,
        ],
        "เนื้อหา:",
        parsedRequest.content,
        [parsedRequest.chapterTitle, parsedRequest.content]
      );
    } else if (parsedRequest?.kind === "edit_novel") {
      // คำขอแก้ไขข้อมูลนิยาย (ชื่อเรื่อง/ผู้แต่ง/เรื่องย่อใหม่) ก็ต้องกรองเช่นกัน
      addTask(
        `ticket:${ticket.id}`,
        [
          "ประเภท: คำขอแก้ไขข้อมูลนิยาย (ข้อมูลใหม่ที่ผู้เขียนขอเปลี่ยน)",
          `ชื่อเรื่องเดิม: ${parsedRequest.novelTitle}`,
          `ชื่อเรื่องใหม่: ${parsedRequest.title}`,
          `ผู้แต่งใหม่: ${parsedRequest.author || "-"}`,
        ],
        "เรื่องย่อใหม่:",
        parsedRequest.synopsis || "(ไม่ได้ขอแก้เรื่องย่อ)",
        [parsedRequest.title, parsedRequest.author, parsedRequest.synopsis]
      );
    }
  }

  const screenings: Record<string, AiScreeningResult> = {};
  if (pendingTasks.length > 0) {
    const taskResults = await mapWithConcurrency(
      pendingTasks,
      AUTO_SCREEN_CONCURRENCY,
      async (task) => ({
        uiKey: task.uiKey,
        result: await runAutoAiScreening({
          cacheKey: task.cacheKey,
          contentDescription: task.contentDescription,
          scanText: task.scanText,
        }),
      })
    );

    for (const item of taskResults) {
      screenings[item.uiKey] = item.result;
    }
  }

  const chaptersWithoutContent = normalizedChapters.map((chapter) => {
    const chapterWithoutContent = { ...chapter };
    Reflect.deleteProperty(chapterWithoutContent, "content");
    return chapterWithoutContent;
  });

  return NextResponse.json(
    {
      novels: normalizedNovels,
      chapters: chaptersWithoutContent,
      tickets: normalizedTickets,
      comments: (commentsRes.data ?? []).map((comment) => ({
        ...comment,
        profiles: firstRelation(comment.profiles),
        novels: firstRelation(comment.novels),
      })),
      users: usersRes.data ?? [],
      screenings,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json(
      { message: "รูปแบบคำขอไม่ถูกต้อง" },
      { status: 415, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "รูปแบบคำขอไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const action = parseAction(body);
  if (!action) {
    return NextResponse.json(
      { message: "ข้อมูลคำสั่งไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const client = authorization.client;

  if (
    action.action === "approve_novel" ||
    action.action === "reject_novel" ||
    action.action === "request_novel_changes"
  ) {
    const { data: novel, error: novelError } = await client
      .from("novels")
      .select(
        "id, title, author, synopsis, cover_url, is_nsfw, approval_status, changes_requested_at, changes_requested_digest, providers(owner_id)"
      )
      .eq("id", action.novelId)
      .maybeSingle();

    if (novelError) return databaseError(novelError.message);
    if (!novel) {
      return NextResponse.json(
        { message: "ไม่พบนิยายที่ต้องการดำเนินการ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    // กันกดซ้ำ: อนุมัติแล้วห้ามอนุมัติ/ขอแก้อีก, ขอแก้แล้วต้องรอผู้เขียนแก้ก่อนจึงอนุมัติหรือขอแก้ซ้ำได้
    if (
      action.action !== "reject_novel" &&
      novel.approval_status === "approved"
    ) {
      return NextResponse.json(
        { message: ALREADY_APPROVED_MESSAGE },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    const novelWaitingForAuthor =
      contentReviewState(
        novel.approval_status,
        novel.changes_requested_at,
        novel.changes_requested_digest,
        novelContentDigest(novel)
      ) === "awaiting_author";
    if (novelWaitingForAuthor && action.action !== "reject_novel") {
      return NextResponse.json(
        {
          message:
            action.action === "request_novel_changes"
              ? CHANGES_ALREADY_REQUESTED_MESSAGE
              : WAITING_FOR_AUTHOR_MESSAGE,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const status: ApprovalStatus =
      action.action === "approve_novel"
        ? "approved"
        : action.action === "request_novel_changes"
          ? "pending"
          : "rejected";
    const { error: updateError } = await client
      .from("novels")
      .update({
        approval_status: status,
        updated_at: new Date().toISOString(),
        ...(action.action === "request_novel_changes"
          ? {
              changes_requested_at: new Date().toISOString(),
              changes_requested_note: action.note,
              changes_requested_digest: novelContentDigest(novel),
            }
          : CLEAR_CHANGE_REQUEST),
      })
      .eq("id", action.novelId);

    if (updateError) return databaseError(updateError.message);

    const { error: ticketSyncError, updatedCount: syncedTickets } =
      await syncNovelApprovalTicket(
        client,
        novel.id,
        status,
        action.action === "approve_novel" ? null : action.note,
        { requestChanges: action.action === "request_novel_changes" }
      );
    if (ticketSyncError) return databaseError(ticketSyncError.message);

    const ownerId = firstRelation(novel.providers)?.owner_id;
    // ขอให้แก้ไข + มี Ticket ขอเผยแพร่เดิมที่เพิ่งอัปเดตข้อความแล้ว → ไม่ต้องเปิดใบแจ้งเตือนซ้ำ
    const skipNotice =
      action.action === "request_novel_changes" && syncedTickets > 0;
    if (ownerId && !skipNotice) {
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: ownerId,
        targetId: novel.id,
        title:
          action.action === "approve_novel"
            ? `อนุมัติเรื่อง: ${novel.title}`
            : action.action === "request_novel_changes"
              ? `ขอให้แก้ไขนิยาย: ${novel.title}`
              : `ไม่อนุมัติเรื่อง: ${novel.title}`,
        adminNote:
          action.action === "approve_novel"
            ? "ผลงานของคุณผ่านการตรวจสอบและเผยแพร่บน OriginTOON เรียบร้อยแล้ว"
            : `เหตุผลที่ไม่ผ่านการอนุมัติ: ${action.note}`,
        status,
      });

      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "request_chapter_changes") {
    const { data: chapter, error: chapterError } = await client
      .from("chapters")
      .select(
        "id, novel_id, chapter_number, title, content, approval_status, changes_requested_at, changes_requested_digest, novels(title, providers(owner_id))"
      )
      .eq("id", action.chapterId)
      .maybeSingle();

    if (chapterError) return databaseError(chapterError.message);
    if (!chapter) {
      return NextResponse.json(
        { message: "ไม่พบตอนที่ต้องการดำเนินการ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (chapter.approval_status === "approved") {
      return NextResponse.json(
        { message: ALREADY_APPROVED_MESSAGE },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    const chapterDigest = chapterContentDigest(chapter);
    if (
      contentReviewState(
        chapter.approval_status,
        chapter.changes_requested_at,
        chapter.changes_requested_digest,
        chapterDigest
      ) === "awaiting_author"
    ) {
      return NextResponse.json(
        { message: CHANGES_ALREADY_REQUESTED_MESSAGE },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: updateError } = await client
      .from("chapters")
      .update({
        approval_status: "pending",
        changes_requested_at: new Date().toISOString(),
        changes_requested_note: action.note,
        changes_requested_digest: chapterDigest,
      })
      .eq("id", chapter.id);
    if (updateError) return databaseError(updateError.message);

    const novel = firstRelation(chapter.novels);
    const provider = novel ? firstRelation(novel.providers) : null;
    if (provider?.owner_id) {
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: provider.owner_id,
        targetId: chapter.id,
        title: `ขอให้แก้ไขตอนที่ ${chapter.chapter_number}${chapter.title ? ` - ${chapter.title}` : ""}`,
        adminNote: `กรุณาแก้ไขตอนในเรื่อง "${novel?.title || "นิยาย"}" ตามข้อเสนอแนะ: ${action.note}`,
        status: "pending",
      });
      if (noticeError) return databaseError(noticeError);
    }
  } else if (
    action.action === "approve_chapter" ||
    action.action === "reject_chapter"
  ) {
    const { data: chapter, error: chapterError } = await client
      .from("chapters")
      .select(
        "id, novel_id, chapter_number, title, content, approval_status, changes_requested_at, changes_requested_digest, novels(title, providers(owner_id))"
      )
      .eq("id", action.chapterId)
      .maybeSingle();

    if (chapterError) return databaseError(chapterError.message);
    if (!chapter) {
      return NextResponse.json(
        { message: "ไม่พบตอนที่ต้องการดำเนินการ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (action.action === "approve_chapter") {
      if (chapter.approval_status === "approved") {
        return NextResponse.json(
          { message: ALREADY_APPROVED_MESSAGE },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
      if (
        contentReviewState(
          chapter.approval_status,
          chapter.changes_requested_at,
          chapter.changes_requested_digest,
          chapterContentDigest(chapter)
        ) === "awaiting_author"
      ) {
        return NextResponse.json(
          { message: WAITING_FOR_AUTHOR_MESSAGE },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    const status = action.action === "approve_chapter" ? "approved" : "rejected";
    const { error: updateError } = action.action === "approve_chapter"
      ? await client
          .from("chapters")
          .update({
            approval_status: status,
            published_at: new Date().toISOString(),
            ...CLEAR_CHANGE_REQUEST,
          })
          .eq("id", action.chapterId)
      : await client.from("chapters").delete().eq("id", action.chapterId);

    if (updateError) return databaseError(updateError.message);

    const novel = firstRelation(chapter.novels);
    const provider = novel ? firstRelation(novel.providers) : null;
    if (provider?.owner_id) {
      const chapterLabel = `ตอนที่ ${chapter.chapter_number}${
        chapter.title ? ` - ${chapter.title}` : ""
      }`;
      const novelTitle = novel?.title || "นิยาย";
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: provider.owner_id,
        targetId: chapter.id,
        title:
          action.action === "approve_chapter"
            ? `อนุมัติตอน: ${chapterLabel}`
            : `ไม่อนุมัติตอน: ${chapterLabel}`,
        adminNote:
          action.action === "approve_chapter"
            ? `ตอน "${chapterLabel}" ในเรื่อง "${novelTitle}" ผ่านการตรวจสอบและเผยแพร่แล้ว`
            : `ตอน "${chapterLabel}" ในเรื่อง "${novelTitle}" ไม่ผ่านการอนุมัติ: ${action.note}`,
        status,
      });

      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "delete_chapter") {
    const { data: chapter, error: chapterError } = await client
      .from("chapters")
      .select(
        "id, novel_id, chapter_number, title, novels(title, providers(owner_id))"
      )
      .eq("id", action.chapterId)
      .maybeSingle();

    if (chapterError) return databaseError(chapterError.message);
    if (!chapter) {
      return NextResponse.json(
        { message: "ไม่พบตอนที่ต้องการลบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: deleteError } = await client
      .from("chapters")
      .delete()
      .eq("id", action.chapterId);

    if (deleteError) return databaseError(deleteError.message);

    const novel = firstRelation(chapter.novels);
    const provider = novel ? firstRelation(novel.providers) : null;
    if (provider?.owner_id) {
      const chapterLabel = `ตอนที่ ${chapter.chapter_number}${
        chapter.title ? ` - ${chapter.title}` : ""
      }`;
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: provider.owner_id,
        targetId: chapter.id,
        title: `แจ้งลบตอน: ${chapterLabel}`,
        adminNote: `ตอน "${chapterLabel}" ในเรื่อง "${novel?.title || "นิยาย"}" ถูกลบโดยแอดมิน: ${action.note}`,
      });

      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "delete_novel") {
    const { data: novel, error: novelError } = await client
      .from("novels")
      .select("id, title, providers(owner_id)")
      .eq("id", action.novelId)
      .maybeSingle();

    if (novelError) return databaseError(novelError.message);
    if (!novel) {
      return NextResponse.json(
        { message: "ไม่พบนิยายที่ต้องการลบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: deleteError } = await client
      .from("novels")
      .delete()
      .eq("id", action.novelId);

    if (deleteError) return databaseError(deleteError.message);

    const { error: ticketSyncError } = await syncNovelApprovalTicket(
      client,
      novel.id,
      "rejected",
      `ปิดคำขอเนื่องจากลบผลงาน: ${action.note}`
    );
    if (ticketSyncError) return databaseError(ticketSyncError.message);

    const ownerId = firstRelation(novel.providers)?.owner_id;
    if (ownerId) {
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: ownerId,
        title: `แจ้งลบนิยายเรื่อง: ${novel.title}`,
        adminNote: `ผลงานของคุณถูกลบออกจากระบบ เนื่องจาก: ${action.note}`,
      });
      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "delete_comment") {
    const { data: comment, error: commentError } = await client
      .from("comments")
      .select("id, user_id, novel_id, content, novels(title)")
      .eq("id", action.commentId)
      .maybeSingle();

    if (commentError) return databaseError(commentError.message);
    if (!comment) {
      return NextResponse.json(
        { message: "ไม่พบความคิดเห็นที่ต้องการลบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: deleteError } = await client
      .from("comments")
      .delete()
      .eq("id", action.commentId);

    if (deleteError) return databaseError(deleteError.message);

    const noticeError = await sendOneWayAdminNotice(client, {
      recipientUserId: comment.user_id,
      targetId: comment.novel_id,
      title: `แจ้งลบความคิดเห็นในเรื่อง: ${
        firstRelation(comment.novels)?.title || "นิยาย"
      }`,
      adminNote: `ความคิดเห็นของคุณ ("${comment.content.slice(0, 60)}...") ถูกลบเนื่องจาก: ${action.note}`,
    });
    if (noticeError) return databaseError(noticeError);
  } else if (action.action === "reply_ticket") {
    const { data: ticket, error: ticketError } = await client
      .from("tickets")
      .select("id")
      .eq("id", action.ticketId)
      .eq("type", "general")
      .eq("status", "pending")
      .maybeSingle();

    if (ticketError) return databaseError(ticketError.message);
    if (!ticket) {
      return NextResponse.json(
        { message: "ไม่พบ Ticket ที่เปิดอยู่หรือ Ticket นี้ดำเนินการแล้ว" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: updatedTicket, error: updateError } = await client
      .from("tickets")
      .update({
        status: "approved",
        admin_note: action.note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ticket.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateError) return databaseError(updateError.message);
    if (!updatedTicket) {
      return NextResponse.json(
        { message: "Ticket นี้ถูกดำเนินการโดยผู้ดูแลท่านอื่นแล้ว" },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
  } else if (action.action === "process_ticket_request") {
    const { data: ticket, error: ticketError } = await client
      .from("tickets")
      .select(
        "id, user_id, type, status, title, details, changes_requested_at, changes_requested_digest"
      )
      .eq("id", action.ticketId)
      .maybeSingle();

    if (ticketError) return databaseError(ticketError.message);
    if (!ticket || ticket.type !== "general" || ticket.status !== "pending") {
      return NextResponse.json(
        { message: "ไม่พบ Ticket ที่เปิดอยู่หรือ Ticket นี้ดำเนินการแล้ว" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const request = parseTicketRequestDetails(ticket.details);
    const requestLabel = ticketRequestLabelFromTitle(ticket.title);
    const expectedRequestLabel = request
      ? request.kind === "manage_chapter"
        ? "จัดการตอน"
        : request.kind === "delete_chapter"
          ? "ลบตอน"
          : request.kind === "delete_novel"
            ? "ลบผลงาน"
            : "แก้ไขข้อมูลนิยาย"
      : null;
    if (!request || requestLabel !== expectedRequestLabel) {
      return NextResponse.json(
        { message: "ข้อมูลคำขอใน Ticket ไม่ถูกต้อง" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const ticketWaitingForAuthor =
      contentReviewState(
        "pending",
        ticket.changes_requested_at,
        ticket.changes_requested_digest,
        ticketDetailsDigest(ticket.details)
      ) === "awaiting_author";

    if (action.decision === "request_changes") {
      if (action.note === null) {
        return NextResponse.json(
          { message: "กรุณาระบุสิ่งที่ต้องแก้ไข" },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      if (ticketWaitingForAuthor) {
        return NextResponse.json(
          { message: CHANGES_ALREADY_REQUESTED_MESSAGE },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
      const { data: updatedTicket, error: updateTicketError } = await client
        .from("tickets")
        .update({
          admin_note: `${CHANGES_REQUEST_PREFIX}${action.note}`,
          changes_requested_at: new Date().toISOString(),
          changes_requested_note: action.note,
          changes_requested_digest: ticketDetailsDigest(ticket.details),
          changes_resubmitted_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ticket.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (updateTicketError) return databaseError(updateTicketError.message);
      if (!updatedTicket) {
        return NextResponse.json(
          { message: "Ticket นี้ถูกดำเนินการแล้ว" },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
      // ข้อความถึงผู้เขียนอยู่ที่ Ticket เดิม (admin_note) และขึ้นในกล่องข้อความ/ป้ายแจ้งเตือนอยู่แล้ว
      // จึงไม่สร้างใบแจ้งเตือนใหม่ที่ "ปิดแล้ว" ซ้ำอีกใบ
      return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    }

    if (action.decision === "approve" && ticketWaitingForAuthor) {
      return NextResponse.json(
        { message: WAITING_FOR_AUTHOR_MESSAGE },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (action.decision === "approve") {
      const { data: novel, error: novelError } = await client
        .from("novels")
        .select("id, title, synopsis, providers(owner_id)")
        .eq("id", request.novelId)
        .maybeSingle();

      if (novelError) return databaseError(novelError.message);
      if (!novel) {
        return NextResponse.json(
          { message: "ไม่พบนิยายที่เกี่ยวข้องกับคำขอนี้" },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }

      const provider = firstRelation(novel.providers);
      if (provider?.owner_id !== ticket.user_id) {
        return NextResponse.json(
          { message: "Ticket นี้ไม่ได้เป็นคำขอของเจ้าของนิยาย" },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (request.kind === "manage_chapter") {
        const now = new Date().toISOString();
        if (request.operation === "add") {
          const { data: existingChapter, error: existingChapterError } =
            await client
              .from("chapters")
              .select("id")
              .eq("novel_id", novel.id)
              .eq("chapter_number", request.chapterNumber)
              .maybeSingle();

          if (existingChapterError) {
            return databaseError(existingChapterError.message);
          }
          if (existingChapter) {
            return NextResponse.json(
              { message: "หมายเลขตอนนี้มีอยู่แล้ว กรุณาตรวจสอบก่อนดำเนินการ" },
              { status: 409, headers: { "Cache-Control": "no-store" } }
            );
          }

          const { error: insertError } = await client.from("chapters").insert({
            novel_id: novel.id,
            chapter_number: request.chapterNumber,
            title: request.chapterTitle,
            content: request.content,
            approval_status: "approved",
            published_at: now,
            views: 0,
          });
          if (insertError) return databaseError(insertError.message);
        } else {
          const { data: chapter, error: chapterError } = request.chapterId
            ? await client
                .from("chapters")
                .select("id")
                .eq("id", request.chapterId)
                .eq("novel_id", novel.id)
                .maybeSingle()
            : await client
                .from("chapters")
                .select("id")
                .eq("novel_id", novel.id)
                .eq("chapter_number", request.chapterNumber)
                .maybeSingle();

          if (chapterError) return databaseError(chapterError.message);
          if (!chapter) {
            return NextResponse.json(
              { message: "ไม่พบตอนที่ต้องการแก้ไข" },
              { status: 404, headers: { "Cache-Control": "no-store" } }
            );
          }

          const { data: duplicateChapter, error: duplicateError } =
            await client
              .from("chapters")
              .select("id")
              .eq("novel_id", novel.id)
              .eq("chapter_number", request.chapterNumber)
              .neq("id", chapter.id)
              .maybeSingle();

          if (duplicateError) return databaseError(duplicateError.message);
          if (duplicateChapter) {
            return NextResponse.json(
              { message: "หมายเลขตอนนี้มีอยู่แล้ว กรุณาตรวจสอบก่อนดำเนินการ" },
              { status: 409, headers: { "Cache-Control": "no-store" } }
            );
          }

          const { error: updateChapterError } = await client
            .from("chapters")
            .update({
              chapter_number: request.chapterNumber,
              title: request.chapterTitle,
              content: request.content,
              approval_status: "approved",
              published_at: now,
              ...CLEAR_CHANGE_REQUEST,
            })
            .eq("id", chapter.id)
            .eq("novel_id", novel.id);

          if (updateChapterError) {
            return databaseError(updateChapterError.message);
          }
        }
      } else if (request.kind === "delete_chapter") {
        const { data: chapter, error: chapterError } = await client
          .from("chapters")
          .select("id")
          .eq("id", request.chapterId)
          .eq("novel_id", novel.id)
          .maybeSingle();

        if (chapterError) return databaseError(chapterError.message);
        if (!chapter) {
          return NextResponse.json(
            { message: "ไม่พบตอนที่ต้องการลบ" },
            { status: 404, headers: { "Cache-Control": "no-store" } }
          );
        }

        const { error: deleteError } = await client
          .from("chapters")
          .delete()
          .eq("id", chapter.id)
          .eq("novel_id", novel.id);
        if (deleteError) return databaseError(deleteError.message);
      } else if (request.kind === "edit_novel") {
        const { error: updateNovelError } = await client
          .from("novels")
          .update({
            title: request.title,
            author: request.author,
            cover_url: request.coverUrl,
            synopsis:
              request.synopsis === undefined
                ? novel.synopsis
                : request.synopsis,
            updated_at: new Date().toISOString(),
          })
          .eq("id", novel.id);

        if (updateNovelError) return databaseError(updateNovelError.message);
      } else {
        const { error: deleteError } = await client
          .from("novels")
          .delete()
          .eq("id", novel.id);
        if (deleteError) return databaseError(deleteError.message);
      }
    }

    const { data: updatedTicket, error: updateTicketError } = await client
      .from("tickets")
      .update({
        status: action.decision === "approve" ? "approved" : "rejected",
        admin_note: action.note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ticket.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateTicketError) return databaseError(updateTicketError.message);
    if (!updatedTicket) {
      return NextResponse.json(
        { message: "Ticket นี้ถูกดำเนินการโดยผู้ดูแลท่านอื่นแล้ว" },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
