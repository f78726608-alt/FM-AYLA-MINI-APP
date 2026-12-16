import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function GET(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  const { data, error } = await supabase.from("reviews")
    .select("id,product_id,rating,comment,created_at").order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: "Sharhlarni yuklab bo‘lmadi" }, { status: 500 });
  return NextResponse.json({ reviews: data || [] }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function DELETE(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  let body: { id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: "Sharh ID noto‘g‘ri" }, { status: 400 });
  const { error } = await supabase.from("reviews").delete().eq("id", body.id);
  if (error) return NextResponse.json({ error: "Sharhni o‘chirib bo‘lmadi" }, { status: 500 });
  return NextResponse.json({ ok: true });
}