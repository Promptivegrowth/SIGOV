-- Ronda 7 (R7-VIS-03): el aviso del PCI publicado pedía «Da la conformidad u observa» también al
-- Visor de solo consulta. Ahora el texto depende del permiso Revisor COVINCA, y al autorizar o retirar
-- ese permiso se rehacen los avisos vigentes para que no ofrezcan una decisión que la cuenta no tiene.
CREATE OR REPLACE FUNCTION public.pci_avisos(p_pci uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.pcis;
  r record;
  v_n int;
  v_resp int;
begin
  select * into p from public.pcis where id = p_pci;
  if p.id is null then return; end if;

  -- Observados, al jefe de cada cuadrilla
  for r in
    select c.id crew_id, c.leader_id,
           count(i.id) filter (where i.status = 'observado') n,
           (array_agg(i.item_number order by i.observado_at desc nulls last) filter (where i.status = 'observado'))[1] ultimo,
           (array_agg(i.reject_reason order by i.observado_at desc nulls last) filter (where i.status = 'observado'))[1] motivo,
           (array_agg(i.observado_entidad order by i.observado_at desc nulls last) filter (where i.status = 'observado'))[1] entidad
      from public.crews c
      left join public.pci_items i on i.assigned_crew_id = c.id and i.pci_id = p_pci and i.deleted_at is null
     where c.service_id = p.service_id and c.deleted_at is null and c.leader_id is not null
     group by c.id, c.leader_id
  loop
    if r.n > 0 then
      perform public.aviso_vivo(p.service_id, r.leader_id, 'pci_observado', 'obs:' || p_pci || ':' || r.crew_id,
        format('PCI %s tiene %s %s', public.pci_corto(p.code), r.n, case when r.n = 1 then 'ítem observado' else 'ítems observados' end),
        format('Último: ítem %s · %s%s', r.ultimo, coalesce(r.motivo, ''),
               case when r.entidad is not null then ' (' || case r.entidad when 'COVINCA' then 'Visor COVINCA' else 'Supervisor SERVICON' end || ')' else '' end),
        '/pci/' || p_pci || '?estado=observado', 'warning',
        jsonb_build_object('pci_id', p_pci, 'crew_id', r.crew_id, 'items', r.n, 'estado', 'observado'));
    else
      perform public.aviso_resolver(r.leader_id, 'pci_observado', 'obs:' || p_pci || ':' || r.crew_id);
    end if;
  end loop;

  -- Por validar, a SERVICON (supervisor de la cuadrilla, residente y administrador)
  for r in
    select m.profile_id, count(i.id) n
      from public.service_members m
      left join public.pci_items i
        on i.pci_id = p_pci and i.deleted_at is null
       and i.status in ('levantado', 'subsanado') and i.validado_servicon_at is null
       and (m.role in ('admin', 'residente')
            or exists (select 1 from public.crews c where c.id = i.assigned_crew_id and c.supervisor_id = m.profile_id))
     where m.service_id = p.service_id and m.role in ('admin', 'residente', 'supervisor')
     group by m.profile_id
  loop
    if r.n > 0 then
      perform public.aviso_vivo(p.service_id, r.profile_id, 'pci_por_validar', 'val:' || p_pci,
        format('PCI %s · %s %s', public.pci_corto(p.code), r.n, case when r.n = 1 then 'ítem por validar' else 'ítems por validar' end),
        'La cuadrilla culminó con sus tres fotos. Revisa y valida, u observa con el motivo.',
        '/pci/' || p_pci || '?estado=por_validar', 'info',
        jsonb_build_object('pci_id', p_pci, 'items', r.n, 'estado', 'por_validar'));
    else
      perform public.aviso_resolver(r.profile_id, 'pci_por_validar', 'val:' || p_pci);
    end if;
  end loop;

  -- Por publicar, al Residente: validado SERVICON sin publicar o con versión nueva
  select count(*) into v_n from public.pci_items i
   where i.pci_id = p_pci and i.deleted_at is null and i.validado_servicon_at is not null
     and i.status in ('levantado', 'subsanado')
     and (i.publicacion_version = 0 or i.publicacion_pendiente or i.covinca_estado = 'observado');
  for r in select m.profile_id from public.service_members m where m.service_id = p.service_id and m.role = 'residente' loop
    if v_n > 0 then
      perform public.aviso_vivo(p.service_id, r.profile_id, 'pci_por_publicar', 'pub:' || p_pci,
        format('PCI %s · %s %s', public.pci_corto(p.code), v_n, case when v_n = 1 then 'ítem validado por publicar' else 'ítems validados por publicar' end),
        'Validados por SERVICON. Publícalos a COVINCA cuando corresponda.',
        '/pci/' || p_pci || '?estado=por_publicar', 'info',
        jsonb_build_object('pci_id', p_pci, 'items', v_n, 'estado', 'por_publicar'));
    else
      perform public.aviso_resolver(r.profile_id, 'pci_por_publicar', 'pub:' || p_pci);
    end if;
  end loop;

  -- A COVINCA: lo publicado por revisar, y cuántas son respuestas a sus observaciones
  select count(*) filter (where i.covinca_estado = 'por_revisar'),
         count(*) filter (where i.covinca_estado = 'por_revisar' and exists (
           select 1 from public.revision_observaciones o where o.pci_item_id = i.id and o.origen = 'COVINCA' and o.estado = 'respondida'))
    into v_n, v_resp
    from public.pci_items i where i.pci_id = p_pci and i.deleted_at is null and i.publicacion_version > 0;
  -- Ronda 7 (R7-VIS-03): solo el Revisor COVINCA autorizado recibe la indicación de decidir;
  -- el Visor de consulta recibe un aviso informativo («Ver expediente»).
  for r in select m.profile_id, coalesce(m.revisor_cliente, false) revisor from public.service_members m where m.service_id = p.service_id and m.role = 'visor' loop
    if v_n > 0 then
      perform public.aviso_vivo(p.service_id, r.profile_id, 'pci_por_validar', 'cov:' || p_pci,
        case when r.revisor
          then format('PCI %s · %s %s', public.pci_corto(p.code), v_n, case when v_n = 1 then 'ítem publicado por revisar' else 'ítems publicados por revisar' end)
          else format('PCI %s · nueva evidencia publicada (%s %s)', public.pci_corto(p.code), v_n, case when v_n = 1 then 'ítem' else 'ítems' end) end,
        case when r.revisor then
          case when v_resp > 0 then format('%s %s a tus observaciones. ', v_resp, case when v_resp = 1 then 'es respuesta' else 'son respuestas' end) else '' end
            || 'Da la conformidad u observa con el motivo y la fase.'
        else 'SERVICON publicó evidencia para COVINCA. Ver expediente: tu acceso es de consulta y descarga.' end,
        '/pci/' || p_pci || '?estado=por_revisar', 'info',
        jsonb_build_object('pci_id', p_pci, 'items', v_n, 'respondidos', v_resp, 'estado', 'por_revisar'));
    else
      perform public.aviso_resolver(r.profile_id, 'pci_por_validar', 'cov:' || p_pci);
    end if;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION public.usuario_revisor_cliente(p_service uuid, p_profile uuid, p_valor boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- Ronda 7 (R7-VIS-03): el aviso vigente cambia de texto con el permiso (decidir o solo consultar)
  if found then
    perform public.pci_avisos(x.id) from public.pcis x
     where x.service_id = p_service and x.deleted_at is null
       and exists (select 1 from public.pci_items i where i.pci_id = x.id and i.deleted_at is null and i.publicacion_version > 0);
  end if;
end $function$
;
