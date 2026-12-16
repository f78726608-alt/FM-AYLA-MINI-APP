import { NextRequest, NextResponse } from "next/server";
import { createAdminCookie, verifyAdminPassword } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  let body: { password?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "So‘rov ma’lumoti noto‘g‘ri" }, { status: 400 });
  if (typeof body.password !== "string" || body.password.length < 1 || body.password.length > 200) {
    return NextResponse.json({ error: "Parolni kiriting" }, { status: 400 });
  }
  if (!process.env.ADMIN_SESSION_SECRET || !process.env.ADMIN_PASSWORD_HASH) {
    return NextResponse.json({ error: "Admin panel hali serverda sozlanmagan" }, { status: 503 });
  }
  if (!verifyAdminPassword(body.password)) {
    return NextResponse.json({ error: "Parol noto‘g‘ri" }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  createAdminCookie(response);
  return response;
}
