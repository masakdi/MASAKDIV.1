# แยกร้านตามเขต + จองรอบ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ลูกค้าเลือกเขต (มทส. / นากลาง) ก่อนสั่ง ระบบใช้ราคา บริการ และเวลาของร้านนั้น เปลี่ยน "จองล่วงหน้า" เป็น "จองรอบ" และให้ส่งรูปตะกร้าของออเดอร์รอบได้ในวันรับผ้า

**Architecture:** เพิ่มตาราง `shops` และคอลัมน์ `shop_id` (DEFAULT `'sut'`) ให้ตารางราคา/ตั้งค่า/ออเดอร์ กติกาทั้งหมดเป็น pure function ใน `src/app/lib/` (`shops.ts`, `orderRules.ts`, `pricing.ts`) ใช้ร่วมกันทั้ง client และ server และมีเทสต์ด้วย `node:test` ผ่าน `tsx` จากนั้นหน้าเว็บ, API และหน้าแอดมิน เรียกใช้กติกาชุดเดียวกันนี้

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind 3, Supabase JS 2, LINE LIFF, `node:test` + `tsx` (dev)

**Spec:** `docs/superpowers/specs/2026-12-06-multi-shop-round-booking-design.md`

## Global Constraints

- เวลาทุกจุดคิดเป็นเวลาไทย `Asia/Bangkok` (UTC+7 ไม่มี DST) ไม่ขึ้นกับนาฬิกาเครื่อง
- สูตรราคามีที่เดียวคือ `src/app/lib/pricing.ts` ห้ามก๊อปสูตรไปไว้ที่อื่น
- Migration เป็นไฟล์ใน `sql/` ให้เจ้าของรันเอง ห้ามรัน SQL ผ่าน MCP `supabase` (ชี้ไปที่ masakdi_pro ซึ่งเป็นคนละโปรเจกต์)
- Migration ต้องใช้ร่วมกับโค้ดเก่าได้: `shop_id text NOT NULL DEFAULT 'sut'`
- id ร้าน: `'sut'` (ชื่อ `มทส.`) และ `'naklang'` (ชื่อ `ต.นากลาง อ.สูงเนิน`)
- ในฐานข้อมูลยังใช้ค่า `order_type = 'booking'` แต่ข้อความที่ลูกค้าหรือแอดมินเห็นใช้ "จองรอบ" และหลังทำเสร็จต้องไม่เหลือคำว่า "จองล่วงหน้า" ใน `src/`
- รูปตะกร้าเก็บที่ `orders.addons.basket_photo_url` (+ `addons.basket_photo_uploaded_at` ตอนส่งทีหลัง)
- ใช้ร่วมกันทุกร้าน: บัญชีลูกค้า, สมาชิก, คูปอง, `platform_fees`, QR รับเงิน, Discord webhook, รหัสแอดมิน
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย คอมเมนต์ในโค้ดเขียนไทยตามแบบเดิมของโปรเจกต์
- ทุก task ต้องจบด้วย `npm test` และ `npm run build` ผ่าน

## Review Focus

1. **Draft หรือหน้าเว็บเก่าที่เปิดค้างไว้ตั้งแต่ก่อน deploy:** draft ไม่มี `shopId` ระบบต้องบังคับให้เลือกเขตใหม่ ส่วน POST ที่ไม่มี `shop_id` ต้องถือเป็น `'sut'` ไม่ใช่ error → `pickRestorableShop` (Task 1) และเทสต์ `checkOrderRules` ที่ใช้ shop `sut` (Task 5)
2. **สลับร้านแล้วตะกร้ายังค้างขนาด L ที่ร้านใหม่ไม่รับ:** ต้องล้างช่องนั้นให้ลูกค้าเลือกใหม่ ห้ามส่งไปคิดราคาเป็น 0 → `pruneBaskets` (Task 1) และ `service_not_offered` (Task 5)
3. **สั่งหรือส่งรูปช่วงหลังเที่ยงคืนตามเวลาไทย** (ยังเป็นวันก่อนหน้าตาม UTC): "วันนี้" ต้องนับตามเวลาไทย → เทสต์ที่ `18:30Z` / `17:00Z` (Task 1)
4. **Postgres คืนเวลาเป็น `"10:00:00"`** แต่ฟอร์มส่งมาเป็น `"10:00"`: ทั้งสองแบบต้องได้ผลเหมือนกัน → เทสต์ `photoWindow` (Task 1)
5. **ส่งรูปให้ออเดอร์ของคนอื่น, ส่งหลังหมดเวลา, หรือส่ง URL จากเว็บอื่น:** ต้องถูกปฏิเสธ → เทสต์ `checkBasketPhotoUpload` (Task 7)

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `src/app/lib/shops.ts` (ใหม่) | ชนิด `Shop`, เวลาไทย, วันที่จองได้, ช่วงส่งรูป, ตรวจค่าตั้งร้าน, ป้าย "ยังไม่ส่งรูป" |
| `src/app/lib/shops.test.ts` (ใหม่) | เทสต์ของ `shops.ts` |
| `src/app/lib/pricing.ts` | เพิ่ม `offeredServices` / `isBasketOffered` / `pruneBaskets` |
| `src/app/lib/pricing.test.ts` (ใหม่) | เทสต์ helper ราคาที่เพิ่ม |
| `src/app/lib/orderRules.ts` (ใหม่) | `checkOrderRules`, `checkBasketPhotoUpload` |
| `src/app/lib/orderRules.test.ts` (ใหม่) | เทสต์กติกาออเดอร์และการส่งรูป |
| `src/app/lib/shopsServer.ts` (ใหม่) | `loadShops`, `loadShop` (service role) |
| `src/app/api/shops/route.ts` (ใหม่) | รายชื่อร้านที่เปิด + สถานะเปิด/ปิด (เวลาเซิร์ฟเวอร์) |
| `src/app/api/admin/shops/route.ts` (ใหม่) | แอดมินอ่าน/แก้ค่าตั้งร้าน |
| `src/app/api/orders/basket-photo/route.ts` (ใหม่) | ลูกค้าส่งรูปตะกร้าทีหลัง |
| `src/app/components/ShopSettingsEditor.tsx` (ใหม่) | แทน `ShopHoursEditor.tsx` (ลบไฟล์เก่า) |
| `sql/migration_multi_shop.sql` (ใหม่) | migration |
| ลบ | `src/app/components/ShopHoursEditor.tsx`, `src/app/api/shop-hours/`, `src/app/api/admin/shop-hours/`, `src/app/lib/shopHoursServer.ts` |
| แก้ | `page.tsx`, `lib/shopHours.ts`, `lib/pricingServer.ts`, `api/orders/route.ts`, `api/orders/history/route.ts`, `Users/HistoryOrders/page.tsx`, `api/admin/prices/route.ts`, `api/admin/delivery-fees/route.ts`, `actions/booking.ts`, `Admins/BookingConfig/page.tsx`, `Admins/Dispatch/page.tsx`, `lib/discord.ts`, `package.json` |

