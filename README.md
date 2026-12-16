# FM AYLA Telegram Mini App

Uzbek tilidagi qora-oltin dizayndagi FM AYLA kiyim do‘koni. Ilova Next.js, Telegram Mini App SDK va Supabase asosida ishlab chiqilmoqda.

## GitHub'dagi mavjud funksiyalar

### Mijozlar
- Telegram initData imzosini serverda tekshirish.
- Supabase'dan faol mahsulotlar katalogini olish.
- Mahsulot qidiruvi va dinamik kategoriya filtrlari.
- Mahsulot kartalarida o‘rtacha reyting va sharhlar soni.
- Sevimlilar va brauzerda saqlanadigan savat.
- O‘lcham va miqdor bilan buyurtma yaratish.
- Serverda narxni qayta hisoblash va promo-kodni tekshirish.
- Buyurtmalar tarixini va holatini ko‘rish, yetkazib berish bosqichlarini kuzatish.
- To‘lov chekini JPG, PNG, WEBP yoki PDF ko‘rinishida yuborish.
- Yetkazib berilgan mahsulotga 1–5 yulduzli baho va sharh qoldirish.

### Admin
- HttpOnly imzolangan sessiya bilan admin kirishi.
- Buyurtmalar holatini boshqarish.
- Mahsulot qo‘shish, tahrirlash va katalogdan yashirish.
- Mahsulot rasmlarini server orqali yuklash.
- Promo-kod yaratish va faollashtirish/o‘chirish.
- Mijoz sharhlarini ko‘rish va moderator sifatida o‘chirish.

### Server va ma’lumotlar bazasi
- Supabase RLS va server tomonda service-role ishlatish.
- Buyurtma yozish va ombor sonini kamaytirish bitta atomik SQL funksiyasida; SQL darajasida miqdor va summa tekshiruvi.
- Buyurtma holatlari faqat ruxsat etilgan ketma-ketlikda o‘zgaradi.
- Buyurtmani ruxsat etilgan bosqichlarda bekor qilganda ombor zaxirasini tranzaksiyada qaytarish.
- Yuklangan chek va mahsulot rasmlarining fayl imzosi tekshiriladi; chek ombor yo‘li mijoz API javobida berilmaydi.
- Telegram orqali admin buyurtma xabarnomasi va buyurtma holati o‘zgarganda mijozga xabar (bot ruxsat berganida).
- To‘lov cheklari uchun private Storage bucket.

## Namuna kiyimlar
1. Avval `supabase/schema.sql` faylini Supabase SQL Editor'da bajaring.
2. Keyin `supabase/sample-products.sql` faylini ham SQL Editor'da bajaring.
3. Katalogda 3 ta namuna mahsulot paydo bo‘ladi: qora ko‘ylak, bej kardigan va klassik shim. Narx va qoldiqni admin panelidan o‘zgartirish, rasmlarni esa telefon galereyasidan yuklash mumkin.
4. Tekshirish uchun `supabase/verify-setup.sql` faylini bajaring. Natijadagi barcha `ok` qiymatlari `true` bo‘lishi kerak.

## Supabase sozlash
FM-AYLA uchun Supabase loyihasi allaqachon yaratildi va sozlandi:
- Project ref: `aobnksgvcgyehbuykkly`
- Region: `ap-south-1`
- Jadvallar, RPC funksiyalar, RLS va ikkala Storage bucket o‘rnatilgan.
- 3 ta namuna mahsulot qo‘shilgan.
- `supabase/verify-setup.sql` tekshiruvining 13 bandi ham `true` qaytargan.

Agar bazani boshqa loyiha yoki muhitda qayta tiklash kerak bo‘lsa, avval `supabase/schema.sql`, keyin `supabase/sample-products.sql` faylini bajaring.

## Environment variables
`.env.example` dagi quyidagi qiymatlar kerak:
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- SUPABASE_SERVICE_ROLE_KEY
- TELEGRAM_BOT_TOKEN
- TELEGRAM_ADMIN_CHAT_ID (ixtiyoriy, admin bildirishnomasi uchun)
- ADMIN_PASSWORD_HASH
- ADMIN_SESSION_SECRET

Admin paroli oddiy matn ko‘rinishida saqlanmaydi; ADMIN_PASSWORD_HASH uchun salt:hexhash formatidagi scrypt xeshi kerak. Kuchli, boshqa joyda ishlatilmagan parol tanlang.

Admin uchun maxfiy qiymatlarni xavfsiz yaratish (Windows PowerShell/Terminal, loyiha papkasida):
```powershell
node scripts/generate-admin-secrets.mjs
```
Skript parolni terminalda ko‘rsatmasdan qabul qiladi va `ADMIN_PASSWORD_HASH` hamda `ADMIN_SESSION_SECRET` qiymatlarini chiqaradi. Ularni faqat Vercel Project Settings → Environment Variables bo‘limiga kiriting; chatga yoki GitHub'ga yubormang.

## Lokal ishga tushirish
Node.js 20 yoki yangiroq versiya:
```bash
npm install
npm run dev
```

Production build:
```bash
npm run build
```

## Hozirgi holat va qolgan ishlar
Supabase bazasi yaratildi, SQL sxemasi qo‘llandi va 13 ta tekshiruv muvaffaqiyatli o‘tdi. GitHub Actions build tekshiruvlari ham muvaffaqiyatli.

Vercel loyihasi yaratildi: `fm-ayla-mini-app` (`prj_kHuYleios0BGn6T7e2tOtZZT4Cr1`). Supabase URL va public anon key Production/Preview/Development muhitlariga kiritildi.

Hali bajarilmagan:
- Vercel akkauntiga GitHub Login Connection qo‘shish, so‘ng repozitoriyani ulash va production deploy (hozir GitHub login connection yo‘qligi sabab ulash rad etildi).
- `SUPABASE_SERVICE_ROLE_KEY`, admin parol xeshi va sessiya sirini Vercel server environment variables'ga xavfsiz kiritish.
- Telegram bot tokeni va admin chat ID'ni sozlash.
- Haqiqiy Telegram Mini App orqali buyurtma, chek, xabarnoma va admin oqimini end-to-end sinash.

**Maxfiy ma'lumotlarni chat yoki GitHub'ga yubormang.** Service-role key, Telegram bot tokeni, admin xeshi va sessiya siri faqat Vercel server environment variables'da saqlanadi.
