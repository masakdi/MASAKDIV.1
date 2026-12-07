import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bangkokToday,
  bookableDates,
  isMissingBasketPhoto,
  photoWindow,
  pickRestorableShop,
  reconcileSlot,
  shopSlots,
  slotLabel,
  restoreStep,
  validateShopSettings,
} from "./shops";

// 2026-12-06 เป็นวันอาทิตย์
const NOON_SUN = new Date("2026-12-06T05:00:00Z"); // 12:00 อา. 6 ธ.ค. (ไทย)
const AFTER_MIDNIGHT_MON = new Date("2026-12-06T18:30:00Z"); // 01:30 จ. 7 ธ.ค. (ไทย)
const shop = { pickup_time: "10:00", photo_cutoff_minutes: 30 };

test("bangkokToday ใช้วันที่ไทย", () => {
  assert.equal(bangkokToday(AFTER_MIDNIGHT_MON), "2026-12-07");
});

test("bookableDates: ลูกค้าทั่วไปเห็นเฉพาะวันรอบใน 14 วัน ไม่รวมวันนี้", () => {
  assert.deepEqual(
    bookableDates([1, 3], false, NOON_SUN).map((d) => d.iso),
    ["2026-12-07", "2026-12-09", "2026-12-14", "2026-12-16"],
  );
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
  const shops = [
    { id: "sut", active: true },
    { id: "naklang", active: false },
  ];
  assert.equal(pickRestorableShop("sut", shops), "sut");
  assert.equal(pickRestorableShop("naklang", shops), "");
  assert.equal(pickRestorableShop(undefined, shops), "");
});

test("validateShopSettings", () => {
  const ok = {
    id: "naklang",
    name: "ต.นากลาง อ.สูงเนิน",
    active: true,
    open_time: "10:00",
    close_time: "15:00:00", // รูปแบบจาก Postgres ก็รับได้
    cutoff_minutes: 0,
    pickup_time: "10:00",
    photo_cutoff_minutes: 30,
    morning_enabled: true,
    morning_start: "09:00",
    morning_end: "12:00",
    afternoon_enabled: true,
    afternoon_start: "13:00:00",
    afternoon_end: "17:00",
  };
  const v = validateShopSettings(ok);
  assert.equal(v.ok, true);
  if (v.ok) assert.equal(v.value.close_time, "15:00");
  assert.equal(validateShopSettings({ ...ok, open_time: "25:00" }).ok, false);
  assert.equal(validateShopSettings({ ...ok, close_time: "10:00" }).ok, false); // เปิด = ปิด
  assert.equal(validateShopSettings({ ...ok, cutoff_minutes: 181 }).ok, false);
  assert.equal(validateShopSettings({ ...ok, photo_cutoff_minutes: 241 }).ok, false);
  assert.equal(validateShopSettings({ ...ok, name: "" }).ok, false);
  assert.equal(validateShopSettings({ ...ok, name: "ก".repeat(51) }).ok, false);
  assert.equal(validateShopSettings({ ...ok, pickup_time: "9:00" }).ok, false);
  assert.equal(validateShopSettings(null).ok, false);
});

test("isMissingBasketPhoto: ป้ายเตือนออเดอร์รอบที่ถึงวันรับแล้วแต่ยังไม่มีรูป", () => {
  const today = "2026-12-07";
  const o = { order_type: "booking", status: "accepted", scheduled_date: "2026-12-07", addons: {} };
  assert.equal(isMissingBasketPhoto(o, today), true);
  assert.equal(isMissingBasketPhoto({ ...o, scheduled_date: "2026-12-06" }, today), true);
  assert.equal(isMissingBasketPhoto({ ...o, scheduled_date: "2026-12-08" }, today), false);
  assert.equal(isMissingBasketPhoto({ ...o, addons: { basket_photo_url: "https://x/a.jpg" } }, today), false);
  assert.equal(isMissingBasketPhoto({ ...o, status: "cancelled" }, today), false);
  assert.equal(isMissingBasketPhoto({ ...o, order_type: "normal" }, today), false);
});

