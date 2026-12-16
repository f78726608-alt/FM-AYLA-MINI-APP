import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function verifyTelegram(initData: string, token: string) {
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
  const now = Math.floor(Date.now()/1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !user.id) return null;
    return user as { id: number; first_name?: string; last_name?: string; username?: string };
  } catch { return null; }
}

type OrderItem = { productId: string; quantity: number; size?: string };

export async function POST(request: NextRequest) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!botToken || !supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Buyurtma xizmati hali sozlanmagan" }, { status: 503 });
  }

  let body: {
    initData?: string; customerName?: string; phone?: string; region?: string;
    district?: string; address?: string; items?: OrderItem[]; promoCode?: string;
  };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "So‘rov formati noto‘g‘ri" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  }

  if (!body.initData || typeof body.initData !== "string" || body.initData.length > 8192) {
    return NextResponse.json({ error: "Telegram akkauntini tasdiqlang" }, { status: 401 });
  }
  const user = verifyTelegram(body.initData, botToken);
  if (!user) return NextResponse.json({ error: "Telegram sessiyasi yaroqsiz yoki eskirgan" }, { status: 401 });

  if (typeof body.customerName !== "string" || typeof body.phone !== "string" ||
      typeof body.region !== "string" || typeof body.district !== "string" ||
      typeof body.address !== "string") {
    return NextResponse.json({ error: "Yetkazib berish ma’lumotlarini matn ko‘rinishida kiriting" }, { status: 400 });
  }
  const customerName = body.customerName.trim();
  const phone = body.phone.trim();
  const region = body.region.trim();
  const district = body.district.trim();
  const address = body.address.trim();
  if (!customerName || customerName.length > 120 || !phone || phone.length > 30 ||
      !region || region.length > 100 || !district || district.length > 100 ||
      !address || address.length > 500) {
    return NextResponse.json({ error: "Yetkazib berish ma’lumotlarini to‘liq kiriting" }, { status: 400 });
  }
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
    return NextResponse.json({ error: "Savat bo‘sh yoki mahsulotlar soni noto‘g‘ri" }, { status: 400 });
  }
  const quantities = new Map<string, number>();
  for (const item of body.items) {
    if (!item || typeof item.productId !== "string" || !/^[0-9a-f-]{36}$/i.test(item.productId) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10 ||
        (item.size !== undefined && (typeof item.size !== "string" || item.size.length > 20))) {
      return NextResponse.json({ error: "Savatdagi mahsulot ma’lumoti noto‘g‘ri" }, { status: 400 });
    }
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ids = [...quantities.keys()];
  const { data: products, error: productError } = await supabase
    .from("products")
    .select("id,name,price_uzs,sizes,stock,active")
    .in("id", ids);
  if (productError || !products || products.length !== ids.length) {
    return NextResponse.json({ error: "Mahsulotlardan biri topilmadi" }, { status: 400 });
  }

  const productById = new Map(products.map(product => [product.id, product]));
  const normalizedItems = [];
  let total = 0;
  for (const [productId, quantity] of quantities) {
    const product = productById.get(productId);
    if (!product || !product.active || product.stock < quantity) {
      return NextResponse.json({ error: `${product?.name || "Mahsulot"}: omborda yetarli mahsulot yo‘q` }, { status: 409 });
    }
  }
  for (const requested of body.items!) {
    const product = productById.get(requested.productId);
    if (!product) return NextResponse.json({ error: "Mahsulot topilmadi" }, { status: 400 });
    if (product.sizes?.length && (!requested.size || !product.sizes.includes(requested.size))) {
      return NextResponse.json({ error: `${product.name}: o‘lchamni tanlang` }, { status: 400 });
    }
    total += Number(product.price_uzs) * requested.quantity;
    normalizedItems.push({
      product_id: product.id,
      name: product.name,
      unit_price_uzs: Number(product.price_uzs),
      quantity: requested.quantity,
      size: requested.size || null,
    });
  }
  if (body.promoCode !== undefined && typeof body.promoCode !== "string") {
    return NextResponse.json({ error: "Promo-kod formati noto‘g‘ri" }, { status: 400 });
  }
  let discountUzs = 0;
  let appliedPromoCode: string | null = null;
  if (body.promoCode !== undefined && body.promoCode.trim()) {
    const code = body.promoCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return NextResponse.json({ error: "Promo-kod noto‘g‘ri" }, { status: 400 });
    const { data: promo, error: promoError } = await supabase.from("promo_codes")
      .select("code,discount_percent,active,expires_at").eq("code", code).eq("active", true).maybeSingle();
    if (promoError) return NextResponse.json({ error: "Promo-kodni tekshirib bo‘lmadi" }, { status: 500 });
    if (!promo || (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now())) {
      return NextResponse.json({ error: "Promo-kod yaroqsiz yoki muddati tugagan" }, { status: 400 });
    }
    discountUzs = Math.floor(total * Number(promo.discount_percent) / 100);
    appliedPromoCode = promo.code;
  }
  total -= discountUzs;

  if (!Number.isSafeInteger(total) || total < 0) {
    return NextResponse.json({ error: "Buyurtma summasi noto‘g‘ri" }, { status: 400 });
  }

  const { data: order, error: orderError } = await supabase.rpc("create_order_with_stock", {
    p_telegram_user_id: String(user.id),
    p_customer_name: customerName,
    p_phone: phone,
    p_region: region,
    p_district: district,
    p_address: address,
    p_items: normalizedItems,
    p_total_uzs: total,
    p_promo_code: appliedPromoCode,
    p_discount_uzs: discountUzs,
  });
  if (orderError || !order) {
    const insufficient = orderError?.message?.includes("insufficient_stock");
    return NextResponse.json(
      { error: insufficient ? "Mahsulotlardan biri tugab qolgan. Savatni yangilang." : "Buyurtmani saqlashda xatolik. Ma’lumotlar bazasi funksiyasi o‘rnatilganini tekshiring." },
      { status: insufficient ? 409 : 500 },
    );
  }

  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (adminChatId) {
    const summary = normalizedItems.map(item => `• ${item.name} × ${item.quantity}${item.size ? ` (${item.size})` : ""}`).join("\n");
    const message = `🛍 Yangi FM AYLA buyurtmasi\nBuyurtma: ${order.id}\nMijoz: ${customerName}\nTelefon: ${phone}\nManzil: ${region}, ${district}, ${address}\n\n${summary}\n\nJami: ${new Intl.NumberFormat("uz-UZ").format(total)} so‘m`;
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: adminChatId, text: message }),
      });
    } catch { /* Order is saved; notification can be retried separately. */ }
  }

  return NextResponse.json({ ok: true, order }, { status: 201 });
}
