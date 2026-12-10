-- Ronda 7 (R7-ADM-02): el historial de accesos devolvía «0 registros» aunque el perfil mostraba el
-- último ingreso. La política de lectura evaluaba dos subconsultas por cada fila (≈14 s para un mes)
-- y superaba el límite de 8 s; la pantalla tomaba el error como lista vacía.
-- Misma regla, evaluada una vez: el Administrador ve los accesos de los miembros de sus contratos
-- (y los intentos sin usuario registrado); cada quien ve los suyos.
create or replace function public.perfiles_que_administro()
returns setof uuid
language sql stable security definer set search_path to 'public'
as $$
  select distinct m.profile_id
    from public.service_members a
    join public.service_members m on m.service_id = a.service_id
   where a.profile_id = auth.uid() and a.role = 'admin'
$$;
revoke all on function public.perfiles_que_administro() from public, anon;
grant execute on function public.perfiles_que_administro() to authenticated;

create or replace function public.administra_algun_contrato()
returns boolean
language sql stable security definer set search_path to 'public'
as $$
  select exists (select 1 from public.service_members a where a.profile_id = auth.uid() and a.role = 'admin')
$$;
revoke all on function public.administra_algun_contrato() from public, anon;
grant execute on function public.administra_algun_contrato() to authenticated;

drop policy if exists accesos_select on public.accesos;
create policy accesos_select on public.accesos for select to authenticated
using (
  (select public.is_platform_admin())
  or profile_id = (select auth.uid())
  or (profile_id is null and (select public.administra_algun_contrato()))
  or profile_id in (select public.perfiles_que_administro())
);
