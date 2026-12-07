import { test } from "node:test";
import assert from "node:assert/strict";
import {
  basketLines,
  couponFromReason,
  deliveryModeLabel,
  formatPhone,
  orderTotal,
  statusInfo,
  suppliesSummary,
} from "./orderHistory";

test("orderTotal: ค่าซัก + น้ำยา + ค่าส่ง + ค่าธรรมเนียม − ส่วนลด (สูตรเดียวกับหน้าสั่ง)", () => {
  assert.equal(
    orderTotal({ base_price: 100, supplies_total: 30, delivery_fee: 20, platform_fee: 20, discount_amount: 25 }),
    145,
  );
  assert.equal(orderTotal({ base_price: 50 }), 50); // ออเดอร์เก่าที่ไม่มีบางช่อง
  assert.equal(orderTotal({ base_price: 10, discount_amount: 99 }), 0); // ไม่ติดลบ
});

test("basketLines: แปลงตะกร้าเป็นข้อความขนาด/บริการ/น้ำยา", () => {
  assert.deepEqual(
    basketLines([
      { size: "M", service: "wash_and_dry", qty: 2, detergent: true, softener: false },
      { size: "S", service: "dry_only" },
    ]),
    [
      { size: "M", sizeDesc: "35–45 ชิ้น", service: "ซัก+อบ", qty: 2, supplies: ["ผงซักฟอก"] },
      { size: "S", sizeDesc: "20–30 ชิ้น", service: "อบ", qty: 1, supplies: [] },
    ],
  );
  assert.deepEqual(basketLines(undefined), []);
  // ออเดอร์เก่าเก็บน้ำยาเป็นราคา (ตัวเลข) แทน true
  assert.deepEqual(basketLines([{ size: "L", service: "wash_only", softener: 15 }])[0].supplies, ["ปรับผ้านุ่ม"]);
});

test("suppliesSummary: นับน้ำยาตามจำนวนตะกร้า", () => {
  assert.deepEqual(
    suppliesSummary([
      { size: "M", service: "wash_and_dry", qty: 2, detergent: true, softener: true },
      { size: "S", service: "wash_only", qty: 1, detergent: true },
    ]),
    [
      { name: "ผงซักฟอก", qty: 3 },
      { name: "ปรับผ้านุ่ม", qty: 2 },
    ],
  );
  assert.deepEqual(suppliesSummary([{ size: "S", service: "wash_only" }]), []);
});

test("couponFromReason: ดึงรหัสคูปองจากเหตุผลส่วนลด", () => {
  assert.equal(couponFromReason("คูปอง WELCOME20"), "WELCOME20");
  assert.equal(couponFromReason("ส่วนลดสมาชิก 15% + ฟรีค่าส่ง + คูปอง NEW10"), "NEW10");
  assert.equal(couponFromReason("ส่วนลดสมาชิก 20%"), null);
  assert.equal(couponFromReason(null), null);
});

test("statusInfo: ข้อความไทย + โทนสี", () => {
  assert.deepEqual(statusInfo("accepted"), { text: "รับงานแล้ว", tone: "active" });
  assert.deepEqual(statusInfo("washing"), { text: "กำลังซัก", tone: "active" });
  assert.deepEqual(statusInfo("delivering"), { text: "กำลังนำส่ง", tone: "active" });
  assert.deepEqual(statusInfo("completed"), { text: "เสร็จสิ้น", tone: "done" });
  assert.deepEqual(statusInfo("cancelled"), { text: "ยกเลิกแล้ว", tone: "closed" });
  assert.deepEqual(statusInfo("weird"), { text: "weird", tone: "active" });
});

test("deliveryModeLabel / formatPhone", () => {
  assert.equal(deliveryModeLabel("pickup_only"), "ไปรับอย่างเดียว");
  assert.equal(deliveryModeLabel("pickup_and_return"), "ไปรับ + ส่งคืน");
  assert.equal(deliveryModeLabel(undefined), "ไปรับ + ส่งคืน");
  assert.equal(formatPhone("0958847092"), "095-884-7092");
  assert.equal(formatPhone("095-884-7092"), "095-884-7092");
  assert.equal(formatPhone("12345"), "12345");
});
