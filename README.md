# FM AYLA Telegram Mini App

Uzbek tilidagi premium ayollar kiyimlari do‘koni uchun Next.js loyihasi.

## Hozir mavjud
- Qora va oltin rangli boshlang‘ich vitrina.
- Katalog, mahsulot kartalari, sevimlilar va vaqtinchalik savat holati.
- Telegram Mini App SDK ulanishi.
- Serverda Telegram `initData` imzosini tekshiruvchi endpoint: `POST /api/telegram-auth`.
- Supabase uchun boshlang‘ich jadval va Row Level Security (RLS) sozlamalari.

## Hali bajarilmagan
- Supabase loyihasini ulash va Storage sozlash.
- Mahsulotlarni bazadan yuklash va admin boshqaruvi.
- Buyurtma yaratish, chek yuklash va admin tomonidan to‘lovni tasdiqlash.
- Buyurtma tarixi va holatini kuzatish.
- Telegram bot orqali admin xabarnomalari.
- Promo-kodlar va sharhlarni boshqarish.
- Telegram bot tokeni bilan haqiqiy sinov va Vercel production deploy.

## Ishga tushirish
1. Node.js 20 yoki undan yangisini o‘rnating.
2. `npm install`
3. `.env.example` faylidan `.env.local` yarating va server maxfiy sozlamalarini kiriting.
4. `npm run dev`

## Environment variables
- `TELEGRAM_BOT_TOKEN` — faqat server muhitida.
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — public anon key.
- `SUPABASE_SERVICE_ROLE_KEY` — faqat serverda saqlanadi, hech qachon brauzerga berilmaydi.

Telegram auth endpoint bot token sozlanmaguncha 503 qaytaradi. Mini App ma’lumotlari serverda tekshiriladi; frontend yuborgan foydalanuvchi identifikatoriga ko‘r-ko‘rona ishonilmaydi.

**Eslatma:** bu ishlab chiqilayotgan boshlang‘ich versiya, production uchun tayyor do‘kon emas. Maxfiy token va parollarni GitHub’ga joylamang.
