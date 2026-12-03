-- Ronda 6 (TR-09): una sesión vencida no se disfraza de falta de permiso.
-- Sin usuario en la petición (sesión vencida o no renovada), las consultas de
-- contexto dicen «tu sesión venció» (código 28000) en vez de «sin acceso a esa
-- cuadrilla» o «no perteneces a este contrato». Y el permiso real se dice preciso:
-- contrato no asignado ≠ cuadrilla no a tu cargo.
create or replace function public.exigir_sesion()
returns void language plpgsql stable set search_path to 'public' as $$
begin
  if auth.uid() is null then
    raise exception 'SIGOV: tu sesión venció. Vuelve a entrar con tu usuario: lo que tenías guardado no se pierde y se retoma el mismo contrato'
      using errcode = '28000';
  end if;
end $$;
grant execute on function public.exigir_sesion() to authenticated, anon;

-- requerimiento_calcular
CREATE OR REPLACE FUNCTION public.requerimiento_calcular(p_plan uuid, p_crew uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w public.weekly_plans; v_res json;
begin
  perform public.exigir_sesion();
  select * into w from public.weekly_plans where id = p_plan and deleted_at is null;
  if not found then raise exception 'SIGOV: la semana no existe'; end if;
  if not public.is_member(w.service_id) then
    raise exception 'SIGOV: tu usuario no está asignado a este contrato. Pide al Administrador que te agregue (Gestión › Usuarios)' using errcode = '42501';
  end if;
  if public.es_visor(w.service_id) or not public.cuadrilla_a_mi_cargo(w.service_id, p_crew) then
    raise exception 'SIGOV: esa cuadrilla no está a tu cargo en este contrato. El Administrador la asigna en Gestión › Cuadrillas' using errcode = '42501';
  end if;
  with partidas as (
    select i.activity_id, a.code act_code, a.name act_name, u.symbol act_unit,
           string_agg(distinct coalesce(i.origen, 'MR'), '/') origen, sum(i.target_qty) metrado, min(i.sort_order) orden
      from public.plan_items i
      join public.activities_catalog a on a.id = i.activity_id
      left join public.units u on u.id = coalesce(i.unit_id, a.unit_id)
     where i.plan_id = w.id and i.crew_id = p_crew and i.deleted_at is null and i.status <> 'cancelado'
     group by i.activity_id, a.code, a.name, u.symbol
  ), base as (
    select p.*, r.supply_id, r.cantidad rendimiento, s.code sup_code, s.name sup_name, su.symbol sup_unit, nullif(s.presentacion, 0) presentacion, s.presentacion_nombre,
           round(p.metrado * r.cantidad, 3) pre,
           coalesce((select st.stock from public.v_stock_cuadrilla st where st.crew_id = p_crew and st.supply_id = r.supply_id), 0) stock_total
      from partidas p
      join public.rendimientos r on r.activity_id = p.activity_id and r.service_id = w.service_id
      join public.supplies s on s.id = r.supply_id
      left join public.units su on su.id = s.unit_id
  ), orden as (
    select b.*, coalesce(sum(b.pre) over (partition by b.supply_id order by b.orden, b.act_code rows between unbounded preceding and 1 preceding), 0) usado_antes
      from base b
  ), calc as (
    select o.*, greatest(least(o.stock_total - o.usado_antes, o.pre), 0) stock_asignado
      from orden o
  )
  select json_build_object(
    'lineas', (select coalesce(json_agg(json_build_object(
                  'activity_id', c.activity_id, 'partida', c.act_name, 'codigo_partida', c.act_code, 'unidad_partida', c.act_unit,
                  'metrado', c.metrado, 'supply_id', c.supply_id, 'recurso', c.sup_name, 'codigo_recurso', c.sup_code,
                  'unidad_recurso', c.sup_unit, 'unidad_rend', coalesce(c.sup_unit, '') || '/' || coalesce(c.act_unit, ''),
                  'rendimiento', c.rendimiento, 'origen', c.origen, 'pre', c.pre, 'stock', round(c.stock_asignado, 3),
                  'requerir', round(greatest(c.pre - c.stock_asignado, 0), 3),
                  -- Pedido práctico: redondeado al múltiplo de la presentación (cilindro de 55 gal…) o a la unidad
                  'practica', ceil(greatest(c.pre - c.stock_asignado, 0) / coalesce(c.presentacion, 1)) * coalesce(c.presentacion, 1),
                  'sugerido', ceil(greatest(c.pre - c.stock_asignado, 0) / coalesce(c.presentacion, 1)) * coalesce(c.presentacion, 1),
                  'presentacion', c.presentacion, 'presentacion_nombre', c.presentacion_nombre,
                  'remanente', round(c.stock_asignado + ceil(greatest(c.pre - c.stock_asignado, 0) / coalesce(c.presentacion, 1)) * coalesce(c.presentacion, 1) - c.pre, 3))
                order by c.orden, c.act_code, c.sup_code), '[]'::json) from calc c),
    'sin_rendimiento', (select coalesce(json_agg(json_build_object('partida', p.act_name, 'codigo', p.act_code, 'metrado', p.metrado, 'unidad', p.act_unit)), '[]'::json)
                          from partidas p where not exists (select 1 from public.rendimientos r where r.activity_id = p.activity_id and r.service_id = w.service_id)),
    'catalogo', (select json_build_object('rendimientos', count(*), 'actualizado', max(coalesce(updated_at, created_at)))
                   from public.rendimientos where service_id = w.service_id),
    'guardado', (select row_to_json(x) from (select q.version, q.lineas, q.nota, q.cuando, pr.full_name quien
                   from public.requerimientos_insumos q left join public.profiles pr on pr.id = q.quien
                  where q.plan_id = w.id and q.crew_id = p_crew order by q.version desc limit 1) x),
    'versiones', (select count(*) from public.requerimientos_insumos q where q.plan_id = w.id and q.crew_id = p_crew)
  ) into v_res;
  return v_res;
end $function$;

-- seguimiento_materiales
CREATE OR REPLACE FUNCTION public.seguimiento_materiales(p_service uuid, p_crew uuid, p_desde date, p_hasta date)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_res json;
begin
  perform public.exigir_sesion();
  if not public.is_member(p_service) then
    raise exception 'SIGOV: tu usuario no está asignado a este contrato. Pide al Administrador que te agregue (Gestión › Usuarios)' using errcode = '42501';
  end if;
  if public.es_visor(p_service) or not public.cuadrilla_a_mi_cargo(p_service, p_crew) then
    raise exception 'SIGOV: esa cuadrilla no está a tu cargo en este contrato. El Administrador la asigna en Gestión › Cuadrillas' using errcode = '42501';
  end if;
  with m as (select * from public.movimientos_confirmados(p_service, p_crew)),
  por as (
    select m.supply_id,
           coalesce(sum(m.entrada - m.salida) filter (where m.confirmado and m.fecha < p_desde), 0) apertura,
           coalesce(sum(m.entrada) filter (where m.confirmado and m.fecha between p_desde and p_hasta), 0) entradas,
           coalesce(sum(m.salida) filter (where m.confirmado and m.fecha between p_desde and p_hasta), 0) salidas,
           coalesce(sum(m.salida - m.entrada) filter (where not m.confirmado and m.fecha <= p_hasta), 0) por_validar,
           count(*) filter (where m.confirmado and m.fecha between p_desde and p_hasta) movimientos
      from m group by m.supply_id
  )
  select json_build_object(
    'insumos', (select coalesce(json_agg(json_build_object(
                  'supply_id', s.id, 'codigo', s.code, 'nombre', s.name, 'familia', coalesce(sc.name, s.category), 'unidad', u.symbol,
                  'apertura', p.apertura, 'entradas', p.entradas, 'salidas', p.salidas,
                  'teorico', p.apertura + p.entradas - p.salidas, 'por_validar', p.por_validar, 'movimientos', p.movimientos,
                  'conteo', (select json_build_object('id', c.id, 'contado', c.contado, 'teorico', c.teorico, 'diferencia', c.diferencia,
                                                      'estado', c.estado, 'cuando', c.contado_at, 'nota', c.nota)
                               from public.conteos_fisicos c where c.crew_id = p_crew and c.supply_id = s.id
                                -- el del periodo o, si lo hay, el que espera decisión (se ve hasta autorizarlo o descartarlo)
                                and ((c.contado_at at time zone 'America/Lima')::date between p_desde and p_hasta or c.estado = 'registrado')
                              order by (c.estado = 'registrado') desc, c.contado_at desc limit 1))
                order by coalesce(sc.orden, 999), s.code), '[]'::json)
                 from por p join public.supplies s on s.id = p.supply_id
                 left join public.supply_categories sc on sc.code = s.category left join public.units u on u.id = s.unit_id),
    'movimientos', (select coalesce(json_agg(json_build_object('id', m.id, 'supply_id', m.supply_id, 'insumo', s.name, 'fecha', m.fecha,
                       'entrada', m.entrada, 'salida', m.salida, 'tipo', m.tipo, 'documento', m.documento, 'notas', m.notas,
                       'confirmado', m.confirmado) order by m.fecha, s.code), '[]'::json)
                      from m join public.supplies s on s.id = m.supply_id where m.fecha between p_desde and p_hasta),
    'conteos_pendientes', (select count(*) from public.conteos_fisicos c where c.crew_id = p_crew and c.estado = 'registrado')
  ) into v_res;
  return v_res;
end $function$;

-- inicio_pci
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

  with base as (
    select i.*, p.code pci_code, coalesce(p.notified_on, p.received_on, p.created_at::date) pci_fecha,
           (select s.code from public.sector_de(i.section_id, i.prog_start_m) s) sector_code,
           a.name activity_name
      from public.pci_items i
      join public.pcis p on p.id = i.pci_id
      left join public.activities_catalog a on a.id = i.activity_id
     where i.service_id = p_service and i.deleted_at is null and p.deleted_at is null
       -- el mismo alcance que la tabla (supervisor: sus cuadrillas; jefe: la suya)
       and i.pci_id in (select public.pcis_visibles())
       and (i.assigned_crew_id is null or i.assigned_crew_id in (select public.cuadrillas_visibles()))
       -- supervisor y jefe: solo lo asignado a sus cuadrillas (no lo que aún no tiene cuadrilla)
       and (public.role_in(p_service) not in ('supervisor', 'jefe_cuadrilla')
            or i.assigned_crew_id = any(coalesce(public.mis_cuadrillas(p_service), '{}'::uuid[])))
       and (p_pci is null or i.pci_id = p_pci)
       and (p_crew is null or i.assigned_crew_id = p_crew)
       and (p_desde is null or coalesce(p.notified_on, p.received_on, p.created_at::date) >= p_desde)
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
           case when v_visor then f.publicacion_version > 0 and f.publicado_at::date <= p_corte
                else f.closed_at is not null and f.closed_at::date <= p_corte
                     and f.status not in ('pendiente', 'en_atencion') end atendido,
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
    -- Ronda 6 (VIS-06): cifras con su alcance explícito
    'publicados', (select count(*) from it where publicacion_version > 0),
    'sin_publicar', (select count(*) from it where publicacion_version = 0),
    'corte', p_corte,
    'total', (select count(*) from it),
    'atendidos', (select count(*) from it where atendido),
    'sin_atencion', (select count(*) from it where not atendido),
    'avance', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where atendido) / count(*), 1) end from it),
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
    'pcis', (select coalesce(json_agg(json_build_object('id', p.id, 'code', p.code) order by p.code desc), '[]'::json)
               from public.pcis p where p.service_id = p_service and p.deleted_at is null and p.id in (select distinct pci_id from base)),
    'sectores', (select coalesce(json_agg(distinct sector_code), '[]'::json) from base where sector_code is not null),
    'ultima_sincronizacion', (select max(s.finished_at) from public.sync_sessions s where s.service_id = p_service)
  ) into v_res;
  return v_res;
