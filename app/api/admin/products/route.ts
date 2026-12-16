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
  return NextResponse.json({ products: data ?? [] });
}

export async function POST(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase server sozlamalari yo‘q" }, { status: 503 });
  let body: { name?: string; description?: string; price_uzs?: number; category?: string; sizes?: string[]; stock?: number; image_urls?: string[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  const name = body.name?.trim();
  const category = body.category?.trim();
  const price = body.price_uzs;
  const stock = body.stock ?? 0;
  if (!name || name.length > 120 || !category || category.length > 80 ||
      !Number.isSafeInteger(price) || (price as number) < 0 ||
      !Number.isInteger(stock) || stock < 0 || stock > 100000 ||
      (body.sizes && (!Array.isArray(body.sizes) || body.sizes.length > 30 || body.sizes.some(s => typeof s !== "string" || s.length > 20))) ||
      (body.image_urls && (!Array.isArray(body.image_urls) || body.image_urls.length > 8 || body.image_urls.some(u => typeof u !== "string" || !/^https:\/\//i.test(u))))) {
    return NextResponse.json({ error: "Mahsulot ma’lumotlarini tekshiring" }, { status: 400 });
  }
  const { data, error } = await supabase.from("products").insert({
    name, description: (body.description || "").slice(0, 2000), price_uzs: price,
    category, sizes: body.sizes || [], stock, image_urls: body.image_urls || [], active: true,
  }).select("*").single();
  if (error || !data) return NextResponse.json({ error: "Mahsulot saqlanmadi" }, { status: 500 });
  return NextResponse.json({ product: data }, { status: 201 });
}