---

### Task 1: ตัวรันเทสต์ + กติกาพื้นฐาน (pure functions)

**Files:**
- Modify: `package.json` (devDependency `tsx`, script `test`)
- Create: `src/app/lib/shops.ts`, `src/app/lib/shops.test.ts`, `src/app/lib/pricing.test.ts`
- Modify: `src/app/lib/pricing.ts` (ต่อท้ายไฟล์), `src/app/lib/pricingServer.ts:45-47` (ย้าย `bangkokToday` ไปไว้ที่ `shops.ts` แล้ว re-export)

**Interfaces:**
- Produces (`shops.ts`):
  - `type Shop = { id: string; name: string; sort_order: number; active: boolean; open_time: string; close_time: string; cutoff_minutes: number; pickup_time: string; photo_cutoff_minutes: number }`
  - `type ShopWithStatus = Shop & { status: ShopStatus }` (`ShopStatus` มาจาก `./shopHours`)
  - `bangkokToday(now?: Date): string` คืน `"YYYY-MM-DD"`
  - `type BookableDate = { iso: string; dayOfWeek: number }`
  - `bookableDates(activeDays: number[], isGold: boolean, now?: Date): BookableDate[]`
  - `type PhotoWindow = { opensAt: Date; closesAt: Date; state: "before" | "open" | "closed" }`
  - `photoWindow(scheduledDate: string, shop: Pick<Shop, "pickup_time" | "photo_cutoff_minutes">, now?: Date): PhotoWindow`
  - `pickRestorableShop(draftShopId: unknown, shops: Pick<Shop, "id" | "active">[]): string` คืน `""` ถ้าใช้ไม่ได้
- Produces (`pricing.ts`):
  - `type OfferedServices = Partial<Record<SizeKey, ServiceType[]>>`
  - `offeredServices(basePrices: BasePriceRow[]): OfferedServices`
  - `isBasketOffered(b: Basket, offered: OfferedServices): boolean`
  - `pruneBaskets(baskets: Basket[], offered: OfferedServices): Basket[]`

- [ ] **Step 1: ติดตั้งตัวรันเทสต์**

```bash
npm install -D tsx
```
เพิ่มใน `package.json` → `"test": "tsx --test \"src/**/*.test.ts\""`

- [ ] **Step 2: เขียนเทสต์ที่ต้อง fail ก่อน** ใน `src/app/lib/shops.test.ts` (ใช้ `node:test`, `node:assert/strict`) ค่าอ้างอิง: `2026-12-06` เป็นวันอาทิตย์

```ts
const NOON_SUN = new Date("2026-12-06T05:00:00Z");   // 12:00 อา. 6 ธ.ค. (ไทย)
const AFTER_MIDNIGHT_MON = new Date("2026-12-06T18:30:00Z"); // 01:30 จ. 7 ธ.ค. (ไทย)
const shop = { pickup_time: "10:00", photo_cutoff_minutes: 30 };

test("bangkokToday ใช้วันที่ไทย", () => {
  assert.equal(bangkokToday(AFTER_MIDNIGHT_MON), "2026-12-07");
});
test("bookableDates: ลูกค้าทั่วไปเห็นเฉพาะวันรอบใน 14 วัน ไม่รวมวันนี้", () => {
  assert.deepEqual(bookableDates([1, 3], false, NOON_SUN).map((d) => d.iso),
    ["2026-12-07", "2026-12-09", "2026-12-14", "2026-12-16"]);
});
test("bookableDates: หลังเที่ยงคืนไทย วันจันทร์กลายเป็นวันนี้ จึงจองไม่ได้แล้ว", () => {
  assert.equal(bookableDates([1, 3], false, AFTER_MIDNIGHT_MON)[0].iso, "2026-12-09");
});
test("bookableDates: Gold เลือกได้ทุกวัน พรุ่งนี้ถึงอีก 14 วัน", () => {
  const d = bookableDates([1, 3], true, NOON_SUN);
  assert.equal(d.length, 14);
  assert.equal(d[0].iso, "2026-12-07");
  assert.equal(d[13].iso, "2026-12-20");
  assert.equal(d[0].dayOfWeek, 1);
});
test("photoWindow: เปิด 00:00 ของวันรับ ปิดก่อนเวลารับ 30 นาที", () => {
  const w = photoWindow("2026-12-07", shop, new Date("2026-12-06T16:59:00Z"));
  assert.equal(w.opensAt.toISOString(), "2026-12-06T17:00:00.000Z");
  assert.equal(w.closesAt.toISOString(), "2026-12-07T02:30:00.000Z");
  assert.equal(w.state, "before");
  assert.equal(photoWindow("2026-12-07", shop, new Date("2026-12-06T17:00:00Z")).state, "open");
  assert.equal(photoWindow("2026-12-07", shop, new Date("2026-12-07T02:29:00Z")).state, "open");
  assert.equal(photoWindow("2026-12-07", shop, new Date("2026-12-07T02:30:00Z")).state, "closed");
});
test("photoWindow: เวลาแบบ Postgres HH:MM:SS ได้ผลเหมือนกัน", () => {
  const w = photoWindow("2026-12-07", { pickup_time: "10:00:00", photo_cutoff_minutes: 30 });
  assert.equal(w.closesAt.toISOString(), "2026-12-07T02:30:00.000Z");
});
test("pickRestorableShop", () => {
  const shops = [{ id: "sut", active: true }, { id: "naklang", active: false }];
  assert.equal(pickRestorableShop("sut", shops), "sut");
  assert.equal(pickRestorableShop("naklang", shops), "");
  assert.equal(pickRestorableShop(undefined, shops), "");
});
```

และใน `src/app/lib/pricing.test.ts`:

```ts
const rows = [
  { size: "S", svc: "wash_only", price_ex_delivery: 60 },
  { size: "S", svc: "dry_only", price_ex_delivery: 60 },
  { size: "S", svc: "wash_and_dry", price_ex_delivery: 120 }, // แถวแบบนี้มีจริงใน DB ต้องไม่นับ
  { size: "M", svc: "wash_only", price_ex_delivery: 70 },
] as BasePriceRow[];

test("offeredServices: ซัก+อบ มีได้เมื่อมีทั้งซักและอบ", () => {
  assert.deepEqual(offeredServices(rows), { S: ["wash_and_dry", "wash_only", "dry_only"], M: ["wash_only"] });
});
test("pruneBaskets: ล้างขนาด/บริการที่ร้านไม่รับ", () => {
  const off = offeredServices(rows);
  const b = (size: any, service: any) => ({ id: 1, size, service, softener: true, detergent: false, qty: 1 });
  assert.deepEqual(pruneBaskets([b("L", "wash_only")], off)[0], { ...b("", ""), softener: true });
  assert.deepEqual(pruneBaskets([b("M", "dry_only")], off)[0], b("M", ""));
  assert.deepEqual(pruneBaskets([b("S", "wash_and_dry")], off)[0], b("S", "wash_and_dry"));
  assert.equal(isBasketOffered(b("M", "dry_only"), off), false);
  assert.equal(isBasketOffered(b("S", "dry_only"), off), true);
});
```

