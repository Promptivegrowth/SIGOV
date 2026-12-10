-- Ronda 7 · Inicio › Avance PCI
--
-- R7-RES-01: el total sumaba los ítems de PCI en borrador (417 = 412 publicados + 5
--   en borrador) y, al elegir el borrador 991, los presentaba como «sin atención» y
--   «vencidos» de las cuadrillas. Ahora el universo operativo son solo los PCI
--   publicados; un borrador entra únicamente si se elige ese PCI, y la respuesta lo
--   marca ('borrador') para que la pantalla y la exportación lo rotulen. Las cifras
--   de borradores van aparte ('borradores').
-- R7-ADM-01: con un filtro de estado, sector, cuadrilla o búsqueda el «Avance» era el
--   de la selección (2/2 = 100 %) con el mismo rótulo que el del PCI (2/36). La
--   respuesta trae el universo del PCI ('universo': total, atendidos, avance) y si
--   hay filtro ('filtrado'), para mostrarlos por separado.
-- VIS selector: la lista 'pcis' ya no depende del PCI elegido; siempre trae todos los
--   PCI del alcance del perfil (el Visor, solo publicados), con su marca de borrador.
-- inicio_pci_items: mismo universo, aplica también la búsqueda (la hoja «Ítems» del
--   Excel no la aplicaba) y «Vencidos» con el mismo criterio que la cifra del tablero.

