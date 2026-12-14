"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

interface AiSummary {
  points: string[];
  changeType: "typo" | "edit" | "rewrite" | "expansion" | "trim";
  quickApprove: boolean;
  caution: string | null;
}

interface ChangeSummaryResponse {
  kind: "chapter_edit" | "novel_edit" | "unsupported";
  message?: string;
  localPoints?: string[];
  sample?: string;
  ai?: AiSummary | null;
  aiError?: string;
}

const CHANGE_TYPE_LABEL: Record<AiSummary["changeType"], string> = {
  typo: "แก้คำผิด",
  edit: "ปรับถ้อยคำ",
  rewrite: "เขียนใหม่เป็นส่วนใหญ่",
  expansion: "เพิ่มเนื้อหา",
  trim: "ตัดเนื้อหา",
};

/**
 * สรุปการเปลี่ยนแปลงของคำขอแก้ไข (ใน Preview ของแอดมิน)
 * - เปิดมาแล้วเทียบ "เดิม/ใหม่" ให้ทันทีด้วยโค้ด (ฟรี)
 * - ปุ่ม AI สรุป 3–5 บรรทัด เรียกเฉพาะตอนกด และส่งแค่ส่วนที่ต่าง
 */
export default function ChangeSummaryPanel({ ticketId }: { ticketId: string }) {
  const [data, setData] = useState<ChangeSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSample, setShowSample] = useState(false);

  const request = useCallback(
    async (useAi: boolean): Promise<ChangeSummaryResponse> => {
      const res = await fetch("/api/admin/change-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, useAi }),
        cache: "no-store",
      });
      let body: (ChangeSummaryResponse & { message?: string }) | null = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (!res.ok || !body) {
        throw new Error(body?.message || "โหลดการเปรียบเทียบไม่สำเร็จ");
      }
      return body;
    },
    [ticketId]
  );

  useEffect(() => {
    let cancelled = false;
    request(false)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "โหลดการเปรียบเทียบไม่สำเร็จ");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request]);

  const runAi = async () => {
    setAiLoading(true);
    setError(null);
    try {
      const result = await request(true);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "สรุปด้วย AI ไม่สำเร็จ");
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-gray-700 bg-[#0f172a] p-3 text-xs text-gray-400">
        กำลังเทียบกับของเดิม...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-lg border border-red-700 bg-red-950/50 p-3 text-xs text-red-200">
        {error}
      </div>
    );
  }

  if (!data || data.kind === "unsupported") {
    return data?.message ? (
      <div className="rounded-lg border border-gray-700 bg-[#0f172a] p-3 text-xs text-gray-400">
        {data.message}
      </div>
    ) : null;
  }

  const canAskAi =
    data.kind === "chapter_edit" ||
    (data.kind === "novel_edit" &&
      (data.localPoints ?? []).some((p) => p.startsWith("เรื่องย่อ")));

  return (
    <div className="rounded-lg border border-violet-600/70 bg-violet-950/30 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-violet-200">สรุปการเปลี่ยนแปลงจากของเดิม</p>
        {canAskAi && (
          <button
            type="button"
            onClick={runAi}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white transition disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {aiLoading
                ? "AI กำลังสรุป..."
                : data.ai
                  ? "ให้ AI สรุปใหม่"
                  : "ให้ AI สรุป 3–5 บรรทัด"}
            </span>
          </button>
        )}
      </div>

      <ul className="space-y-1 text-xs text-gray-200 list-disc pl-4">
        {(data.localPoints ?? []).map((point, idx) => (
          <li key={idx} className="break-words">
            {point}
          </li>
        ))}
      </ul>

      {data.ai && (
        <div className="rounded-lg border border-violet-500/60 bg-[#0f172a] p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded border border-violet-500 bg-violet-950 px-2 py-0.5 font-bold text-violet-200">
              สรุปโดย AI • {CHANGE_TYPE_LABEL[data.ai.changeType]}
            </span>
            {data.ai.quickApprove && (
              <span className="rounded border border-emerald-600 bg-emerald-950 px-2 py-0.5 font-semibold text-emerald-200">
                เหมือนเป็นการแก้เล็กน้อย — อ่านผ่านๆ ได้ (ผู้ตัดสินคือแอดมิน)
              </span>
            )}
          </div>
          <ol className="space-y-1 text-xs text-gray-100 list-decimal pl-4">
            {data.ai.points.map((point, idx) => (
              <li key={idx} className="break-words">
                {point}
              </li>
            ))}
          </ol>
          {data.ai.caution && (
            <p className="rounded-md border border-amber-600 bg-amber-950/60 px-2.5 py-1.5 text-xs text-amber-100">
              ⚠ {data.ai.caution}
            </p>
          )}
        </div>
      )}

      {(error || data.aiError) && (
        <p className="text-xs text-red-300">{error || data.aiError}</p>
      )}

      {data.sample && (
        <div>
          <button
            type="button"
            onClick={() => setShowSample((v) => !v)}
            className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 underline cursor-pointer"
          >
            {showSample ? "ซ่อนจุดที่ต่าง" : "ดูจุดที่ต่าง (เดิม → ใหม่)"}
          </button>
          {showSample && (
            <pre className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-gray-700 bg-[#0f172a] p-3 text-[11px] leading-5 text-gray-200 font-sans">
              {data.sample}
            </pre>
          )}
        </div>
      )}

      <p className="text-[10px] text-gray-500">
        เทียบด้วยโค้ดฟรี • ปุ่ม AI ใช้โควตาเฉพาะตอนกด และส่งแค่ส่วนที่ต่าง • AI ช่วยสรุปเท่านั้น ไม่ได้อนุมัติแทน
      </p>
    </div>
  );
}
