import { test } from "node:test";
import assert from "node:assert/strict";
import { bangkokToday, bookableDates, photoWindow, pickRestorableShop } from "./shops";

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
