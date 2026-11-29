"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import NovelCard from "@/components/NovelCard";
import SearchModal from "@/components/SearchModal";
import { getPublishedNovels, getFeaturedNovels } from "@/lib/novels";
import { toDisplayNovel, STATUS_LABEL } from "@/types/novel";
import type { Novel } from "@/types/novel";

const ITEMS_PER_PAGE = 8;
const SLIDE_INTERVAL_MS = 5000;

type TabStatus = "ongoing" | "completed";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabStatus>("ongoing");
  const [activeSlide, setActiveSlide] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [featured, setFeatured] = useState<Novel[]>([]);
  const [novels, setNovels] = useState<Novel[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // โหลดข้อมูลจาก Supabase
  useEffect(() => {
    async function load() {
      try {
        const [featuredData, novelsData, count] = await Promise.all([
          getFeaturedNovels(),
          getPublishedNovels({
            status: activeTab,
            limit: ITEMS_PER_PAGE,
            offset: (currentPage - 1) * ITEMS_PER_PAGE,
          }),
          // ต้อง import countPublishedNovels เพิ่ม
          Promise.resolve(0), // TODO: ใส่ count จริง
        ]);

        setFeatured(featuredData);
        setNovels(novelsData);
        setTotalCount(count);
      } catch (err) {
        console.error("Failed to load novels:", err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [activeTab, currentPage]);

  // Auto-slide banner
  useEffect(() => {
    if (featured.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % featured.length);
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [featured.length]);

  const totalPages = Math.max(1, Math.ceil(totalCount / ITEMS_PER_PAGE));

  const handleTabChange = (tab: TabStatus) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  return (
    <div className="min-h-screen bg-[#1e2227] text-white flex flex-col font-sans">
      <Navbar onSearchClick={() => setIsSearchOpen(true)} />

      {isSearchOpen && (
        <SearchModal
          novels={novels}
          onClose={() => setIsSearchOpen(false)}
        />
      )}

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-16">
        {/* Hero Banner */}
        <section className="relative mb-8">
          {featured.length > 0 ? (
            <div className="relative w-full h-[220px] sm:h-[300px] lg:h-[380px] overflow-hidden rounded-xl">
              <Image
                src={featured[activeSlide].cover_url ?? "/placeholder.jpg"}
                alt={featured[activeSlide].title}
                fill
                priority
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-center px-8 sm:px-16 lg:px-24">
                <p className="text-xs sm:text-sm text-orange-400 font-semibold tracking-widest mb-3">
                  ORIGINTOON • NEW NOVEL
                </p>
                <h2 className="text-xl sm:text-3xl lg:text-5xl font-extrabold text-white max-w-2xl leading-tight">
                  {featured[activeSlide].title}
                </h2>
                <p className="text-sm sm:text-base text-gray-200 mt-3">
                  โดย {featured[activeSlide].provider?.name ?? "ไม่ทราบผู้เขียน"}
                </p>
              </div>

              {/* Prev/Next buttons - เหมือนเดิม */}
              <button
                onClick={() => setActiveSlide((prev) => (prev - 1 + featured.length) % featured.length)}
                className="absolute left-4 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/70 text-white rounded-full p-3"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => setActiveSlide((prev) => (prev + 1) % featured.length)}
                className="absolute right-4 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/70 text-white rounded-full p-3"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="w-full h-[220px] bg-[#dcdcdc] flex items-center justify-center rounded-xl">
              <p className="text-gray-600">ยังไม่มีนิยายสำหรับแสดง Banner</p>
            </div>
          )}
        </section>

        {/* Category Filter Bar */}
        <section className="max-w-[740px] mx-auto mb-6">
          <div className="flex items-center justify-between border border-gray-600/80 rounded-lg px-4 py-2 bg-[#1e2227]">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-extrabold text-[#f97316] tracking-wide">NOVEL</h1>
              <span className="text-xs text-gray-400">
                หน้า {currentPage} / {totalPages}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleTabChange("ongoing")}
                className={`px-4 py-1 text-xs font-medium rounded-md transition ${
                  activeTab === "ongoing"
                    ? "bg-[#0d6efd] text-white"
                    : "bg-transparent text-gray-300 border border-gray-500"
                }`}
              >
                {STATUS_LABEL.ongoing}
              </button>
              <button
                onClick={() => handleTabChange("completed")}
                className={`px-4 py-1 text-xs font-medium rounded-md transition ${
                  activeTab === "completed"
                    ? "bg-[#0d6efd] text-white"
                    : "bg-transparent text-gray-300 border border-gray-500"
                }`}
              >
                {STATUS_LABEL.completed}
              </button>
            </div>
          </div>
        </section>

        {/* Novel Grid */}
        <section className="relative max-w-[820px] mx-auto flex items-center">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="hidden sm:flex disabled:opacity-25"
          >
            <ChevronLeft className="w-7 h-7 text-white" />
          </button>

          <div className="flex-1 max-w-[740px] mx-auto grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-6">
            {loading ? (
              <p className="col-span-full text-center text-gray-400 py-10">กำลังโหลด...</p>
            ) : novels.length > 0 ? (
              novels.map((novel) => (
                <NovelCard key={novel.id} novel={toDisplayNovel(novel)} />
              ))
            ) : (
              <p className="col-span-full text-center text-gray-400 py-10">
                ยังไม่มีนิยายในหมวดนี้
              </p>
            )}
          </div>

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="hidden sm:flex disabled:opacity-25"
          >
            <ChevronRight className="w-7 h-7 text-white" />
          </button>
        </section>
      </main>

      <Footer />
    </div>
  );
}