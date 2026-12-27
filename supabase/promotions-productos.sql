-- Promociones por producto (2026-12-27).
-- Una promo ahora aplica a: toda la tienda, ciertas categorias O ciertos productos.
-- Requiere supabase/promotions.sql. Idempotente.
--
-- Regla (igual que promoFor() en src/utils/promotions.js):
--   product_ids no vacio  -> solo esos productos
--   categories no vacio   -> solo esas categorias
--   ambos vacios          -> toda la tienda
-- Las dos listas no pueden tener datos a la vez (CHECK).

begin;

alter table public.promotions
  add column if not exists product_ids uuid[] not null default '{}';

alter table public.promotions drop constraint if exists promotions_scope_one;
alter table public.promotions add constraint promotions_scope_one
  check (cardinality(categories) = 0 or cardinality(product_ids) = 0);

alter table public.promotions drop constraint if exists promotions_product_ids_max;
alter table public.promotions add constraint promotions_product_ids_max
  check (cardinality(product_ids) <= 300);

create or replace function public.promo_info(p public.products)
returns table (price numeric, promo_id uuid, promo_name text, promo_pct int)
language sql
stable
set search_path = public, pg_temp
as $fn$
  with winner as (
    select pr.*
      from public.promotions pr
     where pr.active
       and now() >= pr.starts_at and now() < pr.ends_at
       and case
             when cardinality(pr.product_ids) > 0 then p.id = any(pr.product_ids)
             when cardinality(pr.categories) > 0 then p.type = any(pr.categories)
             else true
           end
       and (pr.include_on_sale or p.original_price is null or p.original_price <= p.price)
     order by pr.discount_pct desc, pr.starts_at asc, pr.id::text asc
     limit 1
  )
  select round(p.price::numeric * (100 - w.discount_pct) / 100), w.id, w.name, w.discount_pct
    from winner w
   where round(p.price::numeric * (100 - w.discount_pct) / 100) < p.price
  union all
  select p.price, null, null, null
   where not exists (
     select 1 from winner w where round(p.price::numeric * (100 - w.discount_pct) / 100) < p.price
   )
$fn$;

revoke all on function public.promo_info(public.products) from public, anon, authenticated;

commit;
