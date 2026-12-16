-- FM AYLA database foundation.
-- Run the whole file in Supabase SQL Editor.
-- Keep Supabase service-role credentials server-side only.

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
  items jsonb not null check (jsonb_typeof(items) = 'array'),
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
  comment text not null default '' check (char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);

create unique index if not exists reviews_one_per_user_product
  on public.reviews(product_id, telegram_user_id);

-- Indexes for storefront sorting, customer order history, and review lookup.
create index if not exists products_active_created_at_idx
  on public.products(active, created_at desc);
create index if not exists orders_telegram_created_at_idx
  on public.orders(telegram_user_id, created_at desc);
create index if not exists orders_created_at_idx
  on public.orders(created_at desc);
create index if not exists reviews_product_created_at_idx
  on public.reviews(product_id, created_at desc);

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

-- Private customer/order/review/promo data has no direct public RLS policies.
-- Server routes use the service-role key only after Telegram/admin verification.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('payment-receipts', 'payment-receipts', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Atomically reserve stock and create an order.
create or replace function public.create_order_with_stock(
  p_telegram_user_id text,
  p_customer_name text,
  p_phone text,
  p_region text,
  p_district text,
  p_address text,
  p_items jsonb,
  p_total_uzs bigint,
  p_promo_code text default null,
  p_discount_uzs bigint default 0
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  changed integer;
  created_order public.orders%rowtype;
  product_uuid uuid;
  item_quantity integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;
  if p_total_uzs is null or p_total_uzs < 0
     or p_discount_uzs is null or p_discount_uzs < 0 then
    raise exception 'invalid_order_amount';
  end if;
  if coalesce(length(trim(p_customer_name)), 0) not between 1 and 120
     or coalesce(length(trim(p_phone)), 0) not between 1 and 30
     or coalesce(length(trim(p_region)), 0) not between 1 and 100
     or coalesce(length(trim(p_district)), 0) not between 1 and 100
     or coalesce(length(trim(p_address)), 0) not between 1 and 500 then
    raise exception 'invalid_customer_details';
  end if;

  -- Stable order reduces deadlock risk when multiple customers order together.
  for item in
    select value from jsonb_array_elements(p_items)
    order by value->>'product_id', value->>'size'
  loop
    if coalesce(item->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(item->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'invalid_items';
    end if;
    product_uuid := (item->>'product_id')::uuid;
    item_quantity := (item->>'quantity')::integer;
    if item_quantity < 1 or item_quantity > 10 then
      raise exception 'invalid_items';
    end if;

    update public.products
       set stock = stock - item_quantity
     where id = product_uuid
       and active = true
       and stock >= item_quantity;
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'insufficient_stock:%', item->>'product_id';
    end if;
  end loop;

  insert into public.orders (
    telegram_user_id, customer_name, phone, region, district, address,
    items, total_uzs, promo_code, discount_uzs, status
  ) values (
    p_telegram_user_id, trim(p_customer_name), trim(p_phone), trim(p_region),
    trim(p_district), trim(p_address), p_items, p_total_uzs,
    p_promo_code, p_discount_uzs, 'pending'
  ) returning * into created_order;

  return jsonb_build_object(
    'id', created_order.id,
    'total_uzs', created_order.total_uzs,
    'status', created_order.status
  );
end;
$$;

revoke all on function public.create_order_with_stock(text,text,text,text,text,text,jsonb,bigint,text,bigint) from public, anon, authenticated;
grant execute on function public.create_order_with_stock(text,text,text,text,text,text,jsonb,bigint,text,bigint) to service_role;

-- Safely change order state and restore reserved stock when cancellation is allowed.
create or replace function public.admin_update_order_status(
  p_order_id uuid,
  p_status text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_order public.orders%rowtype;
  item jsonb;
begin
  if p_status not in ('pending','payment_review','confirmed','shipped','delivered','cancelled') then
    raise exception 'invalid_status';
  end if;

  select * into current_order
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if current_order.status = 'cancelled' and p_status <> 'cancelled' then
    raise exception 'cancelled_order_cannot_be_reopened';
  end if;

  if current_order.status <> p_status and not (
    (current_order.status = 'pending' and p_status in ('payment_review','cancelled')) or
    (current_order.status = 'payment_review' and p_status in ('confirmed','cancelled')) or
    (current_order.status = 'confirmed' and p_status in ('shipped','cancelled')) or
    (current_order.status = 'shipped' and p_status = 'delivered')
  ) then
    raise exception 'invalid_order_status_transition';
  end if;

  if p_status = 'cancelled' and current_order.status <> 'cancelled' then
    if current_order.status not in ('pending','payment_review','confirmed') then
      raise exception 'order_cannot_be_cancelled_at_this_stage';
    end if;
    for item in select value from jsonb_array_elements(current_order.items)
    loop
      update public.products
         set stock = stock + (item->>'quantity')::integer
       where id = (item->>'product_id')::uuid;
    end loop;
  end if;

  update public.orders set status = p_status where id = p_order_id;
  return jsonb_build_object('id', p_order_id, 'status', p_status);
end;
$$;

revoke all on function public.admin_update_order_status(uuid,text) from public, anon, authenticated;
grant execute on function public.admin_update_order_status(uuid,text) to service_role;
