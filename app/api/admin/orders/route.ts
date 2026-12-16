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
  const { data, error } = await supabase.from("orders")
    .select("id,telegram_user_id,customer_name,phone,region,district,address,items,total_uzs,promo_code,discount_uzs,receipt_url,status,created_at")
    .order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "Buyurtmalarni olishda xatolik" }, { status: 500 });
  const orders = await Promise.all((data ?? []).map(async order => {
    if (!order.receipt_url) return { ...order, receipt_signed_url: null };
    const { data: signed } = await supabase.storage.from("payment-receipts")
      .createSignedUrl(order.receipt_url, 10 * 60);
    return { ...order, receipt_signed_url: signed?.signedUrl ?? null };
  }));
  return NextResponse.json({ orders }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PATCH(request: NextRequest) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Ruxsat yo‘q" }, { status: 401 });
  const supabase = db();
  if (!supabase) return NextResponse.json({ error: "Supabase server sozlamalari yo‘q" }, { status: 503 });
  let body: { id?: string; status?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  const allowed = ["pending", "payment_review", "confirmed", "shipped", "delivered", "cancelled"];
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id) || !body.status || !allowed.includes(body.status)) {
    return NextResponse.json({ error: "Buyurtma yoki holat noto‘g‘ri" }, { status: 400 });
  }
  const { data: previousOrder } = await supabase.from("orders")
    .select("telegram_user_id,status").eq("id", body.id).maybeSingle();
  const { data, error } = await supabase.rpc("admin_update_order_status", {
    p_order_id: body.id,
    p_status: body.status,
  });
  if (error || !data) {
    const reason = error?.message || "";
    const message = reason.includes("order_not_found") ? "Buyurtma topilmadi"
      : reason.includes("cancelled_order_cannot_be_reopened") ? "Bekor qilingan buyurtmani qayta ochib bo‘lmaydi"
      : reason.includes("order_cannot_be_cancelled_at_this_stage") ? "Jo‘natilgan yoki yetkazilgan buyurtmani bekor qilib bo‘lmaydi"
      : reason.includes("invalid_order_status_transition") ? "Buyurtma holatini bu bosqichga o‘tkazib bo‘lmaydi"
      : "Buyurtma holatini yangilab bo‘lmadi. Ma’lumotlar bazasi funksiyasini tekshiring.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
  const statusLabels: Record<string, string> = {
    pending: "To‘lov kutilmoqda",
    payment_review: "To‘lov tekshirilmoqda",
    confirmed: "Buyurtmangiz tasdiqlandi",
    shipped: "Buyurtmangiz jo‘natildi",
    delivered: "Buyurtmangiz yetkazib berildi",
    cancelled: "Buyurtmangiz bekor qilindi",
  };
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (previousOrder?.telegram_user_id && previousOrder.status !== body.status && botToken) {
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: previousOrder.telegram_user_id,
          text: `FM AYLA: ${statusLabels[body.status] || "Buyurtma holati yangilandi"}.`,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch { /* Order status is saved even if Telegram notification is unavailable. */ }
  }
  return NextResponse.json({ order: data });
}
