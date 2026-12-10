-- Ronda 7 (R7-MAT-01): el saldo de cuadrilla descontaba el consumo de un parte en borrador,
-- mientras el parte decía «Por validar: entran al saldo cuando el Supervisor valide el parte».
-- Ahora el kárdex de cuadrilla marca cada línea como confirmada o por validar (misma regla que
-- Seguimiento de materiales: el consumo de un parte cuenta al validarse) y trae quién validó y
-- cuándo. El saldo (stock) es el oficial; lo pendiente va aparte en «por_validar» y el saldo
-- operativo (oficial − por validar) en «stock_operativo».
create or replace view public.v_kardex_cuadrilla with (security_invoker = true) as
 WITH movs AS (
         SELECT m_1.service_id,
            m_1.crew_id,
            m_1.supply_id,
            m_1.occurred_on,
            (CASE WHEN m_1.kind = 'salida'::stock_movement_kind THEN m_1.qty ELSE 0::numeric END)::numeric(14,3) AS entrada,
            (CASE WHEN m_1.kind = 'devolucion'::stock_movement_kind THEN m_1.qty ELSE 0::numeric END)::numeric(14,3) AS salida,
            CASE WHEN m_1.kind = 'salida'::stock_movement_kind THEN 'entrega_almacen'::text ELSE 'devolucion'::text END AS tipo,
            COALESCE(r.code, m_1.document) AS documento,
            m_1.notes,
            m_1.created_at,
            m_1.id,
            NULL::uuid AS work_order_id
           FROM stock_movements m_1
             LEFT JOIN supply_requests r ON r.id = m_1.request_id
          WHERE m_1.deleted_at IS NULL AND m_1.crew_id IS NOT NULL
            AND m_1.kind = ANY (ARRAY['salida'::stock_movement_kind, 'devolucion'::stock_movement_kind])
        UNION ALL
         SELECT v.service_id,
            v.crew_id,
            v.supply_id,
            v.occurred_on,
            CASE WHEN v.tipo = 'saldo_inicial'::mov_cuadrilla_tipo OR (v.tipo = 'ajuste'::mov_cuadrilla_tipo AND v.qty > 0::numeric) THEN abs(v.qty) ELSE 0::numeric END,
            CASE WHEN v.tipo = ANY (ARRAY['consumo'::mov_cuadrilla_tipo, 'traslado'::mov_cuadrilla_tipo, 'merma'::mov_cuadrilla_tipo]) OR (v.tipo = 'ajuste'::mov_cuadrilla_tipo AND v.qty < 0::numeric) THEN abs(v.qty) ELSE 0::numeric END,
            v.tipo::text,
            CASE WHEN v.client_id IS NOT NULL THEN 'APP-'::text || upper("left"(v.client_id::text, 8)) ELSE NULL::text END,
            v.notes,
            v.created_at,
            v.id,
            v.work_order_id
           FROM movimientos_cuadrilla v
          WHERE v.deleted_at IS NULL
        UNION ALL
         SELECT v.service_id,
            v.crew_destino_id,
            v.supply_id,
            v.occurred_on,
            v.qty,
            0,
            'traslado_recibido'::text,
            NULL::text,
            v.notes,
            v.created_at,
            v.id,
            NULL::uuid
           FROM movimientos_cuadrilla v
          WHERE v.deleted_at IS NULL AND v.tipo = 'traslado'::mov_cuadrilla_tipo
        )
 SELECT m.service_id,
    m.crew_id,
    c.code AS crew_code,
    c.name AS crew_name,
    c.numero AS crew_numero,
    c.sede AS crew_sede,
    m.supply_id,
    s.code AS supply_code,
    s.name AS supply_name,
    s.category AS supply_category,
    u.symbol AS unit_symbol,
    m.occurred_on,
    m.entrada,
    m.salida,
    m.tipo,
    m.documento,
    m.notes,
    m.created_at,
    m.id,
    m.work_order_id,
    -- Confirmado: todo lo que no viene de un parte, y lo del parte cuando el Supervisor lo validó
    (m.work_order_id IS NULL OR o.status = 'validado') AS confirmado,
    o.status::text AS parte_estado,
    o.work_date AS parte_fecha,
    CASE WHEN o.status = 'validado' THEN pv.full_name END AS validado_por,
    CASE WHEN o.status = 'validado' THEN o.reviewed_at END AS validado_at
   FROM movs m
     JOIN crews c ON c.id = m.crew_id
     JOIN supplies s ON s.id = m.supply_id
     LEFT JOIN units u ON u.id = s.unit_id
     LEFT JOIN work_orders o ON o.id = m.work_order_id
     LEFT JOIN profiles pv ON pv.id = o.reviewed_by;

create or replace view public.v_stock_cuadrilla with (security_invoker = true) as
 SELECT service_id,
    crew_id,
    crew_code,
    crew_name,
    supply_id,
    supply_code,
    supply_name,
    supply_category,
    unit_symbol,
    (coalesce(sum(entrada) FILTER (WHERE confirmado), 0))::numeric(14,3) AS entradas,
    (coalesce(sum(salida) FILTER (WHERE confirmado), 0))::numeric(14,3) AS salidas,
    (coalesce(sum(entrada - salida) FILTER (WHERE confirmado), 0))::numeric(14,3) AS stock,
    (coalesce(sum(salida - entrada) FILTER (WHERE NOT confirmado), 0))::numeric(14,3) AS por_validar,
    (sum(entrada) - sum(salida))::numeric(14,3) AS stock_operativo
   FROM v_kardex_cuadrilla
  GROUP BY service_id, crew_id, crew_code, crew_name, supply_id, supply_code, supply_name, supply_category, unit_symbol;
