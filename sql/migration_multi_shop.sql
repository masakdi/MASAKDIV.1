-- =====================================================================
-- แยกร้านตามเขต (มทส. / ต.นากลาง อ.สูงเนิน) + จองรอบ
-- 1) ตาราง shops: เวลาทำการ, เวลารับรอบ, เวลาปิดรับรูปตะกร้า (แก้ได้จากหน้าแอดมิน)
-- 2) shop_id ในตารางราคา/ตั้งค่า/ออเดอร์ — ข้อมูลเดิมทั้งหมดเป็นของ มทส. ('sut')
-- 3) ร้านนากลางเริ่มแบบปิดอยู่ พร้อมราคาที่ก๊อปจาก มทส. ให้แอดมินแก้ก่อนเปิดร้าน
--
-- รันใน Supabase SQL Editor ของ project v.1 — รันซ้ำได้ ไม่ลบข้อมูล
-- รันไฟล์นี้ "ก่อน" deploy โค้ดใหม่ (โค้ดเก่ายังทำงานได้เพราะ shop_id มี DEFAULT 'sut')
-- =====================================================================

BEGIN;

-- ---------- 1) shops ----------
CREATE TABLE IF NOT EXISTS public.shops (
  id text PRIMARY KEY,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  open_time time NOT NULL,
  close_time time NOT NULL,
  -- ปิดรับออเดอร์ก่อนเวลาปิดจริงกี่นาที
  cutoff_minutes integer NOT NULL DEFAULT 0 CHECK (cutoff_minutes BETWEEN 0 AND 180),
  -- เวลาไรเดอร์ไปรับผ้าในวันรอบ (เวลาเดียวทุกรอบ)
  pickup_time time NOT NULL DEFAULT '10:00',
  -- ปิดรับรูปตะกร้าก่อนเวลารับกี่นาที (เปิดรับตั้งแต่ 00:00 ของวันรับ)
  photo_cutoff_minutes integer NOT NULL DEFAULT 30 CHECK (photo_cutoff_minutes BETWEEN 0 AND 240),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.shops (id, name, sort_order, active, open_time, close_time, cutoff_minutes, pickup_time, photo_cutoff_minutes)
VALUES
  ('sut',     'มทส.',               1, true,  '09:00', '20:00', 0, '10:00', 30),
  ('naklang', 'ต.นากลาง อ.สูงเนิน', 2, false, '10:00', '15:00', 0, '10:00', 30)
ON CONFLICT (id) DO NOTHING;

-- ทุกคนอ่านได้ (หน้าสั่งซักใช้) แต่แก้ได้ผ่าน API แอดมินเท่านั้น
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shops readable by everyone" ON public.shops;
CREATE POLICY "shops readable by everyone" ON public.shops
  FOR SELECT USING (true);

-- ---------- 2) shop_id ----------
ALTER TABLE public.laundry_base_prices    ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id);
ALTER TABLE public.laundry_supplies       ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id);
ALTER TABLE public.delivery_fee_schedules ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id);
ALTER TABLE public.bedding_prices         ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id);
ALTER TABLE public.booking_configs        ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id);
ALTER TABLE public.orders                 ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id);

CREATE INDEX IF NOT EXISTS orders_shop_id_idx ON public.orders (shop_id);

-- ---------- 3) unique เดิม (คอลัมน์เดียว) → unique ต่อร้าน ----------
-- ชื่อ constraint เดิมไม่แน่นอน (inline UNIQUE หรือ booking_configs_day_unique) จึงค้นจาก catalog
CREATE OR REPLACE FUNCTION pg_temp.drop_single_col_unique(tbl text, col text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  rel oid := format('public.%I', tbl)::regclass;
  att smallint;
  r record;
BEGIN
  SELECT attnum INTO att FROM pg_attribute WHERE attrelid = rel AND attname = col AND NOT attisdropped;
  IF att IS NULL THEN RETURN; END IF;

  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = rel AND contype = 'u' AND conkey = ARRAY[att]
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, r.conname);
  END LOOP;

  -- unique index ที่สร้างแยก (ไม่ได้หนุน constraint)
  FOR r IN
    SELECT ic.relname AS idx
    FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
    WHERE i.indrelid = rel AND i.indisunique AND NOT i.indisprimary
      AND i.indnatts = 1 AND i.indkey[0] = att
      AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid)
  LOOP
    EXECUTE format('DROP INDEX public.%I', r.idx);
  END LOOP;
END $$;

SELECT pg_temp.drop_single_col_unique('delivery_fee_schedules', 'mode');
SELECT pg_temp.drop_single_col_unique('booking_configs', 'day_of_week');
SELECT pg_temp.drop_single_col_unique('bedding_prices', 'key');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'delivery_fee_schedules_shop_mode_key') THEN
    ALTER TABLE public.delivery_fee_schedules ADD CONSTRAINT delivery_fee_schedules_shop_mode_key UNIQUE (shop_id, mode);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_configs_shop_day_key') THEN
    ALTER TABLE public.booking_configs ADD CONSTRAINT booking_configs_shop_day_key UNIQUE (shop_id, day_of_week);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bedding_prices_shop_key_key') THEN
    ALTER TABLE public.bedding_prices ADD CONSTRAINT bedding_prices_shop_key_key UNIQUE (shop_id, key);
  END IF;
END $$;

-- ---------- 4) ราคาตั้งต้นของร้านนากลาง = ก๊อปจาก มทส. ----------
-- ก๊อปทุกคอลัมน์ยกเว้น id / shop_id / created_at / updated_at (ใช้ค่า default)
-- ทำเฉพาะตารางที่ร้านนากลางยังไม่มีแถวเลย จึงรันซ้ำได้
CREATE OR REPLACE FUNCTION pg_temp.copy_rows_to_naklang(tbl text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  cols text;
  has_rows boolean;
BEGIN
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE shop_id = %L)', tbl, 'naklang') INTO has_rows;
  IF has_rows THEN RETURN; END IF;

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = tbl
    AND column_name NOT IN ('id', 'shop_id', 'created_at', 'updated_at')
    AND is_generated = 'NEVER'
    AND identity_generation IS NULL;

  EXECUTE format(
    'INSERT INTO public.%1$I (%2$s, shop_id) SELECT %2$s, %3$L FROM public.%1$I WHERE shop_id = %4$L',
    tbl, cols, 'naklang', 'sut'
  );
END $$;

SELECT pg_temp.copy_rows_to_naklang('laundry_base_prices');
SELECT pg_temp.copy_rows_to_naklang('laundry_supplies');
SELECT pg_temp.copy_rows_to_naklang('delivery_fee_schedules');
SELECT pg_temp.copy_rows_to_naklang('bedding_prices');
SELECT pg_temp.copy_rows_to_naklang('booking_configs');

COMMIT;

-- ---------- ตรวจผลหลังรัน ----------
-- SELECT * FROM public.shops ORDER BY sort_order;
-- SELECT shop_id, count(*) FROM public.laundry_base_prices    GROUP BY 1;
-- SELECT shop_id, count(*) FROM public.laundry_supplies       GROUP BY 1;
-- SELECT shop_id, count(*) FROM public.delivery_fee_schedules GROUP BY 1;
-- SELECT shop_id, count(*) FROM public.bedding_prices         GROUP BY 1;
-- SELECT shop_id, day_of_week, is_active FROM public.booking_configs ORDER BY 1, 2;
-- SELECT shop_id, count(*) FROM public.orders                 GROUP BY 1;
