import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/* แจ้ง Discord ออเดอร์/รีพอร์ตใหม่ ต้องส่งจาก server ที่เดียว (api/orders, api/reports)
   หน้าแอดมินที่เปิดค้างไว้ห้ามส่งซ้ำจาก realtime — ไม่งั้นได้ข้อความซ้ำทุกแท็บที่เปิด */
test("หน้า Dispatch ไม่ส่ง Discord new_order / new_report ซ้ำ", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/app/Admins/Dispatch/page.tsx"), "utf8");
  assert.doesNotMatch(src, /type:\s*["']new_order["']/);
  assert.doesNotMatch(src, /type:\s*["']new_report["']/);
});

test("server ยังส่ง Discord new_order / new_report อยู่", () => {
  const orders = fs.readFileSync(path.join(process.cwd(), "src/app/api/orders/route.ts"), "utf8");
  const reports = fs.readFileSync(path.join(process.cwd(), "src/app/api/reports/route.ts"), "utf8");
  assert.match(orders, /sendDiscordNotification\("new_order"/);
  assert.match(reports, /type:\s*"new_report"/);
});
