-- Ronda 6 (SSOMA-01): regularizar ATS y charla de una jornada anterior desde el parte.
-- 1) El mensaje de envío nombra la jornada del parte y la ruta (antes mandaba a los documentos de hoy).
-- 2) El jefe puede cargar el adjunto de una jornada anterior mientras su reporte no esté validado;
--    la página conserva doc_date (jornada) y taken_at/created_at (fecha real de carga).
-- 3) Jornada cerrada (reporte validado) o futura: se bloquea y se dice quién regulariza.
CREATE OR REPLACE FUNCTION public.enviar_parte(p_id uuid, p_crew_id uuid DEFAULT NULL::uuid, p_fecha date DEFAULT NULL::date)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.work_orders;
  v_sup uuid;
  v_cuadrilla text;
  v_faltan text[];
begin
  perform public.exigir_accion((public.parte_por(p_id, p_crew_id, p_fecha)).service_id, 'reporte_diario', 'crear');  -- Roles y permisos (0159)
  v := public.parte_por(p_id, p_crew_id, p_fecha);
  if v.id is null then raise exception 'SIGOV: ese parte todavía no llega a la nube'; end if;
  if not public.puede_llevar_parte(v) then
    raise exception 'SIGOV: ese parte es de otra cuadrilla' using errcode = '42501';
  end if;
  if v.status = 'enviado' then return json_build_object('estado', 'enviado'); end if;
  if v.status = 'validado' then raise exception 'SIGOV: el parte ya está validado'; end if;
  if not exists (select 1 from public.work_entries e where e.work_order_id = v.id and e.deleted_at is null) then
    raise exception 'SIGOV: registra al menos una actividad antes de enviar el reporte';
  end if;
  -- CASO 15: con fotos pero sin metrado, el reporte sigue incompleto
  v_faltan := public.parte_sin_metrado(v.id);
  if cardinality(v_faltan) > 0 then
    raise exception 'SIGOV: reporte incompleto: % sin metrado (%). Registra el metrado antes de enviarlo',
      case when cardinality(v_faltan) = 1 then '1 actividad' else cardinality(v_faltan) || ' actividades' end,
      array_to_string(v_faltan, ', ');
  end if;

  -- J04: un exceso de metrado se guarda (alerta, no bloqueo), pero el envío exige su motivo
  select array_agg(coalesce(a.name, 'actividad') order by a.name) into v_faltan
    from public.work_entries e left join public.activities_catalog a on a.id = e.activity_id
   where e.work_order_id = v.id and e.deleted_at is null and e.exceso is not null and nullif(trim(e.exceso_motivo), '') is null;
  if cardinality(v_faltan) > 0 then
    raise exception 'SIGOV: hay metrado por encima de lo solicitado sin motivo (%). Confirma el exceso con su motivo antes de enviar',
      array_to_string(v_faltan, ', ');
  end if;

  -- Jefe F4: cada formato requerido del día lleva al menos un adjunto
  v_faltan := public.parte_sin_adjuntos(v.id);
  if cardinality(v_faltan) > 0 then
    -- Ronda 6 (SSOMA-01): se nombra la jornada del parte (no la de hoy) y dónde se carga
    raise exception 'SIGOV: falta el adjunto de: % de la jornada del %. Cárgalo desde este reporte, en «Documentos de esta jornada» (queda con la fecha de esa jornada y la fecha real de carga), y vuelve a enviarlo',
      array_to_string(v_faltan, ', '), to_char(v.work_date, 'DD/MM/YYYY');
  end if;

  update public.work_orders set status = 'enviado', submitted_at = now(), updated_at = now() where id = v.id;

  -- El supervisor de la cuadrilla se entera; si no tiene, los supervisores del contrato
  select c.supervisor_id, c.name into v_sup, v_cuadrilla from public.crews c where c.id = v.crew_id;
  insert into public.notifications (service_id, profile_id, type, title, body, url, severity, data)
  select v.service_id, p, 'parte_enviado',
         format('Reporte diario %s · %s', to_char(v.work_date, 'DD/MM/YYYY'), coalesce(v_cuadrilla, '')),
         'Listo para validar', '/campo/' || v.id, 'info', jsonb_build_object('work_order_id', v.id)
    from (select v_sup as p where v_sup is not null
          union
          select m.profile_id from public.service_members m
           where v_sup is null and m.service_id = v.service_id and m.role = 'supervisor') x;

  return json_build_object('estado', 'enviado');
end $function$;

