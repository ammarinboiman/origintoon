import { NovelItem } from "@/types/novel";
import { BannerSlide } from "@/types/banner";

export const MOCK_NOVELS: NovelItem[] = [
  // หน้า 1 (อัปเดต)
  { id: 1, image: "/novels/novel-1.jpg", title: "Where am i", chapter: 1, author: "SushiMA1112", status: "กำลังอัปเดต" },
  { id: 2, image: "/novels/novel-2.jpg", title: "โจรกลางวัน", chapter: 1, author: "โอนาทาน", status: "กำลังอัปเดต" },
  { id: 3, image: "/novels/novel-3.jpg", title: "Slam Ground", chapter: 15, author: "TimeNoob", status: "กำลังอัปเดต" },
  { id: 4, image: "/novels/novel-4.jpg", title: "Traveler GO GO", chapter: 772, author: "TimeTravel007", status: "กำลังอัปเดต" },
  { id: 5, image: "/novels/novel-5.jpg", title: "May i tust", chapter: 102, author: "SushiMA1112", status: "กำลังอัปเดต" },
  { id: 6, image: "/novels/novel-6.jpg", title: "From Past", chapter: 55, author: "TimeTravel007", status: "กำลังอัปเดต" },
  { id: 7, image: "/novels/novel-7.jpg", title: "คนเก็บขยะ", chapter: 12, author: "โอนาทาน", status: "กำลังอัปเดต" },
  { id: 8, image: "/novels/novel-8.jpg", title: "Business with my bro", chapter: 35, author: "SushiMA1112", status: "กำลังอัปเดต" },

  // หน้า 2 (อัปเดต)
  { id: 9, image: "/novels/novel-9.jpg", title: "Shadow Blade", chapter: 44, author: "TimeNoob", status: "กำลังอัปเดต" },
  { id: 10, image: "/novels/novel-10.jpg", title: "ผู้กล้าตกงาน", chapter: 9, author: "โอนาทาน", status: "กำลังอัปเดต" },
  { id: 11, image: "/novels/novel-11.jpg", title: "Cyber Alley", chapter: 28, author: "TimeTravel007", status: "กำลังอัปเดต" },
  { id: 12, image: "/novels/novel-12.jpg", title: "ร้านกาแฟเที่ยงคืน", chapter: 63, author: "SushiMA1112", status: "กำลังอัปเดต" },

  // แท็บจบแล้ว
  { id: 13, image: "/novels/novel-13.jpg", title: "ตำนานดาบหัก", chapter: 120, author: "โอนาทาน", status: "จบแล้ว" },
  { id: 14, image: "/novels/novel-14.jpg", title: "Last Signal", chapter: 80, author: "TimeNoob", status: "จบแล้ว" },
];



export const BANNER_SLIDES: BannerSlide[] = [
  {
    id: 0,
    image: "/banners/banner-1.jpg",
    title: "Novel of the Month",
    subtitle: "Discover the most captivating stories",
  },
  {
    id: 1,
    image: "/banners/banner-2.jpg",
    title: "Featured Novel",
    subtitle: "Explore stories worth reading",
  },
  {
    id: 2,
    image: "/banners/banner-3.jpg",
    title: "New Stories",
    subtitle: "Embark on epic journeys and adventures",
  },
];
