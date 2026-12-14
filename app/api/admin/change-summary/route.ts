import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authorizeAdminRequest } from "@/lib/adminServer";
import { generateJsonText } from "@/lib/geminiJson";
import { parseTicketRequestDetails } from "@/lib/ticketRequests";
import {
  diffTexts,
  renderHunks,
  type DiffStats,
  type TextDiff,
} from "@/lib/textDiff";

/**
 * สรุปว่า "คำขอแก้ไข" เปลี่ยนอะไรจากของเดิมบ้าง
 * - ส่วนเทียบข้อความ (diff) ทำบนเซิร์ฟเวอร์ ฟรี และได้ผลทันที
 * - ส่วนสรุป 3–5 บรรทัดด้วย AI ทำเฉพาะเมื่อแอดมินกดปุ่ม (useAi = true) และส่งเฉพาะจุดที่ต่าง
 * AI ช่วยสรุปเท่านั้น ไม่ตัดสินอนุมัติ/ปฏิเสธ
 */

interface AiChangeSummary {
  points: string[];
  changeType: "typo" | "edit" | "rewrite" | "expansion" | "trim";
  quickApprove: boolean;
  caution: string | null;
}

const AI_CACHE_TTL_MS = 30 * 60 * 1000;
const aiCache = new Map<string, { expiresAt: number; value: AiChangeSummary }>();

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function localPoints(stats: DiffStats, extra: string[] = []): string[] {
  const points = [...extra];
  if (stats.identical) {
    points.push("เนื้อหาไม่มีการเปลี่ยนแปลง");
    return points;
  }
  points.push(
    `แก้ไข ${stats.hunkCount.toLocaleString("en-US")} จุด (ประมาณ ${stats.changedPercent}% ของเนื้อหา) • เพิ่ม ${stats.addedLines.toLocaleString("en-US")} บรรทัด • ลบ ${stats.removedLines.toLocaleString("en-US")} บรรทัด`
  );
  points.push(
    `ความยาว ${stats.oldChars.toLocaleString("en-US")} → ${stats.newChars.toLocaleString("en-US")} ตัวอักษร`
  );
  return points;
}

