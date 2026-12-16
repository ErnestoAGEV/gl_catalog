-- Check de supabase/metricas.sql. Correr con execute_sql justo despues del
-- contenido de metricas.sql (prueba en seco) o con la migracion ya aplicada.
-- Esperado: error con texto CHECK_OK (el raise final deshace todo).
-- Compara contra el estado inicial, asi que sirve con tablas vacias o con datos.
do $$
declare
  v_pid   uuid;
  v_admin uuid;
  v_sess  uuid := gen_random_uuid();
  v_n     int;
  v_st    text;
  v_b     int;
  v_rows  int;
  v_top   bigint;
begin
  perform set_config('plpgsql.check_asserts', 'on', true);
  select id into v_pid from public.products where badge is distinct from 'Borrador' limit 1;
  assert v_pid is not null, 'no hay productos para probar';
  select user_id into v_admin from public.admin_users limit 1;
  assert v_admin is not null, 'no hay admins para probar';

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.55"}', true);
  update public.security_limits set max_hits = 100000 where name in ('view_ip', 'funnel_ip', 'view_global', 'funnel_global');
  delete from public.rate_events where bucket in ('view_ip', 'funnel_ip', 'view_global', 'funnel_global');
  select coalesce(sum(count), 0) into v_b from public.product_views where product_id = v_pid;
  select count(*) into v_rows from public.product_views;
  select coalesce(sum(views), 0) into v_top from public.top_viewed_products(30, 50) where product_id = v_pid;

  -- anon: sin select ni insert directo
  execute 'set local role anon';
  begin perform 1 from public.product_views limit 1; v_st := null; exception when others then v_st := sqlstate; end;
  assert v_st = '42501', 'anon lee product_views: ' || coalesce(v_st, 'no lanzo');
  begin insert into public.product_views (product_id, day, count) values (v_pid, current_date, 1); v_st := null; exception when others then v_st := sqlstate; end;
  assert v_st = '42501', 'anon inserta en product_views: ' || coalesce(v_st, 'no lanzo');
  begin perform 1 from public.checkout_funnel limit 1; v_st := null; exception when others then v_st := sqlstate; end;
  assert v_st = '42501', 'anon lee checkout_funnel: ' || coalesce(v_st, 'no lanzo');
  begin insert into public.checkout_funnel (session_id, step) values (v_sess, 'cart_view'); v_st := null; exception when others then v_st := sqlstate; end;
  assert v_st = '42501', 'anon inserta en checkout_funnel: ' || coalesce(v_st, 'no lanzo');

  -- visitas: dos llamadas suman 2; id inexistente se ignora
  perform public.track_product_view(v_pid);
  perform public.track_product_view(v_pid);
  perform public.track_product_view(gen_random_uuid());
  execute 'reset role';
  select coalesce(sum(count), 0) into v_n from public.product_views where product_id = v_pid;
  assert v_n = v_b + 2, format('product_views suma %s, esperado %s', v_n, v_b + 2);
  assert (select count(*) from public.product_views) <= v_rows + 1, 'se guardo una visita de un id inexistente';

  -- admin no suma
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'aal', 'aal2', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.track_product_view(v_pid);
  execute 'reset role';
  select sum(count) into v_n from public.product_views where product_id = v_pid;
  assert v_n = v_b + 2, format('el admin sumo una visita: %s', v_n);

  -- embudo: repetido deja 1 fila; la segunda llamada con delivery la actualiza
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  perform public.track_checkout_step(v_sess, 'checkout_step1');
  perform public.track_checkout_step(v_sess, 'checkout_step1');
  execute 'reset role';
  assert (select count(*) from public.checkout_funnel where session_id = v_sess) = 1, 'embudo: filas repetidas';
  assert (select delivery from public.checkout_funnel where session_id = v_sess) is null, 'embudo: delivery no era null';
  execute 'set local role anon';
  perform public.track_checkout_step(v_sess, 'checkout_step1', 'envio');
  perform public.track_checkout_step(v_sess, 'checkout_step1');
  execute 'reset role';
  assert (select count(*) from public.checkout_funnel where session_id = v_sess) = 1, 'embudo: fila duplicada';
  assert (select delivery from public.checkout_funnel where session_id = v_sess) = 'envio', 'embudo: delivery no se actualizo o se borro';

  -- top: anon lo lee y trae el producto
  execute 'set local role anon';
  assert exists (select 1 from public.top_viewed_products(30, 50) where product_id = v_pid and views = v_top + 2), 'top_viewed_products no trae el producto';

  -- reporte: anon falla; admin lo lee
  begin perform * from public.checkout_funnel_report(30); v_st := null; exception when others then v_st := sqlstate; end;
  execute 'reset role';
  assert v_st = '42501', 'anon ejecuta checkout_funnel_report: ' || coalesce(v_st, 'no lanzo');
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform * from public.checkout_funnel_report(30); v_st := null; exception when others then v_st := sqlstate; end;
  execute 'reset role';
  assert v_st = '42501', 'authenticated no admin ejecuta checkout_funnel_report: ' || coalesce(v_st, 'no lanzo');
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'aal', 'aal2', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  assert exists (select 1 from public.checkout_funnel_report(30) where step = 'checkout_step1' and delivery = 'envio' and sessions = 1 and since is not null), 'el admin no ve el embudo';
  execute 'reset role';

  raise exception 'CHECK_OK';
end;
$$;
