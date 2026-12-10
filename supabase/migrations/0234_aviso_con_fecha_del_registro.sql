-- Ronda 7 (R7-JEF-05): tocar el aviso lleva al registro exacto.
--
-- En el emulador, «Reporte diario del 30/11/2026 observado» abría el reporte
-- diario de HOY y «ATS del 06/12/2026 observado» abría la jornada: los avisos
-- del parte solo traían work_order_id y los del documento solo documento_id,
-- y la app no tenía la fecha ni el tipo para abrir la ficha correcta.
--
-- El trigger que ya completa el PCI del ítem (0120) ahora también completa:
--   · parte (work_order_id) → fecha de la jornada (work_date)
--   · documento del día (documento_id) → fecha, documento_tipo, vehicle_id y titulo
-- Y se completan los avisos ya enviados (solo se agregan llaves a data; no se
-- borra nada ni se cambia título, cuerpo ni lectura).

create or replace function public.t_aviso_al_registro()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_pci uuid;
  v_fecha date;
  v_doc record;
begin
  if new.data ? 'pci_item_id' then
    select pci_id into v_pci from public.pci_items where id = (new.data->>'pci_item_id')::uuid;
    if v_pci is not null then
      new.url := '/pci/' || v_pci || '?item=' || (new.data->>'pci_item_id');
      new.data := new.data || jsonb_build_object('pci_id', v_pci);
    end if;
  end if;

  if new.data ? 'work_order_id' and not new.data ? 'fecha' then
    select work_date into v_fecha from public.work_orders where id = (new.data->>'work_order_id')::uuid;
    if v_fecha is not null then
      new.data := new.data || jsonb_build_object('fecha', v_fecha);
    end if;
  end if;

  if new.data ? 'documento_id' and not new.data ? 'documento_tipo' then
    select doc_date, tipo::text as tipo, vehicle_id, titulo into v_doc
      from public.documentos_del_dia where id = (new.data->>'documento_id')::uuid;
    if found then
      new.data := new.data || jsonb_strip_nulls(jsonb_build_object(
        'fecha', v_doc.doc_date, 'documento_tipo', v_doc.tipo,
        'vehicle_id', v_doc.vehicle_id, 'titulo', v_doc.titulo));
    end if;
  end if;

  return new;
end $function$;

-- Los avisos ya enviados
update public.notifications n
   set data = n.data || jsonb_build_object('fecha', w.work_date)
  from public.work_orders w
 where n.data ? 'work_order_id' and not n.data ? 'fecha'
   and w.id = (n.data->>'work_order_id')::uuid;

update public.notifications n
   set data = n.data || jsonb_strip_nulls(jsonb_build_object(
         'fecha', d.doc_date, 'documento_tipo', d.tipo::text,
         'vehicle_id', d.vehicle_id, 'titulo', d.titulo))
  from public.documentos_del_dia d
 where n.data ? 'documento_id' and not n.data ? 'documento_tipo'
   and d.id = (n.data->>'documento_id')::uuid;
