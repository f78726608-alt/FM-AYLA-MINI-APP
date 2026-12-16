"use client";

import { useEffect, useState } from "react";

type Order = { id: string; customer_name: string; phone: string; region: string; district: string; address: string; items: { name: string; quantity: number; size?: string | null }[]; total_uzs: number; status: string; created_at: string; receipt_signed_url?: string | null };
type Product = { id: string; name: string; description: string; price_uzs: number; stock: number; active: boolean; category: string; sizes: string[]; image_urls: string[] };
type Promo = { id: string; code: string; discount_percent: number; active: boolean; expires_at: string | null };
type Review = { id: string; product_id: string; rating: number; comment: string; created_at: string };
const money = (value: number) => new Intl.NumberFormat("uz-UZ").format(value) + " so‘m";
const statuses: Record<string, string> = {
  pending: "To‘lov kutilmoqda",
  payment_review: "To‘lov tekshirilmoqda",
  confirmed: "Tasdiqlandi",
  shipped: "Jo‘natildi",
  delivered: "Yetkazildi",
  cancelled: "Bekor qilindi",
};
const field: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", margin: "7px 0 14px", padding: 12, background: "#181818", color: "white", border: "1px solid #66532f", borderRadius: 8 };

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [message, setMessage] = useState("Tekshirilmoqda...");
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [promoCode, setPromoCode] = useState("");
  const [promoDiscount, setPromoDiscount] = useState("10");
  const [promoExpiry, setPromoExpiry] = useState("");
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [sizes, setSizes] = useState("");
  const [stock, setStock] = useState("0");
  const [image, setImage] = useState<File | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  async function loadData() {
    const [orderResponse, productResponse] = await Promise.all([
      fetch("/api/admin/orders", { cache: "no-store" }),
      fetch("/api/admin/products", { cache: "no-store" }),
    ]);
    if (orderResponse.ok) setOrders((await orderResponse.json()).orders || []);
    if (productResponse.ok) setProducts((await productResponse.json()).products || []);
    const [promoResponse, reviewResponse] = await Promise.all([
      fetch("/api/admin/promos", { cache: "no-store" }),
      fetch("/api/admin/reviews", { cache: "no-store" }),
    ]);
    if (promoResponse.ok) setPromos((await promoResponse.json()).promos || []);
    if (reviewResponse.ok) setReviews((await reviewResponse.json()).reviews || []);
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
      const response = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Kirish amalga oshmadi");
      setPassword(""); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Xatolik"); }
    finally { setLoading(false); }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false); setMessage("Tizimdan chiqildi."); setOrders([]); setProducts([]); setPromos([]); setReviews([]);
  }

  async function updateStatus(id: string, status: string) {
    const response = await fetch("/api/admin/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(data.error || "Buyurtma holatini yangilab bo‘lmadi."); await loadData(); return; }
    setMessage(status === "cancelled" ? "Buyurtma bekor qilindi, ombor soni tiklandi." : "Buyurtma holati yangilandi.");
    await loadData();
  }

  function startEdit(product: Product) {
    setEditing(product); setName(product.name); setDescription(product.description || "");
    setPrice(String(product.price_uzs)); setCategory(product.category);
    setSizes((product.sizes || []).join(", ")); setStock(String(product.stock)); setImage(null);
    document.getElementById("product-form")?.scrollIntoView({ behavior: "smooth" });
  }

  function resetForm() {
    setEditing(null); setName(""); setDescription(""); setPrice(""); setCategory("");
    setSizes(""); setStock("0"); setImage(null);
  }

  async function saveProduct(event: React.FormEvent) {
    event.preventDefault(); setSavingProduct(true); setMessage("");
    try {
      let imageUrls = editing?.image_urls || [];
      if (image) {
        const form = new FormData(); form.append("image", image);
        const upload = await fetch("/api/admin/products/upload", { method: "POST", body: form });
        const uploaded = await upload.json();
        if (!upload.ok) throw new Error(uploaded.error || "Rasm yuklanmadi");
        imageUrls = [...imageUrls, uploaded.url].slice(-8);
      }
      const payload = {
        name, description, price_uzs: Number(price), category,
        sizes: sizes.split(",").map(value => value.trim()).filter(Boolean),
        stock: Number(stock), image_urls: imageUrls,
      };
      const response = await fetch("/api/admin/products", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...payload, id: editing.id } : payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Mahsulot saqlanmadi");
      setMessage(editing ? "Mahsulot yangilandi." : "Yangi mahsulot qo‘shildi.");
      resetForm(); await loadData();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Mahsulotni saqlashda xatolik"); }
    finally { setSavingProduct(false); }
  }

  async function hideProduct(product: Product) {
    if (!window.confirm(product.name + " mahsulotini katalogdan yashiraymi?")) return;
    const response = await fetch("/api/admin/products", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: product.id }) });
    if (!response.ok) { setMessage("Mahsulotni yashirib bo‘lmadi."); return; }
    setMessage("Mahsulot katalogdan yashirildi."); await loadData();
  }

  return <main style={{ maxWidth: 920, margin: "35px auto", padding: 22, color: "#eee" }}>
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
          <p style={{ color: "#aaa", margin: "6px 0" }}>{order.address}</p>
          {(order.items || []).map((item, index) => <p key={index} style={{ color: "#bbb", margin: "4px 0" }}>{item.name} × {item.quantity}{item.size ? " · " + item.size : ""}</p>)}
          <p style={{ color: "#d7b56d" }}>{money(order.total_uzs)}</p>
          {order.receipt_signed_url ? <p><a href={order.receipt_signed_url} target="_blank" rel="noreferrer" style={{ color: "#d7b56d" }}>To‘lov chekini ko‘rish (10 daqiqalik havola)</a></p> : <p style={{ color: "#888" }}>To‘lov cheki hali yuborilmagan.</p>}
          <small style={{ color: "#999" }}>{order.id}</small>
          <div style={{ marginTop: 10 }}>
            <select value={order.status} onChange={event => updateStatus(order.id, event.target.value)} style={field}>
              {Object.entries(statuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </div>
        </article>
      )}
      <section id="product-form" style={{ marginTop: 34, border: "1px solid #514329", borderRadius: 14, padding: 18 }}>
        <h3>{editing ? "Mahsulotni tahrirlash" : "Yangi mahsulot qo‘shish"}</h3>
        <form onSubmit={saveProduct}>
          <label>Mahsulot nomi<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} style={field} /></label>
          <label>Tavsif<textarea maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} style={{ ...field, minHeight: 80 }} /></label>
          <label>Narxi (so‘m)<input required type="number" min="0" step="1" value={price} onChange={e => setPrice(e.target.value)} style={field} /></label>
          <label>Kategoriya<input required maxLength={80} value={category} onChange={e => setCategory(e.target.value)} placeholder="Ko‘ylaklar" style={field} /></label>
          <label>O‘lchamlar (vergul bilan)<input value={sizes} onChange={e => setSizes(e.target.value)} placeholder="S, M, L, XL" style={field} /></label>
          <label>Ombordagi soni<input required type="number" min="0" max="100000" step="1" value={stock} onChange={e => setStock(e.target.value)} style={field} /></label>
          <label>Mahsulot rasmi (JPG, PNG yoki WEBP, 5 MB gacha)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setImage(e.target.files?.[0] || null)} style={{ ...field, padding: 8 }} /></label>
          {editing?.image_urls?.[0] && <p style={{ color: "#aaa", fontSize: 13 }}>Hozirgi rasm saqlanadi; yangi rasm tanlasangiz qo‘shiladi.</p>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button disabled={savingProduct} type="submit" style={{ padding: "12px 20px", background: "#d7b56d", border: 0, borderRadius: 8, color: "#17130b" }}>{savingProduct ? "Saqlanmoqda..." : editing ? "O‘zgarishlarni saqlash" : "Mahsulot qo‘shish"}</button>
            {editing && <button type="button" onClick={resetForm} style={{ padding: 12 }}>Bekor qilish</button>}
          </div>
        </form>
      </section>
      <section style={{ marginTop: 30, border: "1px solid #514329", borderRadius: 14, padding: 18 }}>
        <h3>Promo-kodlar</h3>
        <form onSubmit={async event => {
          event.preventDefault();
          const response = await fetch("/api/admin/promos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: promoCode, discount_percent: Number(promoDiscount), expires_at: promoExpiry ? new Date(promoExpiry).toISOString() : null }) });
          const data = await response.json();
          if (!response.ok) { setMessage(data.error || "Promo-kod qo‘shilmadi"); return; }
          setPromoCode(""); setPromoExpiry(""); setMessage("Promo-kod yaratildi."); await loadData();
        }}>
          <label>Promo-kod<input required maxLength={32} value={promoCode} onChange={e => setPromoCode(e.target.value.toUpperCase())} placeholder="AYLA10" style={field} /></label>
          <label>Chegirma foizi<input required type="number" min="1" max="100" value={promoDiscount} onChange={e => setPromoDiscount(e.target.value)} style={field} /></label>
          <label>Amal qilish muddati (ixtiyoriy)<input type="datetime-local" value={promoExpiry} onChange={e => setPromoExpiry(e.target.value)} style={field} /></label>
          <button type="submit" style={{ padding: 11, background: "#d7b56d", border: 0, borderRadius: 8 }}>Promo-kod yaratish</button>
        </form>
        {promos.map(promo => <div key={promo.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: 10, borderBottom: "1px solid #333" }}>
          <span><b>{promo.code}</b> · {promo.discount_percent}% · {promo.active ? "Faol" : "O‘chiq"}</span>
          <button onClick={async () => { const response = await fetch("/api/admin/promos", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: promo.id, active: !promo.active }) }); if (response.ok) await loadData(); else setMessage("Promo-kod holatini o‘zgartirib bo‘lmadi."); }} style={{ padding: 8 }}>{promo.active ? "O‘chirish" : "Yoqish"}</button>
        </div>)}
      </section>
      <section style={{ marginTop: 30, border: "1px solid #514329", borderRadius: 14, padding: 18 }}>
        <h3>Mijozlar sharhlari ({reviews.length})</h3>
        {reviews.length === 0 ? <p style={{ color: "#aaa" }}>Hozircha sharhlar yo‘q.</p> : reviews.map(review => {
          const product = products.find(item => item.id === review.product_id);
          return <article key={review.id} style={{ padding: 12, borderBottom: "1px solid #333" }}>
            <b>{product?.name || "Mahsulot"}</b>
            <p style={{ color: "#d7b56d", margin: "5px 0" }}>{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</p>
            <p style={{ color: "#bbb" }}>{review.comment || "Izoh qoldirilmagan"}</p>
            <small style={{ color: "#888" }}>{new Date(review.created_at).toLocaleDateString("uz-UZ")}</small>
            <div><button onClick={async () => {
              if (!window.confirm("Ushbu sharhni o‘chirasizmi?")) return;
              const response = await fetch("/api/admin/reviews", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: review.id }) });
              const data = await response.json().catch(() => ({}));
              if (!response.ok) { setMessage(data.error || "Sharh o‘chirilmadi."); return; }
              setMessage("Sharh o‘chirildi."); await loadData();
            }} style={{ padding: 8, marginTop: 8 }}>Sharhni o‘chirish</button></div>
          </article>;
        })}
      </section>
      <h3 style={{ marginTop: 30 }}>Mahsulotlar ({products.length})</h3>
      {products.map(product => <article key={product.id} style={{ padding: 13, borderBottom: "1px solid #333", display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div><b>{product.name}</b><div style={{ color: "#aaa", fontSize: 13 }}>{money(product.price_uzs)} · Omborda: {product.stock} · {product.active ? "Faol" : "Yashirilgan"}</div></div>
        <div style={{ display: "flex", gap: 8 }}><button onClick={() => startEdit(product)} style={{ padding: 9 }}>Tahrirlash</button>{product.active && <button onClick={() => hideProduct(product)} style={{ padding: 9 }}>Yashirish</button>}</div>
      </article>)}
    </> : <form onSubmit={login}>
      <label htmlFor="admin-password">Admin paroli</label>
      <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={200} style={field} />
      <button disabled={loading} type="submit" style={{ padding: "12px 20px", background: "#d7b56d", border: 0, borderRadius: 8 }}>{loading ? "Tekshirilmoqda..." : "Kirish"}</button>
    </form>}
  </main>;
}
