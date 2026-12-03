-- Ronda 6 (SSOMA-02): mensajes acordes al responsable y a la transición real del hallazgo.
-- 1) Crear: se devuelve si hubo destinatario (avisado) y su nombre; sin jefe ni usuario no se confirma aviso.
-- 2) Observar un hallazgo ya Abierto (sin subsanación enviada): sigue abierto, sin anunciar reapertura.
-- 3) Observar una subsanación enviada: «vuelve a abierto», como antes. Se conserva historial, actor y motivo.
CREATE OR REPLACE FUNCTION public.ssoma_hallazgo_crear(p_inspeccion uuid, p_descripcion text, p_fecha_limite date, p_responsable uuid DEFAULT NULL::uuid, p_responsable_texto text DEFAULT NULL::text, p_documento uuid DEFAULT NULL::uuid, p_bloquea boolean DEFAULT true)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i public.ssoma_inspecciones; v_id uuid; v_cod text; v_resp uuid;
begin
  perform public.exigir_accion((select service_id from public.ssoma_inspecciones where id = p_inspeccion), 'ssoma', 'crear');  -- Roles y permisos (0159)
  select * into i from public.ssoma_inspecciones where id = p_inspeccion;
  if not found then raise exception 'SIGOV: la inspección no existe'; end if;
  if not public.puede_revisar_ssoma(i.service_id) then raise exception 'SIGOV: el hallazgo lo registra el Encargado SSOMA' using errcode = '42501'; end if;
  if nullif(trim(p_descripcion), '') is null then raise exception 'SIGOV: describe el hallazgo'; end if;
  if p_fecha_limite is null then raise exception 'SIGOV: indica la fecha límite'; end if;
  v_resp := coalesce(p_responsable, case when nullif(trim(p_responsable_texto), '') is null then (select leader_id from public.crews where id = i.crew_id) end);
  insert into public.ssoma_hallazgos (service_id, numero, inspeccion_id, documento_id, crew_id, descripcion, responsable_id, responsable_texto, fecha_limite, bloquea_aptitud, creado_por)
  values (i.service_id, public.ssoma_siguiente(i.service_id, 'ssoma_hallazgos'), i.id, p_documento, i.crew_id, trim(p_descripcion), v_resp,
          nullif(trim(p_responsable_texto), ''), p_fecha_limite, coalesce(p_bloquea, true), auth.uid())
  returning id, codigo into v_id, v_cod;
  perform public.ssoma_evento(i.service_id, 'hallazgo_creado', 'Hallazgo creado ' || v_cod, trim(p_descripcion), i.id, v_id, p_documento, null, 'observado');
  if v_resp is not null then
    perform public.aviso_vivo(i.service_id, v_resp, 'ssoma_hallazgo', 'hz:' || v_id, format('Hallazgo %s · %s', v_cod, trim(p_descripcion)),
      format('Subsanar hasta el %s. Responde con la evidencia desde el hallazgo.', to_char(p_fecha_limite, 'DD/MM/YYYY')),
      '/ssoma/hallazgos/' || v_id, 'warning', jsonb_build_object('hallazgo_id', v_id));
  end if;
  -- Ronda 6 (SSOMA-02): se informa si de verdad hubo a quién avisar
  return json_build_object('id', v_id, 'codigo', v_cod, 'avisado', v_resp is not null,
                           'responsable', coalesce((select full_name from public.profiles where id = v_resp), nullif(trim(p_responsable_texto), '')));
end $function$;

