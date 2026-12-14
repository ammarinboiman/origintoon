"use client";

import { useEffect, useRef, useState } from "react";
import FlaggedText from "@/components/FlaggedText";

interface ExpandableSynopsisProps {
  text: string;
  className?: string;
  /** ไฮไลต์ต่างภาษา/คำหยาบ (ใช้ในโหมดพรีวิวของแอดมิน) */
  highlightFlagged?: boolean;
}

export default function ExpandableSynopsis({
  text,
  className = "",
  highlightFlagged = false,
}: ExpandableSynopsisProps) {
  const paragraphRef = useRef<HTMLParagraphElement>(null);
  const [expansion, setExpansion] = useState({ text: "", expanded: false });
  const [measurement, setMeasurement] = useState({
    text: "",
    needsExpansion: false,
  });
  const expanded = expansion.text === text && expansion.expanded;
  const needsExpansion =
    measurement.text === text && measurement.needsExpansion;

  useEffect(() => {
    const paragraph = paragraphRef.current;
    if (!paragraph || expanded) return;

    const measureOverflow = () => {
      setMeasurement({
        text,
        needsExpansion: paragraph.scrollWidth > paragraph.clientWidth + 1,
      });
    };

    const observer = new ResizeObserver(measureOverflow);
    observer.observe(paragraph);
    const frame = requestAnimationFrame(measureOverflow);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [expanded, text]);

  return (
    <div className="min-w-0">
      <p
        ref={paragraphRef}
        className={`${className} ${
          expanded ? "whitespace-pre-line break-words" : "truncate"
        }`}
      >
        {highlightFlagged ? <FlaggedText text={text} /> : text}
      </p>
      {(needsExpansion || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpansion({ text, expanded: !expanded })}
          className="mt-1 text-xs font-semibold text-orange-300 transition hover:text-orange-200"
        >
          {expanded ? "ย่อ" : "อ่านต่อ"}
        </button>
      )}
    </div>
  );
}
