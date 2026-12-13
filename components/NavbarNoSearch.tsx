"use client";

import React from "react";
import Link from "next/link";
import AdminReturnLink from "@/components/AdminReturnLink";
import ThemeToggle from "@/components/ThemeToggle";

export default function NavbarNoSearch() {
  return (
    <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 backdrop-blur-sm sticky top-0 z-50">
      <div className="px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-1.5 sm:gap-2.5 group shrink-0">
          <div className="text-lg sm:text-2xl font-extrabold tracking-tight flex items-center">
            <span className="text-white">Origin</span>
            <span className="text-[#FFEBCD] font-bold">TOON</span>
          </div>

          {/* Swirl Icon SVG */}
          <svg
            className="w-5 h-5 sm:w-7 sm:h-7 text-white transition-transform duration-500 group-hover:rotate-180"
            viewBox="0 0 32 32"
            fill="none"
          >
            <circle cx="16" cy="16" r="13" stroke="currentColor" strokeWidth="2.5" />
            <path
              d="M16 5C21.5 5 25 9.5 24 15C23 20.5 17.5 23 13 21.5C8.5 20 7.5 14.5 10.5 11.5C13 9 17.5 9.5 19 12.5C20 14.5 18.5 17.5 16 17.5"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle variant="onDark" />
          <AdminReturnLink />
        </div>
      </div>
    </header>
  );
}