CREATE OR REPLACE FUNCTION public.inicio_pci(p_service uuid, p_pci uuid DEFAULT NULL::uuid, p_corte date DEFAULT CURRENT_DATE, p_crew uuid DEFAULT NULL::uuid, p_sector text DEFAULT NULL::text, p_busqueda text DEFAULT NULL::text, p_desde date DEFAULT NULL::date, p_estado text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_visor boolean := public.es_visor(p_service);
  v_res json;
begin
  perform public.exigir_sesion();
  if not public.is_member(p_service) then
    raise exception 'SIGOV: sin acceso a este contrato' using errcode = '42501';
  end if;

  with alcance as (
    -- Todo lo que el perfil puede ver (publicado o borrador), sin los filtros de la pantalla
    select i.*, p.code pci_code, coalesce(p.notified_on, p.received_on, p.created_at::date) pci_fecha,
           p.published_at is not null pci_publicado
      from public.pci_items i
      join public.pcis p on p.id = i.pci_id
     where i.service_id = p_service and i.deleted_at is null and p.deleted_at is null
       -- el mismo alcance que la tabla (supervisor: sus cuadrillas; jefe: la suya)
       and i.pci_id in (select public.pcis_visibles())
       and (i.assigned_crew_id is null or i.assigned_crew_id in (select public.cuadrillas_visibles()))
       -- supervisor y jefe: solo lo asignado a sus cuadrillas (no lo que aún no tiene cuadrilla)
       and (public.role_in(p_service) not in ('supervisor', 'jefe_cuadrilla')
            or i.assigned_crew_id = any(coalesce(public.mis_cuadrillas(p_service), '{}'::uuid[])))
       and (p_desde is null or coalesce(p.notified_on, p.received_on, p.created_at::date) >= p_desde)
  ), operativo as (
    -- R7-RES-01: universo operativo = PCI publicados; un borrador solo si se eligió ese PCI
    select a.*,
           case when v_visor then a.publicacion_version > 0 and a.publicado_at::date <= p_corte
                else a.closed_at is not null and a.closed_at::date <= p_corte
                     and a.status not in ('pendiente', 'en_atencion') end atendido
      from alcance a
     where (a.pci_publicado or a.pci_id = p_pci)
       and (p_pci is null or a.pci_id = p_pci)
  ), base as (
    select o.*, (select s.code from public.sector_de(o.section_id, o.prog_start_m) s) sector_code,
           ac.name activity_name
      from operativo o
      left join public.activities_catalog ac on ac.id = o.activity_id
     where (p_crew is null or o.assigned_crew_id = p_crew)
  ), filtrado as (
    select b.* from base b
     where (p_sector is null or b.sector_code = p_sector)
       and (p_busqueda is null or b.pci_code ilike '%' || p_busqueda || '%' or b.item_number::text = p_busqueda
            or b.description ilike '%' || p_busqueda || '%' or b.activity_name ilike '%' || p_busqueda || '%')
  ), fotos as (
    select f.id,
           count(e.id) filter (where e.phase = 'antes') antes,
           count(e.id) filter (where e.phase = 'durante') durante,
           count(e.id) filter (where e.phase = 'despues') despues
      from filtrado f
      left join public.evidences e on e.pci_item_id = f.id and e.deleted_at is null
                                  and (not v_visor or e.publicada_version is not null)
     group by f.id
  ), it0 as (
    select f.*,
           (ph.antes > 0 and ph.durante > 0 and ph.despues > 0) completa,
           array_remove(array[case when ph.antes = 0 then 'antes' end, case when ph.durante = 0 then 'durante' end,
                              case when ph.despues = 0 then 'despues' end], null) faltan,
           (select count(*) from public.revision_observaciones o where o.pci_item_id = f.id and o.estado <> 'cerrada'
               and (not v_visor or o.origen = 'COVINCA' or f.publicacion_version > 0)) obs_abiertas
      from filtrado f join fotos ph on ph.id = f.id
  ), it as (
    -- Estado: atendidos, sin atención, observados, vencidos o con evidencia incompleta
    select * from it0
     where p_estado is null
        or (p_estado = 'atendido' and atendido) or (p_estado = 'sin_atencion' and not atendido)
        or (p_estado = 'observado' and (status = 'observado' or covinca_estado = 'observado' or obs_abiertas > 0))
        or (p_estado = 'vencido' and not atendido and due_date < p_corte)
        or (p_estado = 'evidencia_incompleta' and atendido and not completa)
  ), plazos as (
    select term_days plazo, min(due_date) vencimiento, count(*) total, count(*) filter (where atendido) atendidos
      from it group by term_days
  )
  select json_build_object(
    'visor', v_visor,
    -- R7-RES-01: el PCI elegido es un borrador (no publicado a las cuadrillas)
    'borrador', p_pci is not null and exists (select 1 from public.pcis p where p.id = p_pci and p.published_at is null),
    -- Ronda 6 (VIS-06): cifras con su alcance explícito
    'publicados', (select count(*) from it where publicacion_version > 0),
    'sin_publicar', (select count(*) from it where publicacion_version = 0),
    'corte', p_corte,
    'total', (select count(*) from it),
    'atendidos', (select count(*) from it where atendido),
    'sin_atencion', (select count(*) from it where not atendido),
    'avance', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where atendido) / count(*), 1) end from it),
    -- R7-ADM-01: la selección se distingue del universo del PCI (o de los PCI publicados)
    'filtrado', (p_estado is not null or p_sector is not null or p_crew is not null or p_busqueda is not null),
    'universo', (select json_build_object(
                   'total', count(*), 'atendidos', count(*) filter (where atendido),
                   'avance', case when count(*) = 0 then null else round(100.0 * count(*) filter (where atendido) / count(*), 1) end)
                   from operativo),
    -- R7-RES-01: los borradores, aparte (no son pendientes de ninguna cuadrilla)
    'borradores', case when p_pci is not null then null else (
                    select json_build_object('pcis', count(distinct pci_id), 'items', count(*),
                                             'vencidos', count(*) filter (where due_date < p_corte))
                      from alcance where not pci_publicado) end,
    'por_plazo', (select coalesce(json_agg(json_build_object(
                    'plazo', plazo, 'vencimiento', vencimiento, 'total', total, 'atendidos', atendidos,
                    'pendientes', total - atendidos,
                    'avance', case when total = 0 then null else round(100.0 * atendidos / total, 1) end) order by plazo), '[]'::json) from plazos),
    'evidencia', json_build_object(
       'completa', (select count(*) from it where atendido and completa),
       'incompleta', (select count(*) from it where atendido and not completa),
       'observaciones_abiertas', (select coalesce(sum(obs_abiertas), 0) from it),
       'conformes_covinca', (select count(*) from it where covinca_estado = 'conforme'),
       -- lo interno de SERVICON no se informa al Visor
       'por_validar', case when v_visor then null else (select count(*) from it where status in ('levantado', 'subsanado') and validado_servicon_at is null) end,
       'por_publicar', case when v_visor then null else (select count(*) from it where validado_servicon_at is not null and status in ('levantado', 'subsanado')
                          and (publicacion_version = 0 or publicacion_pendiente or covinca_estado = 'observado')) end,
       'por_revisar_covinca', (select count(*) from it where covinca_estado = 'por_revisar')),
    'incompletos', (select coalesce(json_agg(x), '[]'::json) from (
         select json_build_object('item_id', id, 'pci_id', pci_id, 'pci', pci_code, 'item', item_number, 'descripcion', description, 'faltan', faltan) x
           from it where atendido and not completa order by due_date, item_number limit 8) z),
    'ultimos_publicados', (select coalesce(json_agg(x), '[]'::json) from (
         select json_build_object('item_id', id, 'pci_id', pci_id, 'pci', pci_code, 'item', item_number, 'descripcion', description,
                                  'estado', case when covinca_estado = 'conforme' then 'Conforme'
                                                 when covinca_estado = 'observado' then 'Observado'
                                                 when not completa then 'Falta ' || public.fase_legible(faltan[1])
                                                 else 'Por revisar' end,
                                  'publicado_at', publicado_at) x
           from it where publicacion_version > 0 order by publicado_at desc nulls last limit 5) z),
    'plazos_por_completar', (select count(*) from plazos where total > atendidos),
    'vencidos', (select count(*) from it where not atendido and due_date < p_corte),
    -- VIS selector: todos los PCI del alcance, aunque haya uno elegido
    'pcis', (select coalesce(json_agg(json_build_object('id', p.id, 'code', p.code, 'borrador', p.published_at is null)
                                      order by (p.published_at is null), p.code desc), '[]'::json)
               from public.pcis p where p.service_id = p_service and p.deleted_at is null and p.id in (select distinct pci_id from alcance)),
    'sectores', (select coalesce(json_agg(distinct sector_code), '[]'::json) from base where sector_code is not null),
    'ultima_sincronizacion', (select max(s.finished_at) from public.sync_sessions s where s.service_id = p_service)
  ) into v_res;
  return v_res;
