import React from "react";
import { ImageOff, AtSign } from "lucide-react";
import { NovelItem } from "@/types/novel";

interface NovelCardProps {
  novel: NovelItem;
  onClick?: (novel: NovelItem) => void;
}

export default function NovelCard({ novel: novel, onClick }: NovelCardProps) {
  return (
    <div
      onClick={() => onClick?.(novel)}
      className="group cursor-pointer flex flex-col"
    >
      {/* Cover Thumbnail */}
      <div className="w-full aspect-[4/4.3] bg-[#dcdcdc] rounded-xl flex items-center justify-center mb-2 overflow-hidden group-hover:ring-2 group-hover:ring-orange-500/80 transition">
        <ImageOff className="w-12 h-12 text-black stroke-[2]" />
      </div>

      {/* Title */}
      <h3 className="text-xs sm:text-[13px] font-bold text-white truncate group-hover:text-orange-400 transition">
        {novel.title}
      </h3>

      {/* Chapter */}
      <p className="text-[11px] text-gray-400 mt-0.5">
        Chapter : {novel.chapter}
      </p>

      {/* Author */}
      <div className="flex items-center gap-1 mt-1 text-[11px] text-[#22c55e]">
        <AtSign className="w-3 h-3 stroke-[2.2]" />
        <span className="truncate">{novel.author}</span>
      </div>
    </div>
  );
}