- [ ] **Step 3: รัน `npm test`** ต้อง FAIL เพราะยังไม่มี export ตัวที่เทสต์เรียก

- [ ] **Step 4: เขียนโค้ด** ใน `src/app/lib/shops.ts` และต่อท้าย `pricing.ts` ตาม Interfaces ข้างบน
  - `photoWindow`: เวลาไทย `YYYY-MM-DD HH:MM` → `new Date(Date.UTC(y, m-1, d, hh - 7, mm))` แล้ว `closesAt = pickup − photo_cutoff_minutes` โดย state เป็น `open` เมื่อ `opensAt <= now < closesAt`
  - `bookableDates`: เริ่มจาก `bangkokToday(now)` แล้วไล่ `i = 1..14` ใช้คณิตศาสตร์ UTC เหมือน `bookingDays` เดิมใน `page.tsx:189-203`
  - ลำดับบริการใน `offeredServices`: `["wash_and_dry", "wash_only", "dry_only"]`
  - `pricingServer.ts` ลบตัวที่เขียนอยู่เดิม แล้วใช้ `export { bangkokToday } from "@/app/lib/shops"`

- [ ] **Step 5: รัน `npm test` และ `npm run build`** เทสต์ต้องผ่านทั้งหมด และ build ต้องไม่มี type error

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/app/lib/shops.ts src/app/lib/shops.test.ts src/app/lib/pricing.ts src/app/lib/pricing.test.ts src/app/lib/pricingServer.ts
git commit -m "feat(lib): shop, round-date, photo-window and offered-service rules with tests"
```

---

### Task 2: SQL migration

**Files:**
- Create: `sql/migration_multi_shop.sql`

**Interfaces:**
- Produces: ตาราง `public.shops` (คอลัมน์ตาม `Shop`), คอลัมน์ `shop_id` ใน `laundry_base_prices`, `laundry_supplies`, `delivery_fee_schedules`, `bedding_prices`, `booking_configs`, `orders`, และ unique `(shop_id, mode)`, `(shop_id, day_of_week)`, `(shop_id, key)`

- [ ] **Step 1: เขียนไฟล์** โครงเหมือน `sql/migration_reviews_and_shop_hours.sql` (หัวคอมเมนต์ไทย "รันใน Supabase SQL Editor ของ project v.1") ทั้งหมดอยู่ใน `BEGIN; … COMMIT;` และรันซ้ำได้ (idempotent):
  1. `CREATE TABLE IF NOT EXISTS public.shops`:
     - `id text PK`, `name text NOT NULL`, `sort_order int NOT NULL DEFAULT 0`, `active bool NOT NULL DEFAULT true`
     - `open_time time NOT NULL`, `close_time time NOT NULL`
     - `cutoff_minutes int NOT NULL DEFAULT 0 CHECK 0–180`
     - `pickup_time time NOT NULL DEFAULT '10:00'`
     - `photo_cutoff_minutes int NOT NULL DEFAULT 30 CHECK 0–240`
     - `updated_at timestamptz NOT NULL DEFAULT now()`
  2. Seed ด้วย `ON CONFLICT (id) DO NOTHING`:
     - `('sut','มทส.',1,true,'09:00','20:00',0,'10:00',30)`
     - `('naklang','ต.นากลาง อ.สูงเนิน',2,false,'10:00','15:00',0,'10:00',30)`
  3. เปิด RLS และสร้าง policy `"shops readable by everyone"` แบบ `FOR SELECT USING (true)`
  4. ทั้ง 6 ตาราง: `ADD COLUMN IF NOT EXISTS shop_id text NOT NULL DEFAULT 'sut' REFERENCES public.shops(id)`
  5. `CREATE INDEX IF NOT EXISTS orders_shop_id_idx ON public.orders (shop_id)`
  6. Drop unique เดิมที่ครอบคอลัมน์เดียว (`delivery_fee_schedules.mode`, `booking_configs.day_of_week`, `bedding_prices.key`) ด้วยฟังก์ชัน `pg_temp`: วนหา `pg_constraint` ที่ `contype='u'`, `array_length(conkey,1)=1` และคอลัมน์ชื่อตรงกัน → `ALTER TABLE … DROP CONSTRAINT %I` จากนั้นหา `pg_index` ที่ `indisunique` ครอบคอลัมน์เดียวนั้นและไม่ได้เป็นตัวหนุน constraint → `DROP INDEX`
  7. เพิ่ม unique ใหม่ (ห่อด้วยเงื่อนไข `IF NOT EXISTS` จาก `pg_constraint`):
     - `delivery_fee_schedules_shop_mode_key (shop_id, mode)`
     - `booking_configs_shop_day_key (shop_id, day_of_week)`
     - `bedding_prices_shop_key_key (shop_id, key)`
  8. ก๊อปแถว `shop_id='sut'` ของทั้ง 5 ตารางตั้งค่ามาเป็น `'naklang'` ทำแต่ละตารางก็ต่อเมื่อ `NOT EXISTS (SELECT 1 FROM t WHERE shop_id='naklang')` ห้ามก๊อปคอลัมน์ `id` และ `created_at`/`updated_at` ให้ใช้ค่า default
  9. ท้ายไฟล์ใส่คอมเมนต์ query ตรวจผล: `SELECT shop_id, count(*) FROM <ตาราง> GROUP BY 1` ทุกตาราง และ `SELECT * FROM shops`

- [ ] **Step 2: ตรวจเองตามรายการ** (ไม่มีฐานข้อมูลให้รันทดสอบ) อ่านไฟล์ทวนทีละข้อ 1–9:
  - ทุกคำสั่งรันซ้ำได้ไหม
  - มีคำสั่งไหนลบข้อมูลไหม (ต้องไม่มี)
  - ชื่อคอลัมน์ตรงกับ `sql/schema.sql:12-69` และ `sql/migration_bedding.sql` ไหม

- [ ] **Step 3: Commit**

```bash
git add sql/migration_multi_shop.sql
git commit -m "feat(db): shops table and per-shop pricing/booking migration"
```

---

### Task 3: โหลดข้อมูลร้านฝั่ง server + `GET /api/shops`

**Files:**
- Create: `src/app/lib/shopsServer.ts`, `src/app/api/shops/route.ts`

**Interfaces:**
- Consumes: `Shop`, `ShopWithStatus` (Task 1), `getShopStatus` (`lib/shopHours.ts`)
- Produces:
  - `loadShops(opts?: { includeInactive?: boolean }): Promise<Shop[]>` เรียงตาม `sort_order` และ throw เมื่อ query error
  - `loadShop(id: string): Promise<Shop | null>`
  - `GET /api/shops` → `{ shops: ShopWithStatus[] }` (เฉพาะร้านที่ active, header `Cache-Control: no-store`, `dynamic = "force-dynamic"`)

- [ ] **Step 1: เขียน** `shopsServer.ts` ใช้ `supaAdmin` และ select คอลัมน์ตาม `Shop` ส่วน route คำนวณ `status: getShopStatus(shop)` ให้แต่ละร้าน ถ้า query error ตอบ 500 `{ error }`
- [ ] **Step 2: รัน `npm run build`** ต้องผ่าน และใน route list ต้องเห็น `/api/shops`
- [ ] **Step 3: Commit** `feat(api): list active shops with open status`

---

### Task 4: หน้าสั่งซัก — เลือกเขต และใช้ราคาของร้านนั้น

**Files:**
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `GET /api/shops` (Task 3), `pickRestorableShop` (Task 1), `offeredServices`, `pruneBaskets`, `calculatePerSupply` (`pricing.ts`)
- Produces: payload ของ `POST /api/orders` มี `shop_id: string` และ draft ใน localStorage มี `shopId`

- [ ] **Step 1: state และการโหลดข้อมูล**
  - เพิ่ม `shops: ShopWithStatus[]` และ `shopId: string` (เริ่มต้น `""`)
  - ใน `run()` ให้ `await` โหลด `/api/shops` ก่อน (แทนการเรียก `/api/shop-hours` ที่ `page.tsx:413-420`) แล้วค่อย restore draft ด้วย `setShopId(pickRestorableShop(d.shopId, shops))`
  - `shop = shops.find(s => s.id === shopId) ?? null` และ `shopStatus = shop ? getShopStatus(shop, new Date(clock)) : null`
  - เอา state `shopHours` ออก
- [ ] **Step 2: โหลดราคาตามร้าน**
  - `reloadPricing(shopId: string)` เพิ่ม `.eq("shop_id", shopId)` ให้ query `laundry_base_prices`, `delivery_fee_schedules`, `laundry_supplies`, `bedding_prices` (`platform_fees` ไม่ต้องกรอง)
  - query `booking_configs` ย้ายไปไว้ใน effect เดียวกัน และกรองด้วย `shop_id`
  - effect `[shopId]` (ทำงานเมื่อ `shopId` ไม่ว่าง): เรียก `reloadPricing(shopId)` และ `setScheduledDate("")` แต่ตอน restore draft ครั้งแรกห้ามล้าง `scheduledDate` (ใช้ ref กันไว้)
- [ ] **Step 3: dropdown เลือกเขต** วางเป็นอย่างแรกใน `<form>` ของ step 1 ไว้นอก fieldset ที่ล็อก
  - ใช้ `<select>` ปกติ มี label `เลือกเขตที่อยู่ *` และ option แรก `-- กรุณาเลือก --` (value `""`)
  - ใต้ dropdown เมื่อเลือกแล้ว แสดง `เปิดรับ {openLabel}–{lastOrderLabel} น. · รอบรับผ้า {pickup_time.slice(0,5)} น.`
  - ล็อก fieldset ทุกอันและปุ่ม "ถัดไป" เมื่อ `!shopId || quickClosed` และให้ `canGoToStep2` ต้องมี `shopId` ด้วย
  - ปุ่มเมื่อยังไม่เลือกเขตแสดงข้อความ `เลือกเขตที่อยู่ก่อน`
- [ ] **Step 4: Step 2 ใช้บริการที่ร้านนั้นรับ**
  - `offered = useMemo(() => offeredServices(basePrices ?? []), [basePrices])`
  - ปุ่มขนาดแสดงเฉพาะขนาดที่มีอยู่ใน `offered`
  - ปุ่มบริการแสดงเฉพาะ `offered[b.size]` ถ้ายังไม่เลือกขนาด ให้แสดงทั้ง 3 ปุ่มแบบ disabled
  - ราคาบนปุ่มน้ำยาใช้ `calculatePerSupply(b.size, true, "softener" | "detergent", supplies)` แทนการ hardcode 10/15 ที่ `page.tsx:1154-1161`
  - ซ่อนแท็บเครื่องนอนเมื่อ `beddingPrices` ว่าง
- [ ] **Step 5: ล้างค่าที่ร้านใหม่ไม่รับ** ใส่ effect `[basePrices, beddingPrices]`:
  - `setBaskets(b => pruneBaskets(b, offered))`
  - ถ้าร้านไม่มีเครื่องนอนแต่ `serviceCategory === "bedding"` ให้สลับเป็น `"laundry"`
- [ ] **Step 6: บันทึกร้าน** draft เก็บ `shopId` ด้วย และ payload ส่ง `shop_id: shopId` ส่วนการเช็กเวลาก่อนอัปโหลดใน `submit` ให้ใช้ `/api/shops` แล้วหา status ของร้านที่เลือก
- [ ] **Step 7: ตรวจ**
  - `npm test` และ `npm run build` ต้องผ่าน
  - รัน `npm run dev` แล้วเปิด `http://localhost:3000` ถ้าล็อกอิน LIFF ในเครื่องไม่ได้ ให้ตรวจด้วยการอ่าน diff ทวนตาม Step 1–6 แทน และจดไว้ในข้อความ commit
