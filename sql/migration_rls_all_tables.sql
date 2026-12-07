-- =====================================================================
-- ปิดตารางที่เหลือไม่ให้ anon key อ่าน/เขียนตรง ๆ (2026-12-07)
--
-- ปัญหา: anon key (กุญแจสาธารณะในหน้าเว็บ) อ่านได้เกือบทุกตาราง
--        เช่น รหัส OTP ใน phone_verification_tokens, คูปองที่ไม่ได้เปิดสาธารณะ, สมาชิก, แต้ม, แจ้งปัญหา
--        และตารางที่ไม่มี RLS anon มักเขียน/แก้/ลบได้ด้วย (รวมตารางราคา)
--
-- หลังรัน:
--   ตารางข้อมูลส่วนตัว/ภายใน  → anon / authenticated เข้าไม่ได้เลย (API ฝั่ง server ใช้ service role ทำงานเหมือนเดิม)
--   ตารางราคา/ร้าน/รอบ       → ทุกคนอ่านได้อย่างเดียว (หน้าสั่งซักอ่านตรงจากหน้าเว็บ) แก้ได้เฉพาะ server
--
-- ลำดับ: deploy โค้ดรอบนี้ก่อน (หน้า Dispatch อ่านแจ้งปัญหาผ่าน API, ตั้งรอบจองผ่าน server)
--        แล้วค่อยรันไฟล์นี้ใน Supabase SQL Editor ของโปรเจกต์ v.1 (รันซ้ำได้)
--        ควรรัน migration_orders_rls.sql ก่อนหรือพร้อมกัน
-- =====================================================================

DO $$
DECLARE
  t text;
  p record;
  -- ข้อมูลส่วนตัว/ภายใน: ไม่มี policy = anon / authenticated เข้าไม่ได้
  -- (users กับ order_reviews เปิด RLS ไว้แล้วและ anon อ่านไม่ได้ จึงไม่แตะ policy เดิมของสองตารางนี้)
  private_tables text[] := ARRAY[
    'orders', 'phone_verification_tokens', 'coupons', 'user_coupons', 'memberships',
    'user_points', 'point_transactions', 'reports', 'admin_groups', 'order_counters'
  ];
  -- ราคา/ร้าน/รอบ: อ่านได้ทุกคน (SELECT อย่างเดียว)
  public_read_tables text[] := ARRAY[
    'laundry_base_prices', 'laundry_supplies', 'delivery_fee_schedules', 'booking_configs',
    'platform_fees', 'membership_tiers', 'bedding_prices', 'shops', 'shop_hours'
  ];
BEGIN
  FOREACH t IN ARRAY private_tables || public_read_tables LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'skip (no table): %', t;
      CONTINUE;
    END IF;
    -- ลบ policy เดิมทั้งหมด (policy ที่เปิดให้ anon อ่าน/เขียนจะทำให้การเปิด RLS ไม่มีผล)
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      RAISE NOTICE 'drop policy on %: %', t, p.policyname;
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;

  FOREACH t IN ARRAY public_read_tables LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)',
      t || ' readable by everyone', t
    );
  END LOOP;
END $$;

-- ตรวจผล: ทุกตารางต้อง rowsecurity = true
--         ตารางราคา/ร้าน/รอบ มี policy SELECT 1 อัน ส่วนตารางอื่นไม่มี policy
SELECT c.relname AS table_name,
       c.relrowsecurity AS rowsecurity,
       COALESCE(string_agg(p.policyname || ' (' || p.cmd || ')', ', '), '-') AS policies
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.relkind = 'r'
GROUP BY c.relname, c.relrowsecurity
ORDER BY c.relrowsecurity, c.relname;
