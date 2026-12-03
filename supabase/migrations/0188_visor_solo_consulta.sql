-- Ronda 6 (Elvis, 02/12/2026) · VIS-07: el Visor COVINCA queda en consulta y descarga.
-- Aceptar, Observar y las acciones sobre observaciones del cliente las registra un
-- «Revisor COVINCA»: un Visor al que el Administrador marca expresamente (auditado).

alter table public.service_members add column if not exists revisor_cliente boolean not null default false;
comment on column public.service_members.revisor_cliente is 'Visor COVINCA autorizado a registrar la decisión del cliente (Aceptar / Observar). Sin la marca, el Visor solo consulta y descarga.';

create or replace function public.es_revisor_cliente(sid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.service_members m
                  where m.service_id = sid and m.profile_id = auth.uid() and m.role = 'visor' and m.revisor_cliente)
$$;
grant execute on function public.es_revisor_cliente(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.pci_validar(p_item uuid, p_conforme boolean, p_nota text DEFAULT NULL::text, p_fase text DEFAULT NULL::text, p_version integer DEFAULT NULL::integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_fila public.pci_items;
  v_rol public.user_role;
  v_nivel text;
  v_entidad text;
  v_estado text;
  v_falta text[];
  v_obs uuid;
  r record;
begin
  perform public.exigir_accion((select service_id from public.pci_items where id = p_item), 'pci', 'validar');  -- Roles y permisos (0159)
  select * into v_fila from public.pci_items where id = p_item and deleted_at is null for update;
  if not found then raise exception 'SIGOV: ese ítem ya no existe'; end if;
  v_rol := public.role_in(v_fila.service_id);

  if v_rol = 'visor' then
    v_nivel := 'covinca'; v_entidad := 'COVINCA';
    -- Ronda 6 (VIS-07): el Visor consulta y descarga; decide solo el Revisor COVINCA
    if not public.es_revisor_cliente(v_fila.service_id) then
      raise exception 'SIGOV: el Visor COVINCA consulta y descarga; aceptar u observar lo registra un Revisor COVINCA autorizado por el Administrador' using errcode = '42501';
    end if;
  elsif v_rol in ('admin', 'residente', 'supervisor') and public.revisa_cuadrilla(v_fila.service_id, v_fila.assigned_crew_id) then
    v_nivel := 'servicon'; v_entidad := 'SERVICON';
  else
    raise exception 'SIGOV: solo el supervisor de la cuadrilla, el residente, el administrador o COVINCA revisan este ítem' using errcode = '42501';
  end if;
  if not p_conforme and nullif(trim(p_nota), '') is null then
    raise exception 'SIGOV: escribe el motivo: la cuadrilla necesita saber qué corregir';
  end if;
  if p_fase is not null and p_fase not in ('antes', 'durante', 'despues', 'general', 'metrado', 'otro') then
    raise exception 'SIGOV: fase no válida';
  end if;

  if v_nivel = 'covinca' then
    -- COVINCA revisa la versión publicada, y solo la vigente
    if v_fila.publicacion_version = 0 then
      raise exception 'SIGOV: este ítem aún no se publica a COVINCA';
    end if;
    if p_version is not null and p_version <> v_fila.publicacion_version then
      raise exception 'SIGOV: se publicó la versión v% mientras revisabas la v%. Actualiza y revisa la versión vigente antes de decidir', v_fila.publicacion_version, p_version;
    end if;
    if v_fila.covinca_estado = 'conforme' and v_fila.covinca_version = v_fila.publicacion_version and p_conforme then
      raise exception 'SIGOV: la versión v% ya tiene conformidad COVINCA', v_fila.publicacion_version;
    end if;
    -- Lo observado espera la nueva versión publicada: no se conforma a medias
    if p_conforme and v_fila.covinca_estado <> 'por_revisar' then
      raise exception 'SIGOV: no hay una versión nueva por revisar: espera a que SERVICON subsane y el Residente publique';
    end if;
    if not p_conforme and v_fila.covinca_estado = 'observado' and v_fila.covinca_version = v_fila.publicacion_version then
      raise exception 'SIGOV: ya observaste la versión v%; agrega el detalle en la misma observación (Mantener observación)', v_fila.publicacion_version;
    end if;
    if p_conforme then
      v_falta := public.pci_item_fases_faltantes(p_item, true);
      if cardinality(v_falta) > 0 then
        raise exception 'SIGOV: Aceptar requiere resolver falta de evidencia (%). Observa el ítem indicando la fase', array_to_string(array(select public.fase_legible(x) from unnest(v_falta) x), ', ');
      end if;
    end if;
  else
    if v_fila.status not in ('levantado', 'subsanado') then
      raise exception 'SIGOV: el ítem no está por validar (está %)', v_fila.status;
    end if;
    if v_fila.validado_servicon_at is not null and p_conforme then
      raise exception 'SIGOV: SERVICON ya validó este ítem; falta la publicación y la conformidad de COVINCA';
    end if;
    if p_conforme then
      -- Nadie valida su propio trabajo (guía 2.3)
      if v_fila.closed_by = auth.uid() then
        raise exception 'SIGOV: no puedes validar un ítem que tú mismo culminaste' using errcode = '42501';
      end if;
      v_falta := public.pci_item_fases_faltantes(p_item, false);
      if v_fila.requires_evidence and cardinality(v_falta) > 0 then
        raise exception 'SIGOV: falta evidencia requerida (%). Devuelve el ítem al jefe con el motivo', array_to_string(array(select public.fase_legible(x) from unnest(v_falta) x), ', ');
      end if;
    end if;
  end if;

  if p_conforme and v_nivel = 'servicon' then
    update public.pci_items
       set validado_servicon_at = now(), validado_servicon_by = auth.uid(), updated_at = now()
     where id = p_item;
    v_estado := 'validado_servicon';
    -- Las observaciones SERVICON del ítem quedan cerradas con la validación
    for r in select * from public.revision_observaciones o
              where o.pci_item_id = p_item and o.origen = 'SERVICON' and o.estado <> 'cerrada' loop
      update public.revision_observaciones set estado = 'cerrada', cerrada_por = auth.uid(), cerrada_at = now() where id = r.id;
      insert into public.revision_observacion_eventos (observacion_id, tipo, texto, version, estado_anterior, estado_nuevo, autor, organizacion)
      values (r.id, 'cerrada', coalesce(nullif(trim(p_nota), ''), 'Subsanación verificada: validado SERVICON'), v_fila.publicacion_version, r.estado, 'cerrada', auth.uid(), 'SERVICON');
    end loop;
  elsif p_conforme then
    update public.pci_items
       set status = 'validado', validated_at = now(), validated_by = auth.uid(), reject_reason = null,
           covinca_estado = 'conforme', covinca_version = v_fila.publicacion_version, updated_at = now()
     where id = p_item;
    v_estado := 'validado';
    -- «Conformar y cerrar»: se cierran las observaciones COVINCA del ítem
    for r in select * from public.revision_observaciones o
              where o.pci_item_id = p_item and o.origen = 'COVINCA' and o.estado <> 'cerrada' loop
      update public.revision_observaciones set estado = 'cerrada', cerrada_por = auth.uid(), cerrada_at = now() where id = r.id;
      insert into public.revision_observacion_eventos (observacion_id, tipo, texto, version, estado_anterior, estado_nuevo, autor, organizacion)
      values (r.id, 'cerrada', coalesce(nullif(trim(p_nota), ''), 'Conforme COVINCA'), v_fila.publicacion_version, r.estado, 'cerrada', auth.uid(), 'COVINCA');
    end loop;
  else
    update public.pci_items
       set status = 'observado', reject_reason = trim(p_nota),
           observado_at = now(), observado_por = auth.uid(), observado_entidad = v_entidad,
           validado_servicon_at = case when v_entidad = 'COVINCA' then validado_servicon_at end, validado_servicon_by = case when v_entidad = 'COVINCA' then validado_servicon_by end,
           covinca_estado = case when v_nivel = 'covinca' then 'observado' else covinca_estado end,
           covinca_version = case when v_nivel = 'covinca' then v_fila.publicacion_version else covinca_version end,
           updated_at = now()
     where id = p_item;
    v_estado := 'observado';
    -- El caso, con su hilo
    insert into public.revision_observaciones (codigo, service_id, pci_id, pci_item_id, origen, fase, motivo, crew_id,
                                               version_observada, creada_por)
    values (public.obs_codigo(p_item, v_fila.item_number), v_fila.service_id, v_fila.pci_id, p_item, v_entidad, p_fase,
            trim(p_nota), v_fila.assigned_crew_id, nullif(v_fila.publicacion_version, 0), auth.uid())
    returning id into v_obs;
    insert into public.revision_observacion_eventos (observacion_id, tipo, texto, version, estado_nuevo, autor, organizacion)
    values (v_obs, 'creada', trim(p_nota), nullif(v_fila.publicacion_version, 0), 'abierta', auth.uid(), v_entidad);
  end if;

  insert into public.pci_item_revisiones (service_id, pci_id, pci_item_id, nivel, resultado, motivo, quien, rol, entidad, version, fase, estado_anterior, estado_nuevo, evidencias)
  values (v_fila.service_id, v_fila.pci_id, p_item, v_nivel, case when p_conforme then 'conforme' else 'observado' end,
          nullif(trim(p_nota), ''), auth.uid(), v_rol::text, v_entidad, coalesce(p_version, nullif(v_fila.publicacion_version, 0)), nullif(p_fase, ''), v_fila.status::text, case when p_conforme then case when v_rol = 'visor' then 'conforme_covinca' else 'validado_servicon' end else 'observado' end,
          (select array_agg(e.id order by e.created_at) from public.evidences e where e.pci_item_id = p_item and e.deleted_at is null));

  perform public.pci_avisos(v_fila.pci_id);
  return json_build_object('estado', v_estado, 'nivel', v_nivel, 'observacion_id', v_obs);
end $function$;

CREATE OR REPLACE FUNCTION public.observacion_accion(p_obs uuid, p_accion text, p_texto text DEFAULT NULL::text, p_evidencias uuid[] DEFAULT '{}'::uuid[], p_version integer DEFAULT NULL::integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  o public.revision_observaciones;
  v_rol public.user_role;
  v_org text;
  v_item public.pci_items;
  v_nuevo text;
begin
  select * into o from public.revision_observaciones where id = p_obs for update;
  if o.id is null then raise exception 'SIGOV: esa observación ya no existe'; end if;
  v_rol := public.role_in(o.service_id);
  if v_rol is null then raise exception 'SIGOV: sin acceso a este contrato' using errcode = '42501'; end if;
  v_org := case when v_rol = 'visor' then 'COVINCA' else 'SERVICON' end;
  -- Ronda 6 (VIS-07): el Visor solo consulta; las acciones del cliente las registra el Revisor COVINCA
  if v_rol = 'visor' and not public.es_revisor_cliente(o.service_id) then
    raise exception 'SIGOV: el Visor COVINCA consulta y descarga; las acciones sobre observaciones las registra un Revisor COVINCA' using errcode = '42501';
  end if;
  if o.pci_item_id is not null then select * into v_item from public.pci_items where id = o.pci_item_id; end if;
  -- Roles y permisos: responder o comentar = Crear; mantener o reabrir = Editar (Observaciones)
  perform public.exigir_accion(o.service_id, 'observaciones', case when p_accion in ('mantener', 'reabrir') then 'editar' else 'crear' end);
  -- La decisión se toma sobre la versión que se está viendo (V11/V12)
  if p_version is not null and v_item.id is not null and coalesce(v_item.publicacion_version, 0) <> p_version then
    raise exception 'SIGOV: el ítem cambió de versión (ahora v%) mientras revisabas. Actualiza la página antes de decidir', coalesce(v_item.publicacion_version, 0);
  end if;

  if p_accion = 'responder' then
    -- Responde quien ejecuta o supervisa la cuadrilla, sobre la misma intervención
    if v_rol = 'visor' or (o.crew_id is not null and not public.cuadrilla_a_mi_cargo(o.service_id, o.crew_id)) then
      raise exception 'SIGOV: solo SERVICON responde una observación de su cuadrilla' using errcode = '42501';
    end if;
    if o.estado = 'cerrada' then raise exception 'SIGOV: la observación está cerrada'; end if;
    if nullif(trim(p_texto), '') is null and cardinality(coalesce(p_evidencias, '{}')) = 0 then
      raise exception 'SIGOV: escribe la respuesta o adjunta la evidencia';
    end if;
    -- Una observación SERVICON queda respondida; la de COVINCA, al publicarse
    v_nuevo := case when o.origen = 'SERVICON' then 'respondida' else o.estado end;
  elsif p_accion = 'mantener' then
    if v_org <> o.origen then raise exception 'SIGOV: solo % mantiene su observación', o.origen using errcode = '42501'; end if;
    if nullif(trim(p_texto), '') is null then raise exception 'SIGOV: explica qué falta para mantener la observación'; end if;
    if o.estado = 'cerrada' then raise exception 'SIGOV: la observación está cerrada; usa Reabrir'; end if;
    v_nuevo := 'abierta';
  elsif p_accion = 'reabrir' then
    if v_org <> o.origen then raise exception 'SIGOV: solo % reabre su observación', o.origen using errcode = '42501'; end if;
    if o.estado <> 'cerrada' then raise exception 'SIGOV: solo se reabre una observación cerrada'; end if;
    if nullif(trim(p_texto), '') is null then raise exception 'SIGOV: escribe el motivo para reabrir'; end if;
    v_nuevo := 'abierta';
  elsif p_accion = 'comentar' then
    if nullif(trim(p_texto), '') is null then raise exception 'SIGOV: escribe el comentario'; end if;
    v_nuevo := o.estado;
  else
    raise exception 'SIGOV: acción no válida';
  end if;

  update public.revision_observaciones
     set estado = v_nuevo,
         cerrada_at = case when v_nuevo = 'cerrada' then cerrada_at else null end,
         cerrada_por = case when v_nuevo = 'cerrada' then cerrada_por else null end
   where id = p_obs;
  insert into public.revision_observacion_eventos (observacion_id, tipo, texto, evidencias, version, estado_anterior, estado_nuevo, autor, organizacion)
  values (p_obs, case p_accion when 'responder' then 'respuesta' when 'mantener' then 'mantenida' when 'reabrir' then 'reabierta' else 'comentario' end,
          nullif(trim(p_texto), ''), coalesce(p_evidencias, '{}'), nullif(v_item.publicacion_version, 0), o.estado, v_nuevo, auth.uid(), v_org);

  -- Mantener o reabrir devuelve el ítem a subsanar
  if p_accion in ('mantener', 'reabrir') and v_item.id is not null then
    update public.pci_items
       set status = 'observado', reject_reason = trim(p_texto), observado_at = now(), observado_por = auth.uid(),
           observado_entidad = o.origen, validado_servicon_at = case when o.origen = 'COVINCA' then validado_servicon_at end, validado_servicon_by = case when o.origen = 'COVINCA' then validado_servicon_by end,
           covinca_estado = case when o.origen = 'COVINCA' then 'observado' else covinca_estado end,
           covinca_version = case when o.origen = 'COVINCA' then v_item.publicacion_version else covinca_version end,
           updated_at = now()
     where id = v_item.id;
    insert into public.pci_item_revisiones (service_id, pci_id, pci_item_id, nivel, resultado, motivo, quien, rol, entidad)
    values (v_item.service_id, v_item.pci_id, v_item.id, lower(o.origen), 'observado', trim(p_texto), auth.uid(), v_rol::text, o.origen);
  end if;
  if v_item.id is not null then perform public.pci_avisos(v_item.pci_id); end if;
  return json_build_object('estado', v_nuevo);
end $function$;

-- La lista de usuarios muestra quién es Revisor COVINCA
CREATE OR REPLACE FUNCTION public.usuarios_contrato(p_service uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select coalesce(json_agg(json_build_object(
           'id', p.id, 'revisor_cliente', m.revisor_cliente, 'nombre', p.full_name, 'email', p.email, 'rol', m.role, 'dni', p.dni, 'telefono', p.phone, 'cargo', p.position,
           'activo', p.is_active, 'ultimo_ingreso', u.last_sign_in_at, 'creado', u.created_at,
           'bloqueado', coalesce(u.banned_until > now(), false) and p.is_active,
           'estado', case when not p.is_active then 'inactivo' when coalesce(u.banned_until > now(), false) then 'bloqueado'
                          when u.last_sign_in_at is null then 'pendiente' else 'activo' end,
           'cuadrilla', (select string_agg(c.name, ', ') from public.crews c where c.service_id = p_service and c.deleted_at is null
                          and (c.leader_id = p.id or c.supervisor_id = p.id or exists (select 1 from public.crew_members cm where cm.crew_id = c.id and cm.profile_id = p.id and cm.is_active))),
           'crew_lider', (select c.id from public.crews c where c.service_id = p_service and c.deleted_at is null and c.leader_id = p.id order by c.code limit 1),
           'crews_supervisa', (select coalesce(json_agg(c.id order by c.code), '[]'::json) from public.crews c
                                where c.service_id = p_service and c.deleted_at is null and c.supervisor_id = p.id),
           'ambito', case m.role
              when 'admin' then 'Contrato completo'
              when 'residente' then 'Contrato completo'
              when 'ing_seguridad' then 'Contrato completo · SSOMA'
              when 'visor' then case when m.revisor_cliente then 'Lo publicado a COVINCA · Revisor COVINCA (acepta u observa)' else 'Solo lo publicado a COVINCA · consulta y descarga' end
              when 'supervisor' then coalesce((select 'Cuadrillas ' || string_agg(c.code, ', ' order by c.code) from public.crews c
                                                where c.service_id = p_service and c.deleted_at is null and c.supervisor_id = p.id), 'Sin cuadrillas asignadas')
              when 'jefe_cuadrilla' then coalesce((select 'Cuadrilla ' || string_agg(c.code, ', ' order by c.code) from public.crews c
                                                    where c.service_id = p_service and c.deleted_at is null and c.leader_id = p.id), 'Sin cuadrilla')
              else '—' end)
         order by p.full_name), '[]'::json)
    from public.service_members m
    join public.profiles p on p.id = m.profile_id
    left join auth.users u on u.id = p.id
   where m.service_id = p_service and public.es_admin(p_service)
$function$;

-- Marcar o desmarcar al Revisor COVINCA: lo hace el Administrador con su sesión,
-- para que la bitácora (audit_log) registre quién y por qué
create or replace function public.usuario_revisor_cliente(p_service uuid, p_profile uuid, p_valor boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_rol public.user_role;
begin
  if not (public.es_admin(p_service) or public.is_platform_admin()) then
    raise exception 'SIGOV: solo el Administrador autoriza a un Revisor COVINCA' using errcode = '42501';
  end if;
  select role into v_rol from public.service_members where service_id = p_service and profile_id = p_profile;
  if v_rol is null then raise exception 'SIGOV: la persona no es parte de este contrato'; end if;
  if coalesce(p_valor, false) and v_rol <> 'visor' then
    raise exception 'SIGOV: solo un Visor COVINCA puede ser Revisor COVINCA';
  end if;
  perform set_config('sigov.motivo', case when p_valor then 'Autorizado como Revisor COVINCA (acepta u observa ítems publicados)'
                                          else 'Revisor COVINCA retirado: queda en consulta y descarga' end, true);
  update public.service_members set revisor_cliente = coalesce(p_valor, false)
   where service_id = p_service and profile_id = p_profile and revisor_cliente is distinct from coalesce(p_valor, false);
end $$;
grant execute on function public.usuario_revisor_cliente(uuid, uuid, boolean) to authenticated;
