"use client";

import React, { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { scanLanguages } from "@/lib/languageScan";
import { scanProfanity } from "@/lib/profanity";
import { scanSpam } from "@/lib/spamScan";
import {
  appendReason,
  buildSignalReasons,
  quickReasonsFor,
  type ReasonAction,
  type ReasonSignals,
} from "@/lib/reasonDraft";

interface ReasonAssistProps {
  action: ReasonAction;
  /** ผลสแกนที่ระบบมีอยู่แล้ว (จากคิวตรวจ) */
  signals?: ReasonSignals;
  /** ข้อความที่ต้องสแกนเอง เช่น เนื้อหาคอมเมนต์ (ใช้เมื่อไม่มี signals) */
  scanText?: string;
  value: string;
  onChange: (next: string) => void;
}

/**
 * ปุ่มช่วยร่างเหตุผลตอนปฏิเสธ/ลบ — ไม่ใช้ AI
 * - "ร่างจากผลตรวจอัตโนมัติ": ดึงคำหยาบ/ภาษาอื่น/โฆษณา ที่ระบบสแกนไว้แล้วมาเป็นข้อความ
 * - ปุ่มเหตุผลที่ใช้บ่อย: กดเพื่อต่อท้ายข้อความ
 * ทุกอย่างเป็นร่าง แก้ไขได้ในช่องข้อความก่อนส่ง
 */
export default function ReasonAssist({
  action,
  signals,
  scanText,
  value,
  onChange,
}: ReasonAssistProps) {
  const draftLines = useMemo(() => {
    const resolved: ReasonSignals =
      signals ??
      (scanText
        ? {
            profanity: scanProfanity(scanText),
            language: scanLanguages(scanText),
            spam: scanSpam(scanText),
          }
        : {});
    return buildSignalReasons(resolved, action);
  }, [signals, scanText, action]);

  const quick = quickReasonsFor(action);

  const applyDraft = () => {
    let next = value;
    for (const line of draftLines) next = appendReason(next, line);
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {draftLines.length > 0 && (
        <button
          type="button"
          onClick={applyDraft}
          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500 bg-violet-950/60 px-3 py-1.5 text-[11px] font-bold text-violet-100 hover:bg-violet-900 transition cursor-pointer"
          title="สร้างร่างจากผลสแกนด้วยกฎ ไม่ได้เรียก AI"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>ร่างเหตุผลจากผลตรวจอัตโนมัติ ({draftLines.length} ข้อ)</span>
        </button>
      )}

      <div className="flex flex-wrap gap-1.5">
        {quick.map((reason) => (
          <button
            key={reason.label}
            type="button"
            onClick={() => onChange(appendReason(value, reason.text))}
            className="rounded-full border border-gray-600 bg-[#0f172a] px-2.5 py-1 text-[11px] font-semibold text-gray-200 hover:border-[#f97316] hover:text-white transition cursor-pointer"
          >
            + {reason.label}
          </button>
        ))}
      </div>
    </div>
  );
}
