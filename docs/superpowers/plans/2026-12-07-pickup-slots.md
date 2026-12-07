# รอบเช้า / รอบบ่าย — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ลูกค้าเลือกรอบเช้าหรือรอบบ่ายตอนจอง แต่ละร้านตั้งช่วงเวลาของสองรอบเองได้ และระบบปิดรับรูปตะกร้าก่อนรอบที่เลือกเริ่ม

**Architecture:** เพิ่มคอลัมน์ของสองรอบในตาราง `shops` และเพิ่ม `orders.pickup_slot` กติกาทั้งหมดเป็น pure function ใน `lib/shops.ts` / `lib/orderRules.ts` ใช้ร่วมกันทั้ง client และ server

**Tech Stack:** Next.js 16, TypeScript, Supabase, `node:test` + `tsx`

**Spec:** `docs/superpowers/specs/2026-12-07-pickup-slots-design.md`

## Global Constraints
- รอบมีแค่ `"morning"` / `"รอบเช้า"` และ `"afternoon"` / `"รอบบ่าย"` ข้อความแสดงผลใช้รูปแบบ `"รอบเช้า 09:00–12:00"` (en dash)
- เวลาทุกจุดคิดเป็นเวลาไทย และรองรับทั้งรูปแบบ `"HH:MM"` และ `"HH:MM:SS"`
- ออเดอร์ที่ไม่มี `pickup_slot` (ออเดอร์จองเก่า) ใช้ `pickup_time` เดิมในการคิดช่วงส่งรูป
- ห้าม merge ก่อนเจ้าของรัน SQL เพราะโค้ดใหม่ต้องอ่านคอลัมน์ใหม่

## Review Focus
1. **Draft เก่าที่ไม่มี `pickupSlot`:** ต้องให้เลือกรอบก่อนไปต่อ ห้ามส่งไปถึง server แล้วค่อยโดนปฏิเสธ → `clientSubmitBlocker` ใช้ `checkOrderRules` ร่วมกับ server อยู่แล้ว (Task 1 test)
2. **แอดมินปิดรอบที่ลูกค้าเลือกไว้ระหว่างกรอก:** server ต้องปฏิเสธด้วย `invalid_pickup_slot` → Task 1 test
3. **ออเดอร์จองเก่าที่ไม่มีรอบ:** ช่วงส่งรูปต้องยังคิดจาก `pickup_time` → Task 1 test

---

### Task 1: กติกา + เทสต์
**Files:** `src/app/lib/shops.ts`, `shops.test.ts`, `orderRules.ts`, `orderRules.test.ts`

**Produces:**
- เพิ่มฟิลด์ใน `Shop`: `morning_enabled: boolean; morning_start: string; morning_end: string; afternoon_enabled: boolean; afternoon_start: string; afternoon_end: string`
- `type PickupSlot = "morning" | "afternoon"`
- `shopSlots(shop): { slot: PickupSlot; start: string; end: string; label: string }[]` คืนเฉพาะรอบที่เปิด เวลาเป็น `HH:MM`
- `slotLabel(shop, slot): string`
- `photoWindow(date, shop, now?, slot?: PickupSlot | null)` ใช้เวลาเริ่มของรอบ ถ้าไม่มีรอบใช้ `pickup_time`
- `validateShopSettings` ตรวจเพิ่ม:
  - start < end
  - ถ้าเปิดทั้งสองรอบ เช้าต้องจบ ≤ บ่ายเริ่ม
  - ต้องเปิดอย่างน้อย 1 รอบ
- `OrderRuleInput.pickupSlot: PickupSlot | null` ถ้าเป็นออเดอร์จองแล้วรอบไม่อยู่ใน `shopSlots` → `invalid_pickup_slot` ข้อความ `"กรุณาเลือกรอบเช้าหรือรอบบ่าย"` (ตรวจหลังวันรอบ)
- `PhotoUploadInput.order.pickup_slot?: string | null` และ shop รับฟิลด์ `morning_start` / `afternoon_start`

- [ ] **RED:** เขียนเทสต์ให้ครบทุกข้อในตาราง