- [ ] **Step 8: Commit** `feat(order): required zone dropdown and per-shop prices/services`

---

### Task 5: Server ตรวจกติกาออเดอร์ตามร้าน

**Files:**
- Create: `src/app/lib/orderRules.ts`, `src/app/lib/orderRules.test.ts`
- Modify: `src/app/lib/shopHours.ts:67-68`, `src/app/lib/pricingServer.ts`, `src/app/api/orders/route.ts:38-75,97-118`, `src/app/page.tsx` (จุดเรียก `closedMessage`)

**Interfaces:**
- Consumes: `Shop`, `bookableDates` (Task 1), `offeredServices`, `isBasketOffered` (Task 1), `loadShop` (Task 3)
- Produces:
  - `type RuleError = { status: number; error: string; message: string }`
  - `type OrderRuleInput = { shop: Shop | null; orderType: "normal" | "booking"; scheduledDate: string | null; activeDays: number[]; membershipTier: string; isBedding: boolean; hasBedding: boolean; baskets: Basket[]; basePrices: BasePriceRow[]; basketPhotoUrl: string | null; now: Date }`
  - `checkOrderRules(i: OrderRuleInput): RuleError | null` ตรวจตามลำดับ: ร้าน → เวลา → วัน → เครื่องนอน → ตะกร้า → รูป
  - `closedMessage(s: ShopStatus, shopName: string): string` =
    `` `ขณะนี้ร้าน ${shopName} ปิดรับออเดอร์ เปิดรับเวลา ${s.openLabel} - ${s.lastOrderLabel} น.` ``
  - `priceOrderOnServer(...)` คืนค่าที่มี `shop: Shop` เพิ่ม และตอนนี้ตรวจกติกาทั้งหมดอยู่ข้างในแล้ว

