"use client";

import { useEffect, useState } from "react";

type Order = { id: string; customer_name: string; phone: string; region: string; district: string; total_uzs: number; status: string; created_at: string };
type Product = { id: string; name: string; price_uzs: number; stock: number; active: boolean };

const money = (value: number) => new Intl.NumberFormat("uz-UZ").format(value) + " so‘m";
const statuses = ["pending", "payment_review", "confirmed", "shipped", "delivered", "cancelled"];

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [message, setMessage] = useState("Tekshirilmoqda...");
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  async function loadData() {
    const [orderResponse, productResponse] = await Promise.all([
      fetch("/api/admin/orders", { cache: "no-store" }),
      fetch("/api/admin/products", { cache: "no-store" }),
    ]);
    if (orderResponse.ok) setOrders((await orderResponse.json()).orders || []);
    if (productResponse.ok) setProducts((await productResponse.json()).products || []);
  }

  async function refresh() {
    try {
      const response = await fetch("/api/admin/session", { cache: "no-store" });
      const data = await response.json();
      setAuthenticated(Boolean(data.authenticated));
      setMessage(data.authenticated ? "Admin sessiyasi faol." : "Admin sifatida kirish kerak.");
      if (data.authenticated) await loadData();
    } catch { setMessage("Server bilan bog‘lanib bo‘lmadi."); }
  }

  useEffect(() => { void refresh(); }, []);

  async function login(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setMessage("");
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
    setOrders([]); setProducts([]);
  }

  async function updateStatus(id: string, status: string) {
    const response = await fetch("/api/admin/orders", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!response.ok) { setMessage("Buyurtma holatini yangilab bo‘lmadi."); return; }
    await loadData();
  }

  return <main style={{ maxWidth: 920, margin: "35px auto", padding: 22 }}>
    <a href="/" style={{ color: "#d7b56d" }}>← FM AYLA do‘koni</a>
    <h1 style={{ color: "#d7b56d", letterSpacing: 3 }}>ADMIN PANEL</h1>
    <p style={{ color: "#aaa" }}>{message}</p>
    {authenticated ? <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h2>Boshqaruv</h2><button onClick={logout} style={{ padding: 10 }}>Chiqish</button>
      </div>
      <h3>Buyurtmalar ({orders.length})</h3>
      {orders.length === 0 ? <p style={{ color: "#aaa" }}>Hozircha buyurtmalar yo‘q.</p> : orders.map(order =>
        <article key={order.id} style={{ border: "1px solid #514329", borderRadius: 12, padding: 14, marginBottom: 10 }}>
          <b>{order.customer_name}</b> · {order.phone}
          <p style={{ color: "#aaa", margin: "6px 0" }}>{order.region}, {order.district}</p>
          <p style={{ color: "#d7b56d" }}>{money(order.total_uzs)}</p>
          <small style={{ color: "#999" }}>{order.id}</small>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <select value={order.status} onChange={event => updateStatus(order.id, event.target.value)} style={{ padding: 9, background: "#171717", color: "white", border: "1px solid #66532f" }}>
              {statuses.map(status => <option key={status} value={status}>{status}</option>)}
            </select>
          </div>
        </article>
      )}
      <h3>Mahsulotlar ({products.length})</h3>
      {products.map(product => <div key={product.id} style={{ padding: 12, borderBottom: "1px solid #333" }}>{product.name} · {money(product.price_uzs)} · Omborda: {product.stock}</div>)}
      <p style={{ color: "#999", fontSize: 13 }}>Mahsulot qo‘shish va rasm yuklash boshqaruvi keyingi bosqichda ulanadi.</p>
    </> : <form onSubmit={login}>
      <label htmlFor="admin-password">Admin paroli</label>
      <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={200} style={{ display: "block", width: "100%", margin: "12px 0", padding: 14, background: "#181818", color: "white", border: "1px solid #66532f", borderRadius: 8 }} />
      <button disabled={loading} type="submit" style={{ padding: "12px 20px", background: "#d7b56d", border: 0, borderRadius: 8 }}>{loading ? "Tekshirilmoqda..." : "Kirish"}</button>
    </form>}
  </main>;
}
