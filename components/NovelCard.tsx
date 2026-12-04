import React from "react";
import Link from "next/link";
import Image from "next/image";
import { AtSign } from "lucide-react";
import type { NovelStatus } from "@/types/novel";

interface DisplayNovel {
  id: string;
  title: string;
  cover_url: string | null;
  providerName: string;
  status: NovelStatus;
  statusLabel: string;
  chapter_count?: number;
}

interface NovelCardProps {
  novel: DisplayNovel;
  onClick?: () => void;
  /** โหลดรูปทันที (ใช้กับการ์ดที่อยู่ด้านบนของหน้า) */
  eager?: boolean;
}

export default function NovelCard({
  novel,
  onClick,
  eager = false,
}: NovelCardProps) {
  return (
    <Link
      href={`/Novels/${novel.id}`}
      onClick={onClick}
      className="group cursor-pointer flex flex-col"
    >
      <div className="relative w-full aspect-[3/4] bg-[#dcdcdc] rounded-xl overflow-hidden mb-2 group-hover:ring-2 group-hover:ring-orange-500/80 transition">
        {novel.cover_url ? (
          <Image
            src={novel.cover_url}
            alt={novel.title}
            fill
            sizes="(max-width: 640px) 50vw, 25vw"
            loading={eager ? "eager" : undefined}
            className="object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-500 text-xs">
            ไม่มีปก
          </div>
        )}
      </div>

      <h3 className="text-xs sm:text-[13px] font-bold text-white truncate group-hover:text-orange-400 transition">
        {novel.title}
      </h3>

      <p className="text-[11px] mt-0.5">
        <span className={novel.status === "ongoing" ? "text-green-300" : "text-blue-300"}>
          {novel.statusLabel}
        </span>{" "}
        • {novel.chapter_count ?? 0} ตอน
      </p>

      <div className="flex items-center gap-1 mt-1 text-[11px] text-[#22c55e]">
        <AtSign className="w-3 h-3 stroke-[2.2]" />
        <span className="truncate">{novel.providerName}</span>
      </div>
    </Link>
  );
}