CREATE OR REPLACE FUNCTION public.ssoma_revisar(p_objeto_tipo text, p_objeto_id uuid, p_resultado text, p_motivo text, p_evidencias uuid[] DEFAULT '{}'::uuid[], p_borrador boolean DEFAULT false, p_verificado boolean DEFAULT false, p_version uuid DEFAULT NULL::uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sid uuid; i public.ssoma_inspecciones; v public.ssoma_documento_versiones; d public.ssoma_documentos; h public.ssoma_hallazgos; v_txt text; v_ultima int;
begin
  perform public.exigir_accion(case p_objeto_tipo when 'inspeccion' then (select service_id from public.ssoma_inspecciones where id = p_objeto_id) when 'documento' then (select service_id from public.ssoma_documentos where id = p_objeto_id) else (select service_id from public.ssoma_hallazgos where id = p_objeto_id) end, 'ssoma', 'validar');  -- Roles y permisos (0159)
  if p_objeto_tipo = 'inspeccion' then select * into i from public.ssoma_inspecciones where id = p_objeto_id for update; v_sid := i.service_id;
  elsif p_objeto_tipo = 'documento' then
    select * into d from public.ssoma_documentos where id = p_objeto_id; v_sid := d.service_id;
    select max(version) into v_ultima from public.ssoma_documento_versiones where documento_id = d.id;
    -- La revisión va sobre la versión que se está viendo (o la última si no se indica)
    if p_version is not null then
      select * into v from public.ssoma_documento_versiones where id = p_version and documento_id = d.id for update;
      if not found then raise exception 'SIGOV: esa versión no es de este documento'; end if;
    else
      select * into v from public.ssoma_documento_versiones where documento_id = d.id order by version desc limit 1 for update;
    end if;
  elsif p_objeto_tipo = 'hallazgo' then select * into h from public.ssoma_hallazgos where id = p_objeto_id for update; v_sid := h.service_id;
  else raise exception 'SIGOV: objeto no válido'; end if;
  if v_sid is null then raise exception 'SIGOV: no existe'; end if;
  if not public.puede_revisar_ssoma(v_sid) then raise exception 'SIGOV: la revisión la registra el Encargado SSOMA' using errcode = '42501'; end if;

  if coalesce(p_borrador, false) then
    insert into public.ssoma_revisiones (service_id, objeto_tipo, objeto_id, version_id, resultado, motivo, evidencias, borrador, quien)
    values (v_sid, p_objeto_tipo, p_objeto_id, v.id, p_resultado, nullif(trim(p_motivo), ''), coalesce(p_evidencias, '{}'), true, auth.uid());
    perform public.ssoma_evento(v_sid, 'borrador', 'Borrador de revisión guardado', nullif(trim(p_motivo), ''),
      case when p_objeto_tipo = 'inspeccion' then i.id end, case when p_objeto_tipo = 'hallazgo' then h.id end,
      case when p_objeto_tipo = 'documento' then d.id end, v.version, 'pendiente');
    return json_build_object('borrador', true);
  end if;

  if p_resultado not in ('conforme', 'observado') then raise exception 'SIGOV: elige el resultado (Conforme u Observado)'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'SIGOV: escribe el motivo de la revisión'; end if;
  if length(trim(p_motivo)) > 500 then raise exception 'SIGOV: el motivo admite hasta 500 caracteres'; end if;
  insert into public.ssoma_revisiones (service_id, objeto_tipo, objeto_id, version_id, resultado, motivo, evidencias, verificado, quien)
  values (v_sid, p_objeto_tipo, p_objeto_id, v.id, p_resultado, trim(p_motivo), coalesce(p_evidencias, '{}'), coalesce(p_verificado, false), auth.uid());
  v_txt := case p_resultado when 'conforme' then 'Conforme' else 'Observado' end;

  if p_objeto_tipo = 'inspeccion' then
    -- Registrar no cierra hallazgos: solo fija la última revisión
    update public.ssoma_inspecciones set ultima_revision = p_resultado, revisado_por = auth.uid(), revisado_at = now() where id = i.id;
    perform public.ssoma_evento(v_sid, 'revision', 'Revisión registrada: ' || v_txt, trim(p_motivo), i.id, null, null, null, p_resultado,
      jsonb_build_object('ultima_revision', i.ultima_revision), jsonb_build_object('ultima_revision', p_resultado), p_evidencias);
  elsif p_objeto_tipo = 'documento' then
    if v.id is null then raise exception 'SIGOV: el documento no tiene versiones'; end if;
    update public.ssoma_documento_versiones set revision = p_resultado, revisado_por = auth.uid(), revisado_at = now(), motivo = trim(p_motivo) where id = v.id;
    -- Recién conforme, la fecha de la versión rige para el vehículo o equipo
    -- Solo la versión vigente (la última) actualiza el vehículo o equipo; revisar una anterior no lo cambia
    if p_resultado = 'conforme' and v.vence_on is not null and v.version = v_ultima then
      if d.vehicle_id is not null then
        update public.vehicles set soat_expires_on = case when d.tipo = 'soat' then v.vence_on else soat_expires_on end,
               inspection_expires_on = case when d.tipo = 'revision_tecnica' then v.vence_on else inspection_expires_on end,
               policy_expires_on = case when d.tipo = 'poliza' then v.vence_on else policy_expires_on end, updated_at = now()
         where id = d.vehicle_id;
      elsif d.equipment_id is not null then
        update public.safety_equipment set expires_on = v.vence_on, updated_at = now() where id = d.equipment_id;
      end if;
    end if;
    perform public.ssoma_evento(v_sid, 'revision', 'Revisión de ' || d.nombre || ' v' || v.version || ': ' || v_txt, trim(p_motivo), null, null, d.id,
      v.version, p_resultado, jsonb_build_object('revision', v.revision), jsonb_build_object('revision', p_resultado), p_evidencias);
  else
    -- Hallazgo: se cierra solo con revisión conforme y verificación expresa
    if h.estado = 'cerrado' then raise exception 'SIGOV: el hallazgo ya está cerrado'; end if;
    if p_resultado = 'conforme' and not coalesce(p_verificado, false) then
      raise exception 'SIGOV: marca «He verificado el documento y el vehículo» para cerrar el hallazgo';
    end if;
    -- Cierra solo con evidencia: la de esta verificación, la adjunta al hallazgo o la de la subsanación
    if p_resultado = 'conforme' and cardinality(coalesce(p_evidencias, '{}')) = 0
       and not exists (select 1 from public.ssoma_evidencias x where x.objeto_tipo = 'hallazgo' and x.objeto_id = h.id)
       and not exists (select 1 from public.ssoma_eventos x where x.hallazgo_id = h.id and cardinality(x.evidencias) > 0) then
      raise exception 'SIGOV: el hallazgo se cierra con evidencia: adjunta la evidencia de la subsanación o de tu verificación';
    end if;
    update public.ssoma_hallazgos set estado = case when p_resultado = 'conforme' then 'cerrado' else 'abierto' end,
           cerrado_por = case when p_resultado = 'conforme' then auth.uid() end, cerrado_at = case when p_resultado = 'conforme' then now() end
     where id = h.id;
    -- Ronda 6 (SSOMA-02): solo se «reabre» lo que tenía una subsanación enviada; si ya estaba abierto, sigue abierto
    perform public.ssoma_evento(v_sid, case when p_resultado = 'conforme' then 'hallazgo_cerrado'
                                            when h.estado = 'abierto' then 'revision' else 'hallazgo_reabierto' end,
      case when p_resultado = 'conforme' then 'Hallazgo cerrado tras verificación'
           when h.estado = 'abierto' then 'Observación registrada: el hallazgo sigue abierto (no había subsanación enviada)'
           else 'Subsanación observada: vuelve a abierto' end,
      trim(p_motivo), h.inspeccion_id, h.id, h.documento_id, null, p_resultado,
      jsonb_build_object('estado', h.estado), jsonb_build_object('estado', case when p_resultado = 'conforme' then 'cerrado' else 'abierto' end), p_evidencias);
    if h.responsable_id is not null then
      perform public.aviso_vivo(v_sid, h.responsable_id, 'ssoma_hallazgo', 'hz:' || h.id,
        format('Hallazgo %s %s', h.codigo, case when p_resultado = 'conforme' then 'cerrado'
                                                  when h.estado = 'abierto' then 'con una nueva observación' else 'observado otra vez' end),
        trim(p_motivo), '/ssoma/hallazgos/' || h.id, case when p_resultado = 'conforme' then 'info' else 'warning' end,
        jsonb_build_object('hallazgo_id', h.id));
    end if;
  end if;
  return json_build_object('ok', true, 'resultado', p_resultado,
    'estado_anterior', case when p_objeto_tipo = 'hallazgo' then h.estado end,
    'avisado', case when p_objeto_tipo = 'hallazgo' then h.responsable_id is not null end);
end $function$;
