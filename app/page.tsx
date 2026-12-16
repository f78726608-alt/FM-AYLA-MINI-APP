"use client";

import { useEffect, useMemo, useState } from "react";

declare global {
  interface Window { Telegram?: { WebApp?: { initData?: string; ready?: () => void; expand?: () => void } }; }
}
type Product = { id: string; name: string; description: string; price_uzs: number; image_urls: string[]; sizes: string[]; stock: number; category: string; rating_average?: number; rating_count?: number };
type CartLine = { product: Product; quantity: number; size: string };
type Order = { id: string; items: { name: string; quantity: number; size?: string }[]; total_uzs: number; status: string; created_at: string; receipt_url?: string | null };
type Review = { id: string; rating: number; comment: string; created_at: string };
const money = (value: number) => new Intl.NumberFormat("uz-UZ").format(value) + " so‘m";
const statuses: Record<string,string> = { pending: "To‘lov kutilmoqda", payment_review: "To‘lov tekshirilmoqda", confirmed: "Tasdiqlandi", shipped: "Jo‘natildi", delivered: "Yetkazildi", cancelled: "Bekor qilindi" };
const orderSteps = [
  { status: "pending", label: "Buyurtma qabul qilindi" },
  { status: "payment_review", label: "To‘lov tekshirilmoqda" },
  { status: "confirmed", label: "Buyurtma tasdiqlandi" },
  { status: "shipped", label: "Pochta orqali jo‘natildi" },
  { status: "delivered", label: "Yetkazib berildi" },
];
const inputStyle: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: 12, margin: "6px 0 13px", borderRadius: 9, border: "1px solid #66532f", background: "#171717", color: "#fff" };

