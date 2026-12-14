import "server-only";

/**
 * เรียก Gemini ให้ตอบเป็น JSON — ใช้ key/โมเดลชุดเดียวกับระบบกรองของแอดมิน
 * (GEMINI_SCREEN_API_KEY → GEMINI_API_KEY, สำรอง GEMINI_FALLBACK_API_KEY / GEMINI_FALLBACK_MODEL)
 * เรียกเฉพาะตอนแอดมินกดปุ่มเท่านั้น ไม่ได้รันอัตโนมัติ
 */

function validModel(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^models\//i, "");
  if (!trimmed || trimmed.startsWith("AQ.") || trimmed.startsWith("AIza") || /\s/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function fallbackKey(): string {
  const dedicated = process.env.GEMINI_FALLBACK_API_KEY?.trim() || "";
  if (dedicated) return dedicated;
  const legacy = process.env.GEMINI_FALLBACK_MODEL?.trim() || "";
  return legacy.startsWith("AIza") ? legacy : "";
}

async function callOnce(apiKey: string, model: string, prompt: string) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey.trim() },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("[AI Change Summary Gemini Error]", { model, status: res.status, error: errText.slice(0, 300) });
    return { text: null as string | null, status: res.status };
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return { text: json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null, status: res.status };
}

const RETRYABLE = new Set([429, 403, 503]);

export async function generateJsonText(prompt: string): Promise<string | null> {
  const primaryKey =
    process.env.GEMINI_SCREEN_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || "";
  const backupKey = fallbackKey();
  const activeKey = primaryKey || backupKey;
  if (!activeKey) return null;

  const primaryModel =
    validModel(process.env.GEMINI_SCREEN_MODEL) ||
    validModel(process.env.GEMINI_MODEL) ||
    "gemini-3.5-flash-lite";
  const backupModel = validModel(process.env.GEMINI_FALLBACK_MODEL) || "";

  const tryModel = async (model: string) => {
    let attempt = await callOnce(activeKey, model, prompt);
    if (!attempt.text && RETRYABLE.has(attempt.status) && backupKey && backupKey !== activeKey) {
      attempt = await callOnce(backupKey, model, prompt);
    }
    return attempt.text;
  };

  const first = await tryModel(primaryModel);
  if (first) return first;
  if (backupModel && backupModel !== primaryModel) return tryModel(backupModel);
  return null;
}
