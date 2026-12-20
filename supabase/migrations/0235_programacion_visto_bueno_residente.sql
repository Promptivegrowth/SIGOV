-- ============================================================================
-- 0235 · Programación con visto bueno del Residente
--   (rediseño UX, W3; cambio aprobado por Luigi el 19/12/2026)
--
-- Elvis, llamada de diciembre: «una vez que yo tenga todo programado pongo
-- enviar la programación, la va a revisar el residente, el residente le da
-- el visto bueno y de ahí recién se publica para el jefe de cuadrilla».
--
-- Borrador → Enviada → (visto bueno) Publicada, o → Devuelta con comentario.
--
-- · El Supervisor ya no publica directo: envía la semana al Residente
--   (semana_enviar). Si el contrato no tiene Residente, sigue publicando él
--   mismo, como antes, para no dejar la programación trabada.
-- · El Residente (o el Administrador) da el visto bueno (semana_aprobar),
--   que publica con la misma regla de siempre (semana_publicar: versión,
--   motivo, aviso a cada jefe), o la devuelve con un comentario
--   (semana_devolver).
-- · El Residente y el Administrador pueden seguir publicando directo.
-- ============================================================================

alter table public.weekly_plans
  add column if not exists aprobacion text check (aprobacion in ('enviada', 'devuelta')),
  add column if not exists enviada_at timestamptz,
  add column if not exists enviada_por uuid references public.profiles(id),
  add column if not exists envio_motivo text,
  add column if not exists devolucion_nota text,
  add column if not exists devuelta_at timestamptz,
  add column if not exists devuelta_por uuid references public.profiles(id);

comment on column public.weekly_plans.aprobacion is
  'Etapa del visto bueno del Residente: enviada (espera su decisión), devuelta (con comentario) o null (borrador o ya publicada).';

-- ¿El contrato tiene a alguien que dé el visto bueno?
create or replace function public.contrato_tiene_residente(p_service uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.service_members m join public.profiles p on p.id = m.profile_id
     where m.service_id = p_service and m.role = 'residente' and p.is_active
  )
$$;

-- ── Publicar: el Supervisor necesita el visto bueno (si hay Residente) ──────
create or replace function public.semana_publicar(p_plan uuid, p_motivo text default null)
returns json language plpgsql security definer set search_path = public as $$
declare w public.weekly_plans; v_filas jsonb; v_version int; r record;
begin
  perform public.exigir_accion((select service_id from public.weekly_plans where id = p_plan), 'programacion', 'crear');  -- Roles y permisos (0159)
  select * into w from public.weekly_plans where id = p_plan and deleted_at is null for update;
  if not found then raise exception 'SIGOV: la semana no existe'; end if;
  if not public.can_manage(w.service_id) then raise exception 'SIGOV: solo quien programa publica la semana' using errcode = '42501'; end if;
  -- 0235: el Supervisor la envía al Residente; publica él solo si el contrato no tiene Residente
  if public.role_in(w.service_id) = 'supervisor' and public.contrato_tiene_residente(w.service_id)
     and coalesce(current_setting('sigov.visto_bueno', true), '') <> 'si' then
    raise exception 'SIGOV: la programación se publica con el visto bueno del Residente: usa «Enviar al Residente»' using errcode = '42501';
  end if;
  if w.status = 'cerrado' then raise exception 'SIGOV: la semana está cerrada'; end if;
  v_filas := public.semana_filas(w.id);
  if jsonb_array_length(v_filas) = 0 then raise exception 'SIGOV: la semana no tiene actividades'; end if;
  if w.version_publicada > 0 and w.status = 'publicado' and not w.cambios_sin_publicar then
    raise exception 'SIGOV: la versión v% ya está publicada y no hay cambios', w.version_publicada;
  end if;
  if w.version_publicada > 0 and nullif(trim(p_motivo), '') is null then
    raise exception 'SIGOV: escribe el motivo de la nueva versión: queda en el historial';
  end if;
  v_version := w.version_publicada + 1;
  update public.weekly_plans set status = 'publicado', published_at = now(), published_by = auth.uid(),
         version_publicada = v_version, cambios_sin_publicar = false, updated_at = now(),
         aprobacion = null, devolucion_nota = null
   where id = w.id;
  insert into public.weekly_plan_versiones (service_id, plan_id, version, tipo, filas, n_filas, motivo, quien)
  values (w.service_id, w.id, v_version, 'publicada', v_filas, jsonb_array_length(v_filas), nullif(trim(p_motivo), ''), auth.uid());
  for r in
    select c.leader_id, count(*) n from public.plan_items i join public.crews c on c.id = i.crew_id
     where i.plan_id = w.id and i.deleted_at is null and i.status <> 'cancelado' and c.leader_id is not null
     group by c.leader_id
  loop
    perform public.aviso_vivo(w.service_id, r.leader_id, 'programacion_publicada', 'sem:' || w.id,
      format('Programación semana %s%s', coalesce(w.semana_contrato::text, w.week::text), case when v_version > 1 then format(' · versión v%s', v_version) else '' end),
      format('%s %s para tu cuadrilla del %s al %s.', r.n, case when r.n = 1 then 'actividad' else 'actividades' end,
             to_char(w.starts_on, 'DD/MM'), to_char(w.ends_on, 'DD/MM')),
      '/programacion', 'info', jsonb_build_object('plan_id', w.id, 'version', v_version));
  end loop;
  -- El aviso «por aprobar» de los Residentes ya no tiene nada pendiente
  update public.notifications set resuelta_at = now()
   where type = 'programacion_por_aprobar' and data->>'clave' = 'sem-ok:' || w.id and resuelta_at is null;
  return json_build_object('version', v_version, 'filas', jsonb_array_length(v_filas));
