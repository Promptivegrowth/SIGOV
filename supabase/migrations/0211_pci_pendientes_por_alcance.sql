-- Ronda 7 (R7-SUP-01): la insignia del menú PCI contaba lo que la tabla dejaba ver
-- (cuadrillas propias + ítems sin cuadrilla + borradores), no los pendientes propios.
-- Un Supervisor sin cuadrillas veía «99+» y su listado propio vacío.
--
-- pci_pendientes_alcance: tres cifras con el mismo criterio (ítem no levantado ni
-- validado, con vencimiento hasta dentro de 7 días, en un PCI PUBLICADO):
--   · mis_pendientes   → el alcance de quien consulta (Supervisor: sus cuadrillas;
--                        Jefe: la suya; Residente/Administrador: el contrato). Es la insignia.
--   · total_contrato   → informativo, el contrato entero.
--   · sin_cuadrilla    → ítems publicados aún sin cuadrilla asignada.
-- Los borradores van aparte (no son pendientes de ninguna cuadrilla).
create or replace function public.pci_pendientes_alcance(p_service_id uuid)
returns json
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_ids uuid[];
  v_rol text;
  v_res json;
begin
  perform public.exigir_sesion();
  if not public.is_member(p_service_id) then
    raise exception 'SIGOV: sin acceso a este contrato' using errcode = '42501';
  end if;
  v_rol := public.role_in(p_service_id)::text;
  v_ids := public.mis_cuadrillas(p_service_id);  -- null: sin acotar (contrato entero)

  with it as (
    select i.assigned_crew_id, i.due_date, p.published_at is not null publicado
      from public.pci_items i
      join public.pcis p on p.id = i.pci_id and p.deleted_at is null
     where i.service_id = p_service_id
       and i.deleted_at is null
       and i.status not in ('levantado', 'validado')
       and i.due_date <= public.hoy_peru() + 7
       -- el Visor solo cuenta lo publicado por SERVICON (como su tabla, Ronda 6)
       and (v_rol is distinct from 'visor' or i.publicacion_version > 0)
  )
  select json_build_object(
    'rol', v_rol,
    'acotado', v_ids is not null,
    'cuadrillas', coalesce(cardinality(v_ids), 0),
    'mis_pendientes', (select count(*) from it where publicado
                          and (v_ids is null or it.assigned_crew_id = any(v_ids))),
    'mis_vencidos', (select count(*) from it where publicado and due_date < public.hoy_peru()
                          and (v_ids is null or it.assigned_crew_id = any(v_ids))),
    'total_contrato', (select count(*) from it where publicado),
    'sin_cuadrilla', (select count(*) from it where publicado and assigned_crew_id is null),
    -- el Jefe y el Visor no ven borradores: no se les informa la cifra
    'en_borrador', case when v_rol in ('jefe_cuadrilla', 'visor') then 0
                        else (select count(*) from it where not publicado) end
  ) into v_res;
  return v_res;
end $function$;

revoke all on function public.pci_pendientes_alcance(uuid) from public, anon;
grant execute on function public.pci_pendientes_alcance(uuid) to authenticated;

