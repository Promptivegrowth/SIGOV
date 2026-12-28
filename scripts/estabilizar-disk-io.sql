-- SIGOV · Estabilizar el consumo de Disk IO (26/12/2026)
--
-- Diagnóstico (consultas de solo lectura):
--   · La base mide 249 MB y se lee casi toda desde memoria (caché ~100 %).
--   · Pero desde agosto escribió 830 GB en ARCHIVOS TEMPORALES (242 071 archivos):
--     consultas que ordenan o agrupan más de lo que cabe en work_mem (2 MB en
--     este plan) y lo vuelcan al disco. Eso es lo que agota el Disk IO Budget.
--   · Las que más vuelcan (pg_stat_statements):
--       inventario_para_campo(uuid)  · app de campo, inventario   · ~2,2 s/llamada
--       assets_geojson(...)          · mapa del inventario        · ~2,2 s/llamada
--       vista v_road_assets          · lista del inventario vial  · ~0,75–1 s/llamada
--
-- Cambio: más memoria de trabajo SOLO para esas operaciones, para que ordenen en
-- memoria y no en disco. No toca datos, tablas, políticas ni lógica.
--
-- Aplicar:  node scripts/sql.mjs file scripts/estabilizar-disk-io.sql

alter function public.inventario_para_campo(uuid) set work_mem = '32MB';
alter function public.assets_geojson(uuid, text[], text[], text[], uuid) set work_mem = '32MB';
-- NO poner work_mem en el ROL (28/12/2026): PostgREST aplica los ajustes del
-- rol pasándolos a minúsculas («8mb»), Postgres lo rechaza (22023) y TODA
-- consulta con sesión fallaba: el sistema quedaba en un bucle de recarga.
-- Se revirtió con «alter role authenticated reset work_mem». En la función sí vale.
notify pgrst, 'reload config';

-- Revertir (si hiciera falta):
--   alter function public.inventario_para_campo(uuid) reset work_mem;
--   alter function public.assets_geojson(uuid, text[], text[], text[], uuid) reset work_mem;
--   alter role authenticated reset work_mem;
--   notify pgrst, 'reload config';