end $function$;

-- inicio_pci_items
CREATE OR REPLACE FUNCTION public.inicio_pci_items(p_service uuid, p_pci uuid DEFAULT NULL::uuid, p_corte date DEFAULT CURRENT_DATE, p_crew uuid DEFAULT NULL::uuid, p_sector text DEFAULT NULL::text, p_cifra text DEFAULT 'total'::text, p_plazo integer DEFAULT NULL::integer, p_desde date DEFAULT NULL::date, p_estado text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_visor boolean := public.es_visor(p_service); v_res json;
begin
  perform public.exigir_sesion();
  if not public.is_member(p_service) then raise exception 'SIGOV: sin acceso a este contrato' using errcode = '42501'; end if;
  select coalesce(json_agg(x order by (x->>'item')::int), '[]'::json) into v_res from (
    select json_build_object('item_id', i.id, 'pci_id', i.pci_id, 'pci', p.code, 'item', i.item_number, 'plazo', i.term_days,
                             'vencimiento', i.due_date, 'estado', i.status, 'covinca', i.covinca_estado,
                             'publicacion_version', i.publicacion_version, 'crew', c.name, 'description', i.description) x
      from public.pci_items i join public.pcis p on p.id = i.pci_id left join public.crews c on c.id = i.assigned_crew_id
     where i.service_id = p_service and i.deleted_at is null
       and i.pci_id in (select public.pcis_visibles())
       and (i.assigned_crew_id is null or i.assigned_crew_id in (select public.cuadrillas_visibles()))
       and (public.role_in(p_service) not in ('supervisor', 'jefe_cuadrilla')
            or i.assigned_crew_id = any(coalesce(public.mis_cuadrillas(p_service), '{}'::uuid[])))
       and (p_pci is null or i.pci_id = p_pci) and (p_crew is null or i.assigned_crew_id = p_crew)
       and (p_plazo is null or i.term_days = p_plazo)
       and (p_desde is null or coalesce(p.notified_on, p.received_on, p.created_at::date) >= p_desde)
       and (p_estado is null
            or (p_estado = 'atendido' and case when v_visor then i.publicacion_version > 0 and i.publicado_at::date <= p_corte
                                                else i.closed_at is not null and i.closed_at::date <= p_corte and i.status not in ('pendiente', 'en_atencion') end)
            or (p_estado = 'sin_atencion' and not case when v_visor then i.publicacion_version > 0 and i.publicado_at::date <= p_corte
                                                else i.closed_at is not null and i.closed_at::date <= p_corte and i.status not in ('pendiente', 'en_atencion') end)
            or (p_estado = 'observado' and (i.status = 'observado' or i.covinca_estado = 'observado'
                                            or exists (select 1 from public.revision_observaciones o where o.pci_item_id = i.id and o.estado <> 'cerrada')))
            or (p_estado = 'vencido' and i.due_date < p_corte and i.status in ('pendiente', 'en_atencion', 'observado'))
            or (p_estado = 'evidencia_incompleta' and case when v_visor then i.publicacion_version > 0 and i.publicado_at::date <= p_corte
                                                else i.closed_at is not null and i.closed_at::date <= p_corte and i.status not in ('pendiente', 'en_atencion') end
                and exists (select 1 from (select count(*) filter (where e.phase = 'antes') a, count(*) filter (where e.phase = 'durante') d, count(*) filter (where e.phase = 'despues') dp
                                             from public.evidences e where e.pci_item_id = i.id and e.deleted_at is null and (not v_visor or e.publicada_version is not null)) x
                            where x.a = 0 or x.d = 0 or x.dp = 0)))
       and (p_sector is null or (select s.code from public.sector_de(i.section_id, i.prog_start_m) s) = p_sector)
       and (v_visor is false or i.publicacion_version > 0) -- Ronda 6 (VIS-05): el Visor nunca exporta filas sin publicar
       and case p_cifra
             when 'atendidos' then case when v_visor then i.publicacion_version > 0 and i.publicado_at::date <= p_corte
                                        else i.closed_at is not null and i.closed_at::date <= p_corte and i.status not in ('pendiente', 'en_atencion') end
             when 'sin_atencion' then not case when v_visor then i.publicacion_version > 0 and i.publicado_at::date <= p_corte
                                        else i.closed_at is not null and i.closed_at::date <= p_corte and i.status not in ('pendiente', 'en_atencion') end
             else true end
  ) z;
  return v_res;
end $function$;

-- mi_avance
CREATE OR REPLACE FUNCTION public.mi_avance(p_crew_id uuid, p_desde date, p_hasta date)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_servicio uuid;
  v_hoy date := public.hoy_peru();
  v_aviso int;
  v_semana jsonb;
  v_dias jsonb;
  v_pci jsonb;
  v_evid jsonb;
  v_gastos jsonb;
  v_solic jsonb;
begin
  perform public.exigir_sesion();
  select c.service_id into v_servicio from public.crews c where c.id = p_crew_id and c.deleted_at is null;
  if v_servicio is null then raise exception 'SIGOV: la cuadrilla no existe'; end if;
  if not public.is_member(v_servicio) then
    raise exception 'SIGOV: no perteneces a este contrato' using errcode = '42501';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'SIGOV: el periodo debe ser de hasta dos meses';
  end if;

  v_aviso := coalesce(((public.ajustes_del_servicio(v_servicio)::jsonb)->'alertas'->>'dias_aviso_pci')::int, 2);

  -- ─── La programación del periodo ─────────────────────────────────────
  -- Lo reprogramado sale de la cuenta (vive en su nueva fecha) y lo
  -- cancelado no se le pidió a nadie.
  select jsonb_build_object(
           'asignadas',    count(*),
           'ejecutadas',   count(*) filter (where status in ('ejecutado', 'por_validar')),
           'por_validar',  count(*) filter (where status = 'por_validar'),
           'en_ejecucion', count(*) filter (where status = 'en_curso'),
           'pendientes',   count(*) filter (where status = 'programado'),
           'atrasadas',    count(*) filter (where status = 'programado' and scheduled_on < v_hoy),
           'suspendidas',  count(*) filter (where status = 'suspendido'))
    into v_semana
    from public.plan_items
   where crew_id = p_crew_id and deleted_at is null
     and scheduled_on between p_desde and p_hasta
     and status not in ('cancelado', 'reprogramado');

  select coalesce(jsonb_agg(jsonb_build_object('fecha', d.fecha, 'asignadas', d.asignadas, 'ejecutadas', d.ejecutadas)
                            order by d.fecha), '[]'::jsonb)
    into v_dias
    from (
      select g::date as fecha,
             count(pi.id) as asignadas,
             count(pi.id) filter (where pi.status in ('ejecutado', 'por_validar')) as ejecutadas
        from generate_series(p_desde, p_hasta, interval '1 day') g
        left join public.plan_items pi
          on pi.crew_id = p_crew_id and pi.deleted_at is null and pi.scheduled_on = g::date
         and pi.status not in ('cancelado', 'reprogramado')
       group by g
    ) d;

  -- ─── El PCI de la cuadrilla (todo lo abierto, sin importar el periodo) ──
  select jsonb_build_object(
           'documentos',  count(distinct i.pci_id) filter (where i.status not in ('validado')),
           'items',       count(*),
           'pendientes',  count(*) filter (where i.status in ('pendiente', 'en_atencion', 'observado', 'rechazado')),
           'en_atencion', count(*) filter (where i.status = 'en_atencion'),
           'observados',  count(*) filter (where i.status in ('observado', 'rechazado')),
           'levantados',  count(*) filter (where i.status in ('levantado', 'subsanado', 'validado')),
           'conformes',   count(*) filter (where i.status = 'validado'),
           'vence_hoy',   count(*) filter (where i.status in ('pendiente', 'en_atencion', 'observado', 'rechazado') and i.due_date = v_hoy),
           'por_vencer',  count(*) filter (where i.status in ('pendiente', 'en_atencion', 'observado', 'rechazado')
                                             and i.due_date > v_hoy and i.due_date - v_hoy <= v_aviso),
           'vencidos',    count(*) filter (where i.status in ('pendiente', 'en_atencion', 'observado', 'rechazado') and i.due_date < v_hoy),
           'proximo_vencimiento', min(i.due_date) filter (where i.status in ('pendiente', 'en_atencion', 'observado', 'rechazado') and i.due_date >= v_hoy))
    into v_pci
    from public.pci_items i
    join public.pcis p on p.id = i.pci_id and p.deleted_at is null and p.published_at is not null
   where i.assigned_crew_id = p_crew_id and i.deleted_at is null;

  -- ─── Las evidencias de lo registrado en el periodo ───────────────────
  -- Completa: tiene al menos las fotos mínimas de su actividad y, si empezó
  -- con «antes», también tiene su «después».
  with r as (
    select we.id,
           coalesce(a.requires_photo, true) as pide_foto,
           greatest(coalesce(a.min_photos, 1), 1) as minimo,
           count(e.id) as fotos,
           count(e.id) filter (where e.phase = 'antes') as antes,
           count(e.id) filter (where e.phase = 'despues') as despues
      from public.work_entries we
      join public.work_orders wo on wo.id = we.work_order_id and wo.deleted_at is null
      left join public.activities_catalog a on a.id = we.activity_id
      left join public.evidences e on e.work_entry_id = we.id and e.deleted_at is null
     where wo.crew_id = p_crew_id and we.deleted_at is null
       and wo.work_date between p_desde and p_hasta
     group by we.id, a.requires_photo, a.min_photos
  )
  select jsonb_build_object(
           'registros',   count(*),
           'fotos',       coalesce(sum(fotos), 0),
           'completas',   count(*) filter (where not pide_foto or (fotos >= minimo and (antes = 0 or despues > 0))),
           'incompletas', count(*) filter (where pide_foto and (fotos < minimo or (antes > 0 and despues = 0))),
           'sin_fotos',   count(*) filter (where pide_foto and fotos = 0),
           'faltan_fotos', count(*) filter (where pide_foto and fotos > 0 and fotos < minimo),
           'sin_despues', count(*) filter (where pide_foto and fotos >= minimo and antes > 0 and despues = 0))
    into v_evid
    from r;

  -- ─── Los gastos de la caja de la cuadrilla en el periodo ─────────────
  select jsonb_build_object(
           'total',       coalesce(sum(m.amount) filter (where m.kind = 'gasto'), 0),
           'cantidad',    count(*) filter (where m.kind = 'gasto'),
           'por_revisar', count(*) filter (where m.kind = 'gasto' and m.status = 'registrado'),
           'observados',  count(*) filter (where m.kind = 'gasto' and m.status = 'observado'),
           'depositos',   coalesce(sum(m.amount) filter (where m.kind = 'deposito'), 0),
           'saldo',       (select b.balance from public.v_cash_boxes b where b.crew_id = p_crew_id and b.is_active limit 1))
    into v_gastos
    from public.cash_movements m
    join public.cash_boxes b on b.id = m.cash_box_id
   where b.crew_id = p_crew_id and m.deleted_at is null and m.status <> 'anulado'
     and m.occurred_on between p_desde and p_hasta;

  -- ─── Las solicitudes abiertas (depósito y materiales) ────────────────
  select jsonb_build_object(
           'depositos_abiertas',   (select count(*) from public.deposit_requests d join public.cash_boxes b on b.id = d.cash_box_id
                                     where b.crew_id = p_crew_id and d.deleted_at is null
                                       and d.status in ('solicitado', 'en_evaluacion', 'aprobado')),
           'depositos_observadas', (select count(*) from public.deposit_requests d join public.cash_boxes b on b.id = d.cash_box_id
                                     where b.crew_id = p_crew_id and d.deleted_at is null and d.status = 'observado'),
           'depositos_atendidas',  (select count(*) from public.deposit_requests d join public.cash_boxes b on b.id = d.cash_box_id
                                     where b.crew_id = p_crew_id and d.deleted_at is null and d.status = 'depositado'
                                       and (d.resolved_at at time zone 'America/Lima')::date between p_desde and p_hasta),
           'materiales_abiertos',  (select count(*) from public.supply_requests s
                                     where s.crew_id = p_crew_id and s.deleted_at is null
                                       and s.status in ('solicitado', 'aprobado', 'parcial')),
           'materiales_borrador',  (select count(*) from public.supply_requests s
                                     where s.crew_id = p_crew_id and s.deleted_at is null and s.status = 'borrador'))
    into v_solic;

  return jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta, 'hoy', v_hoy, 'calculado', now(),
    'semana', v_semana, 'dias', v_dias, 'pci', v_pci,
    'evidencias', v_evid, 'gastos', v_gastos, 'solicitudes', v_solic
  )::json;
