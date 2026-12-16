"use client";

import { useEffect, useState } from "react";

declare global {
  interface Window {
    Telegram?: { WebApp?: { initData?: string; ready?: () => void; expand?: () => void } };
  }
}

const products = [
  { id: 1, name: "Klassik ko‘ylak", price: "189 000 so‘m", tag: "Yangi" },
  { id: 2, name: "Elegant kostyum", price: "329 000 so‘m", tag: "Top" },
  { id: 3, name: "Kundalik sumka", price: "219 000 so‘m", tag: "Yangi" },
  { id: 4, name: "Minimalist kardigan", price: "249 000 so‘m", tag: "Chegirma" },
];

export default function Home() {
  const [tab, setTab] = useState("Barchasi");
  const [cart, setCart] = useState<number[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [telegramName, setTelegramName] = useState("");
  const [authMessage, setAuthMessage] = useState("Telegram orqali ochilmoqda...");

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp?.initData) {
      setAuthMessage("Telegram ichidan ochilganda akkaunt ulanadi.");
      return;
    }
    webApp.ready?.();
    webApp.expand?.();
    fetch("/api/telegram-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData: webApp.initData }),
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Kirish tasdiqlanmadi");
        const user = data.user as { first_name?: string; last_name?: string };
        setTelegramName([user.first_name, user.last_name].filter(Boolean).join(" "));
        setAuthMessage("Telegram akkaunt tasdiqlandi");
      })
      .catch(error => setAuthMessage(error instanceof Error ? error.message : "Kirishda xatolik"));
  }, []);

  const visible = tab === "Sevimlilar"
    ? products.filter(product => saved.includes(product.id))
    : tab === "Yangi"
      ? products.filter(product => product.tag === "Yangi")
      : products;

  return (
    <main className="wrap">
      <header className="top">
        <div><div className="logo">FM AYLA</div><div className="muted">Premium collection</div></div>
        <div className="muted" style={{ textAlign: "right" }}>
          <div>{telegramName || "FM AYLA"}</div><small>{authMessage}</small>
        </div>
      </header>
      <section className="hero">
        <span className="gold">YANGI MAVSUM • 2026</span>
        <h1>Uslubingiz — <span className="gold">sizning</span> hikoyangiz.</h1>
        <p className="muted">Har kun uchun nafis tanlov. FM AYLA kolleksiyasini kashf eting.</p>
        <button className="pill" onClick={() => document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" })}>Kolleksiyani ko‘rish</button>
      </section>
      <section className="section" id="catalog">
        <h2>Kolleksiya</h2>
        <div className="nav">
          {["Barchasi", "Yangi", "Sevimlilar"].map(item => <button key={item} onClick={() => setTab(item)}>{item}</button>)}
          <button onClick={() => alert("Savatdagi mahsulotlar: " + cart.length)}>Savat ({cart.length})</button>
        </div>
        <div className="grid" style={{ marginTop: 18 }}>
          {visible.map(product => (
            <article className="product" key={product.id}>
              <div className="photo">FM AYLA</div>
              <p className="gold">{product.tag}</p>
              <h3>{product.name}</h3>
              <p className="price">{product.price}</p>
              <div className="nav">
                <button onClick={() => setCart(current => [...current, product.id])}>Savatga</button>
                <button onClick={() => setSaved(current => current.includes(product.id) ? current.filter(id => id !== product.id) : [...current, product.id])}>{saved.includes(product.id) ? "♥" : "♡"}</button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <h2>Yetkazib berish</h2>
        <p className="muted">Buyurtmalar O‘zbekiston pochtasi orqali yuborilishi rejalashtirilgan. Buyurtma va to‘lov tasdig‘i keyingi bosqichda ulanadi.</p>
      </section>
      <footer className="foot">© 2026 FM AYLA. Barcha huquqlar himoyalangan.</footer>
    </main>
  );
}
