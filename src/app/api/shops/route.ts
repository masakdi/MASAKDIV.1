import { NextResponse } from "next/server";
import { getShopStatus } from "@/app/lib/shopHours";
import { loadShops } from "@/app/lib/shopsServer";

export const dynamic = "force-dynamic";

/* ===== API: ร้านที่เปิดให้เลือก + สถานะเปิด-ปิด (ใช้เวลาเซิร์ฟเวอร์ ไม่เชื่อนาฬิกาเครื่องลูกค้า) ===== */
export async function GET() {
  try {
    const shops = await loadShops();
    return NextResponse.json(
      { shops: shops.map((s) => ({ ...s, status: getShopStatus(s) })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: any) {
    console.error("shops list failed:", error);
    return NextResponse.json({ error: error?.message || "load shops failed" }, { status: 500 });
  }
}
