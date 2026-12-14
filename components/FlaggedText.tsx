import React from "react";
import { splitFlaggedSegments } from "@/lib/languageScan";

/**
 * แสดงข้อความพร้อมไฮไลต์จุดที่แอดมินควรตรวจ (ใช้ในหน้า Preview ของแอดมิน)
 * - ส้ม: ตัวอักษรต่างภาษา (นอกเหนือไทย/อังกฤษ รวมภาษาจีน)
 * - แดง: คำหยาบ
 */
export default function FlaggedText({ text }: { text: string }) {
  const segments = splitFlaggedSegments(text);
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === "foreign") {
          return (
            <mark
              key={index}
              className="rounded bg-orange-500/30 px-0.5 text-orange-100 underline decoration-orange-400"
              title="ตัวอักษรนอกเหนือไทย/อังกฤษ (รวมภาษาจีน)"
            >
              {segment.text}
            </mark>
          );
        }
        if (segment.kind === "profanity") {
          return (
            <mark
              key={index}
              className="rounded bg-red-500/35 px-0.5 text-red-100 underline decoration-red-400 decoration-wavy"
              title="คำหยาบ"
            >
              {segment.text}
            </mark>
          );
        }
        return <React.Fragment key={index}>{segment.text}</React.Fragment>;
      })}
    </>
  );
}
