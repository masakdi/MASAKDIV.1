import { Info } from "lucide-react";

/* คำแนะนำออเดอร์จองรอบ: ถ่ายรูปตะกร้าส่งได้เลย แต่ให้วางผ้าใกล้เวลารับ
   (ใช้ทั้งหน้าสั่งและหน้าประวัติออเดอร์ แก้ข้อความที่นี่ที่เดียว) */
export default function BasketDropNotice() {
  return (
    <div role="note" className="flex gap-2.5 rounded-xl border border-blue-100 bg-[#EEF4FE] p-3">
      <Info aria-hidden className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#0557D3]" />
      <div className="space-y-1.5 text-xs leading-relaxed text-slate-700">
        <p>
          แนะนำให้วางตะกร้าผ้าหน้าห้องล่วงหน้า 15–30 นาที ก่อนรอบรับผ้า
          หากไม่สะดวก สามารถวางไว้ตั้งแต่ช่วงเช้าของวันที่นัดรับได้
        </p>
        <p className="text-slate-600">
          กรุณาหลีกเลี่ยงการวางผ้าก่อนวันนัดหมาย เนื่องจาก Masakdi
          ไม่สามารถรับประกันความปลอดภัยของผ้าก่อนถึงเวลารับบริการได้
        </p>
      </div>
    </div>
  );
}
