-- Ronda 6 (SUP-06): el aviso «Listo para validar» se resuelve cuando el parte deja
-- de estar enviado (validado, observado o devuelto). No se borra: queda en el
-- historial como «Atendida» con su motivo; Vigentes solo muestra lo accionable.
CREATE OR REPLACE FUNCTION public.enviar_parte(p_id uuid, p_crew_id uuid DEFAULT NULL::uuid, p_fecha date DEFAULT NULL::date)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.work_orders;
  v_sup uuid;
  v_cuadrilla text;
  v_faltan text[];
begin
  perform public.exigir_accion((public.parte_por(p_id, p_crew_id, p_fecha)).service_id, 'reporte_diario', 'crear');  -- Roles y permisos (0159)
  v := public.parte_por(p_id, p_crew_id, p_fecha);
  if v.id is null then raise exception 'SIGOV: ese parte todavía no llega a la nube'; end if;
  if not public.puede_llevar_parte(v) then
    raise exception 'SIGOV: ese parte es de otra cuadrilla' using errcode = '42501';
  end if;
  if v.status = 'enviado' then return json_build_object('estado', 'enviado'); end if;
  if v.status = 'validado' then raise exception 'SIGOV: el parte ya está validado'; end if;
  if not exists (select 1 from public.work_entries e where e.work_order_id = v.id and e.deleted_at is null) then
    raise exception 'SIGOV: registra al menos una actividad antes de enviar el reporte';
  end if;
  -- CASO 15: con fotos pero sin metrado, el reporte sigue incompleto
  v_faltan := public.parte_sin_metrado(v.id);
  if cardinality(v_faltan) > 0 then
    raise exception 'SIGOV: reporte incompleto: % sin metrado (%). Registra el metrado antes de enviarlo',
      case when cardinality(v_faltan) = 1 then '1 actividad' else cardinality(v_faltan) || ' actividades' end,
      array_to_string(v_faltan, ', ');
  end if;

  -- J04: un exceso de metrado se guarda (alerta, no bloqueo), pero el envío exige su motivo
  select array_agg(coalesce(a.name, 'actividad') order by a.name) into v_faltan
    from public.work_entries e left join public.activities_catalog a on a.id = e.activity_id
   where e.work_order_id = v.id and e.deleted_at is null and e.exceso is not null and nullif(trim(e.exceso_motivo), '') is null;
  if cardinality(v_faltan) > 0 then
    raise exception 'SIGOV: hay metrado por encima de lo solicitado sin motivo (%). Confirma el exceso con su motivo antes de enviar',
      array_to_string(v_faltan, ', ');
  end if;

  -- Jefe F4: cada formato requerido del día lleva al menos un adjunto
  v_faltan := public.parte_sin_adjuntos(v.id);
  if cardinality(v_faltan) > 0 then
    -- Ronda 6 (SSOMA-01): se nombra la jornada del parte (no la de hoy) y dónde se carga
    raise exception 'SIGOV: falta el adjunto de: % de la jornada del %. Cárgalo desde este reporte, en «Documentos de esta jornada» (queda con la fecha de esa jornada y la fecha real de carga), y vuelve a enviarlo',
      array_to_string(v_faltan, ', '), to_char(v.work_date, 'DD/MM/YYYY');
  end if;

  update public.work_orders set status = 'enviado', submitted_at = now(), updated_at = now() where id = v.id;

  -- El supervisor de la cuadrilla se entera; si no tiene, los supervisores del contrato
  select c.supervisor_id, c.name into v_sup, v_cuadrilla from public.crews c where c.id = v.crew_id;
  -- Ronda 6 (SUP-06): un aviso vivo por parte y destinatario (clave = id del parte).
  -- Reenviado tras una observación, el aviso se reemite accionable sin duplicar.
  perform public.aviso_vivo(v.service_id, x.p, 'parte_enviado', v.id::text,
         format('Reporte diario %s · %s', to_char(v.work_date, 'DD/MM/YYYY'), coalesce(v_cuadrilla, '')),
         case when coalesce(v.publicacion_version, 0) > 0 or exists (select 1 from public.audit_log l where l.table_name = 'work_orders' and l.record_id = v.id and l.after_data->>'status' = 'observado')
              then 'Reenviado tras la observación: listo para validar' else 'Listo para validar' end,
         '/campo/' || v.id, 'info', jsonb_build_object('work_order_id', v.id))
    from (select v_sup as p where v_sup is not null
          union
          select m.profile_id from public.service_members m
           where v_sup is null and m.service_id = v.service_id and m.role = 'supervisor') x;

  return json_build_object('estado', 'enviado');
end $function$;

create or replace function public.t_parte_resuelve_aviso()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if old.status = 'enviado' and new.status is distinct from 'enviado' then
    update public.notifications
       set resuelta_at = now(),
           data = coalesce(data, '{}'::jsonb) || jsonb_build_object('resuelta_motivo',
             case new.status when 'validado' then 'El reporte ya fue validado'
                             when 'observado' then 'El reporte fue observado: vuelve a avisar cuando la cuadrilla lo reenvíe'
                             else 'El reporte ya no está por validar (' || new.status || ')' end)
     where type = 'parte_enviado' and resuelta_at is null and data->>'work_order_id' = new.id::text;
  end if;
  return new;
end $$;

drop trigger if exists t_parte_resuelve_aviso on public.work_orders;
create trigger t_parte_resuelve_aviso after update of status on public.work_orders
  for each row execute function public.t_parte_resuelve_aviso();

-- Los avisos que ya quedaron colgados: se marcan atendidos (no se borran)
update public.notifications n
   set resuelta_at = coalesce(w.reviewed_at, w.updated_at, now()),
       data = coalesce(n.data, '{}'::jsonb) || jsonb_build_object('resuelta_motivo',
         case w.status when 'validado' then 'El reporte ya fue validado'
                       when 'observado' then 'El reporte fue observado: vuelve a avisar cuando la cuadrilla lo reenvíe'
                       else 'El reporte ya no está por validar (' || w.status || ')' end)
  from public.work_orders w
 where n.type = 'parte_enviado' and n.resuelta_at is null
   and w.id::text = n.data->>'work_order_id' and w.status <> 'enviado';
