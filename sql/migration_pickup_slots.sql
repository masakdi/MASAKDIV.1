-- =====================================================================
-- รอบเช้า / รอบบ่าย ของการจองรอบ (ต่อจาก migration_multi_shop.sql)
-- 1) shops: เวลาเริ่ม–สิ้นสุด + เปิด/ปิด ของรอบเช้าและรอบบ่าย (แอดมินแก้ได้)
-- 2) orders.pickup_slot: รอบที่ลูกค้าเลือก ('morning' / 'afternoon')
--
-- รันใน Supabase SQL Editor ของ project v.1 — รันซ้ำได้ ไม่ลบข้อมูล
-- รันไฟล์นี้ "ก่อน" merge/deploy โค้ดรอบเช้า-บ่าย (โค้ดเก่ายังทำงานได้ เพราะแค่เพิ่มคอลัมน์)
-- =====================================================================

BEGIN;

-- ---------- 1) รอบเช้า / รอบบ่าย ต่อร้าน ----------
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS morning_enabled   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS morning_start     time    NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS morning_end       time    NOT NULL DEFAULT '12:00',
  ADD COLUMN IF NOT EXISTS afternoon_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS afternoon_start   time    NOT NULL DEFAULT '13:00',
  ADD COLUMN IF NOT EXISTS afternoon_end     time    NOT NULL DEFAULT '17:00';

-- นากลางเปิด 10:00–15:00 → ค่าเริ่มต้น 10:00–12:00 / 13:00–15:00
-- (แก้เฉพาะตอนยังเป็นค่า default อยู่ รันซ้ำแล้วไม่ทับค่าที่แอดมินตั้งเอง)
UPDATE public.shops
SET morning_start = '10:00', afternoon_end = '15:00'
WHERE id = 'naklang'
  AND morning_start = '09:00' AND morning_end = '12:00'
  AND afternoon_start = '13:00' AND afternoon_end = '17:00';

-- ---------- 2) รอบที่ลูกค้าเลือก ----------
-- ออเดอร์สั่งด่วน และออเดอร์จองก่อนมีรอบ = NULL (ใช้ shops.pickup_time เดิม)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_slot text CHECK (pickup_slot IN ('morning', 'afternoon'));

COMMIT;

-- ---------- ตรวจผลหลังรัน ----------
-- SELECT id, morning_enabled, morning_start, morning_end, afternoon_enabled, afternoon_start, afternoon_end FROM public.shops ORDER BY sort_order;