- [ ] **Step 1: เขียนเทสต์ที่ต้อง fail ก่อน** ใน `orderRules.test.ts`
  - fixture: `sut = { id:"sut", name:"มทส.", active:true, open_time:"09:00", close_time:"20:00", cutoff_minutes:0, pickup_time:"10:00", photo_cutoff_minutes:30, sort_order:1 }`
  - `OPEN = 2026-12-06T05:00:00Z` (12:00 อา.), `CLOSED = 2026-12-06T14:00:00Z` (21:00)
  - base input ที่ผ่าน: `orderType:"normal"`, ตะกร้า S `wash_only`, แถวราคา S `wash_only`/`dry_only`, `basketPhotoUrl:"x"`, `activeDays:[1,3]`, `membershipTier:"verified_user"`

| เทสต์ | ผลที่ต้องได้ |
|---|---|
| `shop: null` | `{ status:400, error:"invalid_shop" }` |
| `shop.active=false` | `invalid_shop` |
| normal เวลา `CLOSED` | `{ status:403, error:"shop_closed" }` และ `message` มีคำว่า `มทส.` |
| booking เวลา `CLOSED` | `shop_closed` |
| booking `2026-12-08` (อังคาร) ไม่ใช่ Gold | `{ status:400, error:"invalid_scheduled_date" }` |
| booking `2026-12-08` เป็น Gold | `null` |
| booking `2026-12-07` (จันทร์) ไม่ใช่ Gold, `basketPhotoUrl:null` | `null` |
| booking `2026-12-06` (วันนี้) เป็น Gold | `invalid_scheduled_date` |
| `isBedding:true, hasBedding:false` | `{ status:400, error:"bedding_unavailable" }` |
| ตะกร้า L ที่ร้านไม่มีแถว L | `{ status:400, error:"service_not_offered" }` |
| normal `basketPhotoUrl:null` | `{ status:400, error:"missing_basket_photo" }` |

- [ ] **Step 2: รัน `npm test`** ต้อง FAIL เพราะยังไม่มี `orderRules`

- [ ] **Step 3: เขียน** `checkOrderRules` และ `closedMessage(s, shopName)` ข้อความแต่ละ error:

| error | ข้อความ |
|---|---|
| `invalid_shop` | `กรุณาเลือกเขตที่อยู่ใหม่` |
| `invalid_scheduled_date` | `วันรับผ้าไม่ถูกต้อง กรุณาเลือกรอบใหม่` |
| `bedding_unavailable` | `ร้านนี้ยังไม่เปิดบริการซักเครื่องนอน` |
| `service_not_offered` | `ร้านนี้ไม่รับขนาดหรือบริการที่เลือก กรุณาเลือกใหม่` |
| `missing_basket_photo` | `กรุณาแนบรูปตะกร้าผ้า` |

  วันจองถูกต้องเมื่อ `bookableDates(activeDays, membershipTier === "gold", now).some(d => d.iso === scheduledDate)`

- [ ] **Step 4: ต่อเข้ากับ `pricingServer.ts`**
  - `shopId = typeof body.shop_id === "string" && body.shop_id ? body.shop_id : "sut"`
  - โหลดด้วย `loadShop(shopId)` และโหลด `booking_configs` (`is_active=true`, `shop_id`) พร้อมกับ query ราคาเดิม ซึ่งทุกตัวต้องเพิ่ม `.eq("shop_id", shopId)` ยกเว้น `platform_fees` และ `users`
  - เรียก `checkOrderRules` ก่อนเริ่มคำนวณราคา ถ้าได้ error ให้คืน `{ ok:false, ...err }`
  - เลิกใช้ check `bedding_unavailable` เดิมที่ `pricingServer.ts:83-85` (ตอนนี้กติกาข้างบนจัดการแล้ว)
  - ลบ `validateScheduledDate`
  - ถ้าเป็นออเดอร์ booking ที่ client ไม่ได้ส่งรูปมา ให้ตั้ง `addons.basket_photo_url = null`
  - คืนค่า `shop` กลับไปด้วย
- [ ] **Step 5: แก้ `api/orders/route.ts`**
  - ลบการเช็กเวลา (บรรทัด 38-46) และการเช็กวันจอง (บรรทัด 69-75)
  - เพิ่ม `shop_id: priced.shop.id` ใน payload
  - ลบ import ของ `shopHoursServer`
  - `page.tsx` ที่เรียก `closedMessage` ให้ส่ง `shop.name` เข้าไปด้วย
- [ ] **Step 6: รัน `npm test` และ `npm run build`** ต้องผ่านทั้งคู่
- [ ] **Step 7: Commit** `feat(api): enforce per-shop hours, round dates and offered services on order create`

---

### Task 6: หน้าสั่งซัก — จองรอบ และเวลาทำการ

**Files:**
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `bookableDates`, `photoWindow` (Task 1), `shop`, `shopStatus` (Task 4), `closedMessage(s, shopName)` (Task 5)

- [ ] **Step 1: ปุ่มรูปแบบการสั่ง** ข้อความเป็น `สั่งด่วน` / `จองรอบ`
  - `bookingDays` เปลี่ยนไปใช้ `bookableDates(bookingConfigs.map(c => c.day_of_week), membershipTier === "gold", new Date(clock))` แล้วต่อด้วย `dayName` / `dayNum` เหมือนเดิม
  - ชิปทุกตัวกดได้ และมีบรรทัดที่สาม `รับ {pickup_time.slice(0,5)}`
  - คำอธิบายเหนือชิป:
    - Gold: `✨ สิทธิ์ Gold: สั่งนอกรอบได้ เลือกวันไหนก็ได้`
    - คนทั่วไป: `เลือกรอบรับผ้า (ต้องจองก่อนวันรับ)`
  - คงบรรทัดสีม่วงเรื่องค่าส่งไว้
