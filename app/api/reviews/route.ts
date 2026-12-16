import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function getTelegramUserId(initData: string, token: string): string | null {
  if (initData.length > 8192) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  const supplied = Buffer.from(hash, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    return user?.id ? String(user.id) : null;
  } catch { return null; }
}

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET(request: NextRequest) {
  const productId = request.nextUrl.searchParams.get("product_id");
  if (!productId || !/^[0-9a-f-]{36}$/i.test(productId)) {
    return NextResponse.json({ error: "Mahsulot ID noto‘g‘ri" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Sharhlar xizmati sozlanmagan" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const { data, error } = await supabase.from("reviews")
    .select("id,rating,comment,created_at").eq("product_id", productId)
    .order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "Sharhlarni yuklab bo‘lmadi" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ ok: true, reviews: data || [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const supabase = db();
  if (!token || !supabase) return NextResponse.json({ error: "Sharhlar xizmati sozlanmagan" }, { status: 503 });
  let body: { initData?: string; productId?: string; rating?: number; comment?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "So‘rov formati noto‘g‘ri" }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  if (typeof body.initData !== "string") return NextResponse.json({ error: "Telegram akkauntini tasdiqlang" }, { status: 401 });
  const userId = getTelegramUserId(body.initData, token);
  if (!userId) return NextResponse.json({ error: "Telegram sessiyasi yaroqsiz yoki eskirgan" }, { status: 401 });
  if (typeof body.productId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.productId) ||
      !Number.isInteger(body.rating) || body.rating! < 1 || body.rating! > 5 ||
      (body.comment !== undefined && (typeof body.comment !== "string" || body.comment.length > 1000))) {
    return NextResponse.json({ error: "Sharh ma’lumotlari noto‘g‘ri" }, { status: 400 });
  }
  const { data: product } = await supabase.from("products").select("id").eq("id", body.productId).eq("active", true).maybeSingle();
  if (!product) return NextResponse.json({ error: "Mahsulot topilmadi" }, { status: 404 });

  // Only customers with a delivered order containing this product may review it.
  const { data: deliveredOrder, error: orderLookupError } = await supabase.from("orders")
    .select("id")
    .eq("telegram_user_id", userId)
    .eq("status", "delivered")
    .contains("items", [{ product_id: body.productId }])
    .limit(1)
    .maybeSingle();
  if (orderLookupError) return NextResponse.json({ error: "Buyurtmani tekshirishda xatolik" }, { status: 500 });
  if (!deliveredOrder) return NextResponse.json({ error: "Sharh yozish uchun mahsulot yetkazib berilgan bo‘lishi kerak" }, { status: 403 });

  const { data, error } = await supabase.from("reviews").upsert({
    product_id: body.productId, telegram_user_id: userId,
    rating: body.rating, comment: body.comment?.trim() || "",
  }, { onConflict: "product_id,telegram_user_id" })
    .select("id,rating,comment,created_at").single();
  if (error) return NextResponse.json({ error: "Sharhni saqlab bo‘lmadi" }, { status: 500 });
  return NextResponse.json({ ok: true, review: data }, { status: 201 });
}
