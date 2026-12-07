import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkBasketPhotoUpload,
  checkOrderRules,
  clientSubmitBlocker,
  type OrderRuleInput,
  type PhotoUploadInput,
} from "./orderRules";
import { publicBucketPrefix } from "./buckets";
import type { Shop } from "./shops";
import type { BasePriceRow, Basket } from "./pricing";

const sut: Shop = {
  id: "sut",
  name: "มทส.",
  active: true,
  open_time: "09:00",
  close_time: "20:00",
  cutoff_minutes: 0,
  pickup_time: "10:00",
  sort_order: 1,
  morning_enabled: true,
  morning_start: "09:00",
  morning_end: "12:00",
  afternoon_enabled: true,
  afternoon_start: "13:00:00",
  afternoon_end: "17:00",
};
const OPEN = new Date("2026-12-06T05:00:00Z"); // 12:00 อา. (ไทย)
const CLOSED = new Date("2026-12-06T14:00:00Z"); // 21:00 อา. (ไทย)

const basketS: Basket = { id: 1, size: "S", service: "wash_only", softener: false, detergent: false, qty: 1 };
const rows = [
  { size: "S", svc: "wash_only", price_ex_delivery: 50 },
  { size: "S", svc: "dry_only", price_ex_delivery: 50 },
] as BasePriceRow[];

const base: OrderRuleInput = {
  shop: sut,
  orderType: "normal",
  scheduledDate: null,
  activeDays: [1, 3],
  membershipTier: "verified_user",
  isBedding: false,
  hasBedding: true,
  baskets: [basketS],
  basePrices: rows,
  basketPhotoUrl: "x",
  pickupSlot: "morning",
  now: OPEN,
};
const run = (over: Partial<OrderRuleInput>) => checkOrderRules({ ...base, ...over });
const pick = (e: ReturnType<typeof checkOrderRules>) => e && { status: e.status, error: e.error };

test("ออเดอร์ปกติที่ถูกต้องผ่าน", () => {
  assert.equal(run({}), null);
});

test("ไม่มีร้าน หรือร้านปิดใช้งาน → invalid_shop", () => {
  assert.deepEqual(pick(run({ shop: null })), { status: 400, error: "invalid_shop" });
  assert.deepEqual(pick(run({ shop: { ...sut, active: false } })), { status: 400, error: "invalid_shop" });
});

test("นอกเวลาทำการ ปิดทั้งสั่งด่วนและจองรอบ", () => {
  const e = run({ now: CLOSED });
  assert.deepEqual(pick(e), { status: 403, error: "shop_closed" });
  assert.match(e!.message, /มทส\./);
  assert.deepEqual(pick(run({ now: CLOSED, orderType: "booking", scheduledDate: "2026-12-07" })), {
    status: 403,
    error: "shop_closed",
  });
});

test("จองรอบ: คนทั่วไปต้องเป็นวันรอบ, Gold เลือกได้ทุกวัน, วันนี้จองไม่ได้", () => {
  assert.deepEqual(pick(run({ orderType: "booking", scheduledDate: "2026-12-08" })), {
    status: 400,
    error: "invalid_scheduled_date",
  });
  assert.equal(run({ orderType: "booking", scheduledDate: "2026-12-08", membershipTier: "gold" }), null);
  assert.equal(run({ orderType: "booking", scheduledDate: "2026-12-07", basketPhotoUrl: null }), null);
  assert.deepEqual(pick(run({ orderType: "booking", scheduledDate: "2026-12-06", membershipTier: "gold" })), {
    status: 400,
    error: "invalid_scheduled_date",
  });
});

test("ร้านไม่มีบริการเครื่องนอน → bedding_unavailable", () => {
  assert.deepEqual(pick(run({ isBedding: true, hasBedding: false, baskets: [] })), {
    status: 400,
    error: "bedding_unavailable",
  });
});

test("ตะกร้าขนาดที่ร้านไม่รับ → service_not_offered", () => {
  assert.deepEqual(pick(run({ baskets: [{ ...basketS, size: "L" }] })), {
    status: 400,
    error: "service_not_offered",
  });
});

test("สั่งด่วนต้องมีรูปตะกร้า", () => {
  assert.deepEqual(pick(run({ basketPhotoUrl: null })), { status: 400, error: "missing_basket_photo" });
});

/* ===== ส่งรูปตะกร้าทีหลัง ===== */

const PREFIX = "https://x.supabase.co/storage/v1/object/public/baskets/";
const IN = new Date("2026-12-07T01:00:00Z"); // 08:00 จ. (ไทย)
const photoBase: PhotoUploadInput = {
  order: { customer_id: "u1", order_type: "booking", status: "accepted", scheduled_date: "2026-12-07" },
  userId: "u1",
  shop: { pickup_time: "10:00" },
  photoUrl: PREFIX + "a.jpg",
  allowedPrefix: PREFIX,
  now: IN,
};
const photo = (over: Partial<PhotoUploadInput>) => checkBasketPhotoUpload({ ...photoBase, ...over });