- [ ] **Step 2: เวลาทำการใช้กับทั้งสองแบบ**
  - `shopOpen = shopStatus?.isOpen ?? true` (ไม่สนใจ `orderType` แล้ว)
  - แบนเนอร์ปิดร้าน (`page.tsx:745-770`):
    - หัวข้อ `ขณะนี้ร้าน {shop.name} ปิดรับออเดอร์`
    - รายละเอียด `เปิดรับออเดอร์เวลา {openLabel} - {lastOrderLabel} น.`
    - ลบบรรทัด "ระบบจองล่วงหน้ายังจองได้ตามปกติ" และปุ่ม "เปลี่ยนเป็นจองล่วงหน้า"
  - ข้อความบนปุ่มตอนปิด:
    - ปุ่ม step 1: `ร้านปิดรับออเดอร์`
    - ปุ่ม step 2: `ร้านปิดรับออเดอร์`
  - เอาป้าย `(ปิดอยู่)` บนปุ่มสั่งด่วนออก
  - ใน `submit` ให้เช็กเวลากับทั้งสองแบบ
- [ ] **Step 3: Step 3 ของออเดอร์จองรอบ**
  - `canSubmit = itemCount > 0 && !!slip && (orderType === "booking" || !!basketPhoto) && shopOpen`
  - ถ้าเป็น booking: ไม่อัปโหลดรูปตะกร้า และส่ง `basket_photo_url: null` ใน addons
  - หัวข้อส่วนรูปเปลี่ยนเป็น `หลักฐานการชำระเงิน` แล้วแทนช่องรูปตะกร้าด้วยกล่องข้อความ:
    `ส่งรูปตะกร้าผ้าได้ที่หน้า "ประวัติออเดอร์" ตั้งแต่ 00:00 ของวัน{วันรับแบบยาว} ถึง {closesAt HH:MM} น.`
    (`closesAt` คำนวณด้วย `photoWindow(scheduledDate, shop)`)
- [ ] **Step 4: ใบสรุป**
  - ป้ายประเภท booking: `📅 จองรอบ`
  - บรรทัดวันรับ: `รอบรับผ้า: {วันแบบยาว} · {pickup} น.`
  - เพิ่มบรรทัด `ร้าน: {shop.name}` ในใบสรุปทั้งสองแบบ
  - ป้ายสั่งด่วนคงไว้ตามเดิม
- [ ] **Step 5: ตรวจ**
  - `npm run build` ต้องผ่าน
  - `grep -n "จองล่วงหน้า" src/app/page.tsx` ต้องไม่เจออะไร
- [ ] **Step 6: Commit** `feat(order): round booking with pickup time, shop hours for all orders, deferred basket photo`

---

### Task 7: ส่งรูปตะกร้าทีหลัง

**Files:**
- Modify: `src/app/lib/orderRules.ts`, `src/app/lib/orderRules.test.ts`, `src/app/lib/discord.ts`, `src/app/api/orders/history/route.ts`, `src/app/Users/HistoryOrders/page.tsx`
- Create: `src/app/api/orders/basket-photo/route.ts`

**Interfaces:**
- Consumes: `photoWindow` (Task 1), `loadShop` (Task 3), `RuleError` (Task 5)
- Produces:
  - `type PhotoUploadInput = { order: { customer_id: string; order_type: string; status: string; scheduled_date: string | null } | null; userId: string; shop: Pick<Shop, "pickup_time" | "photo_cutoff_minutes"> | null; photoUrl: string; allowedPrefix: string; now: Date }`
  - `checkBasketPhotoUpload(i: PhotoUploadInput): RuleError | null`
  - `POST /api/orders/basket-photo` body `{ order_id, user_id, photo_url }` → `{ success: true, basket_photo_url }`
  - history API: ออเดอร์แต่ละใบมี `order_type`, `scheduled_date`, `shop_id`, `shop: { name, pickup_time, photo_cutoff_minutes } | null`
  - Discord: `sendDiscordNotification("basket_photo", { order_number, id, shop_name, basket_photo_url })`

- [ ] **Step 1: เขียนเทสต์ที่ต้อง fail ก่อน**
  - fixture: ออเดอร์ `{ customer_id:"u1", order_type:"booking", status:"accepted", scheduled_date:"2026-12-07" }`, shop `{ pickup_time:"10:00", photo_cutoff_minutes:30 }`, prefix `"https://x.supabase.co/storage/v1/object/public/baskets/"`, เวลา `IN = 2026-12-07T01:00:00Z` (08:00 ไทย)

| เทสต์ | ผลที่ต้องได้ |
|---|---|
| `order:null` | `{ status:404, error:"not_found" }` |
| `userId:"u2"` | `{ status:403, error:"forbidden" }` |
| `order_type:"normal"` | `{ status:400, error:"not_round_order" }` |
| `status:"washing"` | `{ status:400, error:"invalid_status" }` |
| `photoUrl:"https://evil.com/a.jpg"` | `{ status:400, error:"invalid_photo_url" }` |
| เวลา `2026-12-06T16:00:00Z` | `{ status:400, error:"photo_window_closed" }` และ `message` มี `09:30` |
| เวลา `2026-12-07T02:30:00Z` | `photo_window_closed` |
| เวลา `IN` และ URL ถูกต้อง | `null` |

- [ ] **Step 2: รัน `npm test`** ต้อง FAIL

- [ ] **Step 3: เขียน `checkBasketPhotoUpload`**
  - ข้อความของ `photo_window_closed`: `ส่งรูปตะกร้าได้ตั้งแต่ 00:00 ถึง {HH:MM} น. ของวันรับผ้า`
  - ข้อความของ error อื่น เป็นภาษาไทยสั้น ๆ คนสร้างเลือกเองได้

- [ ] **Step 4: เขียน route `basket-photo`** ใช้ service role แบบเดียวกับ `api/orders/cancel/route.ts`
  - `allowedPrefix = ${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${NEXT_PUBLIC_BUCKET_BASKETS}/`
  - โหลดออเดอร์ (`id, customer_id, order_type, status, scheduled_date, shop_id, addons, order_number`) และโหลดร้าน แล้วเรียก check
  - update `addons` ด้วย `{ ...addons, basket_photo_url, basket_photo_uploaded_at: new Date().toISOString() }`
  - ส่ง Discord ถ้าส่งไม่สำเร็จ ห้ามทำให้ request fail
  - เพิ่ม `case "basket_photo"` ใน `discord.ts`:
    - title `📸 ลูกค้าส่งรูปตะกร้าแล้ว`
    - แสดงเลขออเดอร์และชื่อร้าน
    - ใส่รูปเป็น `image`
