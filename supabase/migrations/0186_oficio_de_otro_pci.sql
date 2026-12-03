-- Ronda 6 (Elvis, 02/12/2026) · PCI-01: el oficio de otro PCI no puede cambiar las
-- fechas del PCI abierto (también en el servidor), y cada versión de plazos guarda
-- de dónde salieron las fechas (oficio leído, texto pegado o ingreso manual).

alter table public.pci_plazos_versiones add column if not exists origen text;
comment on column public.pci_plazos_versiones.origen is 'De dónde salieron las fechas: «Oficio PCI N° 090 · archivo.pdf», «Texto pegado», «Ingreso manual (PDF sin texto)»…';

drop function if exists public.pci_configurar_plazos(uuid, text, jsonb, date, text, boolean);

CREATE OR REPLACE FUNCTION public.pci_configurar_plazos(p_pci uuid, p_modo text, p_fechas jsonb DEFAULT '{}'::jsonb, p_fecha_base date DEFAULT NULL::date, p_motivo text DEFAULT NULL::text, p_contrastado boolean DEFAULT false, p_origen text DEFAULT NULL::text, p_oficio_pci text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.pcis;
  v_plazos jsonb;
  v_usados int[];
  v_limpias jsonb := '{}'::jsonb;
  k text; v text; t int;
  v_n int;
  v_version int;
begin
  perform public.exigir_accion((select service_id from public.pcis where id = p_pci), 'pci', 'importar');  -- Roles y permisos (0159)
  select * into p from public.pcis where id = p_pci and deleted_at is null for update;
  if not found then raise exception 'SIGOV: el PCI no existe'; end if;
  if public.role_in(p.service_id) is null or public.role_in(p.service_id) not in ('admin', 'supervisor', 'residente') then
    raise exception 'SIGOV: solo Administrador, Supervisor o Residente configuran los plazos' using errcode = '42501';
  end if;
  if p_modo not in ('oficiales', 'calculo') then raise exception 'SIGOV: modo de plazos no válido'; end if;
  -- Ronda 6 (PCI-01): el oficio de otro PCI no cambia las fechas de este
  if nullif(trim(p_oficio_pci), '') is not null and substring(p.code from '(\d+)\s*$') is not null
     and ltrim(trim(p_oficio_pci), '0') is distinct from ltrim(substring(p.code from '(\d+)\s*$'), '0') then
    raise exception 'SIGOV: el oficio es del PCI N° %, no del % — las fechas vigentes no cambiaron', trim(p_oficio_pci), p.code
      using errcode = '22023';
  end if;
  -- La primera configuración (al importar un PCI nuevo) no pide motivo; un cambio, sí
  if p.plazos_version >= 1 and nullif(trim(p_motivo), '') is null then
    raise exception 'SIGOV: escribe el motivo del cambio de plazos: queda en el historial';
  end if;
  v_plazos := (public.ajustes_del_servicio(p.service_id)::jsonb)->'pci'->'plazos';
  select coalesce(array_agg(distinct term_days order by term_days), '{}') into v_usados
    from public.pci_items where pci_id = p.id and deleted_at is null and term_days is not null;

  if p_modo = 'oficiales' then
    if not coalesce(p_contrastado, false) then
      raise exception 'SIGOV: confirma que contrastaste las fechas con el oficio';
    end if;
    for k, v in select key, value from jsonb_each_text(coalesce(p_fechas, '{}'::jsonb)) loop
      if not (v_plazos @> to_jsonb(k::int)) then raise exception 'SIGOV: % días no es un plazo del contrato', k; end if;
      if nullif(trim(v), '') is null then continue; end if;
      v_limpias := v_limpias || jsonb_build_object(k, v::date);
    end loop;
    foreach t in array v_usados loop
      if not (v_limpias ? t::text) then
        raise exception 'SIGOV: falta la fecha oficial del plazo de % %', t, case when t = 1 then 'día' else 'días' end;
      end if;
    end loop;
    update public.pcis set modo_plazos = 'oficiales', vencimientos = v_limpias,
           oficio_contrastado_at = now(), oficio_contrastado_por = auth.uid(), updated_at = now()
     where id = p.id;
  else
    if p_fecha_base is null then raise exception 'SIGOV: indica la fecha base del cálculo'; end if;
    update public.pcis set modo_plazos = 'calculo', registered_on = p_fecha_base, vencimientos = '{}'::jsonb, updated_at = now()
     where id = p.id;
  end if;

  update public.pci_items i
     set due_date = public.vencimiento_pci(p.id, i.term_days), updated_at = now()
   where i.pci_id = p.id and i.deleted_at is null and i.term_days is not null
     and i.status in ('pendiente', 'en_atencion', 'observado')
     and i.due_date is distinct from public.vencimiento_pci(p.id, i.term_days);
  get diagnostics v_n = row_count;

  v_version := p.plazos_version + 1;
  update public.pcis set plazos_version = v_version where id = p.id;
  insert into public.pci_plazos_versiones (service_id, pci_id, version, modo, fecha_base, vencimientos, motivo, items_actualizados, quien, origen)
  values (p.service_id, p.id, v_version, p_modo, case when p_modo = 'calculo' then p_fecha_base end,
          public.pci_plazos_resueltos(p.id), nullif(trim(p_motivo), ''), v_n, auth.uid(), nullif(trim(left(p_origen, 200)), ''));
  return json_build_object('version', v_version, 'items', v_n, 'vencimientos', public.pci_plazos_resueltos(p.id));
end $function$;
grant execute on function public.pci_configurar_plazos(uuid, text, jsonb, date, text, boolean, text, text) to authenticated;

create or replace function public.pci_plazos_resumen(p_pci uuid)
returns json language sql stable security definer set search_path to 'public' as $$
  select json_build_object(
    'modo', p.modo_plazos, 'fecha_base', p.registered_on, 'version', p.plazos_version,
    'contrastado_at', p.oficio_contrastado_at, 'codigo', p.code,
    'plazos', (select coalesce(json_agg(json_build_object(
                         'plazo', t.term_days, 'items', t.n,
                         -- la fecha que llevan los ítems (la más frecuente) y cuántas distintas hay
                         'vencimiento', coalesce(t.guardado, public.vencimiento_pci(p.id, t.term_days)),
                         'fechas_distintas', t.distintas,
                         'regla', public.vencimiento_pci(p.id, t.term_days),
                         'difiere', t.guardado is not null and t.guardado is distinct from public.vencimiento_pci(p.id, t.term_days),
                         'vencidos', t.vencidos,
                         'oficial', p.vencimientos ? t.term_days::text)
                       order by t.term_days), '[]'::json)
                 from (select i.term_days, count(*) n,
                              mode() within group (order by i.due_date) guardado,
                              count(distinct i.due_date) distintas,
                              count(*) filter (where i.due_date < public.hoy_peru()
                                               and i.status in ('pendiente', 'en_atencion', 'observado')) vencidos
                         from public.pci_items i
                        where i.pci_id = p.id and i.deleted_at is null and i.term_days is not null group by i.term_days) t),
    'versiones', (select coalesce(json_agg(json_build_object('version', v.version, 'modo', v.modo, 'fecha_base', v.fecha_base,
                           'vencimientos', v.vencimientos, 'motivo', v.motivo, 'items', v.items_actualizados,
                           'quien', pr.full_name, 'cuando', v.cuando, 'origen', v.origen) order by v.version desc), '[]'::json)
                    from public.pci_plazos_versiones v left join public.profiles pr on pr.id = v.quien where v.pci_id = p.id))
    from public.pcis p
   where p.id = p_pci and p.deleted_at is null and public.is_member(p.service_id) and not public.es_visor(p.service_id)
$$;
grant execute on function public.pci_plazos_resumen(uuid) to authenticated;
