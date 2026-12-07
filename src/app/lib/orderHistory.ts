/* ===== แปลงข้อมูลออเดอร์สำหรับหน้าประวัติออเดอร์ (pure — เทสต์ได้) ===== */

export type HistoryBasket = {
  size?: string | null;
  service?: string | null;
  qty?: number | null;
  softener?: boolean | number | null; // ออเดอร์เก่าบางรายการเก็บเป็นราคา (ตัวเลข)
  detergent?: boolean | number | null;
};

/* คำเดียวกับหน้าสั่ง */
const SIZE_DESC: Record<string, string> = { S: "20–30 ชิ้น", M: "35–45 ชิ้น", L: "45 ชิ้นขึ้นไป" };
const SERVICE_LABEL: Record<string, string> = { wash_and_dry: "ซัก+อบ", wash_only: "ซัก", dry_only: "อบ" };
const SUPPLIES = [
  { key: "detergent", name: "ผงซักฟอก" },
  { key: "softener", name: "ปรับผ้านุ่ม" },
] as const;

const qtyOf = (b: HistoryBasket) => Math.max(1, Number(b.qty ?? 1) || 1);

export type BasketLine = { size: string; sizeDesc: string; service: string; qty: number; supplies: string[] };

export function basketLines(baskets: HistoryBasket[] | null | undefined): BasketLine[] {
  return (baskets ?? []).map((b) => ({
    size: b.size || "-",
    sizeDesc: SIZE_DESC[b.size || ""] ?? "",
    service: SERVICE_LABEL[b.service || ""] ?? (b.service || "-"),
    qty: qtyOf(b),
    supplies: SUPPLIES.filter((s) => !!b[s.key]).map((s) => s.name),
  }));
}

/* น้ำยาที่สั่งทั้งออเดอร์ นับตามจำนวนตะกร้า */
export function suppliesSummary(baskets: HistoryBasket[] | null | undefined): { name: string; qty: number }[] {
  return SUPPLIES.map((s) => ({
    name: s.name,
    qty: (baskets ?? []).reduce((n, b) => n + (b[s.key] ? qtyOf(b) : 0), 0),
  })).filter((s) => s.qty > 0);
}

type Money = number | string | null | undefined;
const num = (v: Money) => Number(v ?? 0) || 0;

/* ยอดชำระ: สูตรเดียวกับหน้าสั่งและ /api/orders (คอลัมน์ total_amount ไม่รวมค่าธรรมเนียม/ส่วนลด) */
export function orderTotal(o: {
  base_price?: Money;
  supplies_total?: Money;
  delivery_fee?: Money;
  platform_fee?: Money;
  discount_amount?: Money;
}): number {
  return Math.max(
    0,
    num(o.base_price) + num(o.supplies_total) + num(o.delivery_fee) + num(o.platform_fee) - num(o.discount_amount),
  );
}

/* discount_reason เช่น "ส่วนลดสมาชิก 15% + คูปอง NEW10" → "NEW10" */
export function couponFromReason(reason: string | null | undefined): string | null {
  return reason?.match(/คูปอง\s+(\S+)/)?.[1] ?? null;
}

export type StatusTone = "active" | "done" | "closed";
const STATUS: Record<string, { text: string; tone: StatusTone }> = {
  pending: { text: "รอรับงาน", tone: "active" },
  accepted: { text: "รับงานแล้ว", tone: "active" },
  confirmed: { text: "ยืนยันแล้ว", tone: "active" },
  washing: { text: "กำลังซัก", tone: "active" },
  in_progress: { text: "กำลังซัก", tone: "active" },
  ready: { text: "ซักเสร็จแล้ว", tone: "active" },
  delivering: { text: "กำลังนำส่ง", tone: "active" },
  completed: { text: "เสร็จสิ้น", tone: "done" },
  cancelled: { text: "ยกเลิกแล้ว", tone: "closed" },
};

export const statusInfo = (s: string | null | undefined) =>
  STATUS[(s || "").toLowerCase()] ?? { text: s || "ไม่ระบุ", tone: "active" as StatusTone };

export const deliveryModeLabel = (mode: string | null | undefined) =>
  mode === "pickup_only" ? "ไปรับอย่างเดียว" : "ไปรับ + ส่งคืน";

/* "0958847092" → "095-884-7092" */
export function formatPhone(phone: string | null | undefined): string {
  const d = (phone || "").replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : phone || "";
}