end $$;

-- ── Enviar al Residente ─────────────────────────────────────────────────────
create or replace function public.semana_enviar(p_plan uuid, p_motivo text default null)
returns json language plpgsql security definer set search_path = public as $$
declare w public.weekly_plans; v_filas jsonb; r record; v_quien text;
begin
  perform public.exigir_accion((select service_id from public.weekly_plans where id = p_plan), 'programacion', 'crear');
  select * into w from public.weekly_plans where id = p_plan and deleted_at is null for update;
  if not found then raise exception 'SIGOV: la semana no existe'; end if;
  if not public.can_manage(w.service_id) then raise exception 'SIGOV: solo quien programa envía la semana' using errcode = '42501'; end if;
  if w.status = 'cerrado' then raise exception 'SIGOV: la semana está cerrada'; end if;
  if not public.contrato_tiene_residente(w.service_id) then
    raise exception 'SIGOV: el contrato no tiene Residente: publica la semana directamente';
  end if;
  v_filas := public.semana_filas(w.id);
  if jsonb_array_length(v_filas) = 0 then raise exception 'SIGOV: la semana no tiene actividades'; end if;
  if w.version_publicada > 0 and w.status = 'publicado' and not w.cambios_sin_publicar then
    raise exception 'SIGOV: la versión v% ya está publicada y no hay cambios', w.version_publicada;
  end if;
  if w.version_publicada > 0 and nullif(trim(p_motivo), '') is null then
    raise exception 'SIGOV: escribe el motivo de la nueva versión: queda en el historial';
  end if;
  update public.weekly_plans
     set aprobacion = 'enviada', enviada_at = now(), enviada_por = auth.uid(),
         envio_motivo = nullif(trim(p_motivo), ''), devolucion_nota = null, updated_at = now()
   where id = w.id;
  -- Queda una foto de lo enviado en el historial de la semana
  insert into public.weekly_plan_versiones (service_id, plan_id, version, tipo, filas, n_filas, motivo, quien)
  values (w.service_id, w.id, w.version_publicada, 'borrador', v_filas, jsonb_array_length(v_filas),
          'Enviada al Residente' || coalesce(' · ' || nullif(trim(p_motivo), ''), ''), auth.uid());
  select full_name into v_quien from public.profiles where id = auth.uid();
  for r in
    select m.profile_id from public.service_members m join public.profiles p on p.id = m.profile_id
     where m.service_id = w.service_id and m.role = 'residente' and p.is_active
  loop
    perform public.aviso_vivo(w.service_id, r.profile_id, 'programacion_por_aprobar', 'sem-ok:' || w.id,
      format('Programación semana %s por aprobar', coalesce(w.semana_contrato::text, w.week::text)),
      format('%s envió %s %s del %s al %s. Dale el visto bueno o devuélvela con un comentario.',
             coalesce(v_quien, 'El Supervisor'), jsonb_array_length(v_filas),
             case when jsonb_array_length(v_filas) = 1 then 'actividad' else 'actividades' end,
             to_char(w.starts_on, 'DD/MM'), to_char(w.ends_on, 'DD/MM')),
      '/programacion?fecha=' || w.starts_on, 'warning', jsonb_build_object('plan_id', w.id));
  end loop;
  return json_build_object('filas', jsonb_array_length(v_filas));