- [ ] **Step 5: history API** เพิ่มคอลัมน์ `order_type, scheduled_date, shop_id, shop:shops(name, pickup_time, photo_cutoff_minutes)` ใน select
- [ ] **Step 6: หน้าประวัติ**
  - type `OrderItem` เพิ่มฟิลด์จาก Step 5 และใน `addons` เพิ่ม `basket_photo_url`
  - query ราคาฐาน (`page.tsx:165-178`) เพิ่ม select `shop_id` และตอนคำนวณราคาแต่ละออเดอร์ (`:413`) ให้กรองแถวด้วย `o.shop_id ?? "sut"`
  - ออเดอร์ booking สถานะ `pending`/`accepted` มีกล่อง "รูปตะกร้า" ตาม spec ข้อ 6.5:
    - `before`: `ส่งรูปได้ตั้งแต่ 00:00 วัน{…}`
    - `open`: ปุ่ม `กล้อง` / `แกลเลอรี` และถ้ามีรูปแล้วให้แสดงรูปพร้อมปุ่ม `เปลี่ยนรูป`
    - `closed`: ถ้ายังไม่มีรูปแสดง `หมดเวลาส่งรูป กรุณาติดต่อร้าน` ถ้ามีแล้วแสดงรูป
  - อัปโหลดเข้า `BUCKET_BASKETS` ด้วย `supa.storage` (path แบบเดียวกับ `uploadToBucket` ใน `page.tsx:595-601`), จำกัดขนาด 5MB, แล้ว POST ไปที่ API
  - เมื่อสำเร็จให้แก้ state ของออเดอร์นั้น และแสดง Swal `ส่งรูปเรียบร้อย`
  - ถ้าได้ error ให้แสดง `message` จาก server
- [ ] **Step 7: รัน `npm test` และ `npm run build`** ต้องผ่านทั้งคู่
- [ ] **Step 8: Commit** `feat(order): customers upload round-order basket photo on pickup day`

---

### Task 8: แอดมิน — ตั้งค่าบริการแยกตามร้าน

**Files:**
- Modify: `src/app/lib/shops.ts`, `src/app/lib/shops.test.ts`, `src/app/api/admin/prices/route.ts`, `src/app/api/admin/delivery-fees/route.ts`, `src/app/Admins/Dispatch/page.tsx` (`loadServiceConfigs` `:178-200`, แท็บบริการ `:1916-`), `src/app/Admins/BookingConfig/page.tsx:8,120-122`
- Create: `src/app/api/admin/shops/route.ts`, `src/app/components/ShopSettingsEditor.tsx`
- Delete: `src/app/components/ShopHoursEditor.tsx`, `src/app/api/shop-hours/route.ts`, `src/app/api/admin/shop-hours/route.ts`, `src/app/lib/shopHoursServer.ts`

**Interfaces:**
- Consumes: `Shop`, `loadShops` (Tasks 1, 3)
- Produces:
  - `validateShopSettings(body: unknown): { ok: true; value: Omit<Shop, "sort_order"> } | { ok: false; error: string }` อยู่ใน `shops.ts`
  - `GET /api/admin/shops` → `{ shops: Shop[] }` (รวมร้านที่ปิด) และ `PUT /api/admin/shops` body `Omit<Shop,"sort_order">` → `{ shop: Shop }` ทั้งคู่ต้องมี header `x-admin-token`
  - `GET /api/admin/prices?shop_id=` และ `GET /api/admin/delivery-fees?shop_id=` (ถ้าไม่ส่งมาใช้ `"sut"`) และ `POST /api/admin/prices` body `{ type, shop_id, data }`
  - `<ShopSettingsEditor shop={Shop} onSaved={(s: Shop) => void} />`

- [ ] **Step 1: เขียนเทสต์ที่ต้อง fail ก่อน** ให้ `validateShopSettings` ใน `shops.test.ts`
  - input ที่ถูกต้อง → `ok: true`
  - `open_time:"25:00"` → `ok: false`
  - `open_time === close_time` → `ok: false`
  - `cutoff_minutes: 181` → `ok: false`
  - `photo_cutoff_minutes: 241` → `ok: false`
  - `name: ""` → `ok: false`
  - `name` ยาว 51 ตัวอักษร → `ok: false`
  - `pickup_time:"9:00"` → `ok: false` (ต้องเป็นรูปแบบ `HH:MM`)
- [ ] **Step 2: รัน `npm test`** ต้อง FAIL
- [ ] **Step 3: เขียน `validateShopSettings`** ใช้ regex เวลา `/^([01]\d|2[0-3]):[0-5]\d$/` (เหมือน route เดิม) และตัด `:SS` ออกก่อนตรวจ จากนั้นเขียน `api/admin/shops` (GET/PUT) และตั้ง `updated_at`
- [ ] **Step 4: API ราคาและค่าส่ง** กรองด้วย `shop_id` ตามที่กำหนดใน Interfaces (`platform_fees` ไม่ต้องกรอง)
  - POST ต้องเขียน `shop_id` ลงทุกแถว
  - PATCH ของ `basePrice` ให้แก้ `active` (boolean) ได้
- [ ] **Step 5: `ShopSettingsEditor`** แก้ได้ทุกช่องใน `Omit<Shop,"id"|"sort_order">`
  - ใช้ input แบบ time/number และสวิตช์ `เปิดร้าน`
  - แสดงตัวอย่าง `ลูกค้าสั่งได้ {open}–{lastOrder} น. · รอบรับ {pickup} น. · ส่งรูปได้ถึง {pickup − photo_cutoff} น.`
  - กด `บันทึก` แล้วเรียก PUT
- [ ] **Step 6: แท็บ Dispatch "บริการ"**
  - โหลดร้านจาก `/api/admin/shops` และมีปุ่มสลับร้าน (state `serviceShopId` เริ่มที่ `"sut"`)
  - `loadServiceConfigs` ส่ง `shop_id` ไปด้วย และโหลดใหม่ทุกครั้งที่สลับร้าน
  - แทน `<ShopHoursEditor />` ด้วย `<ShopSettingsEditor />`
  - การ์ดขนาด:
    - วน `S/M/L` เสมอ และแสดงแถวที่ inactive ด้วย (ใช้สีจางลง)
    - มีสวิตช์ `เปิดรับขนาดนี้` ที่ PATCH `active` ของทุกแถวในขนาดนั้น
    - ถ้าขนาดนั้นไม่มีแถวเลย ให้มีปุ่ม `เพิ่มขนาดนี้` ที่ POST สองแถว (`wash_only`, `dry_only`) ราคา 0 แบบ `active:false`
  - การ์ดค่าธรรมเนียมระบบติดป้าย `ใช้ทุกร้าน`
