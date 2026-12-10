-- Ronda 7 (R7-SUP-01): en Programación, un Supervisor sin cuadrillas (o cuyas
-- cuadrillas no tienen partidas) veía «No publicado a cuadrilla» junto a «Sin
-- actividades en la selección», sin saber si la semana no se publicó para nadie
-- o si simplemente no le toca. La tabla solo le deja ver sus cuadrillas, así que
-- la base le informa las cifras del contrato (solo conteos, sin detalle ajeno).
create or replace function public.semana_alcance(p_service_id uuid, p_desde date, p_hasta date)
returns json
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_ids uuid[];
  v_res json;
begin
  perform public.exigir_sesion();
  if not public.is_member(p_service_id) then
    raise exception 'SIGOV: sin acceso a este contrato' using errcode = '42501';
  end if;
  v_ids := public.mis_cuadrillas(p_service_id);  -- null: sin acotar

  with it as (
    select pi.crew_id
      from public.plan_items pi
     where pi.service_id = p_service_id
       and pi.deleted_at is null
       and pi.status <> 'cancelado'
       and pi.scheduled_on between p_desde and p_hasta
  )
  select json_build_object(
    'acotado', v_ids is not null,
    'cuadrillas', coalesce(cardinality(v_ids), 0),
    'total_contrato', (select count(*) from it),
    'cuadrillas_contrato', (select count(distinct crew_id) from it where crew_id is not null),
    'mias', (select count(*) from it where v_ids is null or crew_id = any(v_ids)),
    -- partidas de otras cuadrillas (no se ven en la grilla de quien consulta)
    'otras', (select count(*) from it where v_ids is not null and crew_id is not null and not crew_id = any(v_ids)),
    -- partidas aún sin cuadrilla (sí se ven en la grilla)
    'sin_cuadrilla', (select count(*) from it where crew_id is null)
  ) into v_res;
  return v_res;
end $function$;

revoke all on function public.semana_alcance(uuid, date, date) from public, anon;
grant execute on function public.semana_alcance(uuid, date, date) to authenticated;