test("ส่งรูป: ในช่วงเวลาและเป็นเจ้าของออเดอร์ → ผ่าน", () => {
  assert.equal(photo({}), null);
});

test("ส่งรูป: ไม่พบออเดอร์ / ออเดอร์คนอื่น", () => {
  assert.deepEqual(pick(photo({ order: null })), { status: 404, error: "not_found" });
  assert.deepEqual(pick(photo({ userId: "u2" })), { status: 403, error: "forbidden" });
});

test("ส่งรูป: ต้องเป็นออเดอร์จองรอบที่ยังไม่เริ่มงาน", () => {
  assert.deepEqual(pick(photo({ order: { ...photoBase.order!, order_type: "normal" } })), {
    status: 400,
    error: "not_round_order",
  });
  assert.deepEqual(pick(photo({ order: { ...photoBase.order!, status: "washing" } })), {
    status: 400,
    error: "invalid_status",
  });
});

test("ส่งรูป: URL ต้องมาจาก bucket ตะกร้าของเรา", () => {
  assert.deepEqual(pick(photo({ photoUrl: "https://evil.com/a.jpg" })), { status: 400, error: "invalid_photo_url" });
});

test("ส่งรูป: ส่งได้ก่อนวันรับ (ไม่ต้องรอ 00:00)", () => {
  assert.equal(photo({ now: new Date("2026-12-06T16:00:00Z") }), null); // 23:00 คืนก่อนวันรับ
  assert.equal(photo({ now: new Date("2026-12-03T05:00:00Z") }), null); // ล่วงหน้าหลายวัน
});

test("ส่งรูป: ส่ง/เปลี่ยนได้ถึงก่อนรอบเริ่ม ตั้งแต่ 10:00 ของวันรับ → ปิดรับ", () => {
  assert.equal(photo({ now: new Date("2026-12-07T02:59:00Z") }), null); // 09:59
  const late = photo({ now: new Date("2026-12-07T03:00:00Z") }); // 10:00
  assert.deepEqual(pick(late), { status: 400, error: "photo_window_closed" });
  assert.match(late!.message, /10:00/);
  assert.doesNotMatch(late!.message, /00:00/);
});

test("ส่งรูป: URL ที่ใช้ .. ย้อนออกนอก bucket ตะกร้า → ปฏิเสธ", () => {
  assert.deepEqual(pick(photo({ photoUrl: PREFIX + "../uploads-slips/x.jpg" })), {
    status: 400,
    error: "invalid_photo_url",
  });
});

test("publicBucketPrefix: ใช้ได้ทั้ง URL ที่มีและไม่มี / ท้าย", () => {
  const want = "https://x.supabase.co/storage/v1/object/public/uploads-baskets/";
  assert.equal(publicBucketPrefix("https://x.supabase.co", "uploads-baskets"), want);
  assert.equal(publicBucketPrefix("https://x.supabase.co/", "uploads-baskets"), want);
});

/* ===== ปุ่ม "สั่งเลย" ใช้กติกาเดียวกับ server (กันโอนเงินแล้วโดนปฏิเสธ) ===== */
test("clientSubmitBlocker: draft ที่ restore มากับวันที่ไม่ใช่รอบ → กดสั่งไม่ได้", () => {
  const e = clientSubmitBlocker({ ...base, orderType: "booking", scheduledDate: "2026-12-08", hasSlip: true });
  assert.equal(e?.error, "invalid_scheduled_date");
});

test("clientSubmitBlocker: ยังไม่แนบสลิป → missing_slip, ครบแล้ว → null", () => {
  assert.equal(clientSubmitBlocker({ ...base, hasSlip: false })?.error, "missing_slip");
  assert.equal(clientSubmitBlocker({ ...base, hasSlip: true }), null);
});

/* ===== รอบเช้า / รอบบ่าย ===== */
test("จองรอบต้องเลือกรอบที่ร้านเปิด, สั่งด่วนไม่สนใจรอบ", () => {
  const booking = { orderType: "booking" as const, scheduledDate: "2026-12-07", basketPhotoUrl: null };
  assert.deepEqual(pick(run({ ...booking, pickupSlot: null })), { status: 400, error: "invalid_pickup_slot" });
  assert.deepEqual(pick(run({ ...booking, pickupSlot: "afternoon", shop: { ...sut, afternoon_enabled: false } })), {
    status: 400,
    error: "invalid_pickup_slot",
  });
  assert.equal(run({ ...booking, pickupSlot: "afternoon" }), null);
  assert.equal(run({ pickupSlot: null }), null);
});

test("ส่งรูป: ออเดอร์รอบบ่ายส่งได้ถึงก่อน 13:00", () => {
  const afternoon = { ...photoBase.order!, pickup_slot: "afternoon" };
  const shop = { ...photoBase.shop!, afternoon_start: "13:00", morning_start: "09:00" };
  assert.equal(photo({ order: afternoon, shop, now: new Date("2026-12-07T05:59:00Z") }), null); // 12:59 ไทย
  assert.equal(photo({ order: afternoon, shop, now: new Date("2026-12-07T06:00:00Z") })?.error, "photo_window_closed");
});
