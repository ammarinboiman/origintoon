import React from "react";
import Link from "next/link";
import NavbarNo from "@/components/์NavbarNoSearch";
import Footer from "@/components/Footer";

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#1e2227] text-white flex flex-col">
      <NavbarNo />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-12 space-y-4">
        <h1 className="text-2xl font-extrabold text-orange-400">About Us</h1>
        <p className="text-sm text-gray-300 leading-relaxed">
          OriginTOON สร้างขึ้นเพื่อเป็นพื้นที่ให้นักเขียนและนักอ่านมือใหม่ได้สร้างสรรค์และอ่านผลงานได้อย่างอิสระ
        </p>
        <Link
          href="/"
          className="inline-block text-xs text-orange-400 hover:underline pt-2"
        >
          ← กลับหน้าหลัก
        </Link>
      </main>
      <Footer />
    </div>
  );
}