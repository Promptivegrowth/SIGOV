-- Ronda 7 (Residente, ficha del ítem): el historial mostraba «DesignaciÃ³n PCI completo». La función
-- pci_designar quedó guardada con el texto mal codificado; se vuelve a crear con tildes correctas y se
-- corrige el motivo ya escrito en las reasignaciones (no se toca la bitácora de auditoría).
CREATE OR REPLACE FUNCTION public.pci_designar(p_pci uuid, p_crew uuid, p_jefe uuid, p_desde date, p_hasta date, p_motivo text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.pcis; c public.crews; v_act public.pci_designaciones;
  v_rol public.user_role; v_n int; v_conservados int; v_fuera int; v_id uuid;
begin
  perform public.exigir_accion((select service_id from public.pcis where id = p_pci), 'pci', 'asignar');  -- Roles y permisos (0159)
  select * into p from public.pcis where id = p_pci and deleted_at is null for update;
  if not found then raise exception 'SIGOV: el PCI no existe'; end if;
  v_rol := public.role_in(p.service_id);
  if v_rol is null or v_rol not in ('supervisor', 'admin') then
    raise exception 'SIGOV: designar un PCI es del Supervisor autorizado (o del Administrador)' using errcode = '42501';
  end if;
  select * into c from public.crews where id = p_crew and service_id = p.service_id and deleted_at is null;
  if not found then raise exception 'SIGOV: la cuadrilla no existe en este contrato'; end if;
  if not public.revisa_cuadrilla(p.service_id, p_crew) then
    raise exception 'SIGOV: esa cuadrilla no está a tu cargo' using errcode = '42501';
  end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'SIGOV: escribe el motivo de la designación'; end if;
  if length(trim(p_motivo)) > 250 then raise exception 'SIGOV: el motivo admite hasta 250 caracteres'; end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'SIGOV: revisa la vigencia (desde ≤ hasta)'; end if;
  if p_jefe is not null and p_jefe is distinct from c.leader_id
     and not exists (select 1 from public.crew_members m where m.crew_id = c.id and m.profile_id = p_jefe and m.is_active) then
    raise exception 'SIGOV: el jefe elegido no pertenece a esa cuadrilla';
  end if;

  select * into v_act from public.pci_designaciones where pci_id = p.id and estado = 'vigente' for update;
  if found and v_act.crew_id <> p_crew then
    raise exception 'SIGOV: el PCI ya está designado a otra cuadrilla; retira esa designación primero (con motivo)';
  end if;
  if found then
    update public.pci_designaciones set estado = 'reemplazada' where id = v_act.id;
  end if;

  -- Lo abierto pasa a la cuadrilla; lo atendido conserva quién lo ejecutó
  perform set_config('sigov.motivo', 'Designación PCI completo: ' || trim(p_motivo), true);
  update public.pci_items i set assigned_crew_id = p_crew, updated_at = now()
   where i.pci_id = p.id and i.deleted_at is null and i.status in ('pendiente', 'en_atencion', 'observado')
     and i.assigned_crew_id is distinct from p_crew
     and (i.assigned_crew_id is null or public.revisa_cuadrilla(p.service_id, i.assigned_crew_id));
  get diagnostics v_n = row_count;
  perform set_config('sigov.motivo', '', true);
  select count(*) filter (where status not in ('pendiente', 'en_atencion', 'observado')),
         count(*) filter (where status in ('pendiente', 'en_atencion', 'observado') and assigned_crew_id is distinct from p_crew)
    into v_conservados, v_fuera from public.pci_items where pci_id = p.id and deleted_at is null;

  insert into public.pci_designaciones (service_id, pci_id, crew_id, jefe_id, desde, hasta, motivo, items_asignados, items_conservados, creada_por)
  values (p.service_id, p.id, p_crew, coalesce(p_jefe, c.leader_id), p_desde, p_hasta, trim(p_motivo), v_n, v_conservados, auth.uid())
  returning id into v_id;

  if c.leader_id is not null and p.published_at is not null then
    perform public.aviso_vivo(p.service_id, c.leader_id, 'pci_publicado', 'asig:' || p.id || ':' || p_crew,
      format('PCI %s designado a tu cuadrilla', public.pci_corto(p.code)),
      format('Vigencia operacional %s – %s.', to_char(p_desde, 'DD/MM/YYYY'), to_char(p_hasta, 'DD/MM/YYYY')),
      '/pci/' || p.id, 'info', jsonb_build_object('pci_id', p.id, 'crew_id', p_crew));
  end if;
  perform public.pci_avisos(p.id);
  return json_build_object('designacion', v_id, 'asignados', v_n, 'conservan_ejecucion', v_conservados, 'fuera_de_alcance', v_fuera);
end $function$
;

update public.reasignaciones
   set motivo = replace(motivo, 'DesignaciÃ³n', 'Designación')
 where motivo like '%DesignaciÃ³n%';

update public.notifications
   set body = replace(body, 'â€“', '–')
 where body like '%â€“%';
