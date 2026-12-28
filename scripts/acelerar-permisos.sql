-- SIGOV · Acelerar los permisos por fila (28/12/2026)
--
-- Diagnóstico (solo lectura): para los roles que no son administrador, las
-- pantallas tardaban varios segundos (el Inicio del Jefe, 6,9 s, cerca del
-- límite de 8 s, y se quedaba «cargando»). 51 políticas RLS de 40 tablas
-- llaman, FILA POR FILA, a role_in() (hasta 3 consultas) y a
-- accion_permitida() (hasta 4). Solo el inventario del contrato SUR son
-- 10 452 filas → ~40 000 consultas para contar.
--
-- Cambio: las dos funciones recuerdan su respuesta durante la MISMA sentencia
-- (clave: usuario + contrato [+ módulo y acción] + statement_timestamp()).
-- La lógica de cada una es idéntica a la anterior; no se toca ninguna
-- política, rol ni permiso. La memoria vive en una variable local de la
-- transacción (set_config(..., true)) y caduca con la sentencia.
--
-- Aplicar:  node scripts/sql.mjs file scripts/acelerar-permisos.sql
-- Revertir: las definiciones originales están al pie (comentadas).

create or replace function public.role_in(sid uuid)
 returns public.user_role
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  k text := 'sigov_memo.ri_' || replace(coalesce(sid::text, 'x'), '-', '') || '_' || replace(coalesce(auth.uid()::text, 'x'), '-', '');
  v text := current_setting(k, true);
  r public.user_role;
begin
  if v is not null and v <> '' and split_part(v, '|', 1) = statement_timestamp()::text then
    return nullif(split_part(v, '|', 2), '')::public.user_role;
  end if;
  r := case when public.is_platform_admin() then 'admin'::public.user_role
    when not public.estoy_activo() then null
    else (select m.role from public.service_members m
          where m.service_id = sid and m.profile_id = auth.uid() limit 1)
  end;
  perform set_config(k, statement_timestamp()::text || '|' || coalesce(r::text, ''), true);
  return r;
end
$function$;

create or replace function public.accion_permitida(p_service uuid, p_modulo text, p_accion text)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_rol public.user_role; r public.permisos_rol; ok boolean;
  k text; v text;
begin
  if p_service is null or p_modulo is null then return true; end if;
  k := 'sigov_memo.ap_' || replace(p_service::text, '-', '') || '_' || regexp_replace(lower(p_modulo), '[^a-z0-9]', '', 'g')
       || '_' || regexp_replace(lower(coalesce(p_accion, 'x')), '[^a-z0-9]', '', 'g') || '_' || replace(coalesce(auth.uid()::text, 'x'), '-', '');
  v := current_setting(k, true);
  if v is not null and v <> '' and split_part(v, '|', 1) = statement_timestamp()::text then
    return split_part(v, '|', 2) = 't';
  end if;

  -- La misma regla de siempre
  v_rol := public.role_in(p_service);
  if v_rol is null or v_rol = 'admin' then ok := true;
  else
    select * into r from public.permisos_rol where service_id = p_service and rol = v_rol and modulo = p_modulo;
    if not found then ok := true;
    elsif r.ver is false then ok := false;
    elsif (r.acciones ->> p_accion) = 'false' then ok := false;
    else ok := true;
    end if;
  end if;

  perform set_config(k, statement_timestamp()::text || '|' || case when ok then 't' else 'f' end, true);
  return ok;
end
$function$;

notify pgrst, 'reload schema';

-- ── Revertir (definiciones originales) ──────────────────────────────────
-- create or replace function public.role_in(sid uuid)
--  returns public.user_role language sql stable security definer set search_path to 'public'
-- as $function$
--   select case when public.is_platform_admin() then 'admin'::public.user_role
--     when not public.estoy_activo() then null
--     else (select m.role from public.service_members m
--           where m.service_id = sid and m.profile_id = auth.uid() limit 1)
--   end
-- $function$;
--
-- create or replace function public.accion_permitida(p_service uuid, p_modulo text, p_accion text)
--  returns boolean language plpgsql stable security definer set search_path to 'public'
-- as $function$
-- declare v_rol public.user_role; r public.permisos_rol;
-- begin
--   if p_service is null or p_modulo is null then return true; end if;
--   v_rol := public.role_in(p_service);
--   if v_rol is null or v_rol = 'admin' then return true; end if;
--   select * into r from public.permisos_rol where service_id = p_service and rol = v_rol and modulo = p_modulo;
--   if not found then return true; end if;
--   if r.ver is false then return false; end if;
--   if (r.acciones ->> p_accion) = 'false' then return false; end if;
--   return true;
-- end $function$;
-- notify pgrst, 'reload schema';
