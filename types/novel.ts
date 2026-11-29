export interface NovelItem {
  id: number;
  image: string;
  title: string;
  chapter: number;
  author: string;
  status: "กำลังอัปเดต" | "จบแล้ว";
}