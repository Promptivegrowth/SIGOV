-- Ronda 6 (REP-02): el panel fotográfico rotula cada ítem con su lado y tramo
CREATE OR REPLACE FUNCTION public.reporte_pci(p_service uuid, p_pci uuid DEFAULT NULL::uuid, p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date, p_crew uuid DEFAULT NULL::uuid, p_plazo integer DEFAULT NULL::integer, p_sector text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_visor boolean := public.es_visor(p_service); v_res json;
begin
  if not public.familia_permitida(p_service, 'pci') then
    raise exception 'SIGOV: tu rol no puede sacar el reporte PCI' using errcode = '42501';
  end if;
  select coalesce(json_agg(x order by x->>'pci' desc, (x->>'item')::int), '[]'::json) into v_res from (
    select json_build_object(
             'item_id', i.id, 'pci_id', i.pci_id, 'pci', p.code, 'item', i.item_number, 'plazo', i.term_days,
             'vencimiento', i.due_date, 'notificado', p.notified_on, 'crew_id', i.assigned_crew_id, 'crew', c.name,
             'sector', (select s.code from public.sector_de(i.section_id, i.prog_start_m) s),
             'prog_inicio', i.prog_start_m, 'prog_fin', i.prog_end_m, 'lado', i.side, 'tramo', (select rs.code from public.road_sections rs where rs.id = i.section_id), 'actividad', a.name, 'description', i.description,
             'estado', i.status,
             'ejecucion', case when (case when v_visor then i.publicacion_version > 0
                                          else i.closed_at is not null and i.status not in ('pendiente', 'en_atencion') end)
                               then 'atendido' else 'sin_atencion' end,
             'requiere_evidencia', i.requires_evidence,
             'faltantes', to_json(public.pci_item_fases_faltantes(i.id, v_visor)),
             'conformidad', case i.covinca_estado when 'conforme' then 'conforme' when 'observado' then 'observado' else 'pendiente' end,
             'publicacion_version', i.publicacion_version,
             'fotos', (select count(*) from public.evidences e where e.pci_item_id = i.id and e.deleted_at is null
                         and not e.autorizacion_pendiente and (not v_visor or e.publicada_version is not null)),
             'con_coordenadas', exists (select 1 from public.evidences e where e.pci_item_id = i.id and e.deleted_at is null
                         and e.lat is not null and (not v_visor or e.publicada_version is not null))) x
      from public.pci_items i
      join public.pcis p on p.id = i.pci_id
      left join public.crews c on c.id = i.assigned_crew_id
      left join public.activities_catalog a on a.id = i.activity_id
     where i.service_id = p_service and i.deleted_at is null and p.deleted_at is null
       and i.pci_id in (select public.pcis_visibles())
       and (i.assigned_crew_id is null or i.assigned_crew_id in (select public.cuadrillas_visibles()))
       and (public.role_in(p_service) not in ('supervisor', 'jefe_cuadrilla')
            or i.assigned_crew_id = any(coalesce(public.mis_cuadrillas(p_service), '{}'::uuid[])))
       -- Ronda 6 (VIS-05): el Visor solo recibe ítems publicados
       and (not v_visor or i.publicacion_version > 0)
       and (p_pci is null or i.pci_id = p_pci)
       and (p_desde is null or coalesce(p.notified_on, p.received_on, p.created_at::date) >= p_desde)
       and (p_hasta is null or coalesce(p.notified_on, p.received_on, p.created_at::date) <= p_hasta)
       and (p_crew is null or i.assigned_crew_id = p_crew)
       and (p_plazo is null or i.term_days = p_plazo)
       and (p_sector is null or (select s.code from public.sector_de(i.section_id, i.prog_start_m) s) = p_sector)
  ) z;
  return v_res;
end $function$;
