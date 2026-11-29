"use client";

import React, { useEffect, useState, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import NovelCard from "@/components/NovelCard";
import SearchModal from "@/components/SearchModal";
import { MOCK_NOVELS } from "@/data/mockNovels";
import Image from "next/image";

const ITEMS_PER_PAGE = 8; // แสดงหน้าละ 8 เรื่อง (4 คอลัมน์ x 2 แถว)
const SLIDE_INTERVAL_MS = 5000; // เปลี่ยนสไลด์ทุก 5 วินาที (5000 ms) 

// เลือกนิยายใหม่ล่าสุด 5 เรื่องจาก Mock Data
const FEATURED_NOVELS = [...MOCK_NOVELS]
  .sort((a, b) => b.id - a.id)
  .slice(0, 5);


export default function HomePage() {
  const [activeTab, setActiveTab] = useState<"กำลังอัปเดต" | "จบแล้ว">("กำลังอัปเดต");
  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  // ใช้ useCallback เพื่อให้ onClose มี reference คงที่
  const handleCloseSearch = useCallback(() => {
    setIsSearchOpen(false);
  }, []);

  // เลื่อนสไลด์อัตโนมัติทุก ๆ SLIDE_INTERVAL_MS
  useEffect(() => {
    if (FEATURED_NOVELS.length <= 1) return;

    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % FEATURED_NOVELS.length);
    }, SLIDE_INTERVAL_MS);

    return () => clearInterval(timer);
  }, []);

  // 1. กรองการ์ตูนตามแท็บที่เลือก (อัปเดต / จบแล้ว)
  const filteredComics = MOCK_NOVELS.filter(
    (novel) => novel.status === activeTab
  );

  // 2. คำนวณจำนวนหน้าทั้งหมดและตัดข้อมูลเฉพาะหน้านั้นมาแสดง
  const totalPages = Math.max(1, Math.ceil(filteredComics.length / ITEMS_PER_PAGE));
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const visibleComics = filteredComics.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  // 3. ฟังก์ชันเปลี่ยนแท็บ (รีเซ็ตกลับหน้า 1 เสมอ)
  const handleTabChange = (tab: "กำลังอัปเดต" | "จบแล้ว") => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  // 4. ฟังก์ชันกดปุ่มซ้าย-ขวา
  const handlePrevPage = () => {
    setCurrentPage((prev) => Math.max(1, prev - 1));
  };

  const handleNextPage = () => {
    setCurrentPage((prev) => Math.min(totalPages, prev + 1));
  };

  return (
    <div className="min-h-screen bg-[#1e2227] text-white flex flex-col font-sans selection:bg-orange-500 selection:text-white">
      <Navbar onSearchClick={() => setIsSearchOpen(true)} />
      {/* Search เช็ค */}
      {isSearchOpen && (
        <SearchModal
          novels={MOCK_NOVELS}
          onClose={handleCloseSearch}
        />
      )}

      {/* ================= MAIN CONTENT ================= */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-16">
        {/* Hero Banner / Novel Carousel */}
        <section className="relative mb-8">

          {FEATURED_NOVELS.length > 0 ? (
            <div className="relative w-screen h-[220px] sm:h-[300px] lg:h-[380px]
                    left-1/2 -translate-x-1/2
                    overflow-hidden bg-[#1e2227]">

              {/* Banner Image */}
              <Image
                src={FEATURED_NOVELS[activeSlide]?.image}
                alt={FEATURED_NOVELS[activeSlide]?.title}
                fill
                priority
                sizes="100vw"
                className="object-cover"
              />

              {/* Overlay Gradient */}
              <div className="absolute inset-0 bg-gradient-to-r
                      from-black/80 via-black/30 to-transparent" />

              {/* Banner Content */}
              <div className="absolute inset-0 flex flex-col
                      justify-center px-8 sm:px-16 lg:px-24">

                <p className="text-xs sm:text-sm text-orange-400
                      font-semibold tracking-widest mb-3">
                  ORIGINTOON • NEW NOVEL
                </p>

                <h2 className="text-xl sm:text-3xl lg:text-5xl
                       font-extrabold text-white
                       max-w-2xl leading-tight">
                  {FEATURED_NOVELS[activeSlide]?.title}
                </h2>

                <p className="text-sm sm:text-base text-gray-200 mt-3">
                  Chapter {FEATURED_NOVELS[activeSlide]?.chapter}
                </p>
              </div>

              {/* Previous Button */}
              <button
                type="button"
                onClick={() =>
                  setActiveSlide((prev) =>
                    (prev - 1 + FEATURED_NOVELS.length) %
                    FEATURED_NOVELS.length
                  )
                }
                aria-label="Previous banner"
                className="absolute left-4 sm:left-8 top-1/2
                   -translate-y-1/2 bg-black/40
                   hover:bg-black/70 text-white
                   rounded-full p-3 transition"
              >
                <ChevronLeft className="w-5 h-5 sm:w-7 sm:h-7" />
              </button>

              {/* Next Button */}
              <button
                type="button"
                onClick={() =>
                  setActiveSlide((prev) =>
                    (prev + 1) % FEATURED_NOVELS.length
                  )
                }
                aria-label="Next banner"
                className="absolute right-4 sm:right-8 top-1/2
                   -translate-y-1/2 bg-black/40
                   hover:bg-black/70 text-white
                   rounded-full p-3 transition"
              >
                <ChevronRight className="w-5 h-5 sm:w-7 sm:h-7" />
              </button>

              {/* Pagination Dots */}
              <div className="absolute bottom-5 left-1/2
                      -translate-x-1/2 flex gap-2">

                {FEATURED_NOVELS.map((novel, index) => (
                  <button
                    key={novel.id}
                    type="button"
                    onClick={() => setActiveSlide(index)}
                    aria-label={`Banner ${index + 1}`}
                    className={`h-2.5 rounded-full transition-all ${activeSlide === index
                        ? "w-7 bg-orange-500"
                        : "w-2.5 bg-white/50 hover:bg-white"
                      }`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full h-[220px] bg-[#dcdcdc]
                    flex items-center justify-center">
              <p className="text-gray-600">
                ยังไม่มีนิยายสำหรับแสดง Banner
              </p>
            </div>
          )}
        </section>

        {/* Category Filter Bar */}
        <section className="max-w-[740px] mx-auto mb-6">
          <div className="flex items-center justify-between border border-gray-600/80 rounded-lg px-4 py-2 bg-[#1e2227]">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-extrabold text-[#f97316] tracking-wide">
                NOVEL
              </h1>
              {/* แสดงเลขหน้าปัจจุบัน */}
              <span className="text-xs text-gray-400">
                หน้า {currentPage} / {totalPages}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleTabChange("กำลังอัปเดต")}
                className={`px-4 py-1 text-xs font-medium rounded-md transition ${activeTab === "กำลังอัปเดต"
                  ? "bg-[#0d6efd] text-white border border-[#0d6efd]"
                  : "bg-transparent text-gray-300 border border-gray-500 hover:border-gray-300"
                  }`}
              >
                กำลังอัปเดต
              </button>
              <button
                type="button"
                onClick={() => handleTabChange("จบแล้ว")}
                className={`px-4 py-1 text-xs font-medium rounded-md transition ${activeTab === "จบแล้ว"
                  ? "bg-[#0d6efd] text-white border border-[#0d6efd]"
                  : "bg-transparent text-gray-300 border border-gray-500 hover:border-gray-300"
                  }`}
              >
                จบแล้ว
              </button>
            </div>
          </div>
        </section>

        {/* Comic Grid with Side Navigation Arrows */}
        <section className="relative max-w-[820px] mx-auto flex items-center">
          {/* Left Arrow */}
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={currentPage === 1}
            aria-label="Previous page"
            className="hidden sm:flex items-center justify-center transition pr-2 disabled:opacity-25 disabled:cursor-not-allowed hover:scale-110"
          >
            <ChevronLeft className="w-7 h-7 text-white stroke-[2.5]" />
          </button>

          {/* 4x2 Card Grid */}
          <div className="flex-1 max-w-[740px] mx-auto grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-6">
            {visibleComics.map((novel) => (
              <NovelCard key={novel.id} novel={novel} />
            ))}
          </div>

          {/* Right Arrow */}
          <button
            type="button"
            onClick={handleNextPage}
            disabled={currentPage === totalPages}
            aria-label="Next page"
            className="hidden sm:flex items-center justify-center transition pl-2 disabled:opacity-25 disabled:cursor-not-allowed hover:scale-110"
          >
            <ChevronRight className="w-7 h-7 text-white stroke-[2.5]" />
          </button>
        </section>

        {/* ปุ่มเปลี่ยนหน้าสำหรับหน้าจอมือถือ */}
        <div className="flex sm:hidden items-center justify-center gap-4 mt-8">
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={currentPage === 1}
            className="px-3 py-1.5 text-xs border border-gray-500 rounded-md disabled:opacity-30"
          >
            ก่อนหน้า
          </button>
          <span className="text-xs text-gray-300">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            onClick={handleNextPage}
            disabled={currentPage === totalPages}
            className="px-3 py-1.5 text-xs border border-gray-500 rounded-md disabled:opacity-30"
          >
            ถัดไป
          </button>
        </div>
      </main>

      <Footer />
    </div>
  );
}