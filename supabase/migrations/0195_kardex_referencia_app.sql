-- Ronda 6 (KARDEX-02): cada movimiento de la cuadrilla anotado desde la app lleva
-- una referencia rastreable (APP- + 8 primeros caracteres de su client_id), la misma
-- que muestra el teléfono. Residente y Supervisor la ven en la columna Documento.
create or replace view public.v_kardex_cuadrilla with (security_invoker = true) as
WITH movs AS (
         SELECT m_1.service_id,
            m_1.crew_id,
            m_1.supply_id,
            m_1.occurred_on,
            (
                CASE
                    WHEN (m_1.kind = 'salida'::stock_movement_kind) THEN m_1.qty
                    ELSE (0)::numeric
                END)::numeric(14,3) AS entrada,
            (
                CASE
                    WHEN (m_1.kind = 'devolucion'::stock_movement_kind) THEN m_1.qty
                    ELSE (0)::numeric
                END)::numeric(14,3) AS salida,
                CASE
                    WHEN (m_1.kind = 'salida'::stock_movement_kind) THEN 'entrega_almacen'::text
                    ELSE 'devolucion'::text
                END AS tipo,
            COALESCE(r.code, m_1.document) AS documento,
            m_1.notes,
            m_1.created_at,
            m_1.id
           FROM (stock_movements m_1
             LEFT JOIN supply_requests r ON ((r.id = m_1.request_id)))
          WHERE ((m_1.deleted_at IS NULL) AND (m_1.crew_id IS NOT NULL) AND (m_1.kind = ANY (ARRAY['salida'::stock_movement_kind, 'devolucion'::stock_movement_kind])))
        UNION ALL
         SELECT v.service_id,
            v.crew_id,
            v.supply_id,
            v.occurred_on,
                CASE
                    WHEN ((v.tipo = 'saldo_inicial'::mov_cuadrilla_tipo) OR ((v.tipo = 'ajuste'::mov_cuadrilla_tipo) AND (v.qty > (0)::numeric))) THEN abs(v.qty)
                    ELSE (0)::numeric
                END AS "case",
                CASE
                    WHEN ((v.tipo = ANY (ARRAY['consumo'::mov_cuadrilla_tipo, 'traslado'::mov_cuadrilla_tipo, 'merma'::mov_cuadrilla_tipo])) OR ((v.tipo = 'ajuste'::mov_cuadrilla_tipo) AND (v.qty < (0)::numeric))) THEN abs(v.qty)
                    ELSE (0)::numeric
                END AS "case",
            (v.tipo)::text AS tipo,
            CASE WHEN v.client_id IS NOT NULL THEN 'APP-' || upper(left(v.client_id::text, 8)) END,
            v.notes,
            v.created_at,
            v.id
           FROM movimientos_cuadrilla v
          WHERE (v.deleted_at IS NULL)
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
            v.id
           FROM movimientos_cuadrilla v
          WHERE ((v.deleted_at IS NULL) AND (v.tipo = 'traslado'::mov_cuadrilla_tipo))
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
    m.id
   FROM (((movs m
     JOIN crews c ON ((c.id = m.crew_id)))
     JOIN supplies s ON ((s.id = m.supply_id)))
     LEFT JOIN units u ON ((u.id = s.unit_id)));
