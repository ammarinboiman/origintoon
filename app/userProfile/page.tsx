
"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import Footer from "@/components/Footer";
import {
    UserRound,
    Library,
    Mail,
    Pencil,
} from "lucide-react";

import { MOCK_NOVELS } from "@/data/mockNovels";

export default function ProfilePage() {

    // ข้อมูลสมาชิกตัวอย่าง
    const member = {
        username: "SushiMA1112",
        email: "user@example.com",
        createdAt: "-- / -- / ----",
        age: 25,
        description:
            "ยินดีต้อนรับเข้าสู่โปรไฟล์ของผมครับ\nมีความฝันอยากเป็นนักเขียน มีนิยายที่อยากแบ่งปันให้ทุกคนได้อ่าน",
        membership: "สมาชิกทั่วไป",
    };

    // ดึงเฉพาะนิยายของสมาชิกจาก MOCK_NOVELS
    const myNovels = MOCK_NOVELS.filter(
        (novel) => novel.author === member.username
    );

    // ระบบแบ่งหน้า
    const [currentPage, setCurrentPage] = useState(1);

    const novelsPerPage = 5;

    const totalPages = Math.ceil(
        myNovels.length / novelsPerPage
    );

    const currentNovels = myNovels.slice(
        (currentPage - 1) * novelsPerPage,
        currentPage * novelsPerPage
    );

    // จัดการนิยาย
    const handleEditNovel = (id: number) => {
        alert(`แก้ไขนิยาย ID: ${id}`);
    };

    const handleDeleteNovel = (id: number) => {
        alert(`ลบรายการนิยาย ID: ${id}`);
    };

    return (
        <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">

            {/* Navbar */}
            <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 sticky top-0 z-50">
                <div className="h-10 px-3 sm:px-6 grid grid-cols-3 items-center">

                    <Link
                        href="/profile"
                        aria-label="ข้อมูลสมาชิก"
                        className="flex justify-start text-white hover:text-[#f97316] transition-colors"
                    >
                        <UserRound size={21} fill="white" strokeWidth={2} />
                    </Link>

                    <Link
                        href="/"
                        aria-label="คลังนิยาย"
                        className="flex justify-center text-white hover:text-[#f97316] transition-colors"
                    >
                        <Library size={21} strokeWidth={2.5} />
                    </Link>

                    <Link
                        href="/messages"
                        aria-label="ข้อความ"
                        className="flex justify-end text-white hover:text-[#f97316] transition-colors"
                    >
                        <Mail size={21} strokeWidth={2.5} />
                    </Link>

                </div>
            </header>

            {/* Main */}
            <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5">

                {/* Member Profile */}
                <section className="mb-8">

                    <h1 className="text-2xl font-bold mb-4">
                        ข้อมูลสมาชิก
                    </h1>

                    <div className="bg-[#303a46] rounded-2xl p-4 sm:p-6">

                        {/* Member Header */}
                        <div className="flex items-center gap-4">

                            <div className="w-[72px] h-[72px] sm:w-[85px] sm:h-[85px] rounded-full bg-[#596675] flex items-center justify-center shrink-0">
                                <UserRound
                                    size={42}
                                    strokeWidth={1.8}
                                    className="text-white"
                                />
                            </div>

                            <div className="flex-1 min-w-0">
                                <h2 className="text-xl sm:text-2xl font-bold">
                                    {member.username}
                                </h2>

                                <p className="text-sm sm:text-base text-gray-300 mt-1">
                                    สมาชิก Orgintoon
                                </p>

                                <span className="inline-block mt-1 px-3 py-1 rounded-full bg-green-900/40 text-green-500 text-xs">
                                    {member.membership}
                                </span>
                            </div>

                            <Link
                                href="/profile/edit"
                                aria-label="แก้ไขข้อมูลสมาชิก"
                                className="text-white hover:text-[#f97316] transition-colors p-2"
                            >
                                <Pencil size={19} />
                            </Link>

                        </div>

                        {/* Account details */}
                        <div className="border-t border-gray-500/60 mt-5 pt-5">

                            <h3 className="text-lg font-bold mb-4">
                                ข้อมูลบัญชี
                            </h3>

                            <div className="space-y-3 text-sm sm:text-base text-gray-200">

                                <p>
                                    Username: {member.username}
                                </p>

                                <p className="break-all">
                                    Email: {member.email}
                                </p>

                                <p>
                                    วันที่สมัคร: {member.createdAt}
                                </p>

                            </div>

                        </div>

                    </div>
                </section>

                {/* Writer Profile */}
                <section className="mb-8">

                    <h2 className="text-xl sm:text-2xl font-bold mb-4">
                        โปรไฟล์นักเขียน
                    </h2>

                    <div className="bg-[#303a46] rounded-xl p-4 sm:p-5">

                        <div className="flex flex-col sm:flex-row gap-5">

                            <div className="w-full sm:w-[190px] aspect-[0.86] bg-[#d8d8d8] rounded-lg shrink-0">
                                {/* พื้นที่รูปโปรไฟล์นักเขียน */}
                            </div>

                            <div className="flex-1 min-w-0">

                                <h3 className="text-lg font-bold mb-3">
                                    {member.username}
                                </h3>

                                <p className="text-sm text-gray-300 mb-3">
                                    อายุ {member.age} ปี
                                </p>

                                <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-line">
                                    {member.description}
                                </p>

                            </div>

                        </div>

                    </div>
                </section>

                {/* My Novels */}
                <section>

                    <div className="flex items-center justify-between mb-4">

                        <h2 className="text-xl sm:text-2xl font-bold">
                            ผลงานนิยายของฉัน
                        </h2>

                        <Link
                            href="/novels/create"
                            className="bg-green-600 hover:bg-green-700 text-white text-xs sm:text-sm px-3 py-2 rounded-md transition-colors"
                        >
                            + เพิ่มผลงาน
                        </Link>

                    </div>

                    {/* Novel List */}
                    <div className="border border-gray-600/70 rounded-lg p-3 sm:p-5 space-y-6">

                        {currentNovels.length > 0 ? (
                            currentNovels.map((novel) => (
                                <article
                                    key={novel.id}
                                    className="grid grid-cols-[34%_1fr] sm:grid-cols-[180px_1fr] gap-4 sm:gap-7"
                                >

                                    {/* Novel cover */}
                                    <div className="relative w-full aspect-[0.75] bg-[#d8d8d8] rounded-md overflow-hidden">

                                        <Image
                                            src={novel.image}
                                            alt={novel.title}
                                            fill
                                            sizes="(max-width: 640px) 34vw, 180px"
                                            className="object-cover"
                                        />

                                    </div>

                                    {/* Novel information */}
                                    <div className="flex flex-col min-w-0">

                                        <h3 className="font-bold text-sm sm:text-lg leading-snug mb-4">
                                            {novel.title}
                                        </h3>

                                        <p className="text-xs sm:text-sm text-gray-400">
                                            ผู้เขียน: {novel.author}
                                        </p>

                                        <p className="text-xs sm:text-sm text-gray-400 mt-2">
                                            สถานะ: {novel.status}
                                        </p>

                                        <p className="text-xs sm:text-sm mt-auto pt-5">
                                            Chapter : {novel.chapter}
                                        </p>

                                        {/* Manage novel */}
                                        <div className="flex flex-wrap gap-2 mt-4">

                                            <button
                                                type="button"
                                                onClick={() => handleEditNovel(novel.id)}
                                                className="bg-green-600 hover:bg-green-700 text-white text-xs px-3 py-1.5 rounded transition-colors"
                                            >
                                                แก้ไข
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => handleDeleteNovel(novel.id)}
                                                className="bg-red-600 hover:bg-red-700 text-white text-xs px-3 py-1.5 rounded transition-colors"
                                            >
                                                ลบผลงาน
                                            </button>

                                        </div>

                                    </div>

                                </article>
                            ))
                        ) : (
                            <div className="text-center py-10 text-gray-400">
                                ยังไม่มีผลงานนิยาย
                            </div>
                        )}

                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <div className="flex flex-wrap justify-center items-center gap-2 mt-6">

                            <button
                                type="button"
                                disabled={currentPage === 1}
                                onClick={() => setCurrentPage((prev) => prev - 1)}
                                className="px-3 py-2 rounded bg-[#303a46] text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#46515f] transition-colors text-sm"
                            >
                                ก่อนหน้า
                            </button>

                            {Array.from(
                                { length: totalPages },
                                (_, index) => index + 1
                            ).map((page) => (
                                <button
                                    key={page}
                                    type="button"
                                    onClick={() => setCurrentPage(page)}
                                    aria-current={
                                        currentPage === page ? "page" : undefined
                                    }
                                    className={`w-9 h-9 rounded transition-colors text-sm ${
                                        currentPage === page
                                            ? "bg-[#f97316] text-white"
                                            : "bg-[#303a46] text-gray-300 hover:bg-[#46515f]"
                                    }`}
                                >
                                    {page}
                                </button>
                            ))}

                            <button
                                type="button"
                                disabled={currentPage === totalPages}
                                onClick={() => setCurrentPage((prev) => prev + 1)}
                                className="px-3 py-2 rounded bg-[#303a46] text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#46515f] transition-colors text-sm"
                            >
                                ถัดไป
                            </button>

                        </div>
                    )}

                    {/* Novel count */}
                    <p className="text-center text-xs text-gray-400 mt-4">
                        แสดงนิยาย {currentNovels.length} จากทั้งหมด {myNovels.length} เรื่อง
                    </p>

                </section>

            </main>

            <Footer />

        </div>
    );
}