-- «Mis cuadrillas» (panel del Supervisor): los ítems de un PCI en borrador no son
-- pendientes ni vencidos de la cuadrilla (R7-RES-01: nunca como atención pendiente).
CREATE OR REPLACE FUNCTION public.panel_resumen(p_service_id uuid, p_from date, p_to date, p_crew uuid DEFAULT NULL::uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with alcance as (select public.mis_cuadrillas(p_service_id) as ids),
  plan as (
    select pi.status
      from public.plan_items pi, alcance a
     where pi.service_id = p_service_id
       and pi.deleted_at is null
       and pi.scheduled_on between p_from and p_to
       and (a.ids is null or pi.crew_id = any(a.ids))
       and (p_crew is null or pi.crew_id = p_crew)
  ),
  pci as (
    select i.pci_id, i.status, i.due_date
      from public.pci_items i
      join public.pcis p on p.id = i.pci_id and p.deleted_at is null and p.published_at is not null
      cross join alcance a
     where i.service_id = p_service_id
       and i.deleted_at is null
       and (a.ids is null or i.assigned_crew_id = any(a.ids))
       and (p_crew is null or i.assigned_crew_id = p_crew)
  )
  select json_build_object(
    'cuadrillas', (
      select count(*) from public.crews c, alcance a
       where c.service_id = p_service_id and c.deleted_at is null
         and (a.ids is null or c.id = any(a.ids))
         and (p_crew is null or c.id = p_crew)
    ),
    'asignadas',    (select count(*) from plan),
    'en_ejecucion', (select count(*) from plan where status = 'en_curso'),
    'culminadas',   (select count(*) from plan where status in ('ejecutado','por_validar')),
    'por_validar',  (select count(*) from plan where status = 'por_validar'),
    'pendientes',   (select count(*) from plan where status = 'programado'),
    'observadas',   (select count(*) from plan where status in ('suspendido','reprogramado')),
    'avance', (
      select case when count(*) = 0 then 0
             else round(100.0 * count(*) filter (where status in ('ejecutado','por_validar'))
                        / count(*), 0)
             end
        from plan
    ),
    -- Ítems y documentos son cifras distintas (OBS-12): 'pci_activos' y
    -- 'pci_vencidos' cuentan ítems; 'pcis_abiertos', los PCI que tienen
    -- algún ítem sin levantar en estas cuadrillas. Solo PCI publicados.
    'pcis_abiertos', (select count(distinct pci_id) from pci where status not in ('levantado','validado')),
    'pci_activos',   (select count(*) from pci where status in ('pendiente','en_atencion')),
    'pci_atendidos', (select count(*) from pci where status in ('levantado','validado')),
    'pci_vencidos',  (
      select count(*) from pci
       where status in ('pendiente','en_atencion')
         and due_date < public.hoy_peru()::date
    ),
    'pci_cumplimiento', (
      select case when count(*) = 0 then 0
             else round(100.0 * count(*) filter (where status in ('levantado','validado'))
                        / count(*), 0)
             end
        from pci
    ),
    'materiales', (
      select json_build_object(
        'pendientes', count(*) filter (where r.status = 'solicitado'),
        'aprobadas',  count(*) filter (where r.status = 'aprobado'),
        'parciales',  count(*) filter (where r.status = 'parcial'),
        'entregadas', count(*) filter (where r.status = 'entregado')
      )
      from public.supply_requests r, alcance a
      where r.service_id = p_service_id and r.deleted_at is null
        and (a.ids is null or r.crew_id = any(a.ids))
        and (p_crew is null or r.crew_id = p_crew)
    )
  )
$function$;

-- Tabla de cuadrillas del mismo panel: «PCI abiertos» solo de PCI publicados
CREATE OR REPLACE FUNCTION public.panel_cuadrillas(p_service_id uuid, p_from date, p_to date)
 RETURNS TABLE(crew_id uuid, code text, name text, color text, leader_name text, actividades bigint, ejecutadas bigint, por_validar bigint, avance numeric, pci_abiertos bigint, estado text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with alcance as (select public.mis_cuadrillas(p_service_id) as ids)
  select
    c.id,
    c.code,
    c.name,
    c.color,
    p.full_name,
    count(pi.id)                                                     as actividades,
    count(pi.id) filter (where pi.status in ('ejecutado','por_validar')) as ejecutadas,
    count(pi.id) filter (where pi.status = 'por_validar')             as por_validar,
    case when count(pi.id) = 0 then 0
         else round(100.0 * count(pi.id) filter (where pi.status in ('ejecutado','por_validar'))
                    / count(pi.id), 0)
    end                                                              as avance,
    (select count(*) from public.pci_items i
       join public.pcis pc on pc.id = i.pci_id and pc.deleted_at is null and pc.published_at is not null
      where i.assigned_crew_id = c.id
        and i.deleted_at is null
        and i.status in ('pendiente','en_atencion'))                  as pci_abiertos,
    -- El estado se dice como lo diría el supervisor al mirar la fila
    case
      when count(pi.id) = 0 then 'sin_programa'
      when count(pi.id) filter (where pi.status in ('suspendido','reprogramado')) > 0
        then 'con_retraso'
      when count(pi.id) filter (where pi.status in ('ejecutado','por_validar')) = count(pi.id)
        then 'culminada'
      when count(pi.id) filter (where pi.status = 'en_curso') > 0 then 'en_ejecucion'
      else 'normal'
    end                                                              as estado
  from public.crews c
  cross join alcance a
  left join public.profiles p on p.id = c.leader_id
  left join public.plan_items pi
         on pi.crew_id = c.id
        and pi.deleted_at is null
        and pi.scheduled_on between p_from and p_to
  where c.service_id = p_service_id
    and c.deleted_at is null
    and (a.ids is null or c.id = any(a.ids))
  group by c.id, c.code, c.name, c.color, p.full_name
  order by c.code
$function$;