- [ ] **Step 7: ลบ `ShopHoursEditor`** ออกจาก `BookingConfig/page.tsx` แล้วลบไฟล์เก่า 4 ไฟล์ที่อยู่ในรายการ Delete
- [ ] **Step 8: ตรวจ**
  - `npm test` และ `npm run build` ต้องผ่าน
  - `grep -rn "shop-hours\|shopHoursServer\|ShopHoursEditor" src` ต้องไม่เจออะไร
- [ ] **Step 9: Commit** `feat(admin): per-shop service settings, prices, delivery fees and size toggles`

---

### Task 9: แอดมิน — วันรอบ, รายการออเดอร์, Discord และเปลี่ยนคำ

**Files:**
- Modify: `src/app/lib/shops.ts`, `src/app/lib/shops.test.ts`, `src/app/actions/booking.ts`, `src/app/Admins/BookingConfig/page.tsx`, `src/app/Admins/Dispatch/page.tsx` (type `:40-41`, ใบพิมพ์ `:661`, ตัวกรอง `:725-745`, ชิป `:1290-1300`, การ์ด `:1448-1470`), `src/app/lib/discord.ts:59-77`, `src/app/api/orders/route.ts` (select ตอนแจ้ง Discord)

**Interfaces:**
- Consumes: `bangkokToday` (Task 1), `GET /api/admin/shops` (Task 8)
- Produces:
  - `isMissingBasketPhoto(o: { order_type?: string | null; status?: string | null; scheduled_date?: string | null; addons?: any }, today: string): boolean` อยู่ใน `shops.ts`
  - `getBookingConfigs(shopId: string)`, `toggleBookingDay(shopId: string, dayOfWeek: number, isActive: boolean)` (upsert ด้วย `onConflict: "shop_id,day_of_week"`), `updateMaxOrders(shopId: string, dayOfWeek: number, maxOrders: number)`

- [ ] **Step 1: เขียนเทสต์ที่ต้อง fail ก่อน** ให้ `isMissingBasketPhoto(o, "2026-12-07")`

| ออเดอร์ | ผลที่ต้องได้ |
|---|---|
| booking `accepted` วันที่ `2026-12-07` ไม่มีรูป | `true` |
| วันที่ `2026-12-06` | `true` |
| วันที่ `2026-12-08` | `false` |
| มี `addons.basket_photo_url` | `false` |
| `status:"cancelled"` | `false` |
| `order_type:"normal"` | `false` |

- [ ] **Step 2: รัน `npm test`** ต้อง FAIL จากนั้นเขียน `isMissingBasketPhoto` แล้วรันใหม่ต้อง PASS
- [ ] **Step 3: หน้า BookingConfig**
  - มีปุ่มสลับร้าน (โหลดจาก `/api/admin/shops`) และเรียก action ด้วย `shopId`
  - หัวข้อเปลี่ยนเป็น `จัดการวันรอบ` (ทั้ง header และหน้าล็อกอิน `ตั้งค่าวันรอบ`)
  - ข้อความแนะนำพูดถึง "รอบรับผ้า" แทน "จองล่วงหน้า"
- [ ] **Step 4: รายการออเดอร์ใน Dispatch**
  - type `Order` เพิ่ม `shop_id?: string | null`
  - โหลดชื่อร้านจาก `/api/admin/shops` เก็บเป็น map
  - ชิปกรองร้าน `ทุกร้าน` / ชื่อแต่ละร้าน เป็นแถวที่สองต่อจากชิปสถานะ
  - ป้ายชื่อร้านบนการ์ดทุกใบ
  - ป้ายแดง `ยังไม่ส่งรูปตะกร้า` เมื่อ `isMissingBasketPhoto(o, bangkokToday())`
  - ชิป `งานจอง` เปลี่ยนเป็น `งานรอบ`
  - ใบพิมพ์ (`:661`) แสดง `ร้าน: {name}` และ `📅 จองรอบ ({วันที่})`
  - ป้ายนัดรับบนการ์ดเปลี่ยนเป็น `รอบรับ:`
- [ ] **Step 5: Discord `new_order`**
  - ใน `api/orders/route.ts` ให้ select เพิ่ม `shop:shops(name)` แล้วส่ง `shop_name` เข้าไปด้วย
  - description เพิ่ม `**ร้าน:** {shop_name}`
  - title ของ booking เปลี่ยนเป็น `📅 มีคิวจองรอบใหม่เข้ามา!`
  - บรรทัดวันที่เปลี่ยนเป็น `🗓️ **รอบรับผ้า:**`
- [ ] **Step 6: ตรวจคำที่เหลือ**
  - `grep -rn "จองล่วงหน้า" src` ต้องไม่เจออะไร ถ้าเจอให้เปลี่ยนเป็น "จองรอบ" หรือ "รอบรับผ้า" ตามบริบท
  - `npm test` และ `npm run build` ต้องผ่าน
- [ ] **Step 7: Commit** `feat(admin): per-shop round days, shop badges/filters, missing-photo flag, round-booking copy`

---

### Task 10: ตรวจรวมทั้ง branch + บันทึกส่งมอบ

**Files:**
- Modify: ไม่มี (ถ้าเจอปัญหาให้แก้ใน task ที่เป็นเจ้าของไฟล์นั้น)

- [ ] **Step 1: รัน `npm test`** ต้องผ่านทั้งหมด (4 ไฟล์เทสต์)
- [ ] **Step 2: รัน `npm run build`** ต้องผ่าน ไม่มี type error
- [ ] **Step 3: เทียบ spec** เทียบกับ spec ข้อ 6.1–6.7 ทีละข้อ และจดข้อที่ทำต่างจาก spec ไว้ใน PR description ข้อต่างที่รู้แล้ว: POST ที่ไม่มี `shop_id` ถือเป็น `'sut'` เพื่อให้หน้าเว็บที่เปิดค้างไว้ตั้งแต่ก่อน deploy ยังใช้ได้
- [ ] **Step 4: ขั้นตอนส่งมอบให้เจ้าของ** ใช้เป็นข้อความตอนส่งงาน:
  1. รัน `sql/migration_multi_shop.sql` บน Supabase v.1 แล้วรัน query ตรวจผลที่ท้ายไฟล์
  2. Deploy branch นี้
  3. Dispatch > บริการ > มทส.: ตั้ง "รอบรับผ้า" เป็นเวลาจริง
  4. สลับไปนากลาง: แก้ราคาซัก/อบ, ค่าส่ง และน้ำยา ปิดขนาดที่ไม่รับ ตั้งเวลา แล้วกด "เปิดร้าน"
  5. ลองสั่งจากมือถือผ่าน LINE ทั้งสองเขต ทั้งสั่งด่วนและจองรอบ แล้วลองส่งรูปตะกร้าในวันรับ
