# สรุปการแก้ไข (รวม 3 ไฟล์ + แก้ฝั่งแอดมิน)

ฐานโค้ด: `origintoon-master` (ใหม่กว่าโฟลเดอร์ใน forFIXpromptAI.zip — ไฟล์นั้นไม่ได้ใช้)
`components/NovelCreateForm.tsx` = เวอร์ชันจาก OriginTOON-ai-prompt-fix.zip (ตรงกับ NovelCreateForm.tsx ที่แนบ)

## ไฟล์ที่เปลี่ยน
- components/NovelCreateForm.tsx — วางทับด้วยเวอร์ชันแก้ prompt AI
- app/Admin/page.tsx — ปุ่ม Preview ในการ์ดคำขอ + ป้าย/แจ้งเตือนภาษาอื่น
- app/api/admin/data/route.ts — ตรวจภาษา + prompt AI ละเอียดขึ้น + กรองคำขอแก้ข้อมูลนิยาย
- app/api/admin/ai-screen/route.ts — แก้ URL Gemini ที่พัง (ไฟล์นี้หน้าแอดมินไม่ได้เรียกใช้อยู่)
- lib/languageScan.ts — (ไฟล์ใหม่) สแกนชุดอักษรของข้อความทั้งหมด
