import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function telegramUser(initData: string, token: string) {
  if (initData.length > 8192) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  const supplied = Buffer.from(hash, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || Date.now()/1000 - authDate > 86400 || authDate > Date.now()/1000 + 60) return null;
  try { const user = JSON.parse(params.get("user") || "null"); return user?.id ? user : null; } catch { return null; }
}

export async function POST(request: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return NextResponse.json({ error: "Chek yuklash xizmati sozlanmagan" }, { status: 503 });
  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "Chek formasi noto‘g‘ri" }, { status: 400 }); }
  const initData = form.get("initData");
  const orderId = form.get("orderId");
  const file = form.get("receipt");
  if (typeof initData !== "string" || typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId) || !(file instanceof File)) {
    return NextResponse.json({ error: "Buyurtma yoki chek ma’lumoti noto‘g‘ri" }, { status: 400 });
  }
  const user = telegramUser(initData, token);
  if (!user) return NextResponse.json({ error: "Telegram akkaunti tasdiqlanmadi" }, { status: 401 });
  if (file.size < 1 || file.size > 5 * 1024 * 1024 || !["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)) {
    return NextResponse.json({ error: "Chek JPG, PNG, WEBP yoki PDF bo‘lishi va 5 MB dan oshmasligi kerak" }, { status: 400 });
  }
  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const startsWith = (signature: number[]) => signature.every((byte, index) => fileBytes[index] === byte);
  const isJpeg = startsWith([0xff, 0xd8, 0xff]);
  const isPng = startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const isWebp = startsWith([0x52, 0x49, 0x46, 0x46]) &&
    fileBytes.length >= 12 && String.fromCharCode(...fileBytes.slice(8, 12)) === "WEBP";
  const isPdf = startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]);
  const signatureMatchesType =
    (file.type === "image/jpeg" && isJpeg) ||
    (file.type === "image/png" && isPng) ||
    (file.type === "image/webp" && isWebp) ||
    (file.type === "application/pdf" && isPdf);
  if (!signatureMatchesType) {
    return NextResponse.json({ error: "Fayl turi tarkibiga mos emas. Haqiqiy JPG, PNG, WEBP yoki PDF yuboring." }, { status: 400 });
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data: order, error: orderError } = await supabase.from("orders").select("id,status").eq("id", orderId).eq("telegram_user_id", String(user.id)).single();
  if (orderError || !order || order.status !== "pending") return NextResponse.json({ error: "Buyurtma topilmadi yoki chek qabul qilinmaydi" }, { status: 404 });
  const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${user.id}/${orderId}-${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("payment-receipts").upload(path, fileBytes, { contentType: file.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: "Chekni yuklab bo‘lmadi. Storage sozlamasini tekshiring." }, { status: 500 });
  const { data: updatedOrder, error: updateError } = await supabase.from("orders")
    .update({ receipt_url: path, status: "payment_review" })
    .eq("id", orderId).eq("telegram_user_id", String(user.id)).eq("status", "pending")
    .select("id").maybeSingle();
  if (updateError || !updatedOrder) {
    await supabase.storage.from("payment-receipts").remove([path]);
    return NextResponse.json({ error: "Buyurtma holati o‘zgargan yoki chekni qabul qilib bo‘lmadi. Buyurtmalarni yangilang." }, { status: 409 });
  }

  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (adminChatId) {
    try {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: adminChatId,
          text: `💳 FM AYLA: mijoz to‘lov chekini yubordi.\nBuyurtma: ${orderId}\nTelegram ID: ${user.id}\nAdmin paneldan chekni tekshiring.`,
        }),
      });
    } catch { /* The receipt is stored; notification can be retried separately. */ }
  }
  return NextResponse.json({ ok: true, status: "payment_review" });
}
