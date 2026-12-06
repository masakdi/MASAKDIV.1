import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOrderRules, type OrderRuleInput } from "./orderRules";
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
  photo_cutoff_minutes: 30,
  sort_order: 1,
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
