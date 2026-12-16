import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

export async function GET(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase server sozlamalari yo‘q" }, { status: 503 });
  const { data, error } = await supabase.from("products").select("*").order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Mahsulotlarni olishda xatolik" }, { status: 500 });
  return NextResponse.json({ products: data ?? [] }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase server sozlamalari yo‘q" }, { status: 503 });
  let body: { name?: string; description?: string; price_uzs?: number; category?: string; sizes?: string[]; stock?: number; image_urls?: string[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const price = body.price_uzs;
  const stock = body.stock ?? 0;
  if (typeof body.name !== "string" || !name || name.length > 120 ||
      typeof body.category !== "string" || !category || category.length > 80 ||
      (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 2000)) ||
      !Number.isSafeInteger(price) || (price as number) < 0 ||
      !Number.isInteger(stock) || stock < 0 || stock > 100000 ||
      (body.sizes !== undefined && (!Array.isArray(body.sizes) || body.sizes.length > 30 || body.sizes.some(s => typeof s !== "string" || s.length > 20))) ||
      (body.image_urls !== undefined && (!Array.isArray(body.image_urls) || body.image_urls.length > 8 || body.image_urls.some(u => typeof u !== "string" || !/^https:\/\//i.test(u))))) {
    return NextResponse.json({ error: "Mahsulot ma’lumotlarini tekshiring" }, { status: 400 });
  }
  const { data, error } = await supabase.from("products").insert({
    name, description: (body.description || "").slice(0, 2000), price_uzs: price,
    category, sizes: body.sizes || [], stock, image_urls: body.image_urls || [], active: true,
  }).select("*").single();
  if (error || !data) return NextResponse.json({ error: "Mahsulot saqlanmadi" }, { status: 500 });
  return NextResponse.json({ product: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase server sozlamalari yo‘q" }, { status: 503 });
  let body: { id?: string; name?: string; description?: string; price_uzs?: number; category?: string; sizes?: string[]; stock?: number; image_urls?: string[]; active?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: "Mahsulot ID noto‘g‘ri" }, { status: 400 });
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) { if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 120) return NextResponse.json({ error: "Nomi noto‘g‘ri" }, { status: 400 }); patch.name = body.name.trim(); }
  if (body.description !== undefined) { if (typeof body.description !== "string" || body.description.length > 2000) return NextResponse.json({ error: "Tavsif noto‘g‘ri" }, { status: 400 }); patch.description = body.description; }
  if (body.price_uzs !== undefined) { if (!Number.isSafeInteger(body.price_uzs) || body.price_uzs < 0) return NextResponse.json({ error: "Narx noto‘g‘ri" }, { status: 400 }); patch.price_uzs = body.price_uzs; }
  if (body.category !== undefined) { if (typeof body.category !== "string" || !body.category.trim() || body.category.length > 80) return NextResponse.json({ error: "Kategoriya noto‘g‘ri" }, { status: 400 }); patch.category = body.category.trim(); }
  if (body.stock !== undefined) { if (!Number.isInteger(body.stock) || body.stock < 0 || body.stock > 100000) return NextResponse.json({ error: "Ombor soni noto‘g‘ri" }, { status: 400 }); patch.stock = body.stock; }
  if (body.active !== undefined) { if (typeof body.active !== "boolean") return NextResponse.json({ error: "Mahsulot holati noto‘g‘ri" }, { status: 400 }); patch.active = body.active; }
  if (body.sizes !== undefined) { if (!Array.isArray(body.sizes) || body.sizes.length > 30 || body.sizes.some(s => typeof s !== "string" || s.length > 20)) return NextResponse.json({ error: "O‘lchamlar noto‘g‘ri" }, { status: 400 }); patch.sizes = body.sizes; }
  if (body.image_urls !== undefined) { if (!Array.isArray(body.image_urls) || body.image_urls.length > 8 || body.image_urls.some(u => typeof u !== "string" || !/^https:\/\//i.test(u))) return NextResponse.json({ error: "Rasm havolalari noto‘g‘ri" }, { status: 400 }); patch.image_urls = body.image_urls; }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Yangilash uchun maydon yo‘q" }, { status: 400 });
  const { data, error } = await supabase.from("products").update(patch).eq("id", body.id).select("*").single();
  if (error || !data) return NextResponse.json({ error: "Mahsulot yangilanmadi" }, { status: 500 });
  return NextResponse.json({ product: data });
}

export async function DELETE(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase server sozlamalari yo‘q" }, { status: 503 });
  let body: { id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: "Mahsulot ID noto‘g‘ri" }, { status: 400 });
  const { error } = await supabase.from("products").update({ active: false }).eq("id", body.id);
  if (error) return NextResponse.json({ error: "Mahsulotni yashirib bo‘lmadi" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
