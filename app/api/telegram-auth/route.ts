import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return NextResponse.json({ error: "Telegram bot hali sozlanmagan" }, { status: 503 });

  let body: { initData?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 }); }
  const initData = body.initData;
  if (!initData || typeof initData !== "string" || initData.length > 8192) {
    return NextResponse.json({ error: "Telegram ma’lumoti topilmadi" }, { status: 400 });
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return NextResponse.json({ error: "Tasdiqlash ma’lumoti noto‘g‘ri" }, { status: 401 });
  }
  params.delete("hash");
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const received = Buffer.from(receivedHash, "hex");
  if (received.length !== calculatedHash.length || !timingSafeEqual(received, calculatedHash)) {
    return NextResponse.json({ error: "Telegram imzosi tasdiqlanmadi" }, { status: 401 });
  }

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 86400) {
    return NextResponse.json({ error: "Telegram sessiyasi eskirgan. Qayta oching." }, { status: 401 });
  }
  let user: unknown;
  try { user = JSON.parse(params.get("user") || "null"); } catch { user = null; }
  if (!user || typeof user !== "object" || !("id" in user)) {
    return NextResponse.json({ error: "Telegram foydalanuvchisi aniqlanmadi" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, user });
}
