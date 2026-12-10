-- Ronda 7 (KARDEX-01 C02 / R7-MAT-03): la entrega de un pedido aprobado no se registraba.
-- Desde 0126 solo el administrador inserta movimientos de almacén, pero la entrega la registran
-- el supervisor, el residente o el administrador (así lo dice la regla del pedido y la pantalla).
-- entregar_pedido corría con los permisos de quien entregaba: la salida chocaba con la política y
-- el pedido seguía «Por entregar» con 0 entregados. Ahora la función valida el rol y escribe la
-- salida por sí misma; el resto del almacén (ingresos, ajustes, mermas) sigue siendo del administrador.
-- También bloquea la fila del renglón, para que repetir el clic no duplique la entrega.
CREATE OR REPLACE FUNCTION public.entregar_pedido(p_request_id uuid, p_cantidades jsonb, p_nota text DEFAULT NULL::text, p_fecha date DEFAULT NULL::date)
 RETURNS supply_request_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_r       public.supply_requests;
  v_i       record;
  v_qty     numeric;
  v_pend    numeric;
  v_alguno  boolean := false;
  v_queda   boolean;
  v_estado  public.supply_request_status;
  v_fecha   date := coalesce(p_fecha, public.hoy_peru());
begin
  select * into v_r from public.supply_requests where id = p_request_id and deleted_at is null for update;
  if v_r.id is null then raise exception 'El pedido no existe.'; end if;
  if not public.can_manage(v_r.service_id) then
    raise exception 'SIGOV: solo el residente, el supervisor o el administrador registran una entrega' using errcode = '42501';
  end if;
  if v_r.status not in ('aprobado', 'parcial') then
    raise exception 'El pedido % no se puede entregar: está %.', v_r.code, v_r.status;
  end if;
  if v_fecha > public.hoy_peru() then
    raise exception 'La fecha de entrega no puede ser posterior a hoy.' using errcode = '23514';
  end if;
  if exists (select 1 from public.supply_request_items
              where request_id = p_request_id and deleted_at is null and supply_id is null) then
    raise exception 'Hay insumos pedidos fuera del catálogo: añádelos al maestro antes de entregar.';
  end if;

  for v_i in
    select * from public.supply_request_items
     where request_id = p_request_id and deleted_at is null
     for update
  loop
    v_qty := coalesce((p_cantidades->>(v_i.id::text))::numeric, 0);
    continue when v_qty <= 0;
    v_pend := coalesce(v_i.qty_approved, v_i.qty_requested) - v_i.qty_delivered;
    if v_qty > v_pend then
      raise exception 'Se intenta entregar % y solo quedan % autorizados por entregar.', v_qty, v_pend using errcode = '23514';
    end if;
    v_alguno := true;

    insert into public.stock_movements
      (service_id, supply_id, kind, qty, occurred_on, crew_id, request_id, notes, created_by)
    values
      (v_r.service_id, v_i.supply_id, 'salida', v_qty, v_fecha,
       v_r.crew_id, v_r.id,
       coalesce(nullif(btrim(p_nota), ''), 'Entrega del pedido ' || coalesce(v_r.code, '')),
       auth.uid());

    update public.supply_request_items
       set qty_delivered = qty_delivered + v_qty, updated_at = now()
     where id = v_i.id;
  end loop;

  if not v_alguno then raise exception 'No hay nada que entregar.'; end if;

  select exists (
    select 1 from public.supply_request_items
     where request_id = p_request_id and deleted_at is null
       and qty_delivered < coalesce(qty_approved, qty_requested)
  ) into v_queda;

  v_estado := case when v_queda then 'parcial' else 'entregado' end;
  update public.supply_requests
     set status = v_estado, updated_at = now()
   where id = p_request_id;
  return v_estado;
end $function$;
