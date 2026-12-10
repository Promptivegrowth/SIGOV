-- Ronda 7 (R7-MR-03): el avance diario de una partida (diálogo de edición de
-- Programación) separa lo registrado de lo validado. Antes el «Ejecutado» y el
-- «%» sumaban partes en borrador, por validar y observados como si estuvieran
-- aprobados. Ahora cada día lleva, además de lo registrado y su acumulado:
--   · borrador, por_validar (enviado u observado) y validado del día;
--   · validado_acumulado y pct_validado (validado ÷ meta).
-- El saldo y el % existentes siguen siendo sobre lo registrado (se conservan
-- para no cambiar su lectura); la pantalla rotula cuál es cuál.

create or replace function public.avance_diario_partida(p_plan_item uuid)
returns json
language sql
stable
set search_path = public
as $$
  with meta as (
    select pi.id, coalesce(pi.target_qty, 0) as meta from public.plan_items pi where pi.id = p_plan_item
  ), dias as (
    select wo.work_date as dia,
           sum(e.quantity) as ejecutado,
           count(*) as registros,
           coalesce(sum(e.quantity) filter (where wo.status::text = 'borrador'), 0) as borrador,
           coalesce(sum(e.quantity) filter (where wo.status::text in ('enviado', 'observado')), 0) as por_validar,
           coalesce(sum(e.quantity) filter (where wo.status::text = 'validado'), 0) as validado
      from public.work_entries e
      join public.work_orders wo on wo.id = e.work_order_id and wo.deleted_at is null
     where e.plan_item_id = p_plan_item and e.deleted_at is null
     group by wo.work_date
  ), acumulado as (
    select d.*,
           sum(d.ejecutado) over (order by d.dia) as acumulado,
           sum(d.validado) over (order by d.dia) as validado_acumulado
      from dias d
  )
  select coalesce(json_agg(json_build_object(
           'dia', a.dia, 'ejecutado', a.ejecutado, 'registros', a.registros,
           'acumulado', a.acumulado,
           'saldo', greatest(m.meta - a.acumulado, 0),
           'exceso', greatest(a.acumulado - m.meta, 0),
           'pct', case when m.meta > 0 then round(a.acumulado / m.meta * 100, 1) end,
           'borrador', a.borrador, 'por_validar', a.por_validar, 'validado', a.validado,
           'validado_acumulado', a.validado_acumulado,
           'pct_validado', case when m.meta > 0 then round(a.validado_acumulado / m.meta * 100, 1) end)
           order by a.dia), '[]'::json)
    from acumulado a cross join meta m
$$;

revoke all on function public.avance_diario_partida(uuid) from public, anon;
grant execute on function public.avance_diario_partida(uuid) to authenticated;
