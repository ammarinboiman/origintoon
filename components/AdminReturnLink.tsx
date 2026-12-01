"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";

export default function AdminReturnLink() {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const checkAdminSession = async () => {
      try {
        const response = await fetch("/api/admin/verify", {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error("ไม่สามารถตรวจสอบสถานะผู้ดูแลระบบได้");
        }
        const result: { verified?: boolean } = await response.json();
        if (!cancelled) setIsAdmin(result.verified === true);
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to check admin navigation access:", error);
          setIsAdmin(false);
        }
      }
    };

    void checkAdminSession();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isAdmin) return null;

  return (
    <Link
      href="/Admin"
      aria-label="กลับหน้าแอดมิน"
      className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-orange-200 border border-orange-500/50 rounded-md hover:border-orange-400 hover:bg-orange-500/10"
    >
      <Shield className="w-4 h-4" />
      <span className="hidden sm:inline">กลับหน้าแอดมิน</span>
    </Link>
  );
}