| เทสต์ | ผลที่ต้องได้ |
|---|---|
| `shopSlots` | คืนเฉพาะรอบที่เปิด และตัด `:SS` ออก |
| `slotLabel` | `"รอบเช้า 09:00–12:00"` |
| `photoWindow` รอบเช้า (เริ่ม 09:00, ตัด 30 นาที) | ปิด `2026-12-07T01:30:00Z` |
| `photoWindow` รอบบ่าย (เริ่ม 13:00) | ปิด `05:30Z` |
| `photoWindow` ไม่มีรอบ | ใช้ `pickup_time` |
| `validateShopSettings` | ไม่ผ่านเมื่อ start ≥ end, เมื่อรอบซ้อนกัน, และเมื่อปิดทั้งสองรอบ |
| `checkOrderRules` จองแต่ไม่ระบุรอบ | `invalid_pickup_slot` |
| `checkOrderRules` จองรอบที่ร้านปิดอยู่ | `invalid_pickup_slot` |
| `checkOrderRules` สั่งด่วน | ไม่สนใจรอบ |
| `checkBasketPhotoUpload` รอบบ่าย | เปิดตอน 12:00 ไทย, ปิดตอน 12:30 ไทย |

- [ ] **GREEN:** เขียนโค้ดให้เทสต์ผ่าน แล้วรัน `npm test` ต้องผ่านทั้งหมด
- [ ] **Commit**

### Task 2: SQL
**Files:** `sql/migration_pickup_slots.sql`
- [ ] เขียน SQL
  - ใช้ `ADD COLUMN IF NOT EXISTS`
  - ตั้งค่าเริ่มต้นของนากลางเป็น 10–12 / 13–15 เฉพาะเมื่อยังเป็นค่า default อยู่
  - เพิ่ม `orders.pickup_slot` พร้อม CHECK
- [ ] ทดสอบบน PGlite: รันต่อจาก `migration_multi_shop.sql` สองรอบ ต้องผ่านทั้งสองรอบ
- [ ] **Commit**

### Task 3: Server
**Files:** `lib/shopsServer.ts`, `api/admin/shops/route.ts`, `lib/pricingServer.ts`, `api/orders/route.ts`, `api/orders/history/route.ts`, `api/orders/basket-photo/route.ts`, `lib/discord.ts`
- [ ] **โหลดร้าน:** select คอลัมน์ของรอบเพิ่ม
- [ ] **สร้างออเดอร์:** ส่ง `pickupSlot` จาก `body.pickup_slot` เข้า `checkOrderRules` และบันทึก `pickup_slot` เฉพาะออเดอร์จอง
- [ ] **ประวัติออเดอร์:** select `pickup_slot` และเวลาของรอบ
- [ ] **ส่งรูปตะกร้า:** ส่ง `order.pickup_slot` เข้าไปคิดช่วงเวลา
- [ ] **Discord:** แสดง `pickup_slot_label` ใน new_order
- [ ] รัน `npm test` และ build ต้องผ่านทั้งคู่ แล้ว **commit**

### Task 4: หน้าลูกค้า
**Files:** `src/app/page.tsx`, `src/app/Users/HistoryOrders/page.tsx`
- [ ] **หน้าสั่งซัก:**
  - state `pickupSlot` ล้างค่าเมื่อเปลี่ยนร้าน และบันทึกลง draft
  - ปุ่มเลือกรอบอยู่ใต้ชิปวัน
  - `canGoToStep2` ต้องมีรอบที่ใช้ได้
  - ส่ง `pickup_slot` ไปกับออเดอร์ และส่ง `pickupSlot` เข้า `submitBlocker`
  - ใบสรุปและกล่องรูปตะกร้าใช้รอบที่เลือก
  - บรรทัดใต้ dropdown แสดงทั้งสองรอบ
- [ ] **หน้าประวัติ:** แสดงรอบ และคิดช่วงส่งรูปตามรอบ
- [ ] build ต้องผ่าน แล้ว **commit**

### Task 5: แอดมิน
**Files:** `src/app/components/ShopSettingsEditor.tsx`, `src/app/Admins/Dispatch/page.tsx`
- [ ] **ตั้งค่าร้าน:** 2 แถว (เช้า/บ่าย) แต่ละแถวมีปุ่มเปิด/ปิดกับเวลาเริ่ม–สิ้นสุด ตัวอย่างใต้ฟอร์มบอกเวลาปิดรับรูปของแต่ละรอบ
- [ ] **การ์ดออเดอร์และใบพิมพ์:** แสดงรอบ
- [ ] build ต้องผ่าน แล้ว **commit**

### Task 6: ตรวจรวม + PR
- [ ] `npm test` และ build ต้องผ่าน
- [ ] push แล้วเปิด PR
- [ ] **รอเจ้าของรัน SQL ก่อน** แล้วค่อย merge