test("restoreStep: draft ที่ไม่มีร้านใช้ได้ ต้องกลับไปขั้นที่ 1 (กันหน้าว่าง)", () => {
  assert.equal(restoreStep(3, ""), 1);
  assert.equal(restoreStep(2, ""), 1);
  assert.equal(restoreStep(3, "sut"), 3);
  assert.equal(restoreStep(undefined, "sut"), 1);
  assert.equal(restoreStep(9, "sut"), 1);
});

/* ===== รอบเช้า / รอบบ่าย ===== */
const slotShop = {
  pickup_time: "10:00",
  photo_cutoff_minutes: 30,
  morning_enabled: true,
  morning_start: "09:00:00",
  morning_end: "12:00:00",
  afternoon_enabled: true,
  afternoon_start: "13:00",
  afternoon_end: "17:00",
};

test("shopSlots: คืนเฉพาะรอบที่เปิด เวลาเป็น HH:MM", () => {
  assert.deepEqual(shopSlots(slotShop), [
    { slot: "morning", start: "09:00", end: "12:00", label: "รอบเช้า 09:00–12:00" },
    { slot: "afternoon", start: "13:00", end: "17:00", label: "รอบบ่าย 13:00–17:00" },
  ]);
  assert.deepEqual(shopSlots({ ...slotShop, morning_enabled: false }).map((s) => s.slot), ["afternoon"]);
  assert.equal(slotLabel(slotShop, "afternoon"), "รอบบ่าย 13:00–17:00");
});

test("photoWindow: ปิดรับรูปก่อนรอบที่เลือกเริ่ม, ออเดอร์เก่าไม่มีรอบใช้ pickup_time", () => {
  assert.equal(photoWindow("2026-12-07", slotShop, undefined, "morning").closesAt.toISOString(), "2026-12-07T01:30:00.000Z");
  assert.equal(photoWindow("2026-12-07", slotShop, undefined, "afternoon").closesAt.toISOString(), "2026-12-07T05:30:00.000Z");
  assert.equal(photoWindow("2026-12-07", slotShop, undefined, null).closesAt.toISOString(), "2026-12-07T02:30:00.000Z");
});

test("validateShopSettings: ตรวจเวลารอบเช้า/บ่าย", () => {
  const ok = {
    id: "sut", name: "มทส.", active: true, open_time: "09:00", close_time: "20:00", cutoff_minutes: 0,
    pickup_time: "10:00", photo_cutoff_minutes: 30,
    morning_enabled: true, morning_start: "09:00", morning_end: "12:00",
    afternoon_enabled: true, afternoon_start: "13:00", afternoon_end: "17:00",
  };
  const v = validateShopSettings(ok);
  assert.equal(v.ok, true);
  if (v.ok) assert.equal(v.value.afternoon_end, "17:00");
  assert.equal(validateShopSettings({ ...ok, morning_end: "09:00" }).ok, false); // เริ่ม = จบ
  assert.equal(validateShopSettings({ ...ok, afternoon_start: "11:00" }).ok, false); // ซ้อนรอบเช้า
  assert.equal(validateShopSettings({ ...ok, morning_enabled: false, afternoon_enabled: false }).ok, false);
  assert.equal(validateShopSettings({ ...ok, morning_enabled: false, morning_start: "14:00", morning_end: "15:00" }).ok, true); // รอบที่ปิดไม่ต้องเรียงเวลา
});

test("reconcileSlot: รอบที่เลือกถูกปิด → ล้างค่าและแจ้งลูกค้า (ห้ามเปลี่ยนรอบให้เงียบ ๆ)", () => {
  assert.deepEqual(reconcileSlot("morning", ["morning", "afternoon"]), { slot: "morning", lost: false });
  assert.deepEqual(reconcileSlot("", ["afternoon"]), { slot: "afternoon", lost: false }); // ร้านมีรอบเดียว → เลือกให้
  assert.deepEqual(reconcileSlot("", ["morning", "afternoon"]), { slot: "", lost: false });
  assert.deepEqual(reconcileSlot("afternoon", ["morning"]), { slot: "", lost: true });
});

test("restoreStep: draft จองรอบที่ยังไม่มีรอบใช้ได้ → กลับขั้นที่ 1 ให้เลือกรอบ", () => {
  assert.equal(restoreStep(3, "sut", true), 1);
  assert.equal(restoreStep(3, "sut", false), 3);
});