CREATE OR REPLACE FUNCTION public.cargar_pagina_documento(p_client_id uuid, p_service_id uuid, p_crew_id uuid, p_fecha date, p_tipo text, p_storage_path text, p_vehicle_id uuid DEFAULT NULL::uuid, p_titulo text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_taken_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_sha256 text DEFAULT NULL::text, p_width integer DEFAULT NULL::integer, p_height integer DEFAULT NULL::integer, p_size_bytes bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_doc public.documentos_del_dia;
begin
  perform public.exigir_accion(p_service_id, 'ssoma', 'crear');  -- Roles y permisos (0159)
  if not public.can_write(p_service_id) then
    raise exception 'SIGOV: no tienes permiso para cargar documentos' using errcode = '42501';
  end if;
  -- El jefe carga los de su cuadrilla; SSOMA y quien administra, cualquiera
  if not (public.puede_revisar_ssoma(p_service_id)
          or exists (select 1 from public.crews c where c.id = p_crew_id and c.leader_id = auth.uid())) then
    raise exception 'SIGOV: esa cuadrilla no es la tuya' using errcode = '42501';
  end if;
  -- Ronda 6 (SSOMA-01): el jefe regulariza una jornada anterior mientras su reporte no esté validado;
  -- con el reporte validado (o una fecha futura) corresponde a SSOMA o al Administrador.
  if not public.puede_revisar_ssoma(p_service_id) then
    if p_fecha > (now() at time zone 'America/Lima')::date then
      raise exception 'SIGOV: no se cargan documentos de una jornada futura (%)', to_char(p_fecha, 'DD/MM/YYYY') using errcode = '42501';
    end if;
    if exists (select 1 from public.work_orders w where w.crew_id = p_crew_id and w.work_date = p_fecha
                  and w.status = 'validado' and w.deleted_at is null)
       and not exists (select 1 from public.documentos_del_dia d where d.crew_id = p_crew_id and d.doc_date = p_fecha
                          and d.tipo = p_tipo::public.documento_tipo and d.vehicle_id is not distinct from p_vehicle_id
                          and d.estado = 'observado' and d.deleted_at is null) then
      raise exception 'SIGOV: la jornada del % está cerrada (su reporte diario ya fue validado). La regularización la hace el Encargado SSOMA o el Administrador', to_char(p_fecha, 'DD/MM/YYYY') using errcode = '42501';
    end if;
  end if;
  if split_part(p_storage_path, '/', 1) <> p_service_id::text then
    raise exception 'SIGOV: ruta de archivo inválida';
  end if;

  -- Reintento de la cola: la página ya está
  if exists (select 1 from public.documento_paginas where client_id = p_client_id) then
    select d.* into v_doc from public.documentos_del_dia d
      join public.documento_paginas p on p.documento_id = d.id
     where p.client_id = p_client_id;
    return json_build_object('documento_id', v_doc.id, 'estado', v_doc.estado);
  end if;

  select * into v_doc from public.documentos_del_dia
   where crew_id = p_crew_id and doc_date = p_fecha and tipo = p_tipo::public.documento_tipo
     and vehicle_id is not distinct from p_vehicle_id
     and coalesce(titulo, '') = coalesce(nullif(trim(p_titulo), ''), '')
     and deleted_at is null;

  if not found then
    insert into public.documentos_del_dia (service_id, crew_id, doc_date, tipo, vehicle_id, titulo, created_by)
    values (p_service_id, p_crew_id, p_fecha, p_tipo::public.documento_tipo, p_vehicle_id,
            nullif(trim(p_titulo), ''), auth.uid())
    returning * into v_doc;
  elsif v_doc.estado = 'observado' then
    -- Una foto nueva sobre lo observado es la subsanación: vuelve a revisión
    update public.documentos_del_dia
       set estado = 'subsanado', updated_at = now()
     where id = v_doc.id
    returning * into v_doc;
  elsif v_doc.estado = 'conforme' then
    raise exception 'SIGOV: ese documento ya está conforme; no se le agregan páginas';
  end if;

  insert into public.documento_paginas
    (client_id, documento_id, service_id, storage_path, lat, lng, taken_at, sha256, width, height, size_bytes, created_by)
  values
    (p_client_id, v_doc.id, p_service_id, p_storage_path, p_lat, p_lng, coalesce(p_taken_at, now()),
     p_sha256, p_width, p_height, p_size_bytes, auth.uid());

  return json_build_object('documento_id', v_doc.id, 'estado', v_doc.estado);
end $function$;
