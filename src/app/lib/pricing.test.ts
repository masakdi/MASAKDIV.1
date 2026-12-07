import { test } from "node:test";
import assert from "node:assert/strict";
import { isBasketOffered, offeredServices, pruneBaskets, sizeOpenBlocker, type BasePriceRow, type Basket } from "./pricing";

const rows = [
  { size: "S", svc: "wash_only", price_ex_delivery: 60 },
  { size: "S", svc: "dry_only", price_ex_delivery: 60 },
  { size: "S", svc: "wash_and_dry", price_ex_delivery: 120 }, // แถวแบบนี้มีจริงใน DB ต้องไม่นับ
  { size: "M", svc: "wash_only", price_ex_delivery: 70 },
] as BasePriceRow[];

const b = (size: any, service: any): Basket => ({ id: 1, size, service, softener: true, detergent: false, qty: 1 });

test("offeredServices: ซัก+อบ มีได้เมื่อมีทั้งซักและอบ", () => {
  assert.deepEqual(offeredServices(rows), { S: ["wash_and_dry", "wash_only", "dry_only"], M: ["wash_only"] });
});

test("pruneBaskets: ล้างขนาด/บริการที่ร้านไม่รับ", () => {
  const off = offeredServices(rows);
  assert.deepEqual(pruneBaskets([b("L", "wash_only")], off)[0], { ...b("", ""), softener: true });
  assert.deepEqual(pruneBaskets([b("M", "dry_only")], off)[0], b("M", ""));
  assert.deepEqual(pruneBaskets([b("S", "wash_and_dry")], off)[0], b("S", "wash_and_dry"));
});

test("isBasketOffered", () => {
  const off = offeredServices(rows);
  assert.equal(isBasketOffered(b("M", "dry_only"), off), false);
  assert.equal(isBasketOffered(b("S", "dry_only"), off), true);
  assert.equal(isBasketOffered(b("", ""), off), false);
});

test("sizeOpenBlocker: เปิดขนาดที่ยังมีราคา 0 ไม่ได้ (กันลูกค้าสั่งฟรี)", () => {
  assert.match(sizeOpenBlocker([{ price_ex_delivery: 0 }, { price_ex_delivery: 60 }]) ?? "", /ราคา/);
  assert.equal(sizeOpenBlocker([{ price_ex_delivery: 50 }, { price_ex_delivery: 60 }]), null);
});
