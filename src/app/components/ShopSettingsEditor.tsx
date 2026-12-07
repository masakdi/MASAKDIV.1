"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import Swal from "sweetalert2";
import { getShopStatus } from "@/app/lib/shopHours";
import { SLOT_NAMES, shopSlots, type Shop } from "@/app/lib/shops";

/* ===== ตั้งค่าร้าน (ใช้ในหน้า Dispatch > บริการ) =====
   ชื่อร้าน, เปิด/ปิดร้าน, เวลาทำการ, ช่วงเวลารอบเช้า/บ่าย, เวลาปิดรับรูปตะกร้า */

const hhmm = (t: string) => String(t).slice(0, 5);
const minus = (t: string, min: number) => {
  const [h, m] = hhmm(t).split(":").map(Number);
  const x = (((h * 60 + m - min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};

type Props = { shop: Shop; onSaved: (s: Shop) => void };

export default function ShopSettingsEditor({ shop, onSaved }: Props) {
  const [form, setForm] = useState<Shop>(shop);
  const [saving, setSaving] = useState(false);

  // สลับร้าน → โหลดค่าของร้านใหม่
  useEffect(() => {
    setForm({
      ...shop,
      open_time: hhmm(shop.open_time),
      close_time: hhmm(shop.close_time),
      pickup_time: hhmm(shop.pickup_time),
      morning_start: hhmm(shop.morning_start),
      morning_end: hhmm(shop.morning_end),
      afternoon_start: hhmm(shop.afternoon_start),
      afternoon_end: hhmm(shop.afternoon_end),
    });
  }, [shop]);

  const set = <K extends keyof Shop>(k: K, v: Shop[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": sessionStorage.getItem("admin_token") || "",
        },
        body: JSON.stringify(form),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      onSaved(d.shop);
      Swal.fire({ title: "สำเร็จ", text: `บันทึกร้าน ${d.shop.name} เรียบร้อย`, icon: "success", timer: 1500, showConfirmButton: false });
    } catch (error: any) {
      Swal.fire("Error", error.message, "error");
    } finally {
      setSaving(false);
    }
  };

  // ตัวอย่างตามค่าที่กรอก (ยังไม่บันทึกก็เห็นผล)
  const preview = getShopStatus(form);
  const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900";

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-700">
            <Clock className="w-4 h-4" /> ตั้งค่าร้าน {shop.name}
          </h2>
          <p className="text-xs text-slate-500 mt-1">นอกเวลาทำการ ลูกค้าสั่งไม่ได้ทั้งสั่งด่วนและจองรอบ · เวลาไทย</p>
        </div>
        <span
          className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${
            !form.active ? "bg-rose-100 text-rose-700" : preview.isOpen ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
          }`}
        >
          {!form.active ? "ร้านปิดใช้งาน" : preview.isOpen ? "ตอนนี้เปิดรับ" : "ตอนนี้ปิดรับ"}
        </span>
      </div>
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <label className="text-xs text-slate-500 space-y-1">
            <span>ชื่อร้าน (ลูกค้าเห็นใน dropdown)</span>
            <input value={form.name} maxLength={50} onChange={(e) => set("name", e.target.value)} className={input} />
          </label>
          <button
            type="button"
            onClick={() => set("active", !form.active)}
            className={`h-[38px] px-4 rounded-xl text-xs font-bold ${
              form.active ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
            }`}
          >
            {form.active ? "เปิดร้าน" : "ปิดร้าน"}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <label className="text-xs text-slate-500 space-y-1">
            <span>เปิด</span>
            <input type="time" value={form.open_time} onChange={(e) => set("open_time", e.target.value)} className={input} />
          </label>
          <label className="text-xs text-slate-500 space-y-1">
            <span>ปิด</span>
            <input type="time" value={form.close_time} onChange={(e) => set("close_time", e.target.value)} className={input} />
          </label>
          <label className="text-xs text-slate-500 space-y-1">
            <span>ปิดรับก่อน (นาที)</span>
            <input
              type="number"
              min={0}
              max={180}
              value={form.cutoff_minutes}
              onChange={(e) => set("cutoff_minutes", Number(e.target.value))}
              className={input}
            />
          </label>
        </div>
        {/* รอบเช้า / รอบบ่าย — ไรเดอร์เข้ารับภายในช่วงนี้ ใช้กับทุกวันรอบ */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-600">ช่วงเวลาเข้ารับ (จองรอบ)</p>
          {(["morning", "afternoon"] as const).map((slot) => {
            const on = form[`${slot}_enabled`];
            return (
              <div key={slot} className="grid grid-cols-[88px_1fr_1fr] items-end gap-2">
                <button
                  type="button"
                  onClick={() => set(`${slot}_enabled`, !on)}
                  className={`h-[38px] rounded-xl text-xs font-bold ${on ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"}`}
                >
                  {SLOT_NAMES[slot]} {on ? "เปิด" : "ปิด"}
                </button>
                <label className="text-xs text-slate-500 space-y-1">
                  <span>เริ่ม</span>
                  <input
                    type="time"
                    disabled={!on}
                    value={form[`${slot}_start`]}
                    onChange={(e) => set(`${slot}_start`, e.target.value)}
                    className={`${input} disabled:opacity-40`}
                  />
                </label>
                <label className="text-xs text-slate-500 space-y-1">
                  <span>ถึง</span>
                  <input
                    type="time"
                    disabled={!on}
                    value={form[`${slot}_end`]}
                    onChange={(e) => set(`${slot}_end`, e.target.value)}
                    className={`${input} disabled:opacity-40`}
                  />
                </label>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-slate-500 space-y-1">
            <span>ปิดรับรูปตะกร้าก่อนรอบเริ่ม (นาที)</span>
            <input
              type="number"
              min={0}
              max={240}
              value={form.photo_cutoff_minutes}
              onChange={(e) => set("photo_cutoff_minutes", Number(e.target.value))}
              className={input}
            />
          </label>
        </div>
        <div className="text-xs text-slate-600 space-y-0.5">
          <p>
            ลูกค้าสั่งได้ <b>{preview.openLabel}–{preview.lastOrderLabel} น.</b>
          </p>
          {shopSlots(form).map((x) => (
            <p key={x.slot}>
              {x.label} น. · ส่งรูปได้ถึง <b>{minus(x.start, Number(form.photo_cutoff_minutes) || 0)} น.</b>
            </p>
          ))}
        </div>
        <button
          onClick={save}
          disabled={saving}
          className="w-full py-3 text-white rounded-2xl text-sm font-medium bg-gradient-to-r from-[#1257FF] to-[#3A7BFF] disabled:opacity-60"
        >
          {saving ? "กำลังบันทึก..." : "บันทึก"}
        </button>
      </div>
    </div>
  );
}
