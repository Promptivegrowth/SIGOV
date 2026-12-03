-- Ronda 6 (Elvis, 02/12/2026) · PCI-04: la longitud del expediente («Total (km)» del
-- control de COVINCA) se guarda aparte; no es la cantidad por ejecutar.

alter table public.pci_items add column if not exists longitud_km numeric(10,3)
  check (longitud_km is null or longitud_km >= 0);
comment on column public.pci_items.longitud_km is 'Longitud del expediente en km (columna «Total de Km.» del control del PCI). No es metrado.';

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
    (i.due_date - hoy_peru()) AS days_left,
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
          WHERE ((e.pci_item_id = i.id) AND (e.deleted_at IS NULL))) AS evidence_count,
    pc.code AS pci_code,
    pc.title AS pci_title,
    pc.priority AS pci_priority,
    i.created_at,
    i.updated_at,
    i.started_at,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE ((e.pci_item_id = i.id) AND (e.deleted_at IS NULL) AND (e.phase = 'antes'::evidence_phase))) AS fotos_antes,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE ((e.pci_item_id = i.id) AND (e.deleted_at IS NULL) AND (e.phase = 'despues'::evidence_phase))) AS fotos_despues,
    ( SELECT count(*) AS count
           FROM evidences e
          WHERE ((e.pci_item_id = i.id) AND (e.deleted_at IS NULL) AND (e.phase = 'durante'::evidence_phase))) AS fotos_durante,
    ( SELECT COALESCE(sum(w.quantity), (0)::numeric) AS "coalesce"
           FROM work_entries w
          WHERE ((w.pci_item_id = i.id) AND (w.deleted_at IS NULL))) AS metrado_registrado,
    i.reject_reason AS observacion,
    pc.status AS pci_status,
    a.code AS activity_code,
    i.foto_referencia_path,
    (NOT (EXISTS ( SELECT 1
           FROM pci_cuadrilla_pausada z
          WHERE ((z.pci_id = i.pci_id) AND (z.crew_id = i.assigned_crew_id))))) AS activo_para_cuadrilla,
    i.encargado,
    ( SELECT string_agg(DISTINCT w.ejecutado_por, ', '::text ORDER BY w.ejecutado_por) AS string_agg
           FROM work_entries w
          WHERE ((w.pci_item_id = i.id) AND (w.deleted_at IS NULL) AND (w.ejecutado_por IS NOT NULL))) AS ejecutado_por,
    i.validado_servicon_at,
    ( SELECT pv.full_name
           FROM profiles pv
          WHERE (pv.id = i.validado_servicon_by)) AS validado_servicon_por,
    i.observado_at,
    i.observado_entidad,
    ( SELECT po.full_name
           FROM profiles po
          WHERE (po.id = i.observado_por)) AS observado_por_nombre,
    ( SELECT pc2.full_name
           FROM profiles pc2
          WHERE (pc2.id = i.validated_by)) AS conforme_por,
    i.longitud_km
   FROM ((((((pci_items i
     JOIN pcis pc ON ((pc.id = i.pci_id)))
     LEFT JOIN road_sections s ON ((s.id = i.section_id)))
     LEFT JOIN activities_catalog a ON ((a.id = i.activity_id)))
     LEFT JOIN units u ON ((u.id = COALESCE(a.unit_id, i.unit_id))))
     LEFT JOIN crews c ON ((c.id = i.assigned_crew_id)))
     LEFT JOIN profiles p ON ((p.id = i.assigned_to)))
  WHERE (i.deleted_at IS NULL);
