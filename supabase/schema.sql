-- FM AYLA database foundation.
-- Run in Supabase SQL Editor. Service-role keys must remain server-side only.
create extension if not exists pgcrypto;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price_uzs bigint not null check (price_uzs >= 0),
  image_urls text[] not null default '{}',
  sizes text[] not null default '{}',
  stock integer not null default 0 check (stock >= 0),
  category text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  telegram_user_id text,
  customer_name text not null,
  phone text not null,
  region text not null,
  district text not null,
  address text not null,
  items jsonb not null,
  total_uzs bigint not null check (total_uzs >= 0),
  promo_code text,
  discount_uzs bigint not null default 0 check (discount_uzs >= 0),
  receipt_url text,
  status text not null default 'pending'
    check (status in ('pending','payment_review','confirmed','shipped','delivered','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  telegram_user_id text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists reviews_one_per_user_product
  on public.reviews(product_id, telegram_user_id);

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  discount_percent integer not null check (discount_percent between 1 and 100),
  active boolean not null default true,
  expires_at timestamptz
);

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.reviews enable row level security;
alter table public.promo_codes enable row level security;

drop policy if exists "Anyone can view active products" on public.products;
create policy "Anyone can view active products" on public.products
  for select to anon, authenticated using (active = true);

-- No public write/read policies are granted for orders, reviews, or promo codes.
-- Implement authenticated server routes and strict admin checks before exposing them.
-- Use Supabase service-role credentials only in server-side code, never in browser code.


-- Storage buckets used by the server-side upload routes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('payment-receipts', 'payment-receipts', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage access is intentionally not granted to anonymous clients.
-- Uploads are performed only by server routes after admin/Telegram validation.
