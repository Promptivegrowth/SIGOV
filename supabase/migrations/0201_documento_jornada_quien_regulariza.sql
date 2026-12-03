-- Ronda 6 (SSOMA-01, caso 3): a un perfil sin permiso se le dice a quién corresponde cargar o regularizar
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
    raise exception 'SIGOV: los documentos de la jornada (ATS, charla…) los carga el jefe de esa cuadrilla desde su reporte en la app; si la jornada ya pasó, también los regulariza el Encargado SSOMA o el Administrador en Seguridad › Documentos' using errcode = '42501';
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
end $function$
;