end $function$;

-- apoyo_verificar
CREATE OR REPLACE FUNCTION public.apoyo_verificar(p_pci uuid, p_origen uuid, p_destino uuid, p_alcance text DEFAULT 'pci'::text, p_items uuid[] DEFAULT '{}'::uuid[], p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_hasta timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.pcis; v_tmp public.apoyos_temporales; v_res json; o public.crews; t public.crews;
begin
  perform public.exigir_sesion();
  select * into p from public.pcis where id = p_pci and deleted_at is null;
  if not found or not public.is_member(p.service_id) or public.role_in(p.service_id) not in ('supervisor', 'admin', 'residente') then
    raise exception 'SIGOV: sin acceso' using errcode = '42501';
  end if;
  select * into o from public.crews where id = p_origen;
  select * into t from public.crews where id = p_destino;
  v_tmp.pci_id := p_pci; v_tmp.crew_destino := p_destino; v_tmp.alcance := coalesce(p_alcance, 'pci'); v_tmp.items := coalesce(p_items, '{}');
  with it as (select i.* from public.pci_items i where i.id in (select public.apoyo_items(v_tmp)))
  select json_build_object(
    'items', (select count(*) from it),
    'por_plazo', (select coalesce(json_agg(json_build_object('plazo', term_days, 'n', n) order by term_days), '[]'::json)
                    from (select term_days, count(*) n from it group by term_days) x),
    'titular', json_build_object('cuadrilla', t.name, 'jefe', (select full_name from public.profiles where id = t.leader_id)),
    'origen', json_build_object('cuadrilla', o.name, 'jefe', (select full_name from public.profiles where id = o.leader_id)),
    'solapamientos', (select coalesce(json_agg(json_build_object('pci', x.code, 'destino', cd.name, 'desde', a.desde, 'hasta', a.hasta)), '[]'::json)
                        from public.apoyos_temporales a join public.pcis x on x.id = a.pci_id join public.crews cd on cd.id = a.crew_destino
                       where a.crew_origen = p_origen and a.estado = 'vigente' and a.hasta > now()
                         and p_desde is not null and p_hasta is not null and a.desde < p_hasta and a.hasta > p_desde),
    'carga_origen', (select count(*) from public.pci_items i where i.assigned_crew_id = p_origen and i.deleted_at is null
                       and i.status in ('pendiente', 'en_atencion', 'observado')
                       and p_hasta is not null and i.due_date <= (p_hasta at time zone 'America/Lima')::date),
    'sincronizacion', (select json_build_object('ultimo', max(s.finished_at), 'fallos_ultima', (array_agg(s.failed_count order by s.started_at desc))[1])
                         from public.sync_sessions s where s.profile_id = o.leader_id and s.service_id = p.service_id),
    'publicado', p.published_at is not null
  ) into v_res;
  return v_res;
end $function$;

-- pci_designacion_resumen
CREATE OR REPLACE FUNCTION public.pci_designacion_resumen(p_pci uuid, p_crew uuid DEFAULT NULL::uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.pcis; v_res json;
begin
  perform public.exigir_sesion();
  select * into p from public.pcis where id = p_pci and deleted_at is null;
  if not found or not public.is_member(p.service_id) or public.es_visor(p.service_id) then
    raise exception 'SIGOV: sin acceso a este PCI' using errcode = '42501';
  end if;
  with it as (
    select i.*, (select count(*) from public.evidences e where e.pci_item_id = i.id and e.deleted_at is null) fotos
      from public.pci_items i where i.pci_id = p.id and i.deleted_at is null
  ), act as (
    select d.*, c.name crew_name, c.code crew_code, pr.full_name jefe_nombre
      from public.pci_designaciones d join public.crews c on c.id = d.crew_id left join public.profiles pr on pr.id = d.jefe_id
     where d.pci_id = p.id and d.estado = 'vigente'
  )
  select json_build_object(
    'pci', json_build_object('id', p.id, 'code', p.code, 'title', p.title, 'publicado', p.published_at is not null),
    'total', (select count(*) from it),
    'por_plazo', (select coalesce(json_agg(json_build_object('plazo', term_days, 'n', n) order by term_days), '[]'::json)
                    from (select term_days, count(*) n from it group by term_days) x),
    'abiertos', (select count(*) from it where status in ('pendiente', 'en_atencion', 'observado')),
    'atendidos', (select count(*) from it where status not in ('pendiente', 'en_atencion', 'observado')),
    'por_cuadrilla', (select coalesce(json_agg(json_build_object('crew_id', x.assigned_crew_id, 'nombre', coalesce(c.name, 'Sin cuadrilla'),
                                'abiertos', x.ab, 'atendidos', x.at, 'gestionable', public.revisa_cuadrilla(p.service_id, x.assigned_crew_id))
                              order by c.code nulls first), '[]'::json)
                        from (select assigned_crew_id, count(*) filter (where status in ('pendiente', 'en_atencion', 'observado')) ab,
                                     count(*) filter (where status not in ('pendiente', 'en_atencion', 'observado')) at
                                from it group by assigned_crew_id) x left join public.crews c on c.id = x.assigned_crew_id),
    'actual', (select row_to_json(a) from (select id, crew_id, crew_name, crew_code, jefe_id, jefe_nombre, desde, hasta, motivo, creada_at,
                     case when hasta < public.hoy_peru() then 'vencida' when desde > public.hoy_peru() then 'programada' else 'vigente' end vigencia,
                     public.revisa_cuadrilla(p.service_id, crew_id) and public.role_in(p.service_id) = 'supervisor' puedo_retirar
                from act) a),
    -- Ver impacto del retiro: lo abierto que pierde acceso operativo; nada se borra
    'impacto', (select json_build_object('abiertos', count(*) filter (where status in ('pendiente', 'en_atencion', 'observado')),
                                         'con_fotos', count(*) filter (where status in ('pendiente', 'en_atencion', 'observado') and fotos > 0),
                                         'atendidos', count(*) filter (where status not in ('pendiente', 'en_atencion', 'observado')))
                  from it where it.assigned_crew_id = (select crew_id from act)),
    -- Revisar cambios para la cuadrilla elegida
    'cambios', case when p_crew is null then null else (select json_build_object(
                  'pasan', count(*) filter (where status in ('pendiente', 'en_atencion', 'observado') and assigned_crew_id is distinct from p_crew
                                            and public.revisa_cuadrilla(p.service_id, assigned_crew_id)),
                  'ya_suyos', count(*) filter (where status in ('pendiente', 'en_atencion', 'observado') and assigned_crew_id = p_crew),
                  'fuera_de_alcance', count(*) filter (where status in ('pendiente', 'en_atencion', 'observado') and assigned_crew_id is distinct from p_crew
                                                       and not public.revisa_cuadrilla(p.service_id, assigned_crew_id)),
                  'conservan_ejecucion', count(*) filter (where status not in ('pendiente', 'en_atencion', 'observado')))
                from it) end,
    -- Revisar disponibilidad de la cuadrilla elegida
    'disponibilidad', case when p_crew is null then null else json_build_object(
                  'designaciones', (select coalesce(json_agg(json_build_object('pci', x.code, 'desde', d.desde, 'hasta', d.hasta)), '[]'::json)
                                      from public.pci_designaciones d join public.pcis x on x.id = d.pci_id
                                     where d.crew_id = p_crew and d.estado = 'vigente' and d.pci_id <> p.id),
                  'abiertos_asignados', (select count(*) from public.pci_items i where i.assigned_crew_id = p_crew and i.deleted_at is null
                                           and i.status in ('pendiente', 'en_atencion', 'observado')),
                  'vencen_7d', (select count(*) from public.pci_items i where i.assigned_crew_id = p_crew and i.deleted_at is null
                                  and i.status in ('pendiente', 'en_atencion', 'observado') and i.due_date <= public.hoy_peru() + 7)) end,
    'historial', (select coalesce(json_agg(json_build_object('estado', d.estado, 'cuadrilla', c.name, 'jefe', pj.full_name,
                         'desde', d.desde, 'hasta', d.hasta, 'motivo', d.motivo, 'asignados', d.items_asignados, 'conservados', d.items_conservados,
                         'por', pc.full_name, 'cuando', d.creada_at, 'retirada_por', pr.full_name, 'retirada_at', d.retirada_at,
                         'motivo_retiro', d.motivo_retiro, 'liberados', d.items_liberados) order by d.creada_at desc), '[]'::json)
                    from public.pci_designaciones d join public.crews c on c.id = d.crew_id
                    left join public.profiles pj on pj.id = d.jefe_id left join public.profiles pc on pc.id = d.creada_por
                    left join public.profiles pr on pr.id = d.retirada_por
                   where d.pci_id = p.id)
  ) into v_res;
  return v_res;
end $function$;

