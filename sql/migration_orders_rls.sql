-- =====================================================================
-- ปิดตาราง orders ไม่ให้ anon key อ่าน/เขียนตรง ๆ (2026-12-07)
--
-- ปัญหา: ตอนนี้ใครก็ใช้ anon key (กุญแจสาธารณะที่อยู่ในหน้าเว็บ) อ่านออเดอร์ทุกคนได้
--        รวมชื่อ เบอร์โทร ที่อยู่ และลิงก์สลิป
-- หลังรัน: anon / authenticated อ่านหรือแก้ orders ไม่ได้เลย
--          API ฝั่ง server ใช้ service role ซึ่งข้าม RLS ได้ จึงทำงานเหมือนเดิม
--
-- ลำดับ: deploy โค้ดที่เลิกใช้ realtime ของ orders ก่อน (หน้า Dispatch และหน้าประวัติออเดอร์
--        เปลี่ยนเป็นดึงผ่าน API แล้ว) แล้วค่อยรันไฟล์นี้ใน Supabase SQL Editor ของโปรเจกต์ v.1
-- =====================================================================

-- 1) ลบ policy เดิมของ orders ทั้งหมด (ถ้ามี policy ที่เปิดให้ anon อ่าน การเปิด RLS อย่างเดียวจะไม่ช่วย)
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders' LOOP
    RAISE NOTICE 'drop policy on orders: %', p.policyname;
    EXECUTE format('DROP POLICY %I ON public.orders', p.policyname);
  END LOOP;
END $$;

-- 2) เปิด RLS โดยไม่มี policy = anon / authenticated เข้าไม่ได้ (service role ไม่ถูกจำกัด)
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- 3) ตรวจผล: ต้องได้ rowsecurity = true และไม่มี policy เหลือ
SELECT relname, relrowsecurity AS rowsecurity
FROM pg_class
WHERE oid = 'public.orders'::regclass;

SELECT policyname, roles, cmd FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders';

-- ย้อนกลับ (ถ้าจำเป็นจริง ๆ): ALTER TABLE public.orders DISABLE ROW LEVEL SECURITY;
