import { NextResponse } from "next/server";
import { requireAdmin } from "@/app/lib/adminAuth";
import { createClient } from "@supabase/supabase-js";

export async function GET(req: Request) {
  const denied = requireAdmin(req); // ต้องมีรหัสแอดมิน (x-admin-token)
  if (denied) return denied;
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );


    const { data, error } = await supabase
      .from("memberships")
      .select(`
        *,
        user:users(nickname, phone, full_name)
      `)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return NextResponse.json({ data });
  } catch (err: any) {
    console.error("Error fetching memberships:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