end $function$;

-- Se agrega p_busqueda: se reemplaza la firma anterior
drop function if exists public.inicio_pci_items(uuid, uuid, date, uuid, text, text, integer, date, text);

CREATE OR REPLACE FUNCTION public.inicio_pci_items(p_service uuid, p_pci uuid DEFAULT NULL::uuid, p_corte date DEFAULT CURRENT_DATE, p_crew uuid DEFAULT NULL::uuid, p_sector text DEFAULT NULL::text, p_cifra text DEFAULT 'total'::text, p_plazo integer DEFAULT NULL::integer, p_desde date DEFAULT NULL::date, p_estado text DEFAULT NULL::text, p_busqueda text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_visor boolean := public.es_visor(p_service); v_res json;
begin
  perform public.exigir_sesion();
  if not public.is_member(p_service) then raise exception 'SIGOV: sin acceso a este contrato' using errcode = '42501'; end if;
  with b as (
    select i.*, p.code pci_code, p.published_at is null pci_borrador, c.name crew_name,
           case when v_visor then i.publicacion_version > 0 and i.publicado_at::date <= p_corte
                else i.closed_at is not null and i.closed_at::date <= p_corte and i.status not in ('pendiente', 'en_atencion') end atendido,
           ac.name activity_name
      from public.pci_items i join public.pcis p on p.id = i.pci_id
      left join public.crews c on c.id = i.assigned_crew_id
      left join public.activities_catalog ac on ac.id = i.activity_id
     where i.service_id = p_service and i.deleted_at is null and p.deleted_at is null
       and i.pci_id in (select public.pcis_visibles())
       and (i.assigned_crew_id is null or i.assigned_crew_id in (select public.cuadrillas_visibles()))
       and (public.role_in(p_service) not in ('supervisor', 'jefe_cuadrilla')
            or i.assigned_crew_id = any(coalesce(public.mis_cuadrillas(p_service), '{}'::uuid[])))
       -- R7-RES-01: solo PCI publicados; un borrador solo si se eligió ese PCI
       and (p.published_at is not null or i.pci_id = p_pci)
       and (p_pci is null or i.pci_id = p_pci) and (p_crew is null or i.assigned_crew_id = p_crew)
       and (p_plazo is null or i.term_days = p_plazo)
       and (p_desde is null or coalesce(p.notified_on, p.received_on, p.created_at::date) >= p_desde)
       and (v_visor is false or i.publicacion_version > 0) -- Ronda 6 (VIS-05): el Visor nunca exporta filas sin publicar
  )
  select coalesce(json_agg(x order by (x->>'item')::int), '[]'::json) into v_res from (
    select json_build_object('item_id', b.id, 'pci_id', b.pci_id, 'pci', b.pci_code, 'item', b.item_number, 'plazo', b.term_days,
                             'vencimiento', b.due_date, 'estado', b.status, 'covinca', b.covinca_estado,
                             'publicacion_version', b.publicacion_version, 'crew', b.crew_name, 'description', b.description,
                             'pci_borrador', b.pci_borrador) x
      from b
     where (p_busqueda is null or b.pci_code ilike '%' || p_busqueda || '%' or b.item_number::text = p_busqueda
            or b.description ilike '%' || p_busqueda || '%' or b.activity_name ilike '%' || p_busqueda || '%')
       and (p_estado is null
            or (p_estado = 'atendido' and b.atendido)
            or (p_estado = 'sin_atencion' and not b.atendido)
            or (p_estado = 'observado' and (b.status = 'observado' or b.covinca_estado = 'observado'
                                            or exists (select 1 from public.revision_observaciones o where o.pci_item_id = b.id and o.estado <> 'cerrada'
                                                         and (not v_visor or o.origen = 'COVINCA' or b.publicacion_version > 0))))
            -- el mismo criterio que la cifra «Vencidos al corte» del tablero
            or (p_estado = 'vencido' and not b.atendido and b.due_date < p_corte)
            or (p_estado = 'evidencia_incompleta' and b.atendido
                and exists (select 1 from (select count(*) filter (where e.phase = 'antes') a, count(*) filter (where e.phase = 'durante') d, count(*) filter (where e.phase = 'despues') dp
                                             from public.evidences e where e.pci_item_id = b.id and e.deleted_at is null and (not v_visor or e.publicada_version is not null)) x
                            where x.a = 0 or x.d = 0 or x.dp = 0)))
       and (p_sector is null or (select s.code from public.sector_de(b.section_id, b.prog_start_m) s) = p_sector)
       and case p_cifra
             when 'atendidos' then b.atendido
             when 'sin_atencion' then not b.atendido
             else true end
  ) z;
  return v_res;
end $function$;

revoke all on function public.inicio_pci_items(uuid, uuid, date, uuid, text, text, integer, date, text, text) from public, anon;
grant execute on function public.inicio_pci_items(uuid, uuid, date, uuid, text, text, integer, date, text, text) to authenticated, service_role;
