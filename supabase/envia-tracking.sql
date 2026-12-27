-- Estado del envio automatico (webhook de rastreo de Envia + boton "Actualizar estado").
--
-- Correr después de `shipping-labels.sql` y ANTES de desplegar shipping-label y
-- envia-webhook (liberar una guía ahora también limpia estas columnas). Idempotente.
-- Solo agrega columnas nulas: el sitio actual no cambia.
--
-- Sin políticas nuevas: orders ya es lectura/edición solo admin (rls-hardening.sql)
-- y las Edge Functions escriben con service role. El estado de pago (orders.status)
-- no se toca: lo decide el dueño.

begin;

alter table public.orders
  add column if not exists label_track_status  text,         -- texto de Envia (Shipped, Delivered...)
  add column if not exists label_track_at      timestamptz,  -- última actualización del estado
  add column if not exists label_delivered_at  timestamptz;  -- primera vez que llegó Delivered

alter table public.orders drop constraint if exists orders_label_track_status_check;
alter table public.orders add constraint orders_label_track_status_check
  check (label_track_status is null or char_length(label_track_status) <= 40);

commit;
