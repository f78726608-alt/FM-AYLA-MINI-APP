import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  const form = await request.formData();
  const file = form.get("image");
  if (!(file instanceof File) || file.size < 1 || file.size > 5*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
    return NextResponse.json({ error: "Rasm JPG, PNG yoki WEBP va 5 MB gacha bo‘lishi kerak" }, { status: 400 });
  }
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `products/${crypto.randomUUID()}.${ext}`;
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await supabase.storage.from("product-images").upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
  if (error) return NextResponse.json({ error: "Rasm yuklanmadi. product-images Storage bucketini tekshiring." }, { status: 500 });
  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl, path }, { status: 201 });
}
