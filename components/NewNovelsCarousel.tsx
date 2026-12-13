"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AtSign, ChevronLeft, ChevronRight } from "lucide-react";
import { STATUS_LABEL } from "@/types/novel";
import type { Novel } from "@/types/novel";

interface NewNovelsCarouselProps {
  novels: Novel[];
  loading?: boolean;
}

const AUTO_SLIDE_MS = 5000;
const GAP_PX = 14;
// สไลด์ที่มองเห็นตั้งแต่แรก (ตรงกลาง + ขอบซ้าย/ขวา) ให้โหลดทันที ไม่ lazy
const VISIBLE_EAGER = 3;

export default function NewNovelsCarousel({
  novels,
  loading = false,
}: NewNovelsCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  // เลื่อนไปยังสไลด์ที่ index (จัดให้อยู่กึ่งกลางจอ)
  const scrollToIndex = useCallback((index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const slide = track.children[index] as HTMLElement | undefined;
    if (!slide) return;
    track.scrollTo({
      left: slide.offsetLeft - (track.clientWidth - slide.clientWidth) / 2,
      behavior: "smooth",
    });
  }, []);

  // คำนวณสไลด์ที่อยู่ใกล้กึ่งกลางที่สุดเมื่อเลื่อน
  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || track.children.length === 0) return;
    const center = track.scrollLeft + track.clientWidth / 2;
    let nearest = 0;
    let best = Infinity;
    Array.from(track.children).forEach((child, i) => {
      const el = child as HTMLElement;
      const dist = Math.abs(el.offsetLeft + el.clientWidth / 2 - center);
      if (dist < best) {
        best = dist;
        nearest = i;
      }
    });
    setActive(nearest);
  };

  // เลื่อนอัตโนมัติ (หยุดเมื่อเอาเมาส์วางบนแถบ)
  useEffect(() => {
    if (novels.length <= 1 || paused) return;
    const timer = setInterval(() => {
      scrollToIndex((active + 1) % novels.length);
    }, AUTO_SLIDE_MS);
    return () => clearInterval(timer);
  }, [novels.length, paused, active, scrollToIndex]);

  const heightClass = "h-[220px] sm:h-[300px] lg:h-[375px]";

  if (loading) {
    return (
      <div className={`mx-auto w-[88vw] sm:w-[62vw] lg:w-[min(680px,calc(100vw-48px))] ${heightClass} rounded-xl bg-[#2a3038] animate-pulse`} />
    );
  }

  if (novels.length === 0) {
    return (
      <div
        className={`mx-auto w-[88vw] sm:w-[62vw] lg:w-[min(680px,calc(100vw-48px))] ${heightClass} rounded-xl bg-[#2a3038] border border-gray-600/60 flex items-center justify-center`}
      >
        <p className="text-gray-400 text-sm">ยังไม่มีนิยายลงใหม่</p>
      </div>
    );
  }

  return (
    <div
      className="relative [--w:88vw] sm:[--w:62vw] lg:[--w:min(680px,calc(100vw-48px))]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* แถบสไลด์: เห็นขอบการ์ดซ้าย/ขวาบางส่วน */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth px-[calc(50%-var(--w)/2)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ gap: GAP_PX }}
      >
        {novels.map((novel, index) => (
          <Link
            key={novel.id}
            href={`/Novels/${novel.id}`}
            data-theme-lock
            className={`group relative shrink-0 snap-center w-[var(--w)] ${heightClass} rounded-xl overflow-hidden bg-[#2a3038]`}
          >
            {/* พื้นหลัง: รูปปกเดียวกันแบบเบลอ เพื่อให้เต็มสไลด์แนวกว้าง */}
            {novel.cover_url && (
              <Image
                src={novel.cover_url}
                alt=""
                fill
                sizes="96px"
                loading={index < VISIBLE_EAGER ? "eager" : "lazy"}
                aria-hidden
                className="object-cover blur-2xl scale-125 opacity-80"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/30 to-black/10" />

            <div className="relative h-full flex items-center gap-4 sm:gap-8 px-4 sm:px-10 py-4 sm:py-6">
              {/* ปกนิยาย (รูปจริงจากฐานข้อมูล) */}
              <div className="relative h-full aspect-[3/4] shrink-0 rounded-lg overflow-hidden shadow-2xl ring-1 ring-white/20 bg-[#dcdcdc]">
                {novel.cover_url ? (
                  <Image
                    src={novel.cover_url}
                    alt={novel.title}
                    fill
                    sizes="(max-width: 640px) 40vw, 300px"
                    loading={index < VISIBLE_EAGER ? "eager" : "lazy"}
                    fetchPriority={index === 0 ? "high" : undefined}
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-500 text-xs">
                    ไม่มีปก
                  </div>
                )}
              </div>

              {/* ข้อมูลนิยาย */}
              <div className="min-w-0 flex-1">
                <p className="text-[10px] sm:text-xs text-orange-400 font-semibold tracking-widest mb-2">
                  ORIGINTOON • NEW NOVEL
                </p>
                <h2 className="text-base sm:text-2xl lg:text-3xl font-extrabold text-white leading-tight line-clamp-3">
                  {novel.title}
                </h2>
                <div className="flex items-center gap-1 mt-2 text-xs sm:text-sm text-[#22c55e]">
                  <AtSign className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {novel.provider?.name ?? "ไม่ทราบผู้เขียน"}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-gray-300 mt-1">
                  <span className={novel.status === "ongoing" ? "text-green-300" : "text-blue-300"}>
                    {STATUS_LABEL[novel.status]}
                  </span>{" "}
                  • {novel.chapter_count ?? 0} ตอน
                </p>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* ปุ่มลูกศร */}
      {novels.length > 1 && (
        <>
          <button
            type="button"
            aria-label="สไลด์ก่อนหน้า"
            onClick={() =>
              scrollToIndex((active - 1 + novels.length) % novels.length)
            }
            data-theme-lock
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-black/20 hover:bg-black/40 text-white shadow-md transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="สไลด์ถัดไป"
            onClick={() => scrollToIndex((active + 1) % novels.length)}
            data-theme-lock
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-black/20 hover:bg-black/40 text-white shadow-md transition cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* จุดบอกตำแหน่ง */}
      {novels.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 mt-3">
          {novels.map((novel, index) => (
            <button
              key={novel.id}
              type="button"
              aria-label={`ไปสไลด์ที่ ${index + 1}`}
              onClick={() => scrollToIndex(index)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                index === active
                  ? "w-3 bg-[#f97316]"
                  : "w-1.5 bg-gray-500 hover:bg-gray-400"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
