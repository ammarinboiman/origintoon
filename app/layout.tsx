import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";


const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "OriginTOON — อ่านนิยายฟรี สร้างนิยายฟรี",
    template: "%s | OriginTOON",   // ← สำคัญมากสำหรับ SEO หน้า detail
  },
  description:
    "แพลตฟอร์มอ่านและเผยแพร่ผลงานนิยายฟรี 100% " +
    "ไม่เก็บเงิน ไม่จำกัด ทุกขั้นตอน",
  openGraph: {
    title: "OriginTOON",
    description: "อ่านนิยายฟรี สร้างนิยายฟรี",
    images: ["/og-cover.jpg"],
    locale: "th_TH",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="th"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
