import { test } from "node:test";
import assert from "node:assert/strict";

/* ไม่ได้ตั้ง LIFF ID ในเทสต์ → ไม่มีช่อง LINE ที่ยอมรับ → token ไหนก็ไม่ผ่าน (ไม่ยิงเน็ตจริง) */
delete process.env.NEXT_PUBLIC_LIFF_ID_HOME;
delete process.env.NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS;
delete process.env.NEXT_PUBLIC_LIFF_ID_REPORT;
delete process.env.LINE_LOGIN_CHANNEL_ID;

test("คูปองฝั่งลูกค้า: ต้องมี LINE token ที่ผ่าน ไม่รับ user_id ตรง ๆ", async () => {
  const coupon = await import("./coupon");
  assert.deepEqual(await coupon.collectCoupon("fake-token", "WELCOME20"), { error: "unauthorized" });
  await assert.rejects(coupon.getUserCoupons("fake-token"), /unauthorized/);
  assert.equal(await coupon.getUserTier("fake-token"), "verified_user");
  // ตัดคูปองย้ายไปทำใน /api/orders แล้ว ห้ามเป็น server action ที่ใครก็เรียกได้
  assert.equal("markCouponUsed" in coupon, false);
});
