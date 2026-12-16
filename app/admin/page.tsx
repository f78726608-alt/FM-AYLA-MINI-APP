"use client";

import { useEffect, useState } from "react";

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [message, setMessage] = useState("Tekshirilmoqda...");
  const [loading, setLoading] = useState(false);

  async function refresh() {
    try {
      const response = await fetch("/api/admin/session", { cache: "no-store" });
      const data = await response.json();
      setAuthenticated(Boolean(data.authenticated));
      setMessage(data.authenticated ? "Admin sessiyasi faol." : "Admin sifatida kirish kerak.");
    } catch { setMessage("Server bilan bog‘lanib bo‘lmadi."); }
  }

  useEffect(() => { void refresh(); }, []);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true); setMessage("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Kirish amalga oshmadi");
      setPassword(""); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Xatolik"); }
    finally { setLoading(false); }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false); setMessage("Tizimdan chiqildi.");
  }

  return <main style={{ maxWidth: 620, margin: "50px auto", padding: 22 }}>
    <a href="/" style={{ color: "#d7b56d" }}>← FM AYLA do‘koni</a>
    <h1 style={{ color: "#d7b56d", letterSpacing: 3 }}>ADMIN PANEL</h1>
    <p style={{ color: "#aaa" }}>{message}</p>
    {authenticated ? <section>
      <h2>Admin panelga kirish tasdiqlandi</h2>
      <p style={{ color: "#aaa" }}>Mahsulotlar, buyurtmalar va ombor boshqaruvi keyingi bosqichda ulanadi.</p>
      <button onClick={logout} style={{ padding: 12 }}>Chiqish</button>
    </section> : <form onSubmit={login}>
      <label htmlFor="admin-password">Admin paroli</label>
      <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={200} style={{ display: "block", width: "100%", margin: "12px 0", padding: 14, background: "#181818", color: "white", border: "1px solid #66532f", borderRadius: 8 }} />
      <button disabled={loading} type="submit" style={{ padding: "12px 20px", background: "#d7b56d", border: 0, borderRadius: 8 }}>{loading ? "Tekshirilmoqda..." : "Kirish"}</button>
    </form>}
  </main>;
}