function parseAiSummary(raw: string): AiChangeSummary | null {
  let value: unknown;
  try {
    value = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const points = Array.isArray(record.points)
    ? record.points
        .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
        .map((p) => p.trim().slice(0, 300))
        .slice(0, 5)
    : [];
  if (points.length === 0) return null;
  const allowed = ["typo", "edit", "rewrite", "expansion", "trim"] as const;
  const changeType = allowed.find((t) => t === record.changeType) ?? "edit";
  const caution =
    typeof record.caution === "string" && record.caution.trim()
      ? record.caution.trim().slice(0, 300)
      : null;
  return {
    points,
    changeType,
    quickApprove: record.quickApprove === true,
    caution,
  };
}

async function summarizeWithAi(params: {
  cacheKey: string;
  subject: string;
  stats: DiffStats;
  diffText: string;
}): Promise<{ value: AiChangeSummary | null; error?: string }> {
  const cached = aiCache.get(params.cacheKey);
  if (cached && cached.expiresAt > Date.now()) return { value: cached.value };

  const prompt = [
    "คุณเป็นผู้ช่วยสรุปการเปลี่ยนแปลงให้แอดมินแพลตฟอร์มนิยาย (ช่วยสรุปเท่านั้น ไม่ใช่ผู้ตัดสินว่าจะอนุมัติหรือปฏิเสธ)",
    `หัวข้อ: ${params.subject}`,
    `สถิติ: เปลี่ยนประมาณ ${params.stats.changedPercent}% • ${params.stats.hunkCount} จุด • เพิ่ม ${params.stats.addedLines} บรรทัด • ลบ ${params.stats.removedLines} บรรทัด • ${params.stats.oldChars} → ${params.stats.newChars} ตัวอักษร`,
    "ด้านล่างคือเฉพาะจุดที่ต่างระหว่างฉบับเดิมกับฉบับใหม่ (รูปแบบ «เดิม» → «ใหม่») สรุปจากข้อความจริงเท่านั้น อย่าเดา",
    "ให้ตอบเป็น JSON ตามโครงสร้างนี้เท่านั้น:",
    '{"points":["..."],"changeType":"typo|edit|rewrite|expansion|trim","quickApprove":true,"caution":null}',
    "- points: สรุป 3–5 ข้อ แต่ละข้อสั้น (ไม่เกิน ~120 ตัวอักษร) บอกว่าเปลี่ยนอะไร เช่น แก้คำผิดตรงไหน เพิ่ม/ลบฉากอะไร เปลี่ยนชื่อตัวละคร/ศัพท์เฉพาะหรือไม่ ยกตัวอย่างคำสั้นๆ จริงประกอบ",
    "- changeType: typo = แก้คำผิด/เครื่องหมายเท่านั้น, edit = ปรับถ้อยคำบางจุด, rewrite = เขียนใหม่เป็นส่วนใหญ่, expansion = เพิ่มเนื้อหาเป็นหลัก, trim = ตัดเนื้อหาเป็นหลัก",
    "- quickApprove: true เฉพาะเมื่อเป็นการแก้คำผิดหรือปรับถ้อยคำเล็กน้อยล้วนๆ และไม่พบสิ่งผิดปกติ (เป็นแค่คำแนะนำว่าอ่านผ่านๆ ได้ แอดมินเป็นผู้ตัดสินเอง)",
    "- caution: ถ้าพบสิ่งที่แอดมินควรดูเอง เช่น เพิ่มลิงก์/เบอร์/โฆษณา เพิ่มคำหยาบ เปลี่ยนชื่อตัวละครไม่สม่ำเสมอ ตัดเนื้อหาจำนวนมาก ให้เขียนสั้นๆ ไม่เช่นนั้นเป็น null",
    "เขียนเป็นภาษาไทยที่กระชับ",
    "",
    params.diffText,
  ].join("\n");

  const raw = await generateJsonText(prompt);
  if (!raw) return { value: null, error: "เรียก AI ไม่สำเร็จ (ยังไม่ได้ตั้งค่า key หรือโควตาเต็ม) ลองใหม่อีกครั้งภายหลัง" };
  const parsed = parseAiSummary(raw);
  if (!parsed) return { value: null, error: "อ่านผลสรุปจาก AI ไม่ได้ ลองกดใหม่อีกครั้ง" };

  aiCache.set(params.cacheKey, { expiresAt: Date.now() + AI_CACHE_TTL_MS, value: parsed });
  if (aiCache.size > 200) {
    const oldest = aiCache.keys().next().value;
    if (oldest) aiCache.delete(oldest);
  }
  return { value: parsed };
}

export async function POST(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ message: "รูปแบบคำขอไม่ถูกต้อง" }, 400);
  }
  const record = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const ticketId = typeof record.ticketId === "string" ? record.ticketId.trim() : "";
  const useAi = record.useAi === true;
  if (!ticketId || ticketId.length > 200) {
    return json({ message: "ไม่ได้ระบุ Ticket" }, 400);
  }

  const client = authorization.client;
  const ticketRes = await client
    .from("tickets")
    .select("id, type, details")
    .eq("id", ticketId)
    .maybeSingle();
  if (ticketRes.error) return json({ message: ticketRes.error.message }, 500);
  if (!ticketRes.data) return json({ message: "ไม่พบ Ticket" }, 404);

  const req = parseTicketRequestDetails(ticketRes.data.details);

  // ── แก้ไขตอน ───────────────────────────────────────────
  if (req?.kind === "manage_chapter") {
    if (req.operation !== "edit") {
      return json({
        kind: "unsupported",
        message: "คำขอเพิ่มตอนใหม่ ไม่มีเนื้อหาเดิมให้เทียบ",
      });
    }

    const chapterQuery = client
      .from("chapters")
      .select("id, title, content, chapter_number");
    const chapterRes = req.chapterId
      ? await chapterQuery.eq("id", req.chapterId).maybeSingle()
      : await chapterQuery
          .eq("novel_id", req.novelId)
          .eq("chapter_number", req.chapterNumber)
          .maybeSingle();
    if (chapterRes.error) return json({ message: chapterRes.error.message }, 500);
    if (!chapterRes.data) {
      return json({
        kind: "unsupported",
        message: "ไม่พบตอนเดิมในระบบ (อาจถูกลบไปแล้ว) จึงเทียบไม่ได้",
      });
    }

    const oldContent = String(chapterRes.data.content ?? "");
    const oldTitle = (chapterRes.data.title as string | null) ?? null;
    const diff: TextDiff = diffTexts(oldContent, req.content);

    const extra: string[] = [];
    const titleChanged = (oldTitle ?? "").trim() !== (req.chapterTitle ?? "").trim();
    if (titleChanged) {
      extra.push(`ชื่อตอนเปลี่ยน: “${oldTitle || "-"}” → “${req.chapterTitle || "-"}”`);
    }

    const diffText = renderHunks(diff.hunks);
    const payload: Record<string, unknown> = {
      kind: "chapter_edit",
      stats: diff.stats,
      localPoints: localPoints(diff.stats, extra),
      sample: renderHunks(diff.hunks, 1800),
    };

    if (useAi && !diff.stats.identical) {
      const subject = `ตอนที่ ${req.chapterNumber} ของเรื่อง “${req.novelTitle}”${
        titleChanged ? ` (ชื่อตอนเปลี่ยนจาก “${oldTitle || "-"}” เป็น “${req.chapterTitle || "-"}”)` : ""
      }`;
      const ai = await summarizeWithAi({
        cacheKey: `${ticketId}:${digest(oldContent + "\u0000" + req.content + (req.chapterTitle ?? ""))}`,
        subject,
        stats: diff.stats,
        diffText,
      });
      payload.ai = ai.value;
      if (ai.error) payload.aiError = ai.error;
    }
    return json(payload);
  }

  // ── แก้ไขข้อมูลนิยาย ─────────────────────────────────
  if (req?.kind === "edit_novel") {
    const novelRes = await client
      .from("novels")
      .select("title, author, synopsis, cover_url")
      .eq("id", req.novelId)
      .maybeSingle();
    if (novelRes.error) return json({ message: novelRes.error.message }, 500);
    if (!novelRes.data) {
      return json({
        kind: "unsupported",
        message: "ไม่พบนิยายเดิมในระบบ จึงเทียบไม่ได้",
      });
    }

    const current = novelRes.data as {
      title: string | null;
      author: string | null;
      synopsis: string | null;
      cover_url: string | null;
    };
    const points: string[] = [];
    if ((current.title ?? "").trim() !== req.title.trim()) {
      points.push(`ชื่อเรื่อง: “${current.title || "-"}” → “${req.title}”`);
    }
    if ((current.author ?? "").trim() !== (req.author ?? "").trim()) {
      points.push(`ผู้แต่ง: “${current.author || "-"}” → “${req.author || "-"}”`);
    }
    if (req.coverUrl && req.coverUrl !== current.cover_url) {
      points.push("เปลี่ยนรูปปก");
    }

    let synopsisDiff: TextDiff | null = null;
    if (req.synopsis !== undefined) {
      const before = current.synopsis ?? "";
      const after = req.synopsis ?? "";
      if (before.trim() !== after.trim()) {
        synopsisDiff = diffTexts(before, after);
        points.push(
          `เรื่องย่อเปลี่ยนประมาณ ${synopsisDiff.stats.changedPercent}% (${synopsisDiff.stats.oldChars.toLocaleString("en-US")} → ${synopsisDiff.stats.newChars.toLocaleString("en-US")} ตัวอักษร)`
        );
      }
    }
    if (points.length === 0) points.push("ข้อมูลไม่มีการเปลี่ยนแปลงจากของเดิม");

    const payload: Record<string, unknown> = {
      kind: "novel_edit",
      localPoints: points,
    };

    // ใช้ AI เฉพาะเมื่อเรื่องย่อเปลี่ยนจนต้องอ่านเทียบ (ฟิลด์สั้นๆ สรุปด้วยกฎด้านบนพอแล้ว)
    if (useAi && synopsisDiff && !synopsisDiff.stats.identical) {
      const ai = await summarizeWithAi({
        cacheKey: `${ticketId}:${digest(JSON.stringify([current, req]))}`,
        subject: `คำขอแก้ข้อมูลเรื่อง “${req.novelTitle}” (ดูเฉพาะเรื่องย่อ)`,
        stats: synopsisDiff.stats,
        diffText: renderHunks(synopsisDiff.hunks),
      });
      payload.ai = ai.value;
      if (ai.error) payload.aiError = ai.error;
    }
    return json(payload);
  }

  return json({
    kind: "unsupported",
    message: "คำขอประเภทนี้ไม่มีเนื้อหาให้เทียบการเปลี่ยนแปลง",
  });
}
