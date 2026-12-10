-- Ronda 7 (R7-JEF-08): la galería para adjuntar evidencia conoce el destino (registro del parte o
-- ítem PCI). Primero ofrece las fotos de ese mismo registro, luego las que coinciden, y marca en
-- cada foto lo que NO coincide con el destino (progresiva, lado, fecha o actividad) para que la
-- pantalla muestre origen y destino y pida justificación antes de enlazarla.
-- Enlazar no toca la foto original: conserva su fecha, fase y GPS.
create or replace function public.evidence_gallery_destino(
  p_service_id uuid, p_from date, p_to date, p_search text default null, p_limit int default 120,
  p_work_entry uuid default null, p_pci_item uuid default null
)
returns table(
  id uuid, storage_path text, phase evidence_phase, taken_at timestamptz, lat double precision, lng double precision,
  accuracy_m numeric, progresiva_txt text, section_name text, activity_name text, crew_name text, caption text,
  sha256 text, size_bytes integer, usos bigint,
  origen_fecha date, origen_lado text, origen_prog_m numeric, del_registro boolean, diferencias text[]
)
language sql stable
set search_path to 'public'
as $$
  with destino as (
    select we.activity_id, we.prog_start_m as ini, coalesce(we.prog_end_m, we.prog_start_m) as fin,
           we.side::text as lado, wo.work_date as fecha
      from public.work_entries we join public.work_orders wo on wo.id = we.work_order_id
     where we.id = p_work_entry
    union all
    select pi.activity_id, pi.prog_start_m, coalesce(pi.prog_end_m, pi.prog_start_m), pi.side::text, null::date
      from public.pci_items pi
     where pi.id = p_pci_item and p_work_entry is null
  ),
  fotos as (
    select e.*, coalesce(we.activity_id, pi.activity_id) as o_act,
           coalesce(we.side::text, pi.side::text) as o_lado,
           coalesce(e.progresiva_m, we.prog_start_m, pi.prog_start_m) as o_prog,
           coalesce(wo.work_date, (e.taken_at at time zone 'America/Lima')::date) as o_fecha,
           s.name as s_name, a.name as a_name, c.name as c_name
      from public.evidences e
      left join public.road_sections s on s.id = e.section_id
      left join public.work_entries we on we.id = e.work_entry_id
      left join public.pci_items pi on pi.id = e.pci_item_id
      left join public.activities_catalog a on a.id = coalesce(we.activity_id, pi.activity_id)
      left join public.work_orders wo on wo.id = we.work_order_id
      left join public.crews c on c.id = coalesce(wo.crew_id, pi.assigned_crew_id)
     where e.service_id = p_service_id
       and e.deleted_at is null
       and (e.taken_at::date between p_from and p_to
            or (p_work_entry is not null and e.work_entry_id = p_work_entry)
            or (p_pci_item is not null and e.pci_item_id = p_pci_item))
       and (p_search is null or p_search = ''
            or a.name ilike '%' || p_search || '%' or s.name ilike '%' || p_search || '%'
            or c.name ilike '%' || p_search || '%' or e.caption ilike '%' || p_search || '%')
  ),
  marcadas as (
    select f.*,
           (f.work_entry_id is not distinct from p_work_entry and p_work_entry is not null)
             or (f.pci_item_id is not distinct from p_pci_item and p_pci_item is not null) as propio,
           case when d.activity_id is null then '{}'::text[] else array_remove(array[
             case when f.o_prog is not null and d.ini is not null
                       and (f.o_prog < least(d.ini, d.fin) - 20 or f.o_prog > greatest(d.ini, d.fin) + 20) then 'progresiva' end,
             case when f.o_lado is not null and d.lado is not null and f.o_lado <> d.lado then 'lado' end,
             case when d.fecha is not null and f.o_fecha <> d.fecha then 'fecha' end,
             case when f.o_act is not null and d.activity_id is not null and f.o_act <> d.activity_id then 'actividad' end
           ], null) end as dif
      from fotos f left join destino d on true
  )
  select m.id, m.storage_path, m.phase, m.taken_at, m.lat, m.lng, m.accuracy_m,
         public.fmt_progresiva(m.o_prog), m.s_name, m.a_name, m.c_name, m.caption, m.sha256, m.size_bytes,
         1 + (select count(*) from public.evidence_links l where l.evidence_id = m.id),
         m.o_fecha, m.o_lado, m.o_prog, m.propio, case when m.propio then '{}'::text[] else m.dif end
    from marcadas m
   order by m.propio desc, cardinality(case when m.propio then '{}'::text[] else m.dif end), m.taken_at desc
   limit p_limit
$$;

revoke all on function public.evidence_gallery_destino(uuid, date, date, text, int, uuid, uuid) from public, anon;
grant execute on function public.evidence_gallery_destino(uuid, date, date, text, int, uuid, uuid) to authenticated;
