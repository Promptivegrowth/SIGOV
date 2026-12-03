-- Ronda 6 (PCI-03): la ficha y los filtros distinguen por validar SERVICON, validado sin publicar,
-- publicado (versión) pendiente de decisión COVINCA y conforme.
create or replace view public.v_pci_items with (security_invoker = true) as
SELECT i.id,
    i.pci_id,
    i.service_id,
    i.item_number,
    i.description,
    i.section_id,
    s.name AS section_name,
    s.code AS section_code,
    i.prog_start_m,
    i.prog_end_m,
    i.side,
    fmt_progresiva(i.prog_start_m) AS prog_start_txt,
    fmt_progresiva(i.prog_end_m) AS prog_end_txt,
    i.activity_id,
    a.name AS activity_name,
    i.quantity,
    u.symbol AS unit_symbol,
    i.term_days,
    i.due_date,
    i.due_date - hoy_peru() AS days_left,
    pci_item_semaforo(i.due_date, i.term_days, i.status) AS semaforo,
    i.status,
    i.assigned_crew_id,
    c.name AS crew_name,
    i.assigned_to,
    p.full_name AS assignee_name,
    i.requires_evidence,
    i.closed_at,
    i.validated_at,
    i.notes,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE e.pci_item_id = i.id AND e.deleted_at IS NULL) AS evidence_count,
    pc.code AS pci_code,
    pc.title AS pci_title,
    pc.priority AS pci_priority,
    i.created_at,
    i.updated_at,
    i.started_at,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE e.pci_item_id = i.id AND e.deleted_at IS NULL AND e.phase = 'antes'::evidence_phase) AS fotos_antes,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE e.pci_item_id = i.id AND e.deleted_at IS NULL AND e.phase = 'despues'::evidence_phase) AS fotos_despues,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE e.pci_item_id = i.id AND e.deleted_at IS NULL AND e.phase = 'durante'::evidence_phase) AS fotos_durante,
    ( SELECT COALESCE(sum(w.quantity), 0::numeric) AS "coalesce"
           FROM work_entries w
          WHERE w.pci_item_id = i.id AND w.deleted_at IS NULL) AS metrado_registrado,
    i.reject_reason AS observacion,
    pc.status AS pci_status,
    a.code AS activity_code,
    i.foto_referencia_path,
    NOT (EXISTS ( SELECT 1
           FROM pci_cuadrilla_pausada z
          WHERE z.pci_id = i.pci_id AND z.crew_id = i.assigned_crew_id)) AS activo_para_cuadrilla,
    i.encargado,
    ( SELECT string_agg(DISTINCT w.ejecutado_por, ', '::text ORDER BY w.ejecutado_por) AS string_agg
           FROM work_entries w
          WHERE w.pci_item_id = i.id AND w.deleted_at IS NULL AND w.ejecutado_por IS NOT NULL) AS ejecutado_por,
    i.validado_servicon_at,
    ( SELECT pv.full_name
           FROM profiles pv
          WHERE pv.id = i.validado_servicon_by) AS validado_servicon_por,
    i.observado_at,
    i.observado_entidad,
    ( SELECT po.full_name
           FROM profiles po
          WHERE po.id = i.observado_por) AS observado_por_nombre,
    ( SELECT pc2.full_name
           FROM profiles pc2
          WHERE pc2.id = i.validated_by) AS conforme_por,
    i.longitud_km,
    i.publicacion_version,
    i.publicacion_pendiente,
    i.covinca_estado
   FROM pci_items i
     JOIN pcis pc ON pc.id = i.pci_id
     LEFT JOIN road_sections s ON s.id = i.section_id
     LEFT JOIN activities_catalog a ON a.id = i.activity_id
     LEFT JOIN units u ON u.id = COALESCE(a.unit_id, i.unit_id)
     LEFT JOIN crews c ON c.id = i.assigned_crew_id
     LEFT JOIN profiles p ON p.id = i.assigned_to
  WHERE i.deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.pci_situacion(p_pci uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select json_build_object(
    'pci_id', p.id, 'code', p.code,
    'items', count(i.id),
    'por_atender', count(i.id) filter (where i.status = 'pendiente'),
    'en_ejecucion', count(i.id) filter (where i.status = 'en_atencion'),
    'por_validar', count(i.id) filter (where i.status in ('levantado', 'subsanado') and i.validado_servicon_at is null),
    'validado_servicon', count(i.id) filter (where i.status in ('levantado', 'subsanado') and i.validado_servicon_at is not null),
    -- Ronda 6 (PCI-03): las etapas de la validación, cada una aparte
    'validado_sin_publicar', count(i.id) filter (where i.status in ('levantado', 'subsanado') and i.validado_servicon_at is not null
                                                 and (i.publicacion_version = 0 or i.publicacion_pendiente)),
    'publicado_por_decidir', count(i.id) filter (where i.status in ('levantado', 'subsanado') and i.publicacion_version > 0
                                                 and not i.publicacion_pendiente and coalesce(i.covinca_estado, '') <> 'conforme'),
    'observados', count(i.id) filter (where i.status = 'observado'),
    'conformes', count(i.id) filter (where i.status = 'validado'),
    'cuadrillas', (select json_agg(json_build_object('crew', c.code, 'nombre', c.name,
                     'items', x.n, 'culminados', x.hechos) order by c.code)
                   from (select assigned_crew_id, count(*) n,
                                count(*) filter (where status in ('levantado', 'subsanado', 'validado')) hechos
                           from public.pci_items where pci_id = p.id and deleted_at is null and assigned_crew_id is not null
                          group by assigned_crew_id) x
                   join public.crews c on c.id = x.assigned_crew_id))
  from public.pcis p
  left join public.pci_items i on i.pci_id = p.id and i.deleted_at is null
  where p.id = p_pci and public.is_member(p.service_id)
  group by p.id
$function$;
