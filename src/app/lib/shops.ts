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
  pickup_time: string; // เวลาไรเดอร์ไปรับผ้าในวันรอบ
  photo_cutoff_minutes: number; // ปิดรับรูปตะกร้าก่อนเวลารับกี่นาที
};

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

/* ส่งรูปตะกร้าได้ตั้งแต่ 00:00 ของวันรับ ถึงก่อนเวลารับ photo_cutoff_minutes นาที */
export function photoWindow(
  scheduledDate: string,
  shop: Pick<Shop, "pickup_time" | "photo_cutoff_minutes">,
  now: Date = new Date(),
): PhotoWindow {
  const opensAt = bangkokDateTime(scheduledDate, "00:00");
  const closesAt = new Date(
    bangkokDateTime(scheduledDate, shop.pickup_time).getTime() - Number(shop.photo_cutoff_minutes || 0) * 60_000,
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
