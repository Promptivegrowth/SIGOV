-- Ronda 7 (R7-SSO-04): el checklist de higiene en el tablero SSOMA distingue registrado,
-- incompleto («No» sin motivo) e incumplimiento («No» con motivo), y muestra el motivo.
CREATE OR REPLACE FUNCTION public.ssoma_tablero(p_service_id uuid, p_desde date, p_hasta date, p_crew_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(crew_id uuid, crew_code text, crew_name text, crew_numero smallint, fecha date, tipo text, vehicle_id uuid, placa text, titulo text, documento_id uuid, estado text, paginas integer, observacion text, digital boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with cuadrillas as (
    select c.id, c.code, c.name, c.numero
      from public.crews c
     where c.service_id = p_service_id and c.deleted_at is null and c.is_active
       and (p_crew_id is null or c.id = p_crew_id)
       and public.is_member(p_service_id)
  ),
  dias as (select generate_series(p_desde, p_hasta, interval '1 day')::date as fecha),
  -- El checklist se pide del vehículo asignado ESE día (OBS-74): el de
  -- reemplazo, no el que está en el taller. La asignación cubre desde su
  -- inicio hasta el día anterior a su cierre.
  esperados as (
    select c.id as crew_id, d.fecha, x.tipo, null::uuid as vehicle_id, null::text as placa
      from cuadrillas c cross join dias d cross join (values ('ats'), ('charla'), ('higiene')) x(tipo)
    union all
    select a.crew_id, d.fecha, 'checklist_vehicular', v.id, v.plate
      from public.crew_vehicle_assignments a
      join cuadrillas c on c.id = a.crew_id
      join public.vehicles v on v.id = a.vehicle_id
      join dias d on d.fecha >= a.start_on and (a.end_on is null or d.fecha < a.end_on)
  
    union all
    -- El ATS del conductor, uno por vehículo asignado ese día (Elvis, P43)
    select a.crew_id, d.fecha, 'ats_conductor', v.id, v.plate
      from public.crew_vehicle_assignments a
      join cuadrillas c on c.id = a.crew_id
      join public.vehicles v on v.id = a.vehicle_id
      join dias d on d.fecha >= a.start_on and (a.end_on is null or d.fecha < a.end_on)
  ),
  base as (
    select c.id as crew_id, c.code, c.name, c.numero, d.fecha, e.tipo, e.vehicle_id, e.placa,
           doc.id as documento_id, doc.estado::text as estado_doc, doc.observacion,
           case e.tipo
             when 'ats' then exists (select 1 from public.ats_iperc a
                                      where a.crew_id = c.id and a.doc_date = d.fecha and a.deleted_at is null)
             when 'charla' then exists (select 1 from public.safety_talks t
                                         where t.crew_id = c.id and t.talk_date = d.fecha and t.deleted_at is null)
             when 'higiene' then exists (select 1 from public.hygiene_checks h
                                          where h.crew_id = c.id and h.checked_on = d.fecha and h.deleted_at is null)
             when 'checklist_vehicular' then false
             else false
           end as digital
      from cuadrillas c
      join esperados e on e.crew_id = c.id
      join dias d on d.fecha = e.fecha
      left join public.documentos_del_dia doc
        on doc.crew_id = c.id and doc.doc_date = d.fecha and doc.tipo::text = e.tipo
       and doc.vehicle_id is not distinct from e.vehicle_id and doc.titulo is null and doc.deleted_at is null
  )
  select b.crew_id, b.code, b.name, b.numero, b.fecha, b.tipo, b.vehicle_id, b.placa, null::text,
         b.documento_id,
         coalesce(b.estado_doc,
                  case when b.tipo = 'higiene' and b.digital then hi.estado
                       when b.digital then 'cargado' else 'pendiente' end),
         coalesce((select count(*)::int from public.documento_paginas p
                    where p.documento_id = b.documento_id and p.deleted_at is null), 0),
         coalesce(b.observacion, case when b.tipo = 'higiene' then hi.motivos end), b.digital
    from base b
    -- Ronda 7 (R7-SSO-04): el checklist de higiene tiene estado propio.
    -- Un «No» sin motivo (o ítems sin marcar) es INCOMPLETO; un «No» con motivo es INCUMPLIMIENTO
    -- (observado, con su motivo a la vista de SSOMA); los cinco «Sí» quedan registrados.
    left join lateral (
      select case
               when count(*) < 5 or bool_or(not h.done and nullif(trim(h.notes), '') is null) then 'incompleto'
               when bool_or(not h.done) then 'incumplimiento'
               else 'cargado'
             end as estado,
             string_agg(case when not h.done then
                          case h.item::text
                            when 'bloqueador' then 'Bloqueador solar'
                            when 'lavado_manos' then 'Lavado de manos'
                            when 'hidratacion' then 'Hidratación'
                            when 'desinfeccion_unidad' then 'Desinfección de la unidad'
                            when 'orden_limpieza' then 'Orden y limpieza'
                            else h.item::text end
                          || ': No — ' || coalesce(nullif(trim(h.notes), ''), 'sin motivo') end, ' · '
                        order by h.item) as motivos
        from public.hygiene_checks h
       where h.crew_id = b.crew_id and h.checked_on = b.fecha and h.deleted_at is null
    ) hi on b.tipo = 'higiene'
  union all
  -- Lo que no es diario fijo: inspecciones y otros formatos que se suban
  select c.id, c.code, c.name, c.numero, doc.doc_date, doc.tipo::text, doc.vehicle_id, v.plate, doc.titulo,
         doc.id, doc.estado::text,
         (select count(*)::int from public.documento_paginas p where p.documento_id = doc.id and p.deleted_at is null),
         doc.observacion, false
    from public.documentos_del_dia doc
    join cuadrillas c on c.id = doc.crew_id
    left join public.vehicles v on v.id = doc.vehicle_id
   where doc.deleted_at is null and doc.doc_date between p_desde and p_hasta
     and doc.tipo in ('inspeccion_equipos', 'petar', 'otro')
  union all
  -- El reporte diario, que sí es digital: su estado es el del parte
  select c.id, c.code, c.name, c.numero, d.fecha, 'reporte_diario', null, null, null,
         wo.id, coalesce(wo.status::text, 'pendiente'),
         0, wo.review_notes, wo.id is not null
    from cuadrillas c cross join dias d
    left join public.work_orders wo on wo.crew_id = c.id and wo.work_date = d.fecha and wo.deleted_at is null
$function$
;
