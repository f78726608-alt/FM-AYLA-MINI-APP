import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Supabase sozlanmagan" }, { status: 503 });
  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "Rasm formati noto‘g‘ri" }, { status: 400 }); }
  const file = form.get("image");
  if (!(file instanceof File) || file.size < 1 || file.size > 5*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
    return NextResponse.json({ error: "Rasm JPG, PNG yoki WEBP va 5 MB gacha bo‘lishi kerak" }, { status: 400 });
  }
  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const startsWith = (signature: number[]) => signature.every((byte, index) => fileBytes[index] === byte);
  const isJpeg = startsWith([0xff, 0xd8, 0xff]);
  const isPng = startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const isWebp = startsWith([0x52, 0x49, 0x46, 0x46]) &&
    fileBytes.length >= 12 && String.fromCharCode(...fileBytes.slice(8, 12)) === "WEBP";
  if (!((file.type === "image/jpeg" && isJpeg) || (file.type === "image/png" && isPng) || (file.type === "image/webp" && isWebp))) {
    return NextResponse.json({ error: "Rasm turi tarkibiga mos emas. Haqiqiy JPG, PNG yoki WEBP yuklang." }, { status: 400 });
  }
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `products/${crypto.randomUUID()}.${ext}`;
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await supabase.storage.from("product-images").upload(path, fileBytes, { contentType: file.type, upsert: false });
  if (error) return NextResponse.json({ error: "Rasm yuklanmadi. product-images Storage bucketini tekshiring." }, { status: 500 });
  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl, path }, { status: 201 });
}
