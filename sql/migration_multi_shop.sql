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

-- ---------- 3) unique เดิม → unique ต่อร้าน ----------
-- unique ทุกตัว (ยกเว้น primary key) ในตารางราคา/ตั้งค่าที่ยังไม่มี shop_id → สร้างใหม่ให้มี shop_id นำหน้า
-- ฐานข้อมูลจริงมี unique ที่ไม่อยู่ใน schema.sql (เช่น laundry_base_prices (size, svc)) จึงค้นจาก catalog ทั้งหมด
-- ไม่ยุ่งกับ orders (order_number ต้อง unique ทั้งระบบ)
CREATE OR REPLACE FUNCTION pg_temp.scope_uniques_to_shop(tbl text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  rel oid := format('public.%I', tbl)::regclass;
  shop_att smallint;
  r record;
  cols text;
  target text;
BEGIN
  SELECT attnum INTO shop_att FROM pg_attribute WHERE attrelid = rel AND attname = 'shop_id' AND NOT attisdropped;
  IF shop_att IS NULL THEN RAISE EXCEPTION 'ตาราง % ยังไม่มีคอลัมน์ shop_id', tbl; END IF;

  -- (ก) unique constraint
  FOR r IN
    SELECT c.conname, c.conkey FROM pg_constraint c
    WHERE c.conrelid = rel AND c.contype = 'u' AND NOT (shop_att = ANY (c.conkey))
  LOOP
    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord) INTO cols
    FROM unnest(r.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = rel AND a.attnum = k.attnum;
    target := format('UNIQUE (shop_id, %s)', cols);

    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, r.conname);
    -- unique ซ้ำกันสองตัวบนคอลัมน์เดียวกัน (เช่น booking_configs) → สร้างกลับแค่ตัวเดียว
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = rel AND contype = 'u' AND pg_get_constraintdef(oid) = target) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', tbl, r.conname, target);
    END IF;
  END LOOP;

  -- (ข) unique index ที่สร้างแยก (ไม่ได้หนุน constraint)
  FOR r IN
    SELECT ic.relname AS idx, i.indkey::int2[] AS keys,
           (i.indpred IS NOT NULL OR i.indexprs IS NOT NULL OR i.indnatts <> i.indnkeyatts) AS complex
    FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
    WHERE i.indrelid = rel AND i.indisunique AND NOT i.indisprimary
      AND NOT (shop_att = ANY (i.indkey::int2[]))
      AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid)
  LOOP
    IF r.complex THEN
      RAISE EXCEPTION 'unique index % บนตาราง % ซับซ้อนเกินจะแปลงอัตโนมัติ (partial/expression/include) — แก้เองก่อนแล้วรันใหม่', r.idx, tbl;
    END IF;
    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord) INTO cols
    FROM unnest(r.keys) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = rel AND a.attnum = k.attnum;

    EXECUTE format('DROP INDEX public.%I', r.idx);
    EXECUTE format('CREATE UNIQUE INDEX %I ON public.%I (shop_id, %s)', r.idx, tbl, cols);
  END LOOP;
END $$;

SELECT pg_temp.scope_uniques_to_shop('laundry_base_prices');
SELECT pg_temp.scope_uniques_to_shop('laundry_supplies');
SELECT pg_temp.scope_uniques_to_shop('delivery_fee_schedules');
SELECT pg_temp.scope_uniques_to_shop('bedding_prices');
SELECT pg_temp.scope_uniques_to_shop('booking_configs');

-- unique ที่โค้ดใช้ (upsert วันรอบ ฯลฯ) ต้องมีแน่ ๆ ถึงฐานข้อมูลเดิมจะไม่มี
CREATE OR REPLACE FUNCTION pg_temp.ensure_unique(tbl text, conname text, def text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = format('public.%I', tbl)::regclass AND contype = 'u' AND pg_get_constraintdef(oid) = def
  ) THEN
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', tbl, conname, def);
  END IF;
END $$;

SELECT pg_temp.ensure_unique('delivery_fee_schedules', 'delivery_fee_schedules_shop_mode_key', 'UNIQUE (shop_id, mode)');
SELECT pg_temp.ensure_unique('booking_configs', 'booking_configs_shop_day_key', 'UNIQUE (shop_id, day_of_week)');
SELECT pg_temp.ensure_unique('bedding_prices', 'bedding_prices_shop_key_key', 'UNIQUE (shop_id, key)');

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
