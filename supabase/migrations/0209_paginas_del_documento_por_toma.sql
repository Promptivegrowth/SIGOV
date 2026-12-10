-- Ronda 7 (R7-SSO-03 / SSOMA-01 C02): cada página de un documento de la jornada dice
-- a qué toma pertenece (original, corrección 1, 2…), cuándo se tomó y cuándo se recibió,
-- y si quedó observada (con su motivo), pendiente de revisión, vigente o reemplazada.
-- La historia de revisiones sale del audit_log (solo lectura; el audit_log no se toca).
create or replace function public.documento_paginas_tomas(p_documento_id uuid)
returns table(
  id uuid, storage_path text, taken_at timestamptz, recibida_at timestamptz,
  toma int, etiqueta text, estado_toma text, motivo text, revisada_at timestamptz
)
language sql stable security definer set search_path to 'public'
as $$
  with doc as (
    select d.* from public.documentos_del_dia d
     where d.id = p_documento_id and d.deleted_at is null and public.ve_lo_interno(d.service_id)
  ),
  rev as (
    select a.created_at as at, a.after_data->>'estado' as estado, a.after_data->>'observacion' as obs
      from public.audit_log a join doc on true
     where a.table_name = 'documentos_del_dia' and a.record_id = p_documento_id
       and a.action = 'UPDATE'
       and a.after_data->>'estado' in ('observado', 'conforme')
       and a.after_data->>'estado' is distinct from a.before_data->>'estado'
  ),
  pags as (
    -- toma = cuántas observaciones había antes de recibir la página
    select p.id, p.storage_path, p.taken_at, p.created_at,
           (select count(*) from rev r where r.estado = 'observado' and r.at < p.created_at)::int as toma
      from public.documento_paginas p join doc on doc.id = p.documento_id
     where p.deleted_at is null
  ),
  ult as (select coalesce(max(toma), 0) as t from pags)
  select g.id, g.storage_path, g.taken_at, g.created_at, g.toma,
         case when g.toma = 0 then 'Original' else 'Corrección ' || g.toma end,
         case
           when r1.estado = 'observado' then 'observada'
           when g.toma < ult.t then 'reemplazada'
           when r1.estado = 'conforme' then 'vigente'
           else 'por_revisar'
         end,
         case when r1.estado = 'observado' then r1.obs end,
         r1.at
    from pags g cross join ult
    left join lateral (
      -- la primera revisión posterior a recibir la página decide su estado
      select r.estado, r.obs, r.at from rev r where r.at > g.created_at order by r.at limit 1
    ) r1 on true
   order by g.toma, g.taken_at nulls last, g.created_at;
$$;

revoke all on function public.documento_paginas_tomas(uuid) from public, anon;
grant execute on function public.documento_paginas_tomas(uuid) to authenticated;
