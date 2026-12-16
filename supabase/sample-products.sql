-- FM AYLA: sample clothing products for the first catalog preview.
-- Run this AFTER supabase/schema.sql in Supabase SQL Editor.
-- These rows are inserted only when a product with the same name/category is absent.
-- Upload real product photos later from the admin panel.

insert into public.products (name, description, price_uzs, image_urls, sizes, stock, category, active)
select v.name, v.description, v.price_uzs, '{}'::text[], v.sizes, v.stock, v.category, true
from (values
  ('Klassik qora ko''ylak', 'Kundalik va bayramona obrazlar uchun nafis qora ko''ylak.', 189000::bigint, array['S','M','L','XL']::text[], 12, 'Ko''ylak'),
  ('Yumshoq bej kardigan', 'Yengil va qulay kardigan. Bahor-kuz mavsumi uchun.', 159000::bigint, array['S','M','L']::text[], 10, 'Ustki kiyim'),
  ('Keng bichimli klassik shim', 'Oddiy futbolka yoki ko''ylak bilan mos tushadigan klassik shim.', 179000::bigint, array['S','M','L','XL']::text[], 8, 'Shim')
) as v(name, description, price_uzs, sizes, stock, category)
where not exists (
  select 1 from public.products p
  where p.name = v.name and p.category = v.category
);
