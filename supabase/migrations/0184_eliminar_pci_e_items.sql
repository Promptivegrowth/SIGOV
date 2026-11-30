-- ═══════════════════════════════════════════════════════════════════════
-- 0184 · Pedido de Elvis (30/11): eliminar lo que se cargó por error.
-- · Un ítem de PCI se elimina mientras no tenga avance: sin fotos, sin
--   registros de campo, sin revisiones y sin publicar a COVINCA.
-- · Un PCI completo se elimina si ninguno de sus ítems tiene avance (una
--   importación equivocada); si alguno lo tiene, se dice cuáles.
-- · Una observación de campo se quita con motivo (quitar_observacion ya
--   aplicaba las reglas; ahora el motivo queda en la auditoría).
-- Todo es baja lógica con motivo: el registro y su historia se conservan.
-- Lo hacen el Administrador, el Residente y el Supervisor del contrato.
-- ═══════════════════════════════════════════════════════════════════════

create or replace function public.pci_item_con_avance(p_item uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select case
    when exists (select 1 from public.evidences e where e.pci_item_id = p_item and e.deleted_at is null) then 'tiene fotos'
    when exists (select 1 from public.work_entries w where w.pci_item_id = p_item and w.deleted_at is null) then 'tiene registros de campo'
    when exists (select 1 from public.pci_item_revisiones r where r.pci_item_id = p_item) then 'tiene revisiones'
    when coalesce((select publicacion_version from public.pci_items where id = p_item), 0) > 0 then 'ya se publicó a COVINCA'
    when (select status::text from public.pci_items where id = p_item) not in ('pendiente', 'en_atencion') then 'ya fue atendido'
    else null end
$$;
revoke all on function public.pci_item_con_avance(uuid) from public, anon;
grant execute on function public.pci_item_con_avance(uuid) to authenticated;

create or replace function public.pci_items_eliminar(p_items uuid[], p_motivo text)
returns json language plpgsql security definer set search_path to 'public' as $$
declare v_srv uuid; v_rol public.user_role; it record; v_n int := 0; v_no text[] := '{}'; v_razon text;
begin
  if coalesce(cardinality(p_items), 0) = 0 then raise exception 'SIGOV: elige los ítems'; end if;
  select distinct service_id into v_srv from public.pci_items where id = any(p_items);
  if (select count(distinct service_id) from public.pci_items where id = any(p_items)) <> 1 then raise exception 'SIGOV: ítems de contratos distintos'; end if;
  v_rol := public.role_in(v_srv);
  if v_rol is null or v_rol not in ('admin', 'residente', 'supervisor') then
    raise exception 'SIGOV: eliminar ítems de un PCI es del Administrador, el Residente o el Supervisor' using errcode = '42501';
  end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'SIGOV: escribe el motivo'; end if;
  perform set_config('sigov.motivo', trim(p_motivo), true);
  for it in select id, item_number from public.pci_items where id = any(p_items) and deleted_at is null order by item_number loop
    v_razon := public.pci_item_con_avance(it.id);
    if v_razon is not null then v_no := v_no || (it.item_number::text || ' (' || v_razon || ')'); continue; end if;
    update public.pci_items set deleted_at = now(), updated_at = now() where id = it.id;
    v_n := v_n + 1;
  end loop;
  perform set_config('sigov.motivo', '', true);
  return json_build_object('eliminados', v_n, 'no_eliminados', v_no);
end $$;
revoke all on function public.pci_items_eliminar(uuid[], text) from public, anon;
grant execute on function public.pci_items_eliminar(uuid[], text) to authenticated;

create or replace function public.pci_eliminar(p_pci uuid, p_motivo text)
returns json language plpgsql security definer set search_path to 'public' as $$
declare p public.pcis; v_rol public.user_role; v_con text[]; v_n int;
begin
  select * into p from public.pcis where id = p_pci and deleted_at is null for update;
  if not found then raise exception 'SIGOV: el PCI no existe'; end if;
  v_rol := public.role_in(p.service_id);
  if v_rol is null or v_rol not in ('admin', 'residente', 'supervisor') then
    raise exception 'SIGOV: eliminar un PCI es del Administrador, el Residente o el Supervisor' using errcode = '42501';
  end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'SIGOV: escribe el motivo'; end if;
  select array_agg(i.item_number::text || ' (' || public.pci_item_con_avance(i.id) || ')' order by i.item_number)
    into v_con from public.pci_items i where i.pci_id = p_pci and i.deleted_at is null and public.pci_item_con_avance(i.id) is not null;
  if coalesce(cardinality(v_con), 0) > 0 then
    raise exception 'SIGOV: el PCI tiene ítems con avance y no se puede eliminar entero: %', array_to_string(v_con[1:10], ', ')
      || case when cardinality(v_con) > 10 then format(' y %s más', cardinality(v_con) - 10) else '' end;
  end if;
  perform set_config('sigov.motivo', trim(p_motivo), true);
  update public.pci_items set deleted_at = now(), updated_at = now() where pci_id = p_pci and deleted_at is null;
  get diagnostics v_n = row_count;
  update public.pcis set deleted_at = now(), updated_at = now() where id = p_pci;
  -- Sus avisos ya no aplican
  update public.notifications set read_at = coalesce(read_at, now())
   where service_id = p.service_id and (data->>'pci_id') = p_pci::text and read_at is null;
  perform set_config('sigov.motivo', '', true);
  return json_build_object('ok', true, 'items', v_n);
end $$;
revoke all on function public.pci_eliminar(uuid, text) from public, anon;
grant execute on function public.pci_eliminar(uuid, text) to authenticated;

-- Quitar una observación de campo con su motivo (las reglas siguen en quitar_observacion)
create or replace function public.quitar_observacion_motivo(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if nullif(trim(p_motivo), '') is null then raise exception 'SIGOV: escribe el motivo'; end if;
  perform set_config('sigov.motivo', trim(p_motivo), true);
  perform public.quitar_observacion(null, p_id);
  perform set_config('sigov.motivo', '', true);
end $$;
revoke all on function public.quitar_observacion_motivo(uuid, text) from public, anon;
grant execute on function public.quitar_observacion_motivo(uuid, text) to authenticated;
