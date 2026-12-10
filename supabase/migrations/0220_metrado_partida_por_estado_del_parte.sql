-- Ronda 7 (R7-MR-03): el metrado de cada partida programada, separado por el estado
-- del parte que lo trae: registrado (parte en borrador u observado, en manos de la
-- cuadrilla), enviado por validar y validado por el Supervisor. Antes la app solo
-- tenía executed_qty (todo junto) y mostraba «0,50 de 1,00 m³» sin decir que nada
-- estaba validado, mientras la web mostraba «0,00 m³ validados».
--
-- Cada work_entry cuenta UNA sola vez, en el estado ACTUAL de su parte: un parte
-- observado y reenviado conserva sus mismas actividades (nueva versión del mismo
-- parte), así que no se duplica.
-- security_invoker: rigen las reglas (RLS) de work_entries y work_orders de quien consulta.
create or replace view public.v_plan_item_metrado
with (security_invoker = true) as
select we.plan_item_id,
       coalesce(sum(we.quantity) filter (where wo.status::text in ('borrador', 'observado')), 0)::numeric as registrado,
       coalesce(sum(we.quantity) filter (where wo.status::text = 'observado'), 0)::numeric as observado,
       coalesce(sum(we.quantity) filter (where wo.status::text = 'enviado'), 0)::numeric as por_validar,
       coalesce(sum(we.quantity) filter (where wo.status::text = 'validado'), 0)::numeric as validado,
       coalesce(sum(we.quantity), 0)::numeric as total
  from public.work_entries we
  join public.work_orders wo on wo.id = we.work_order_id
 where we.plan_item_id is not null
   and we.deleted_at is null
   and wo.deleted_at is null
 group by we.plan_item_id;

comment on view public.v_plan_item_metrado is
  'Ronda 7 (R7-MR-03): metrado por partida según el estado del parte: registrado (borrador u observado), por validar (enviado) y validado. Sin duplicar al reenviar.';

revoke all on public.v_plan_item_metrado from anon;
grant select on public.v_plan_item_metrado to authenticated;
