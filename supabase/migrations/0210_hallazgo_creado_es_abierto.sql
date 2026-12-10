-- Ronda 7 (Control de pruebas, H-003/H-004): el alta de un hallazgo queda en el historial
-- como «Abierto», no como «Observado» (no hubo observación ni declaración de no apto).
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
  perform public.ssoma_evento(i.service_id, 'hallazgo_creado', 'Hallazgo creado ' || v_cod, trim(p_descripcion), i.id, v_id, p_documento, null, 'abierto');
  if v_resp is not null then
    perform public.aviso_vivo(i.service_id, v_resp, 'ssoma_hallazgo', 'hz:' || v_id, format('Hallazgo %s · %s', v_cod, trim(p_descripcion)),
      format('Subsanar hasta el %s. Responde con la evidencia desde el hallazgo.', to_char(p_fecha_limite, 'DD/MM/YYYY')),
      '/ssoma/hallazgos/' || v_id, 'warning', jsonb_build_object('hallazgo_id', v_id));
  end if;
  -- Ronda 6 (SSOMA-02): se informa si de verdad hubo a quién avisar
  return json_build_object('id', v_id, 'codigo', v_cod, 'avisado', v_resp is not null,
                           'responsable', coalesce((select full_name from public.profiles where id = v_resp), nullif(trim(p_responsable_texto), '')));
end $function$
;

-- Los eventos de alta ya registrados (no es audit_log)
update public.ssoma_eventos set resultado = 'abierto' where tipo = 'hallazgo_creado' and resultado = 'observado';
