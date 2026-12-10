-- Ronda 7 (R7-MR-03 / R7-MR-06): metrado por día y por unidad.
--
-- El tablero del Jefe sumaba metros, m², m³, juegos y unidades en una sola
-- cifra («76 und», «22,0» sin unidad) y la comparaba con la suma de metas de
-- otras unidades («5392,9 % de cumplimiento»). Aquí cada fila es un día y una
-- unidad, y separa:
--   · la meta programada (partidas del día en esa unidad), su número y las
--     culminadas (ejecutadas o por validar, como en «Mis cuadrillas»);
--   · lo registrado según el estado del parte: borrador, por validar,
--     observado y validado (un borrador nunca cuenta como validado);
--   · lo ejecutado contra una partida programada en el período (comparable
--     con la meta) y lo ejecutado sin meta en el período (va aparte y no
--     infla el cumplimiento).
-- Reenviar un parte observado no duplica nada: se cuentan los registros del
-- parte, no sus versiones.
--
-- Alcance: el de quien consulta (RLS, security invoker) y, además, el de
-- mis_cuadrillas(): el Jefe ve su cuadrilla, el Supervisor las suyas.

drop function if exists public.avance_diario_por_unidad(uuid, date, date, uuid);

create or replace function public.avance_diario_por_unidad(
  p_service_id uuid,
  p_from date,
  p_to date,
  p_crew uuid default null
)
returns table(
  dia date,
  unidad text,
  meta numeric,
  partidas bigint,
  culminadas bigint,
  registrado numeric,
  borrador numeric,
  por_validar numeric,
  observado numeric,
  validado numeric,
  registrado_programado numeric,
  validado_programado numeric,
  registrado_sin_meta numeric,
  validado_sin_meta numeric,
  registros bigint,
  fotos bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  with alcance as (select public.mis_cuadrillas(p_service_id) as ids),
  plan as (
    select pi.id, pi.scheduled_on as dia,
           coalesce(u.symbol, 'sin unidad') as unidad,
           coalesce(pi.target_qty, 0) as meta,
           pi.status::text in ('ejecutado', 'por_validar') as culminada
      from public.plan_items pi
      cross join alcance al
      left join public.activities_catalog a on a.id = pi.activity_id
      left join public.units u on u.id = coalesce(pi.unit_id, a.unit_id)
     where pi.service_id = p_service_id
       and pi.deleted_at is null
       and pi.status::text <> 'cancelado'
       and pi.scheduled_on between p_from and p_to
       and (al.ids is null or pi.crew_id = any(al.ids))
       and (p_crew is null or pi.crew_id = p_crew)
  ),
  ejec as (
    select wo.work_date as dia,
           coalesce(u.symbol, 'sin unidad') as unidad,
           coalesce(we.quantity, 0) as q,
           wo.status::text as st,
           exists (select 1 from plan p where p.id = we.plan_item_id) as programado,
           (select count(*) from public.evidences e
             where e.work_entry_id = we.id and e.deleted_at is null) as fotos
      from public.work_entries we
      join public.work_orders wo on wo.id = we.work_order_id and wo.deleted_at is null
      cross join alcance al
      left join public.activities_catalog a on a.id = we.activity_id
      left join public.units u on u.id = coalesce(we.unit_id, a.unit_id)
     where we.service_id = p_service_id
       and we.deleted_at is null
       and wo.work_date between p_from and p_to
       and (al.ids is null or wo.crew_id = any(al.ids))
       and (p_crew is null or wo.crew_id = p_crew)
  ),
  m as (
    select dia, unidad, sum(meta) as meta, count(*) as partidas,
           count(*) filter (where culminada) as culminadas
      from plan group by dia, unidad
  ),
  e as (
    select dia, unidad,
           sum(q) as registrado,
           coalesce(sum(q) filter (where st = 'borrador'), 0) as borrador,
           coalesce(sum(q) filter (where st = 'enviado'), 0) as por_validar,
           coalesce(sum(q) filter (where st = 'observado'), 0) as observado,
           coalesce(sum(q) filter (where st = 'validado'), 0) as validado,
           coalesce(sum(q) filter (where programado), 0) as registrado_programado,
           coalesce(sum(q) filter (where programado and st = 'validado'), 0) as validado_programado,
           coalesce(sum(q) filter (where not programado), 0) as registrado_sin_meta,
           coalesce(sum(q) filter (where not programado and st = 'validado'), 0) as validado_sin_meta,
           count(*) as registros,
           sum(fotos) as fotos
      from ejec group by dia, unidad
  )
  select coalesce(m.dia, e.dia),
         coalesce(m.unidad, e.unidad),
         coalesce(m.meta, 0),
         coalesce(m.partidas, 0)::bigint,
         coalesce(m.culminadas, 0)::bigint,
         coalesce(e.registrado, 0),
         coalesce(e.borrador, 0),
         coalesce(e.por_validar, 0),
         coalesce(e.observado, 0),
         coalesce(e.validado, 0),
         coalesce(e.registrado_programado, 0),
         coalesce(e.validado_programado, 0),
         coalesce(e.registrado_sin_meta, 0),
         coalesce(e.validado_sin_meta, 0),
         coalesce(e.registros, 0)::bigint,
         coalesce(e.fotos, 0)::bigint
    from m
    full join e on e.dia = m.dia and e.unidad = m.unidad
   where public.is_member(p_service_id)
   order by 1, 2
$$;

comment on function public.avance_diario_por_unidad(uuid, date, date, uuid) is
  'Ronda 7 (R7-MR-03/06): meta y metrado por día y unidad; registrado por estado del parte (borrador, por validar, observado, validado) y programado vs sin meta. No suma unidades distintas.';

grant execute on function public.avance_diario_por_unidad(uuid, date, date, uuid) to authenticated;
