
"use client";

import React, { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import NovelCard from "@/components/NovelCard";
import { NovelItem } from "@/types/novel";

interface SearchModalProps {
    novels: NovelItem[];
    onClose: () => void;
    onSelectNovel?: (novel: NovelItem) => void;
}

export default function SearchModal({
    novels,
    onClose,
    onSelectNovel,
}: SearchModalProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);

    // ปิด Modal เมื่อกด Escape
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
            }
        };

        window.addEventListener("keydown", handleKeyDown);

        // ป้องกัน Event ค้างเมื่อ Component ถูกถอดออก
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [onClose]);

    // เปลี่ยนสถานะ Checkbox
    const handleStatusChange = (status: string) => {
        setSelectedStatuses((prev) =>
            prev.includes(status)
                ? prev.filter((item) => item !== status)
                : [...prev, status]
        );
    };

    // ค้นหาจากนิยายทั้งหมด
    const filteredNovels = novels.filter((novel) => {
        const query = searchQuery.trim().toLowerCase();

        const matchesSearch =
            novel.title.toLowerCase().includes(query) ||
            novel.author.toLowerCase().includes(query);

        const matchesStatus =
            selectedStatuses.length === 0 ||
            selectedStatuses.includes(novel.status);

        return matchesSearch && matchesStatus;
    });

    return (
        <div
            className="fixed inset-0 z-[100] flex items-start justify-center
                 bg-black/60 backdrop-blur-sm px-3 py-10
                 overflow-y-auto"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            {/* Modal */}
            <div
                className="w-full max-w-[650px] bg-[#1e293b]
                   border border-gray-700/70 rounded-xl
                   shadow-2xl overflow-hidden"
            >
                {/* Header */}
                <div className="relative px-5 pt-5 pb-4 border-b border-gray-700/60">
                    <h2 className="text-xl font-bold text-white text-center">
                        Search
                    </h2>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="ปิดหน้าค้นหา"
                        className="absolute top-4 right-4 p-1.5
                       text-gray-400 hover:text-white
                       hover:bg-white/10 rounded-md transition"
                    >
                        <X className="w-5 h-5" />
                    </button>

                    {/* Search Input */}
                    <div className="mt-3 flex items-center bg-[#dcdcdc]
                          rounded-md px-3">
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(event) => setSearchQuery(event.target.value)}
                            placeholder="ค้นหาชื่อเรื่อง หรือชื่อผู้แต่ง..."
                            autoFocus
                            className="w-full h-10 bg-transparent text-black
                         text-sm outline-none placeholder:text-gray-500"
                        />

                        <Search className="w-5 h-5 text-black shrink-0" />
                    </div>

                    {/* Status Filters */}
                    <div className="flex flex-wrap gap-x-4 gap-y-2 mt-3">
                        {(["กำลังอัปเดต", "จบแล้ว"] as const).map((status) => (
                            <label
                                key={status}
                                className="flex items-center gap-1.5
                           text-xs text-gray-300 cursor-pointer"
                            >
                                <input
                                    type="checkbox"
                                    checked={selectedStatuses.includes(status)}
                                    onChange={() => handleStatusChange(status)}
                                    className="accent-orange-500"
                                />

                                {status}
                            </label>
                        ))}
                    </div>
                </div>

                {/* Novel Results */}
                <div className="p-3 sm:p-4">
                    {filteredNovels.length > 0 ? (
                        <div
                            className="max-h-[455px] overflow-y-auto overscroll-contain pr-1
                 scrollbar-thin"
                        >
                            <div className="grid grid-cols-4 gap-x-2 gap-y-4">
                                {filteredNovels.map((novel) => (
                                    <NovelCard
                                        key={novel.id}
                                        novel={novel}
                                        onClick={(selectedNovel) => {
                                            onSelectNovel?.(selectedNovel);
                                            onClose();
                                        }}
                                    />
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="py-12 text-center">
                            <Search className="w-10 h-10 text-gray-500 mx-auto mb-3" />

                            <p className="text-gray-300 font-medium">
                                ไม่พบนิยายที่ค้นหา
                            </p>

                            <p className="text-sm text-gray-500 mt-1">
                                ลองค้นหาด้วยชื่อเรื่องหรือชื่อผู้แต่งอื่น
                            </p>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t border-gray-700/60">
                    <p className="text-xs text-gray-400">
                        {filteredNovels.length} เรื่อง
                    </p>
                </div>
            </div>
        </div>
    );
}
