/* ===== ร้านแยกตามเขต + กติกาจองรอบ/ส่งรูปตะกร้า (ใช้ได้ทั้ง client และ server) ===== */

import type { ShopStatus } from "./shopHours";

export type Shop = {
  id: string; // 'sut' | 'naklang'
  name: string;
  sort_order: number;
  active: boolean;
  open_time: string; // "HH:MM" หรือ "HH:MM:SS" จาก Postgres
  close_time: string;
  cutoff_minutes: number; // ปิดรับออเดอร์ก่อนเวลาปิดกี่นาที
  pickup_time: string; // (เดิม) เวลารับเดียว — ใช้กับออเดอร์จองเก่าที่ยังไม่มีรอบเท่านั้น
  photo_cutoff_minutes: number; // ปิดรับรูปตะกร้าก่อนรอบเริ่มกี่นาที
  // รอบเช้า / รอบบ่าย (ใช้กับทุกวันรอบของร้าน)
  morning_enabled: boolean;
  morning_start: string;
  morning_end: string;
  afternoon_enabled: boolean;
  afternoon_start: string;
  afternoon_end: string;
};

export type PickupSlot = "morning" | "afternoon";
export const SLOT_NAMES: Record<PickupSlot, string> = { morning: "รอบเช้า", afternoon: "รอบบ่าย" };

type SlotFields = Pick<
  Shop,
  "morning_enabled" | "morning_start" | "morning_end" | "afternoon_enabled" | "afternoon_start" | "afternoon_end"
>;

/* "รอบเช้า 09:00–12:00" */
export const slotLabel = (shop: Partial<SlotFields>, slot: PickupSlot) =>
  `${SLOT_NAMES[slot]} ${String(shop[`${slot}_start`] ?? "").slice(0, 5)}–${String(shop[`${slot}_end`] ?? "").slice(0, 5)}`;

/* รอบที่ร้านเปิดอยู่ (เรียงเช้า → บ่าย) */
export const shopSlots = (shop: SlotFields) =>
  (["morning", "afternoon"] as const)
    .filter((slot) => shop[`${slot}_enabled`])
    .map((slot) => ({
      slot,
      start: String(shop[`${slot}_start`]).slice(0, 5),
      end: String(shop[`${slot}_end`]).slice(0, 5),
      label: slotLabel(shop, slot),
    }));

export type ShopWithStatus = Shop & { status: ShopStatus };

const DAY_MS = 86_400_000;
const BANGKOK_OFFSET_H = 7; // ไทยไม่มี DST

/* "YYYY-MM-DD" ของวันนี้ตามเวลาไทย */
export const bangkokToday = (now: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);

const isoToUtcMidnight = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

export type BookableDate = { iso: string; dayOfWeek: number };

/* วันที่จองรอบได้: พรุ่งนี้ถึงอีก 14 วัน (เวลาไทย) — Gold เลือกได้ทุกวัน คนทั่วไปเฉพาะวันรอบที่เปิด */
export function bookableDates(activeDays: number[], isGold: boolean, now: Date = new Date()): BookableDate[] {
  const base = isoToUtcMidnight(bangkokToday(now));
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(base + (i + 1) * DAY_MS);
    return { iso: d.toISOString().slice(0, 10), dayOfWeek: d.getUTCDay() };
  }).filter((d) => isGold || activeDays.includes(d.dayOfWeek));
}

export type PhotoWindow = { opensAt: Date; closesAt: Date; state: "before" | "open" | "closed" };

/* วันที่ไทย + เวลา "HH:MM[:SS]" → Date (UTC) */
const bangkokDateTime = (iso: string, time: string) => {
  const [h, m] = time.split(":").map(Number);
  return new Date(isoToUtcMidnight(iso) + ((h || 0) - BANGKOK_OFFSET_H) * 3_600_000 + (m || 0) * 60_000);
};

export type PhotoWindowShop = Pick<Shop, "pickup_time" | "photo_cutoff_minutes"> &
  Partial<Pick<Shop, "morning_start" | "afternoon_start">>;

/* ส่งรูปตะกร้าได้ตั้งแต่ 00:00 ของวันรับ ถึงก่อนรอบที่เลือกเริ่ม photo_cutoff_minutes นาที
   ออเดอร์จองเก่าที่ยังไม่มีรอบ → ใช้ pickup_time เดิม */
export function photoWindow(
  scheduledDate: string,
  shop: PhotoWindowShop,
  now: Date = new Date(),
  slot: PickupSlot | null = null,
): PhotoWindow {
  const start = (slot && shop[`${slot}_start`]) || shop.pickup_time;
  const opensAt = bangkokDateTime(scheduledDate, "00:00");
  const closesAt = new Date(
    bangkokDateTime(scheduledDate, start).getTime() - Number(shop.photo_cutoff_minutes || 0) * 60_000,
  );
  const t = now.getTime();
  const state = t < opensAt.getTime() ? "before" : t < closesAt.getTime() ? "open" : "closed";
  return { opensAt, closesAt, state };
}

/* ร้านจาก draft ใช้ต่อได้เฉพาะเมื่อยังเปิดอยู่ ไม่งั้นให้ลูกค้าเลือกใหม่ */
export function pickRestorableShop(draftShopId: unknown, shops: Pick<Shop, "id" | "active">[]): string {
  if (typeof draftShopId !== "string") return "";
  return shops.some((s) => s.id === draftShopId && s.active) ? draftShopId : "";
}

/* Date → "HH:MM" เวลาไทย */
export const thaiTime = (d: Date) =>
  d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });

/* "YYYY-MM-DD" → "วันจันทร์ที่ 7 ธันวาคม 2569" (ไม่ขึ้นกับ timezone เครื่อง) */
export const thaiLongDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/* ===== ตรวจค่าตั้งร้านจากหน้าแอดมิน ===== */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = (v: unknown) => (typeof v === "string" ? v.slice(0, 5) : ""); // ตัด :SS ของ Postgres
const intIn = (v: unknown, min: number, max: number) => Number.isInteger(Number(v)) && +v! >= min && +v! <= max;

export type ShopSettings = Omit<Shop, "sort_order">;

export function validateShopSettings(body: unknown): { ok: true; value: ShopSettings } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const open_time = hhmm(b.open_time);
  const close_time = hhmm(b.close_time);
  const pickup_time = hhmm(b.pickup_time);

  if (typeof b.id !== "string" || !b.id) return { ok: false, error: "ไม่พบรหัสร้าน" };
  if (!name || name.length > 50) return { ok: false, error: "ชื่อร้านต้องมี 1-50 ตัวอักษร" };
  if (![open_time, close_time, pickup_time].every((t) => TIME_RE.test(t)))
    return { ok: false, error: "รูปแบบเวลาไม่ถูกต้อง (HH:MM)" };
  if (open_time === close_time) return { ok: false, error: "เวลาเปิดและปิดต้องไม่เท่ากัน" };
  if (!intIn(b.cutoff_minutes, 0, 180)) return { ok: false, error: "ปิดรับก่อนเวลาปิดได้ 0-180 นาที" };
  if (!intIn(b.photo_cutoff_minutes, 0, 240)) return { ok: false, error: "ปิดรับรูปก่อนเวลารับได้ 0-240 นาที" };

  // รอบเช้า / รอบบ่าย
  const slot = {
    morning_enabled: !!b.morning_enabled,
    morning_start: hhmm(b.morning_start),
    morning_end: hhmm(b.morning_end),
    afternoon_enabled: !!b.afternoon_enabled,
    afternoon_start: hhmm(b.afternoon_start),
    afternoon_end: hhmm(b.afternoon_end),
  };
  if (![slot.morning_start, slot.morning_end, slot.afternoon_start, slot.afternoon_end].every((t) => TIME_RE.test(t)))
    return { ok: false, error: "รูปแบบเวลารอบไม่ถูกต้อง (HH:MM)" };
  if (!slot.morning_enabled && !slot.afternoon_enabled) return { ok: false, error: "ต้องเปิดอย่างน้อย 1 รอบ" };
  if (slot.morning_enabled && slot.morning_start >= slot.morning_end)
    return { ok: false, error: "รอบเช้า: เวลาเริ่มต้องก่อนเวลาสิ้นสุด" };
  if (slot.afternoon_enabled && slot.afternoon_start >= slot.afternoon_end)
    return { ok: false, error: "รอบบ่าย: เวลาเริ่มต้องก่อนเวลาสิ้นสุด" };
  if (slot.morning_enabled && slot.afternoon_enabled && slot.morning_end > slot.afternoon_start)
    return { ok: false, error: "รอบเช้าต้องจบก่อนรอบบ่ายเริ่ม" };

  return {
    ok: true,
    value: {
      id: b.id,
      name,
      active: !!b.active,
      open_time,
      close_time,
      cutoff_minutes: Number(b.cutoff_minutes),
      pickup_time,
      photo_cutoff_minutes: Number(b.photo_cutoff_minutes),
      ...slot,
    },
  };
}

/* ป้ายแดงหน้าแอดมิน: ออเดอร์จองรอบที่ถึงวันรับ (หรือเลยมาแล้ว) แต่ลูกค้ายังไม่ส่งรูปตะกร้า */
export function isMissingBasketPhoto(
  o: { order_type?: string | null; status?: string | null; scheduled_date?: string | null; addons?: any },
  today: string,
): boolean {
  return (
    o.order_type === "booking" &&
    ["pending", "accepted"].includes(o.status || "") &&
    !!o.scheduled_date &&
    o.scheduled_date <= today &&
    !o.addons?.basket_photo_url
  );
}

/* ขั้นตอนที่จะกลับไปตอน restore draft: ไม่มีร้านที่ใช้ได้ → เริ่มขั้นที่ 1 เสมอ (ราคาโหลดตามร้าน ถ้าไม่มีร้านขั้น 2-3 จะว่างเปล่า) */
export const restoreStep = (draftStep: unknown, restoredShop: string, needsSlot = false): number =>
  restoredShop && !needsSlot && [1, 2, 3].includes(Number(draftStep)) ? Number(draftStep) : 1;

/* รอบที่ลูกค้าเลือกยังใช้ได้ไหม (ใช้ตอนรายการรอบของร้านเปลี่ยน)
   ใช้ได้ → คงไว้ · ยังไม่ได้เลือก + ร้านมีรอบเดียว → เลือกให้
   เลือกไว้แต่รอบถูกปิด → ล้าง + lost=true ให้หน้าเว็บแจ้งลูกค้า (ห้ามสลับไปอีกรอบเงียบ ๆ) */
export function reconcileSlot(
  current: PickupSlot | "",
  available: PickupSlot[],
): { slot: PickupSlot | ""; lost: boolean } {
  if (current && available.includes(current)) return { slot: current, lost: false };
  if (current) return { slot: "", lost: true };
  return { slot: available.length === 1 ? available[0] : "", lost: false };
}
