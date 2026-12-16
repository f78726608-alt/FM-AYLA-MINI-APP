import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ products: [], configured: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from("products")
    .select("id,name,description,price_uzs,image_urls,sizes,stock,category")
    .eq("active", true)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Mahsulotlarni yuklashda xatolik" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  const products = data ?? [];
  const productIds = products.map(product => product.id);
  const { data: ratings } = productIds.length
    ? await supabase.from("reviews").select("product_id,rating").in("product_id", productIds)
    : { data: [] as { product_id: string; rating: number }[] };
  const aggregates = new Map<string, { total: number; count: number }>();
  for (const review of ratings ?? []) {
    const current = aggregates.get(review.product_id) || { total: 0, count: 0 };
    current.total += review.rating;
    current.count += 1;
    aggregates.set(review.product_id, current);
  }
  const enriched = products.map(product => {
    const rating = aggregates.get(product.id);
    return {
      ...product,
      rating_average: rating ? Math.round((rating.total / rating.count) * 10) / 10 : 0,
      rating_count: rating?.count || 0,
    };
  });
  return NextResponse.json({ products: enriched, configured: true }, { headers: { "Cache-Control": "no-store" } });
}
