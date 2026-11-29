import React from "react";
import Link from "next/link";

export default function Footer() {
  return (
    <footer className="w-full border-t border-gray-700/70 bg-[#181b20] text-gray-300 mt-auto">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {/* ส่วนบน: แบรนด์ + ลิงก์นำทาง */}
        <div className="flex flex-col items-center justify-center text-center gap-6 pb-6 border-b border-gray-800">

          {/* Brand & Tagline */}
          <div className="flex flex-col items-center gap-1.5">
            <Link href="/" className="flex items-center gap-2 group">
              <span className="text-lg font-extrabold tracking-tight text-white">
                Origin
                <span className="text-[#FFEBCD] font-bold">
                  TOON
                </span>
              </span>

              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400 border border-orange-500/30">
                Novel
              </span>
            </Link>

            <p className="text-xs text-[#f97316]">
              สร้างนิยายและอ่านนิยายฟรี!
            </p>

            <span className="text-xs text-gray-400">
              สำหรับนักเขียนและนักอ่านมือใหม่ทุกคน
            </span>
          </div>

          {/* Navigation Links */}
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center justify-center gap-6 text-xs sm:text-sm font-medium"
          >
            <a
              href="https://www.sau.ac.th"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-300 hover:text-orange-400 transition-colors"
            >
              SAU
            </a>

            <Link
              href="/aboutUs"
              className="text-gray-300 hover:text-orange-400 transition-colors"
            >
              About Us
            </Link>

            <Link
              href="#contact"
              className="text-gray-300 hover:text-orange-400 transition-colors"
            >
              Contact Us
            </Link>
          </nav>
        </div>

        {/* ส่วนล่าง: เครดิตและลิขสิทธิ์ */}
        <div className="pt-5 flex flex-col items-center justify-center gap-2 text-center text-xs text-gray-400">
          <p className="font-medium text-gray-300">
            "Since 2026 · Created by AUN and POND"
          </p>
          <p className="text-[11px] text-gray-500">
            © 2026 OriginTOON. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}