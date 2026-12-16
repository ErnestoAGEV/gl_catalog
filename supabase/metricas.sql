-- Medicion propia (visitas por producto y embudo del checkout) y foto de categoria.
-- Sin datos personales: solo contadores por dia y sesiones anonimas (uuid al azar).
-- Las tablas no tienen politicas ni grants: solo se tocan por los RPCs de abajo.
-- Dias en hora de Mexico (America/Mexico_City).

create table if not exists public.product_views (
  product_id uuid not null references public.products(id) on delete cascade,
  day        date not null,
  count      int  not null default 0,
  primary key (product_id, day)
);

create table if not exists public.checkout_funnel (
  id         bigint generated always as identity primary key,
  session_id uuid not null,
  step       text not null check (step in ('cart_view','checkout_step1','checkout_step2','checkout_step3','order_sent')),
  delivery   text check (delivery in ('envio','recoger')),
  created_at timestamptz not null default now(),
  unique (session_id, step)
);

alter table public.product_views enable row level security;
alter table public.checkout_funnel enable row level security;
revoke all on public.product_views from anon, authenticated;
revoke all on public.checkout_funnel from anon, authenticated;

insert into public.security_limits (name, max_hits, win) values
  ('view_ip',   120, interval '10 minutes'),
  ('funnel_ip',  60, interval '10 minutes'),
  ('view_global',   5000, interval '1 hour'),
  ('funnel_global', 2000, interval '1 hour')
on conflict (name) do nothing;

alter table public.categories add column if not exists image_url text;

-- ── Visita a un producto ────────────────────────────────────────────────
create or replace function public.track_product_view(p_product_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  -- El admin viendo productos no cuenta (cubre la carrera de sesion en carga directa)
  if public.is_admin() then return; end if;
  if not public.rate_check('view_ip', public.request_ip()) then return; end if;
  if not public.rate_check('view_global', '*') then return; end if;
  if not exists (select 1 from public.products where id = p_product_id) then return; end if;

  insert into public.product_views (product_id, day, count)
  values (p_product_id, (now() at time zone 'America/Mexico_City')::date, 1)
  on conflict (product_id, day) do update set count = public.product_views.count + 1;
end;
$$;
revoke all on function public.track_product_view(uuid) from public;
grant execute on function public.track_product_view(uuid) to anon, authenticated;

create or replace function public.top_viewed_products(p_days int default 30, p_limit int default 24)
returns table (product_id uuid, views bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select v.product_id, sum(v.count)::bigint as views
    from public.product_views v
    join public.products p on p.id = v.product_id
   where v.day >= (now() at time zone 'America/Mexico_City')::date - (greatest(1, least(coalesce(p_days, 30), 90)) - 1)
     and p.badge is distinct from 'Borrador'
   group by v.product_id
   order by views desc, v.product_id
   limit greatest(1, least(coalesce(p_limit, 24), 50))
$$;
revoke all on function public.top_viewed_products(int, int) from public;
grant execute on function public.top_viewed_products(int, int) to anon, authenticated;

-- ── Embudo del checkout ─────────────────────────────────────────────────
create or replace function public.track_checkout_step(p_session uuid, p_step text, p_delivery text default null)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session is null then return; end if;
  if p_step is null or p_step not in ('cart_view','checkout_step1','checkout_step2','checkout_step3','order_sent') then return; end if;
  if p_delivery is not null and p_delivery not in ('envio','recoger') then return; end if;
  if not public.rate_check('funnel_ip', public.request_ip()) then return; end if;
  if not public.rate_check('funnel_global', '*') then return; end if;

  insert into public.checkout_funnel (session_id, step, delivery)
  values (p_session, p_step, p_delivery)
  on conflict (session_id, step) do update
    set delivery = coalesce(excluded.delivery, public.checkout_funnel.delivery);
end;
$$;
revoke all on function public.track_checkout_step(uuid, text, text) from public;
grant execute on function public.track_checkout_step(uuid, text, text) to anon, authenticated;

-- Solo admin (hereda la exigencia de MFA de is_admin() en admin-mfa.sql).
create or replace function public.checkout_funnel_report(p_days int)
returns table (step text, delivery text, sessions bigint, since timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
    select f.step, f.delivery, count(*)::bigint,
           (select min(created_at) from public.checkout_funnel)
      from public.checkout_funnel f
     where f.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
     group by f.step, f.delivery;
end;
$$;
revoke all on function public.checkout_funnel_report(int) from public, anon;
grant execute on function public.checkout_funnel_report(int) to authenticated;

-- ── Retencion: 180 dias ─────────────────────────────────────────────────
select cron.schedule('metricas-retencion', '15 9 * * *',
  $$delete from public.product_views where day < current_date - 180$$);
select cron.schedule('metricas-retencion-embudo', '20 9 * * *',
  $$delete from public.checkout_funnel where created_at < now() - interval '180 days'$$);
