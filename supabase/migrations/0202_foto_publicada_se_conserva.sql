-- Ronda 6 (REP-03, caso 3 / VIS-07, caso 4): una foto publicada a COVINCA no se da de baja; la versión publicada se conserva.
CREATE OR REPLACE FUNCTION public.dar_de_baja_evidencia(p_client_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.evidences;
  v_pci public.pci_item_status;
  v_parte text;
begin
  select * into v from public.evidences where client_id = p_client_id;
  if v.id is null then return; end if;              -- nunca llegó: nada que hacer
  if v.deleted_at is not null then return; end if;  -- ya estaba dada de baja

  if not (v.created_by = auth.uid() or public.can_manage(v.service_id)) then
    raise exception 'SIGOV: solo quien tomó la foto o el supervisor pueden quitarla'
      using errcode = '42501';
  end if;

  -- Ronda 6 (REP-03 / VIS-07): lo publicado a COVINCA se conserva tal cual hasta que se publique otra
  -- versión; quitar la foto cambiaría lo que el cliente está revisando.
  if v.publicada_version is not null then
    raise exception 'SIGOV: esa foto es parte de la versión v% publicada a COVINCA y se conserva tal cual. Si salió mal, toma la nueva: SERVICON la valida y se publica como nueva versión', v.publicada_version
      using errcode = '42501';
  end if;

  -- Atendido (con sus tres fotos) todavía se corrige; validado por COVINCA, no
  select i.status into v_pci from public.pci_items i where i.id = v.pci_item_id;
  if v_pci = 'validado' then
    raise exception 'SIGOV: esa foto ya sustenta un ítem PCI validado por COVINCA; no se puede quitar';
  end if;

  select o.status::text into v_parte
    from public.work_entries we join public.work_orders o on o.id = we.work_order_id
   where we.id = v.work_entry_id;
  if v_parte in ('validado', 'aprobado') then
    raise exception 'SIGOV: esa foto es de un parte ya validado; no se puede quitar';
  end if;

  update public.evidences set deleted_at = now() where id = v.id;
end $function$
;
