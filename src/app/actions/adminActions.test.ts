import { test } from "node:test";
import assert from "node:assert/strict";
import { createCoupon, deleteCoupon, getCoupons, updateCoupon } from "./coupon";
import { toggleBookingDay, updateMaxOrders } from "./bookingAdmin";

/* server action เรียกได้จากใครก็ได้ทางเน็ต → ต้องเช็กรหัสแอดมินก่อนแตะฐานข้อมูล
   (เทสต์นี้ไม่มีรหัสที่ถูก จึงต้องถูกปฏิเสธก่อนสร้าง client ของ Supabase) */
process.env.ADMIN_API_TOKEN = "s3cret";

test("คูปอง: ไม่มี/ผิดรหัสแอดมิน → ปฏิเสธ", async () => {
  await assert.rejects(getCoupons("wrong"), /unauthorized/);
  assert.deepEqual(await createCoupon("", { code: "FREE100" } as any), { error: "unauthorized" });
  assert.deepEqual(await updateCoupon("wrong", "id1", { discount_value: 100 }), { error: "unauthorized" });
  assert.deepEqual(await deleteCoupon("wrong", "id1"), { error: "unauthorized" });
});

test("รอบจอง: ไม่มี/ผิดรหัสแอดมิน → ปฏิเสธ", async () => {
  await assert.rejects(toggleBookingDay("wrong", "sut", 1, true), /unauthorized/);
  await assert.rejects(updateMaxOrders("", "sut", 1, 10), /unauthorized/);
});
