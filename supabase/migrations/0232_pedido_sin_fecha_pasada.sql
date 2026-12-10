-- Ronda 7 (R7-MAT-02, caso 3): un pedido no se registra para una fecha requerida ya pasada.
CREATE OR REPLACE FUNCTION public.crear_pedido(p_service_id uuid, p_crew_id uuid DEFAULT NULL::uuid, p_needed_on date DEFAULT NULL::date, p_reason text DEFAULT NULL::text, p_section_id uuid DEFAULT NULL::uuid, p_plan_item_id uuid DEFAULT NULL::uuid, p_items jsonb DEFAULT '[]'::jsonb, p_aprobar boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_id   uuid;
  v_item jsonb;
  v_aprobado boolean := p_aprobar and public.role_in(p_service_id) = 'admin';
begin
  perform public.exigir_accion(p_service_id, 'materiales', 'crear');  -- Roles y permisos (0159)
  if not public.can_manage(p_service_id) then
    raise exception 'Solo el supervisor, el residente o el administrador piden materiales.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'El pedido no tiene ningún insumo.';
  end if;
  -- Ronda 7 (R7-MAT-02): la fecha requerida no puede haber pasado (hora de Perú)
  if p_needed_on is not null and p_needed_on < public.hoy_peru() then
    raise exception 'SIGOV: la fecha requerida (%) ya pasó; elige hoy o una fecha posterior', to_char(p_needed_on, 'DD/MM/YYYY');
  end if;

  insert into public.supply_requests
    (service_id, crew_id, status, needed_on, reason, section_id, plan_item_id, created_by)
  values
    (p_service_id, p_crew_id,
     case when v_aprobado then 'aprobado' else 'solicitado' end::public.supply_request_status,
     coalesce(p_needed_on, public.hoy_peru()),
     nullif(btrim(p_reason), ''), p_section_id, p_plan_item_id, auth.uid())
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.supply_request_items
      (service_id, request_id, supply_id, other_name, other_unit_id, qty_requested, qty_approved, notes)
    values (
      p_service_id, v_id,
      nullif(v_item->>'supply_id', '')::uuid,
      nullif(btrim(v_item->>'other_name'), ''),
      nullif(v_item->>'other_unit_id', '')::uuid,
      (v_item->>'qty')::numeric,
      case when v_aprobado then (v_item->>'qty')::numeric end,
      nullif(btrim(v_item->>'notes'), '')
    );
  end loop;

  return v_id;
end $function$
;