export default function Home() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [tab, setTab] = useState("Barchasi");
  const [searchText, setSearchText] = useState("");
  const [activeCategory, setActiveCategory] = useState("Barchasi");
  const [initData, setInitData] = useState("");
  const [telegramName, setTelegramName] = useState("");
  const [authMessage, setAuthMessage] = useState("Telegram orqali ochilmoqda...");
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [showCheckout, setShowCheckout] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [region, setRegion] = useState("");
  const [district, setDistrict] = useState("");
  const [address, setAddress] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cartReady, setCartReady] = useState(false);
  const [reviewProduct, setReviewProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

  useEffect(() => {
    try {
      const storedCart = localStorage.getItem("fm-ayla-cart");
      const storedSaved = localStorage.getItem("fm-ayla-favorites");
      if (storedCart) setCart(JSON.parse(storedCart));
      if (storedSaved) setSaved(JSON.parse(storedSaved));
    } catch { /* Ignore damaged local browser storage and start with an empty cart. */ }
    setCartReady(true);
  }, []);

  useEffect(() => {
    if (!cartReady) return;
    localStorage.setItem("fm-ayla-cart", JSON.stringify(cart));
    localStorage.setItem("fm-ayla-favorites", JSON.stringify(saved));
  }, [cart, saved, cartReady]);

  useEffect(() => {
    fetch("/api/products").then(async response => {
      const data = await response.json();
      if (response.ok) setProducts(data.products || []);
      else setNotice(data.error || "Mahsulotlar yuklanmadi");
    }).catch(() => setNotice("Mahsulotlarni yuklashda internet xatosi")).finally(() => setLoadingProducts(false));
    const webApp = window.Telegram?.WebApp;
    if (!webApp?.initData) { setAuthMessage("Telegram ichidan ochilganda akkaunt ulanadi."); return; }
    setInitData(webApp.initData);
    webApp.ready?.(); webApp.expand?.();
    fetch("/api/telegram-auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initData: webApp.initData }) })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Kirish tasdiqlanmadi");
        const user = data.user as { first_name?: string; last_name?: string };
        setTelegramName([user.first_name, user.last_name].filter(Boolean).join(" "));
        setAuthMessage("Telegram akkaunt tasdiqlandi");
      }).catch(error => setAuthMessage(error instanceof Error ? error.message : "Kirishda xatolik"));
  }, []);

  const total = useMemo(() => cart.reduce((sum, line) => sum + line.product.price_uzs * line.quantity, 0), [cart]);
  const categories = ["Barchasi", ...Array.from(new Set(products.map(product => product.category).filter(Boolean)))];
  const visible = products.filter(product => {
    const matchesTab = tab !== "Sevimlilar" || saved.includes(product.id);
    const matchesCategory = activeCategory === "Barchasi" || product.category === activeCategory;
    const query = searchText.trim().toLocaleLowerCase("uz");
    const matchesSearch = !query || (product.name + " " + product.description + " " + product.category).toLocaleLowerCase("uz").includes(query);
    return matchesTab && matchesCategory && matchesSearch;
  }).slice(0, tab === "Yangi" ? 8 : undefined);
  function addToCart(product: Product, size = "") {
    if (product.sizes?.length && !size) { setNotice("Avval mahsulot o‘lchamini tanlang."); return; }
    setCart(current => {
      const found = current.find(line => line.product.id === product.id && line.size === size);
      if (found) return current.map(line => line === found ? { ...line, quantity: Math.min(10, line.quantity + 1) } : line);
      return [...current, { product, quantity: 1, size }];
    });
    setNotice("Mahsulot savatga qo‘shildi.");
  }
  function changeQuantity(index: number, delta: number) {
    setCart(current => current.map((line, i) => i === index ? { ...line, quantity: Math.max(1, Math.min(10, line.quantity + delta)) } : line));
  }
  async function loadOrders() {
    if (!initData) { setNotice("Buyurtmalarni ko‘rish uchun Telegram ichidan kiring."); return; }
    const response = await fetch("/api/orders/mine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initData }) });
    const data = await response.json();
    if (!response.ok) { setNotice(data.error || "Buyurtmalar yuklanmadi"); return; }
    setOrders(data.orders || []); setShowOrders(true);
  }
  async function checkout(event: React.FormEvent) {
    event.preventDefault();
    if (!initData) { setNotice("Buyurtma berish uchun Telegram Mini App ichidan oching."); return; }
    if (!cart.length) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        initData, customerName, phone, region, district, address, promoCode,
        items: cart.map(line => ({ productId: line.product.id, quantity: line.quantity, size: line.size || undefined })),
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Buyurtma yaratilmadi");
      setNotice("Buyurtma qabul qilindi! Raqami: " + data.order.id + ". Yakuniy summa: " + money(data.order.total_uzs) + ".");
      setCart([]); setShowCheckout(false); setPromoCode(""); await loadOrders();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Buyurtmada xatolik"); }
    finally { setBusy(false); }
  }
  async function openReviews(product: Product) {
    setReviewProduct(product); setReviews([]); setReviewComment(""); setReviewRating(5);
    try {
      const response = await fetch("/api/reviews?product_id=" + encodeURIComponent(product.id));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Sharhlar yuklanmadi");
      setReviews(data.reviews || []);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Sharhlarni yuklashda xatolik"); }
  }
  async function submitReview(event: React.FormEvent) {
    event.preventDefault();
    if (!reviewProduct || !initData) { setNotice("Sharh yozish uchun Telegram ichidan kiring."); return; }
    setReviewBusy(true);
    try {
      const response = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        initData, productId: reviewProduct.id, rating: reviewRating, comment: reviewComment,
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Sharh yuborilmadi");
      setReviews(current => [data.review, ...current.filter(item => item.id !== data.review.id)]);
      setReviewComment(""); setNotice("Sharhingiz saqlandi.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Sharh yuborishda xatolik"); }
    finally { setReviewBusy(false); }
  }
  async function uploadReceipt(orderId: string, file?: File) {
    if (!file || !initData) return;
    const form = new FormData(); form.append("initData", initData); form.append("orderId", orderId); form.append("receipt", file);
    const response = await fetch("/api/orders/receipt", { method: "POST", body: form });
    const data = await response.json();
    setNotice(response.ok ? "To‘lov cheki yuborildi. Admin tekshiradi." : (data.error || "Chek yuborilmadi"));
    if (response.ok) await loadOrders();
  }

  return <main className="wrap">
    <header className="top">
      <div><div className="logo">FM AYLA</div><div className="muted">Premium collection</div></div>
      <div className="muted" style={{ textAlign: "right" }}><div>{telegramName || "FM AYLA"}</div><small>{authMessage}</small></div>
    </header>
    <section className="hero">
      <span className="gold">YANGI MAVSUM • 2026</span>
      <h1>Uslubingiz — <span className="gold">sizning</span> hikoyangiz.</h1>
      <p className="muted">Har kun uchun nafis tanlov. FM AYLA kolleksiyasini kashf eting.</p>
      <button className="pill" onClick={() => document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" })}>Kolleksiyani ko‘rish</button>
    </section>
    {notice && <p role="status" className="gold" style={{ padding: 12, border: "1px solid #66532f", borderRadius: 10 }}>{notice}</p>}
    <section className="section" id="catalog">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <h2>Kolleksiya</h2>
        <div className="nav"><button onClick={() => { setShowOrders(false); setShowCheckout(false); setTab("Barchasi"); }}>Do‘kon</button><button onClick={() => setShowCheckout(true)}>Savat ({cart.reduce((s,l)=>s+l.quantity,0)})</button><button onClick={loadOrders}>Buyurtmalarim</button></div>
      </div>
      <div className="nav" style={{ marginTop: 10 }}>{["Barchasi","Yangi","Sevimlilar"].map(item => <button key={item} onClick={() => setTab(item)}>{item}</button>)}</div>
      <input aria-label="Mahsulot qidirish" placeholder="Mahsulot qidirish..." value={searchText} onChange={e => setSearchText(e.target.value)} style={inputStyle} />
      <div className="nav" style={{ marginTop: 6, flexWrap: "wrap" }}>{categories.map(category => <button key={category} onClick={() => setActiveCategory(category)} aria-pressed={activeCategory === category}>{category}</button>)}</div>
      {loadingProducts ? <p className="muted">Mahsulotlar yuklanmoqda...</p> : visible.length === 0 ? <p className="muted">Hozircha mahsulot yo‘q.</p> : <div className="grid" style={{ marginTop: 18 }}>
        {visible.map(product => <article className="product" key={product.id}>
          {product.image_urls?.[0] ? <img src={product.image_urls[0]} alt={product.name} style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 10 }} /> : <div className="photo">FM AYLA</div>}
          <p className="gold">{product.category}</p><h3>{product.name}</h3>
          <p className="muted">{product.description}</p>
          {product.rating_count ? <p className="gold" aria-label={`Reyting ${product.rating_average} / 5, ${product.rating_count} ta sharh`}>★ {product.rating_average} / 5 · {product.rating_count} ta sharh</p> : <p className="muted">Hali reyting yo‘q</p>}
          <p className="price">{money(product.price_uzs)}</p>
          {product.stock <= 0 ? <p className="muted">Hozircha mavjud emas</p> : <>
            {product.sizes?.length > 0 && <select id={"size-"+product.id} style={inputStyle} defaultValue=""><option value="" disabled>O‘lchamni tanlang</option>{product.sizes.map(size=><option key={size} value={size}>{size}</option>)}</select>}
            <div className="nav"><button onClick={() => addToCart(product, product.sizes?.length ? (document.getElementById("size-"+product.id) as HTMLSelectElement)?.value || "" : "")}>Savatga</button><button onClick={() => setSaved(current => current.includes(product.id) ? current.filter(id=>id!==product.id) : [...current,product.id])}>{saved.includes(product.id) ? "♥" : "♡"}</button></div>
            <button style={{ ...inputStyle, cursor: "pointer" }} onClick={() => openReviews(product)}>⭐ Sharhlar va reytinglar</button>
          </>}
        </article>)}
      </div>}
    </section>
    {reviewProduct && <section className="section" style={{ border: "1px solid #66532f", borderRadius: 14, padding: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <h2>{reviewProduct.name} — sharhlar</h2>
        <button onClick={() => setReviewProduct(null)}>Yopish</button>
      </div>
      {reviews.length === 0 ? <p className="muted">Hozircha sharh yo‘q.</p> : reviews.map(review => <article key={review.id} style={{ borderBottom: "1px solid #444", padding: "10px 0" }}>
        <p className="gold">{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</p>
        <p>{review.comment || "Izoh qoldirilmagan"}</p>
        <small className="muted">{new Date(review.created_at).toLocaleDateString("uz-UZ")}</small>
      </article>)}
      <form onSubmit={submitReview} style={{ marginTop: 18 }}>
        <label>Baholash
          <select value={reviewRating} onChange={e => setReviewRating(Number(e.target.value))} style={inputStyle}>
            {[5,4,3,2,1].map(value => <option key={value} value={value}>{value} / 5</option>)}
          </select>
        </label>
        <label>Izoh (ixtiyoriy)
          <textarea value={reviewComment} onChange={e => setReviewComment(e.target.value)} maxLength={1000} placeholder="Mahsulot haqida fikringiz..." style={{ ...inputStyle, minHeight: 80 }} />
        </label>
        <p className="muted">Sharh faqat mahsulot yetkazib berilgandan keyin yuboriladi.</p>
        <button className="pill" disabled={reviewBusy || !initData}>{reviewBusy ? "Yuborilmoqda..." : "Sharh yuborish"}</button>
      </form>
    </section>}
    {showCheckout && <section className="section" style={{ border: "1px solid #66532f", borderRadius: 14, padding: 18 }}>
      <h2>Savat va buyurtma</h2>
      {cart.length === 0 ? <p className="muted">Savat bo‘sh.</p> : cart.map((line,index)=><div key={line.product.id+line.size} style={{ display:"flex", justifyContent:"space-between", gap:10, alignItems:"center", borderBottom:"1px solid #333", padding:"10px 0" }}>
        <div><b>{line.product.name}</b><div className="muted">{line.size} · {money(line.product.price_uzs)}</div></div>
        <div className="nav"><button onClick={()=>changeQuantity(index,-1)}>−</button><span>{line.quantity}</span><button onClick={()=>changeQuantity(index,1)}>+</button><button onClick={()=>setCart(current=>current.filter((_,i)=>i!==index))}>×</button></div>
      </div>)}
      <h3>Jami: {money(total)}</h3>
      <form onSubmit={checkout}>
        <label>F.I.Sh<input required maxLength={120} value={customerName} onChange={e=>setCustomerName(e.target.value)} style={inputStyle}/></label>
        <label>Telefon<input required type="tel" maxLength={30} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+998..." style={inputStyle}/></label>
        <label>Viloyat<input required maxLength={100} value={region} onChange={e=>setRegion(e.target.value)} style={inputStyle}/></label>
        <label>Tuman/shahar<input required maxLength={100} value={district} onChange={e=>setDistrict(e.target.value)} style={inputStyle}/></label>
        <label>To‘liq manzil va pochta ma’lumotlari<textarea required maxLength={500} value={address} onChange={e=>setAddress(e.target.value)} style={{...inputStyle,minHeight:85}}/></label>
        <label>Promo-kod (ixtiyoriy)<input value={promoCode} onChange={e=>setPromoCode(e.target.value.toUpperCase())} maxLength={32} style={inputStyle}/></label>
        <p className="muted">To‘lov karta orqali o‘tkaziladi. Buyurtma yaratilgach, chekni “Buyurtmalarim” bo‘limidan yuborishingiz mumkin.</p>
        <button className="pill" disabled={busy || !cart.length}>{busy ? "Yuborilmoqda..." : "Buyurtmani tasdiqlash"}</button>
      </form>
    </section>}
    {showOrders && <section className="section" style={{ border: "1px solid #66532f", borderRadius: 14, padding: 18 }}>
      <h2>Buyurtmalarim</h2>
      {orders.length === 0 ? <p className="muted">Sizda hali buyurtmalar yo‘q.</p> : orders.map(order=><article key={order.id} style={{ borderBottom:"1px solid #444", padding:"14px 0" }}>
        <b>Buyurtma #{order.id.slice(0,8)}</b><p className="gold">{statuses[order.status] || order.status}</p>
        {order.status === "cancelled" ? <p className="muted">Bu buyurtma bekor qilingan.</p> : <ol style={{ display: "grid", gap: 7, paddingLeft: 22, margin: "10px 0" }}>
          {orderSteps.map((step, stepIndex) => {
            const currentIndex = orderSteps.findIndex(item => item.status === order.status);
            const complete = currentIndex >= stepIndex;
            return <li key={step.status} style={{ color: complete ? "#d6b46a" : "#888" }}>{complete ? "✓ " : "○ "}{step.label}</li>;
          })}
        </ol>}
        <p className="muted">{new Date(order.created_at).toLocaleString("uz-UZ")}</p>
        {(order.items || []).map((item,index)=><p key={index} className="muted">{item.name} × {item.quantity} {item.size ? "("+item.size+")" : ""}</p>)}
        <b>{money(order.total_uzs)}</b>
        {order.status === "pending" && <label style={{display:"block",marginTop:12}}>To‘lov chekini yuborish (JPG, PNG, WEBP yoki PDF)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>uploadReceipt(order.id,e.target.files?.[0])} style={inputStyle}/></label>}
      </article>)}
    </section>}
    <section className="section"><h2>Yetkazib berish</h2><p className="muted">Buyurtmalar O‘zbekiston pochtasi orqali yuboriladi. To‘lov karta orqali amalga oshiriladi va chek admin tomonidan tekshiriladi.</p></section>
    <section className="section"><h2>Sozlamalar</h2><p className="muted">FM AYLA do‘koni va boshqaruv bo‘limi.</p><a href="/admin" className="pill" style={{ display: "inline-block", textDecoration: "none" }}>Admin panel</a></section>
    <footer className="foot">© 2026 FM AYLA. Barcha huquqlar himoyalangan.</footer>
  </main>;
}
