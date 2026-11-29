"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, X, Inbox, Bell, ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function MessagesPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!mounted) return;
      setSignedIn(Boolean(data.user && !error));
      setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="min-h-screen bg-[#222830] text-white font-sans">
      <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 backdrop-blur-sm px-3 py-8 sm:py-10 overflow-y-auto">
        <section className="w-full max-w-[650px] bg-[#1e293b] border border-gray-700/70 rounded-xl shadow-2xl overflow-hidden">
          <div className="relative px-5 pt-5 pb-4 border-b border-gray-700/60">
            <div className="flex justify-center items-center gap-2"><Mail className="text-orange-400" size={20}/><h1 className="text-xl font-bold">กล่องจดหมาย</h1></div>
            <p className="text-center text-sm text-gray-400 mt-2">ข้อความและประกาศจาก OriginTOON</p>
            <button type="button" onClick={()=>router.back()} aria-label="ปิดกล่องจดหมาย" className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-md transition"><X size={20}/></button>
          </div>
          <div className="p-4 sm:p-5">
            {loading ? <div className="py-12 text-center text-gray-400">กำลังตรวจสอบบัญชี...</div> : !signedIn ? (
              <div className="py-10 text-center"><Inbox className="mx-auto text-gray-500 mb-3" size={42}/><p className="font-medium">กรุณาเข้าสู่ระบบเพื่อดูข้อความ</p><Link href="/Login" className="inline-flex mt-5 px-4 py-2 rounded-md bg-orange-600 hover:bg-orange-700 text-sm font-semibold">เข้าสู่ระบบ</Link></div>
            ) : (
              <>
                <div className="flex items-center gap-2 border-b border-gray-700 pb-3 mb-4 text-sm"><Bell size={16} className="text-orange-400"/><span className="font-semibold">ข้อความทั้งหมด</span></div>
                <div className="rounded-lg border border-gray-700/70 bg-[#222830]/70 py-12 px-4 text-center">
                  <Inbox className="mx-auto text-gray-500 mb-3" size={42}/>
                  <h2 className="font-semibold text-gray-200">ยังไม่มีข้อความ</h2>
                  <p className="text-sm text-gray-400 mt-2">เมื่อมีประกาศหรือข้อความถึงคุณ จะปรากฏที่นี่</p>
                </div>
                <p className="mt-4 text-xs text-gray-500">ส่วนแสดงผลกล่องจดหมายพร้อมแล้ว การบันทึก/ส่งข้อความจะเชื่อมกับตารางข้อความในฐานข้อมูลในขั้นถัดไป</p>
              </>
            )}
          </div>
          <div className="px-5 py-3 border-t border-gray-700/60"><Link href="/" className="text-xs text-gray-400 hover:text-white inline-flex items-center gap-1"><ArrowLeft size={14}/>กลับหน้าหลัก</Link></div>
        </section>
      </div>
    </div>
  );
}
