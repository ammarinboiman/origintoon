"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import NovelCard from "@/components/NovelCard";
import NewNovelsCarousel from "@/components/NewNovelsCarousel";
import SearchModal from "@/components/SearchModal";
import {
  countPublishedNovels,
  getNewestNovels,
  getPublishedNovels,
} from "@/lib/novels";
import { toDisplayNovel, STATUS_LABEL } from "@/types/novel";
import type { Novel } from "@/types/novel";

const ITEMS_PER_PAGE = 18;
const NEW_NOVELS_LIMIT = 8;
const SEARCH_POOL_LIMIT = 200;

type TabStatus = "all" | "ongoing" | "completed";

const NOVEL_CATEGORIES: { status: TabStatus; label: string }[] = [
  { status: "all", label: "ทั้งหมด" },
  { status: "ongoing", label: STATUS_LABEL.ongoing },
  { status: "completed", label: STATUS_LABEL.completed },
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabStatus>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [newNovels, setNewNovels] = useState<Novel[]>([]);
  const [newLoading, setNewLoading] = useState(true);

  const [novels, setNovels] = useState<Novel[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  // นิยายทั้งหมดที่อนุมัติแล้ว สำหรับช่องค้นหา (โหลดเมื่อเปิดค้นหาครั้งแรก)
  const [searchNovels, setSearchNovels] = useState<Novel[]>([]);
  const [searchLoaded, setSearchLoaded] = useState(false);

  // นิยายลงใหม่ (ล่าสุดตาม created_at) — โหลดครั้งเดียว
  useEffect(() => {
    let cancelled = false;
    getNewestNovels(NEW_NOVELS_LIMIT)
      .then((data) => {
        if (!cancelled) setNewNovels(data);
      })
      .catch((err) => {
        console.error("Failed to load new novels:", err);
        if (!cancelled) setErrorMessage("ไม่สามารถโหลดนิยายจากฐานข้อมูลได้");
      })
      .finally(() => {
        if (!cancelled) setNewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // รายการนิยายตามแท็บ + หน้า
  useEffect(() => {
    let cancelled = false;

    const status = activeTab === "all" ? undefined : activeTab;
    Promise.all([
      getPublishedNovels({
        status,
        limit: ITEMS_PER_PAGE,
        offset: (currentPage - 1) * ITEMS_PER_PAGE,
      }),
      countPublishedNovels(status),
    ])
      .then(([novelsData, count]) => {
        if (cancelled) return;
        setNovels(novelsData);
        setTotalCount(count);
      })
      .catch((err) => {
        console.error("Failed to load novels:", err);
        if (!cancelled) setErrorMessage("ไม่สามารถโหลดนิยายจากฐานข้อมูลได้");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, currentPage]);

  const handleOpenSearch = () => {
    setIsSearchOpen(true);
    if (searchLoaded) return;
    setSearchLoaded(true);
    getPublishedNovels({ limit: SEARCH_POOL_LIMIT })
      .then(setSearchNovels)
      .catch((err) => {
        console.error("Failed to load novels for search:", err);
        setSearchLoaded(false);
      });
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / ITEMS_PER_PAGE));

  const handleTabChange = (tab: TabStatus) => {
    if (tab === activeTab && currentPage === 1) return;
    setLoading(true);
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const handlePageChange = (page: number) => {
    const nextPage = Math.max(1, Math.min(totalPages, page));
    if (nextPage === currentPage) return;
    setLoading(true);
    setCurrentPage(nextPage);
  };

  return (
    <div className="min-h-screen bg-[#1e2227] text-white flex flex-col font-sans">
      <Navbar onSearchClick={handleOpenSearch} />

      {isSearchOpen && (
        <SearchModal
          novels={searchNovels.length > 0 ? searchNovels : novels}
          onClose={() => setIsSearchOpen(false)}
        />
      )}

      {/* นิยายลงใหม่: แถบสไลด์ปกนิยายยาวเต็มจอ (แทน Banner ) */}
      <section className="w-full pt-6 mb-8 overflow-hidden">
        <NewNovelsCarousel novels={newNovels} loading={newLoading} />
      </section>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        {errorMessage && (
          <p className="max-w-[740px] mx-auto mb-4 text-xs text-red-300 bg-red-950/60 border border-red-700 rounded px-3 py-2">
            {errorMessage}
          </p>
        )}

        {/* Category Filter Bar */}
        <section className="mx-auto mb-6">
          <div data-theme-lock className="flex items-center justify-between border border-gray-600/80 rounded-lg px-4 py-2 bg-[#1e2227]">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-extrabold text-[#f97316] tracking-wide">NOVEL</h1>
              <span className="text-xs text-gray-400">
                หน้า {currentPage} / {totalPages}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {NOVEL_CATEGORIES.map((tab) => (
                <button
                  key={tab.status}
                  onClick={() => handleTabChange(tab.status)}
                  aria-pressed={activeTab === tab.status}
                  className={`px-4 py-1 text-xs font-medium rounded-md transition ${
                    activeTab === tab.status
                      ? "bg-[#0d6efd] text-white"
                      : "bg-transparent text-gray-300 border border-gray-500"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Novel Grid */}
        <section className="relative mx-auto flex items-center">
          <button
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage === 1}
            aria-label="หน้าก่อนหน้า"
            className="hidden sm:flex disabled:opacity-25"
          >
            <ChevronLeft className="w-7 h-7 text-white" />
          </button>

          <div className="flex-1 mx-auto grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-6">
            {loading ? (
              <p className="col-span-full text-center text-gray-400 py-10">กำลังโหลด...</p>
            ) : novels.length > 0 ? (
              novels.map((novel, index) => (
                <NovelCard
                  key={novel.id}
                  novel={toDisplayNovel(novel)}
                  eager={index < 4}
                />
              ))
            ) : (
              <p className="col-span-full text-center text-gray-400 py-10">
                ยังไม่มีนิยายในหมวดนี้
              </p>
            )}
          </div>

          <button
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            aria-label="หน้าถัดไป"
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
