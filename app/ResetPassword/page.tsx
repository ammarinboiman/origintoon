"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Mail, ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase";
import Footer from "@/components/Footer";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoverySession, setRecoverySession] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setRecoverySession(Boolean(data.session));
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (mounted && (event === "PASSWORD_RECOVERY" || session)) setRecoverySession(Boolean(session));
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  const requestReset = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError(""); setMessage(""); setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/ResetPassword`,
      });
      if (resetError) throw resetError;
      setMessage("ส่งลิงก์เปลี่ยนรหัสผ่านแล้ว หากอีเมลนี้มีบัญชี โปรดตรวจสอบกล่องจดหมายและ Spam");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งลิงก์ไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally { setLoading(false); }
  };

  const savePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError(""); setMessage("");
    if (password.length < 8) { setError("รหัสผ่านควรมีอย่างน้อย 8 ตัวอักษร"); return; }
    if (password !== confirmPassword) { setError("รหัสผ่านทั้งสองช่องไม่ตรงกัน"); return; }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setMessage("เปลี่ยนรหัสผ่านสำเร็จ คุณสามารถเข้าสู่ระบบด้วยรหัสผ่านใหม่ได้แล้ว");
      setPassword(""); setConfirmPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "เปลี่ยนรหัสผ่านไม่สำเร็จ ลิงก์อาจหมดอายุ");
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">
      <header className="border-b border-gray-600/70 bg-[#1e2227]/95 sticky top-0 z-50">
        <div className="h-14 sm:h-16 px-4 sm:px-6 flex items-center">
          <Link href="/" className="font-extrabold text-xl"><span>Origin</span><span className="text-[#FFEBCD]">TOON</span></Link>
        </div>
      </header>
      <main className="flex-1 flex items-start justify-center px-4 py-12 sm:py-16">
        <section className="w-full max-w-[480px] bg-[#1e293b] border border-gray-700/70 rounded-xl shadow-2xl overflow-hidden">
          <div className="px-5 pt-6 pb-4 border-b border-gray-700/60 text-center">
            <KeyRound className="mx-auto mb-2 text-orange-400" size={28}/>
            <h1 className="text-xl font-bold">{recoverySession ? "ตั้งรหัสผ่านใหม่" : "ลืมรหัสผ่าน"}</h1>
            <p className="text-sm text-gray-400 mt-2">{recoverySession ? "กำหนดรหัสผ่านใหม่สำหรับบัญชีของคุณ" : "กรอกอีเมลเพื่อรับลิงก์สำหรับเปลี่ยนรหัสผ่าน"}</p>
          </div>
          <div className="p-5 sm:p-6">
            {recoverySession ? (
              <form onSubmit={savePassword} className="space-y-4">
                <label className="block text-sm font-medium">รหัสผ่านใหม่<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-md bg-[#dcdcdc] text-black px-3 h-11 outline-none focus:ring-2 focus:ring-orange-500" placeholder="อย่างน้อย 8 ตัวอักษร"/></label>
                <label className="block text-sm font-medium">ยืนยันรหัสผ่านใหม่<input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-md bg-[#dcdcdc] text-black px-3 h-11 outline-none focus:ring-2 focus:ring-orange-500" placeholder="กรอกรหัสผ่านอีกครั้ง"/></label>
                <button disabled={loading} className="w-full h-10 rounded-md bg-orange-600 hover:bg-orange-700 font-semibold disabled:opacity-50">{loading ? "กำลังบันทึก..." : "บันทึกรหัสผ่านใหม่"}</button>
              </form>
            ) : (
              <form onSubmit={requestReset} className="space-y-4">
                <label className="block text-sm font-medium">อีเมล<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-md bg-[#dcdcdc] text-black px-3 h-11 outline-none focus:ring-2 focus:ring-orange-500" placeholder="example@email.com"/></label>
                <button disabled={loading} className="w-full h-10 rounded-md bg-orange-600 hover:bg-orange-700 font-semibold disabled:opacity-50 flex justify-center items-center gap-2"><Mail size={16}/>{loading ? "กำลังส่ง..." : "ส่งลิงก์เปลี่ยนรหัสผ่าน"}</button>
              </form>
            )}
            {message && <p role="status" className="mt-4 rounded-lg border border-green-700 bg-green-950/50 px-3 py-2 text-sm text-green-300">{message}</p>}
            {error && <p role="alert" className="mt-4 rounded-lg border border-red-700 bg-red-950/50 px-3 py-2 text-sm text-red-300">{error}</p>}
            <Link href="/Login" className="mt-5 flex items-center justify-center gap-2 text-sm text-gray-300 hover:text-white"><ArrowLeft size={16}/>กลับหน้าเข้าสู่ระบบ</Link>
          </div>
        </section>
      </main>
      <Footer/>
    </div>
  );
}
