-- Run after schema.sql and sample-products.sql to verify the Supabase setup.
select 'products table' as check_name, to_regclass('public.products') is not null as ok
union all
select 'orders table', to_regclass('public.orders') is not null
union all
select 'reviews table', to_regclass('public.reviews') is not null
union all
select 'promo_codes table', to_regclass('public.promo_codes') is not null
union all
select 'create_order_with_stock RPC',
  to_regprocedure('public.create_order_with_stock(text,text,text,text,text,text,jsonb,bigint,text,bigint)') is not null
union all
select 'admin_update_order_status RPC',
  to_regprocedure('public.admin_update_order_status(uuid,text)') is not null
union all
select 'product-images bucket',
  exists (select 1 from storage.buckets where id = 'product-images' and public = true)
union all
select 'payment-receipts private bucket',
  exists (select 1 from storage.buckets where id = 'payment-receipts' and public = false)
union all
select 'products RLS enabled',
  (select relrowsecurity from pg_class where oid = 'public.products'::regclass)
union all
select 'orders RLS enabled',
  (select relrowsecurity from pg_class where oid = 'public.orders'::regclass)
union all
select 'reviews RLS enabled',
  (select relrowsecurity from pg_class where oid = 'public.reviews'::regclass)
union all
select 'promo_codes RLS enabled',
  (select relrowsecurity from pg_class where oid = 'public.promo_codes'::regclass)
union all
select 'at least 3 sample products',
  (select count(*) >= 3 from public.products where name in (
    'Klassik qora ko''ylak', 'Yumshoq bej kardigan', 'Keng bichimli klassik shim'
  ));
