import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function GET(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = database();
  if (!supabase) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  const { data, error } = await supabase.from("promo_codes").select("id,code,discount_percent,active,expires_at").order("code");
  if (error) return NextResponse.json({ error: "Promo-kodlarni yuklab bo‘lmadi" }, { status: 500 });
  return NextResponse.json({ promos: data || [] }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = database();
  if (!supabase) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  let body: { code?: string; discount_percent?: number; expires_at?: string | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!code || !/^[A-Z0-9_-]{3,32}$/.test(code) || !Number.isInteger(body.discount_percent) || body.discount_percent! < 1 || body.discount_percent! > 100 ||
      (body.expires_at !== undefined && body.expires_at !== null && typeof body.expires_at !== "string")) {
    return NextResponse.json({ error: "Kod 3–32 belgi, chegirma esa 1–100 foiz bo‘lishi kerak" }, { status: 400 });
  }
  let expiresAt: string | null = null;
  if (body.expires_at) {
    const parsed = new Date(body.expires_at);
    if (!Number.isFinite(parsed.getTime()) || parsed.getTime() <= Date.now()) return NextResponse.json({ error: "Tugash sanasi kelajakda bo‘lishi kerak" }, { status: 400 });
    expiresAt = parsed.toISOString();
  }
  const { data, error } = await supabase.from("promo_codes").insert({ code, discount_percent: body.discount_percent, expires_at: expiresAt, active: true }).select("id,code,discount_percent,active,expires_at").single();
  if (error || !data) return NextResponse.json({ error: "Promo-kod qo‘shilmadi. Kod avval ishlatilgan bo‘lishi mumkin." }, { status: 409 });
  return NextResponse.json({ promo: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = database();
  if (!supabase) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  let body: { id?: string; active?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id) || typeof body.active !== "boolean") return NextResponse.json({ error: "Promo-kod ma’lumoti noto‘g‘ri" }, { status: 400 });
  const { data, error } = await supabase.from("promo_codes").update({ active: body.active }).eq("id", body.id).select("id,code,discount_percent,active,expires_at").single();
  if (error || !data) return NextResponse.json({ error: "Promo-kod yangilanmadi" }, { status: 500 });
  return NextResponse.json({ promo: data });
}
