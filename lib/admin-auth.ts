import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const ADMIN_COOKIE = "fm_ayla_admin";

export function verifyAdminSession(request: NextRequest) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const cookie = request.cookies.get(ADMIN_COOKIE)?.value;
  if (!secret || !cookie) return false;
  const [expires, signature] = cookie.split(".");
  if (!expires || !signature || !/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  const expected = createHmac("sha256", secret).update(expires).digest("hex");
  const a = Buffer.from(signature, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createAdminCookie(response: NextResponse) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is missing");
  const expires = String(Date.now() + 8 * 60 * 60 * 1000);
  const signature = createHmac("sha256", secret).update(expires).digest("hex");
  response.cookies.set(ADMIN_COOKIE, `${expires}.${signature}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge: 8 * 60 * 60,
  });
}

export function clearAdminCookie(response: NextResponse) {
  response.cookies.set(ADMIN_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
}

export function verifyAdminPassword(password: string) {
  const stored = process.env.ADMIN_PASSWORD_HASH;
  if (!stored) return false;
  const [salt, key] = stored.split(":");
  if (!salt || !key || !/^[a-f0-9]{64}$/i.test(key)) return false;
  const calculated = scryptSync(password, salt, 32).toString("hex");
  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(key, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
