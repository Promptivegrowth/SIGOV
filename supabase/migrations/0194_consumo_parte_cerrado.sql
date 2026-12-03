-- Ronda 6 (KARDEX-02): el material de un parte enviado o validado no se anota desde el
-- teléfono del jefe. La corrección va por el supervisor: observa el reporte (nueva
-- versión, con motivo y autor) y el jefe lo corrige. Quien gestiona el contrato
-- (residente / administrador) sí puede registrar el asiento, que queda en auditoría.
-- El reintento de la cola no duplica: client_id es único (movimientos_cuadrilla_client_id_key).
create or replace function public.consumo_en_parte_cerrado()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_estado text;
begin
  if new.tipo <> 'consumo' or new.crew_id is null or new.occurred_on is null then return new; end if;
  if public.can_manage(new.service_id) then return new; end if;
  select w.status into v_estado from public.work_orders w
   where w.crew_id = new.crew_id and w.work_date = new.occurred_on and w.deleted_at is null
   order by w.updated_at desc limit 1;
  if v_estado in ('enviado', 'validado') then
    raise exception 'SIGOV: el reporte del % ya está %: el material no se anota sin revisión. Pide al supervisor que lo observe (queda una nueva versión) y anótalo al corregirlo',
      to_char(new.occurred_on, 'DD/MM/YYYY'), case v_estado when 'validado' then 'validado' else 'enviado al supervisor' end
      using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists t_consumo_parte_cerrado on public.movimientos_cuadrilla;
create trigger t_consumo_parte_cerrado before insert on public.movimientos_cuadrilla
  for each row execute function public.consumo_en_parte_cerrado();
