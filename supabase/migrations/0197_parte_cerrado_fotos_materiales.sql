-- Ronda 6 (REP-03 y KARDEX-02): un parte enviado o validado no se cambia desde el
-- teléfono del jefe sin revisión. Las fotos y el material anotados DESPUÉS del envío
-- se rechazan con el camino a seguir: el supervisor observa el reporte (nueva versión
-- con su motivo y autor) y el jefe lo corrige. Lo anotado ANTES del envío que esperaba
-- señal en la cola sí entra (si no, la cola perdería trabajo legítimo).
-- Quien gestiona el contrato (residente / administrador) no está sujeto a la regla.

-- 1) Material: cuándo se anotó en el teléfono (antes no viajaba)
alter table public.movimientos_cuadrilla add column if not exists anotado_at timestamptz;
comment on column public.movimientos_cuadrilla.anotado_at is
  'Cuándo se anotó en el teléfono (la cola puede subirlo después). Ronda 6, KARDEX-02.';

create or replace function public.consumo_en_parte_cerrado()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_estado text; v_envio timestamptz;
begin
  if new.tipo <> 'consumo' or new.crew_id is null or new.occurred_on is null then return new; end if;
  -- Un reloj adelantado no abre la puerta
  if new.anotado_at is not null and new.anotado_at > now() then new.anotado_at := now(); end if;
  if public.can_manage(new.service_id) then return new; end if;
  select w.status, w.submitted_at into v_estado, v_envio from public.work_orders w
   where w.crew_id = new.crew_id and w.work_date = new.occurred_on and w.deleted_at is null
   order by w.updated_at desc limit 1;
  if v_estado in ('enviado', 'validado')
     and not (new.anotado_at is not null and v_envio is not null and new.anotado_at <= v_envio) then
    raise exception 'SIGOV: el reporte del % ya está %: el material no se anota sin revisión. Pide al supervisor que lo observe (queda una nueva versión) y anótalo al corregirlo',
      to_char(new.occurred_on, 'DD/MM/YYYY'), case v_estado when 'validado' then 'validado' else 'enviado al supervisor' end
      using errcode = '42501';
  end if;
  return new;
end $$;

-- 2) Fotos de una actividad del parte
create or replace function public.evidencia_en_parte_cerrado()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_estado text; v_envio timestamptz; v_fecha date; v_cuando timestamptz;
begin
  if new.work_entry_id is null or auth.uid() is null then return new; end if;
  if public.can_manage(new.service_id) then return new; end if;
  select w.status, w.submitted_at, w.work_date into v_estado, v_envio, v_fecha
    from public.work_entries e join public.work_orders w on w.id = e.work_order_id
   where e.id = new.work_entry_id;
  if v_estado not in ('enviado', 'validado') then return new; end if;
  -- La foto se tomó (o se cargó en el teléfono) antes del envío: esperaba señal
  v_cuando := least(greatest(new.taken_at, coalesce(new.cargada_at, new.taken_at)), now());
  if v_cuando is not null and v_envio is not null and v_cuando <= v_envio then return new; end if;
  raise exception 'SIGOV: el reporte del % ya está %: no se agregan fotos sin revisión. Pide al supervisor que lo observe (queda una nueva versión con su motivo) y agrégalas al corregirlo',
    to_char(v_fecha, 'DD/MM/YYYY'), case v_estado when 'validado' then 'validado' else 'enviado al supervisor' end
    using errcode = '42501';
end $$;

drop trigger if exists t_evidencia_parte_cerrado on public.evidences;
create trigger t_evidencia_parte_cerrado before insert on public.evidences
  for each row execute function public.evidencia_en_parte_cerrado();