end $$;

-- ── Visto bueno del Residente: publica ──────────────────────────────────────
create or replace function public.semana_aprobar(p_plan uuid)
returns json language plpgsql security definer set search_path = public as $$
declare w public.weekly_plans; v_res json;
begin
  select * into w from public.weekly_plans where id = p_plan and deleted_at is null;
  if not found then raise exception 'SIGOV: la semana no existe'; end if;
  if coalesce(public.role_in(w.service_id)::text, '') not in ('residente', 'admin') then
    raise exception 'SIGOV: el visto bueno de la programación lo da el Residente' using errcode = '42501';
  end if;
  if w.aprobacion is distinct from 'enviada' then
    raise exception 'SIGOV: esta semana no está esperando tu visto bueno';
  end if;
  perform set_config('sigov.visto_bueno', 'si', true);
  v_res := public.semana_publicar(p_plan, w.envio_motivo);
  perform set_config('sigov.visto_bueno', '', true);
  if w.enviada_por is not null and w.enviada_por <> auth.uid() then
    perform public.aviso_vivo(w.service_id, w.enviada_por, 'programacion_aprobada', 'sem-ok:' || w.id,
      format('Programación semana %s aprobada', coalesce(w.semana_contrato::text, w.week::text)),
      'El Residente dio el visto bueno: ya está publicada para las cuadrillas.',
      '/programacion?fecha=' || w.starts_on, 'success', jsonb_build_object('plan_id', w.id));
  end if;
  return v_res;
end $$;

-- ── Devolver con comentario ─────────────────────────────────────────────────
create or replace function public.semana_devolver(p_plan uuid, p_comentario text)
returns json language plpgsql security definer set search_path = public as $$
declare w public.weekly_plans;
begin
  select * into w from public.weekly_plans where id = p_plan and deleted_at is null for update;
  if not found then raise exception 'SIGOV: la semana no existe'; end if;
  if coalesce(public.role_in(w.service_id)::text, '') not in ('residente', 'admin') then
    raise exception 'SIGOV: solo el Residente devuelve la programación' using errcode = '42501';
  end if;
  if w.aprobacion is distinct from 'enviada' then
    raise exception 'SIGOV: esta semana no está esperando tu visto bueno';
  end if;
  if nullif(trim(p_comentario), '') is null then
    raise exception 'SIGOV: escribe el comentario: el Supervisor necesita saber qué corregir';
  end if;
  update public.weekly_plans
     set aprobacion = 'devuelta', devolucion_nota = trim(p_comentario), devuelta_at = now(), devuelta_por = auth.uid(), updated_at = now()
   where id = w.id;
  update public.notifications set resuelta_at = now()
   where type = 'programacion_por_aprobar' and data->>'clave' = 'sem-ok:' || w.id and resuelta_at is null;
  if w.enviada_por is not null then
    perform public.aviso_vivo(w.service_id, w.enviada_por, 'programacion_devuelta', 'sem-ok:' || w.id,
      format('Programación semana %s devuelta', coalesce(w.semana_contrato::text, w.week::text)),
      format('El Residente pide corregir: «%s»', trim(p_comentario)),
      '/programacion?fecha=' || w.starts_on, 'warning', jsonb_build_object('plan_id', w.id));
  end if;
  return json_build_object('ok', true);
end $$;

revoke all on function public.semana_enviar(uuid, text) from public, anon;
revoke all on function public.semana_aprobar(uuid) from public, anon;
revoke all on function public.semana_devolver(uuid, text) from public, anon;
revoke all on function public.contrato_tiene_residente(uuid) from public, anon;
grant execute on function public.semana_enviar(uuid, text) to authenticated;
grant execute on function public.semana_aprobar(uuid) to authenticated;
grant execute on function public.semana_devolver(uuid, text) to authenticated;
grant execute on function public.contrato_tiene_residente(uuid) to authenticated;
