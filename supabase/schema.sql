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


-- Atomic order creation: reserve inventory and create the order in one transaction.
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
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;
  if p_total_uzs is null or p_total_uzs < 0 or p_discount_uzs is null or p_discount_uzs < 0 then
    raise exception 'invalid_order_amount';
  end if;

  -- Lock and decrement each product; any failure rolls back the entire function.
  for item in
    select value from jsonb_array_elements(p_items)
    order by (value->>'product_id')
  loop
    if coalesce(item->>'product_id','') !~* '^[0-9a-f-]{36}
       set stock = stock - (item->>'quantity')::integer
     where id = (item->>'product_id')::uuid
       and active = true
       and stock >= (item->>'quantity')::integer;
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'insufficient_stock:%', item->>'product_id';
    end if;
  end loop;

  insert into public.orders (
    telegram_user_id, customer_name, phone, region, district, address,
    items, total_uzs, promo_code, discount_uzs, status
  ) values (
    p_telegram_user_id, p_customer_name, p_phone, p_region, p_district, p_address,
    p_items, p_total_uzs, p_promo_code, p_discount_uzs, 'pending'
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


-- Update order status safely; return reserved stock when an eligible order is cancelled.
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

       or coalesce(item->>'quantity','') !~ '^[0-9]+
       set stock = stock - (item->>'quantity')::integer
     where id = (item->>'product_id')::uuid
       and active = true
       and stock >= (item->>'quantity')::integer;
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'insufficient_stock:%', item->>'product_id';
    end if;
  end loop;

  insert into public.orders (
    telegram_user_id, customer_name, phone, region, district, address,
    items, total_uzs, promo_code, discount_uzs, status
  ) values (
    p_telegram_user_id, p_customer_name, p_phone, p_region, p_district, p_address,
    p_items, p_total_uzs, p_promo_code, p_discount_uzs, 'pending'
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


-- Update order status safely; return reserved stock when an eligible order is cancelled.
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

       or (item->>'quantity')::integer < 1
       or (item->>'quantity')::integer > 10 then
      raise exception 'invalid_items';
    end if;

    update public.products
       set stock = stock - (item->>'quantity')::integer
     where id = (item->>'product_id')::uuid
       and active = true
       and stock >= (item->>'quantity')::integer;
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'insufficient_stock:%', item->>'product_id';
    end if;
  end loop;

  insert into public.orders (
    telegram_user_id, customer_name, phone, region, district, address,
    items, total_uzs, promo_code, discount_uzs, status
  ) values (
    p_telegram_user_id, p_customer_name, p_phone, p_region, p_district, p_address,
    p_items, p_total_uzs, p_promo_code, p_discount_uzs, 'pending'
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


-- Update order status safely; return reserved stock when an eligible order is cancelled.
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
