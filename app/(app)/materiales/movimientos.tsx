'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, History, Ban } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input, Textarea, Field } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/shared/misc'
import { fmtDate, fmtDateTime } from '@/lib/utils'

/** Ronda 7 (R7-MAT-01): sincronizado no es validado. El consumo de un parte cuenta en el saldo oficial al validarse. */
const estadoKardex = (m: any) => !m.work_order_id ? 'Confirmado'
  : m.confirmado ? 'Validado (cuenta en el saldo oficial)'
  : `Por validar · parte ${m.parte_estado === 'borrador' ? 'en borrador' : m.parte_estado ?? ''} (no descuenta)`
import { descargarExcel, type ReportMeta } from '@/lib/reports'
import { toast } from 'sonner'
import { MOVIMIENTO, type TipoMovimiento, cifra, paraBuscar, hoyLima, useCuadrillas, Selector } from './comun'
import { TablaKardex } from './almacen'
import { ETIQUETA_KARDEX, tres } from './cuadrillas'
import { mensajeAmigable } from '@/lib/errores'

const haceDias = (n: number) => {
  const d = new Date(hoyLima() + 'T12:00:00')
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}

/**
 * Ronda 6 (KARDEX-01): «Movimientos» muestra el almacén y, aparte, lo que
 * pasa dentro de cada cuadrilla (consumo en campo, traslados, mermas,
 * ajustes, saldo inicial). La entrega del almacén a una cuadrilla es un solo
 * hecho: figura una vez, como salida del almacén (en la cuadrilla es su
 * entrada, que se ve al elegir «Solo cuadrillas» o en la pestaña Cuadrillas).
 *
 * Todos los movimientos del almacén: el kárdex del contrato.
 *
 * Responde lo que se pregunta cuando falta material o cuando audita el
 * cliente: qué entró, de qué proveedor y con qué guía; qué salió, a qué
 * cuadrilla, por qué pedido y para qué partida; quién lo registró. Se
 * exporta a Excel tal como se ve filtrado.
 */
export function MovimientosTab({ service, profileName, can }: {
  service: any
  profileName: string
  can: { manage: boolean; admin: boolean }
}) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const cuadrillas = useCuadrillas(service.id)
  const [desde, setDesde] = React.useState(haceDias(30))
  const [hasta, setHasta] = React.useState(hoyLima())
  const [tipo, setTipo] = React.useState('')
  const [crewId, setCrewId] = React.useState('')
  const [q, setQ] = React.useState('')
  const [anulando, setAnulando] = React.useState<any>(null)
  const [ambito, setAmbito] = React.useState<'todo' | 'almacen' | 'cuadrilla'>('todo')

  const deCuadrillas = useQuery({
    queryKey: ['kardex-cuadrilla', service.id, 'rango', desde, hasta],
    enabled: ambito !== 'almacen',
    queryFn: async () => {
      const { data, error } = await sb.from('v_kardex_cuadrilla' as any).select('*')
        .eq('service_id', service.id).gte('occurred_on', desde).lte('occurred_on', hasta)
        .order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(2000)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const filasCuadrilla = React.useMemo(() => {
    const t = paraBuscar(q)
    return (deCuadrillas.data ?? [])
      // con «Almacén y cuadrillas», la entrega/devolución ya figura como movimiento del almacén
      .filter((m: any) => ambito === 'cuadrilla' || !['entrega_almacen', 'devolucion'].includes(m.tipo))
      .filter((m: any) => !crewId || m.crew_id === crewId)
      // El tipo del almacén equivalente en la cuadrilla: «Salida» abarca consumo, traslado y merma
      .filter((m: any) => !tipo || ({ salida: ['consumo', 'traslado', 'merma'], merma: ['merma'], ajuste: ['ajuste'], ingreso: ['saldo_inicial', 'traslado_recibido', 'entrega_almacen'], devolucion: ['devolucion'] } as Record<string, string[]>)[tipo]?.includes(m.tipo))
      .filter((m: any) => !t || [m.supply_name, m.supply_code, m.crew_name, m.documento, m.notes, ETIQUETA_KARDEX[m.tipo]].some((x) => paraBuscar(x).includes(t)))
  }, [deCuadrillas.data, ambito, crewId, tipo, q])
  const filasAlmacen = ambito === 'cuadrilla' ? [] : null

  const movimientos = useQuery({
    queryKey: ['kardex', service.id, 'todo', desde, hasta],
    queryFn: async () => {
      const { data, error } = await sb.from('v_kardex').select('*')
        .eq('service_id', service.id)
        .gte('occurred_on', desde)
        .lte('occurred_on', hasta)
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(2000)
      if (error) throw error
      return data ?? []
    },
  })

  const filas = React.useMemo(() => {
    const t = paraBuscar(q)
    return (movimientos.data ?? [])
      .filter((m: any) => !tipo || m.kind === tipo)
      .filter((m: any) => !crewId || m.crew_id === crewId)
      .filter((m: any) => !t || [m.supply_name, m.supply_code, m.request_code, m.supplier, m.document, m.notes, m.created_by_name]
        .some((x) => paraBuscar(x).includes(t)))
  }, [movimientos.data, tipo, crewId, q])

  const exportar = async () => {
    const meta: ReportMeta = {
      titulo: 'Kárdex de almacén',
      subtitulo: [tipo && MOVIMIENTO[tipo as TipoMovimiento].label, crewId && cuadrillas.data?.find((c: any) => c.id === crewId)?.name]
        .filter(Boolean).join(' · ') || 'Todos los movimientos',
      servicio: service.name,
      cliente: service.client_name,
      contrato: service.contract_code,
      periodo: `Del ${fmtDate(desde)} al ${fmtDate(hasta)}`,
      generadoPor: profileName,
    }
    const hojaCuadrillas = ambito === 'almacen' ? [] : [{
      name: 'Cuadrillas (campo)',
      columns: [
        { header: 'Fecha', key: 'fecha', width: 12 }, { header: 'Cuadrilla', key: 'cuadrilla', width: 28 },
        { header: 'Movimiento', key: 'tipo', width: 22 }, { header: 'Código', key: 'codigo', width: 10 },
        { header: 'Insumo', key: 'insumo', width: 40 }, { header: 'Entrada', key: 'entrada', width: 10 },
        { header: 'Salida', key: 'salida', width: 10 }, { header: 'Unidad', key: 'unidad', width: 8 },
        { header: 'Documento', key: 'documento', width: 16 }, { header: 'Nota', key: 'nota', width: 40 },
        // Ronda 7 (R7-MAT-01): estado del movimiento, quién validó y cuándo
        { header: 'Estado', key: 'estado', width: 30 }, { header: 'Validó', key: 'valido', width: 26 },
        { header: 'Validado el', key: 'validado_el', width: 18 },
      ],
      rows: filasCuadrilla.map((m: any) => ({
        estado: estadoKardex(m), valido: m.validado_por ?? '', validado_el: m.validado_at ? fmtDateTime(m.validado_at) : '',
        fecha: m.occurred_on, cuadrilla: m.crew_name ?? '', tipo: ETIQUETA_KARDEX[m.tipo] ?? m.tipo, codigo: m.supply_code ?? '',
        insumo: m.supply_name, entrada: Number(m.entrada) || '', salida: Number(m.salida) || '', unidad: m.unit_symbol ?? '',
        documento: m.documento ?? '', nota: m.notes ?? '',
      })),
    }]
    await descargarExcel(`SIGOV_kardex_${desde}_${hasta}`, meta, [...(ambito === 'cuadrilla' ? [] : [{
      name: 'Kárdex',
      columns: [
        { header: 'Fecha', key: 'fecha', width: 12 },
        { header: 'Movimiento', key: 'tipo', width: 12 },
        { header: 'Código', key: 'codigo', width: 10 },
        { header: 'Insumo', key: 'insumo', width: 40 },
        { header: 'Cantidad', key: 'cantidad', width: 11 },
        { header: 'Unidad', key: 'unidad', width: 8 },
        { header: 'Saldo', key: 'saldo', width: 11 },
        { header: 'Cuadrilla', key: 'cuadrilla', width: 28 },
        { header: 'Pedido', key: 'pedido', width: 15 },
        { header: 'Partida', key: 'partida', width: 30 },
        { header: 'Tramo', key: 'tramo', width: 30 },
        { header: 'Proveedor', key: 'proveedor', width: 22 },
        { header: 'Documento', key: 'documento', width: 16 },
        { header: 'Costo unit.', key: 'costo', width: 11 },
        { header: 'Nota', key: 'nota', width: 36 },
        { header: 'Registró', key: 'registro', width: 24 },
        { header: 'Registrado el', key: 'registrado', width: 18 },
      ],
      rows: filas.map((m: any) => ({
        fecha: m.occurred_on,
        tipo: MOVIMIENTO[m.kind as TipoMovimiento]?.label ?? m.kind,
        codigo: m.supply_code,
        insumo: m.supply_name,
        cantidad: Number(m.delta),
        unidad: m.unit_symbol ?? '',
        saldo: Number(m.saldo),
        cuadrilla: m.crew_name ?? '',
        pedido: m.request_code ?? '',
        partida: m.activity_name ?? '',
        tramo: m.section_name ?? '',
        proveedor: m.supplier ?? '',
        documento: m.document ?? '',
        costo: m.unit_cost != null ? Number(m.unit_cost) : '',
        nota: m.notes ?? '',
        registro: m.created_by_name ?? 'Carga inicial',
        registrado: new Date(m.created_at).toLocaleString('es-PE'),
      })),
    }]), ...hojaCuadrillas])
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Desde" className="w-36">
          <Input type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
        </Field>
        <Field label="Hasta" className="w-36">
          <Input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
        </Field>
        <Field label="Alcance" className="w-52">
          <Selector value={ambito} onChange={(v) => setAmbito(v as any)}>
            <option value="todo">Almacén y cuadrillas</option>
            <option value="almacen">Solo almacén</option>
            <option value="cuadrilla">Solo cuadrillas (campo)</option>
          </Selector>
        </Field>
        <Field label="Movimiento" className="w-40">
          <Selector value={tipo} onChange={setTipo}>
            <option value="">Todos</option>
            {Object.entries(MOVIMIENTO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Selector>
        </Field>
        <Field label="Cuadrilla" className="w-56">
          <Selector value={crewId} onChange={setCrewId}>
            <option value="">Todas</option>
            {cuadrillas.data?.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Selector>
        </Field>
        <Field label="Buscar" className="min-w-48 flex-1">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Insumo, pedido, guía, persona…" />
        </Field>
        <Button variant="outline" onClick={exportar} disabled={!(ambito === 'cuadrilla' ? 0 : filas.length) && !(ambito === 'almacen' ? 0 : filasCuadrilla.length)}>
          <FileSpreadsheet /> Excel
        </Button>
      </div>

      <p className="bg-info-bg text-info-ink rounded-md px-3 py-2 text-[12px] border-l-[3px] border-l-primary">
        {ambito === 'todo' ? 'Almacén y cuadrillas: el almacén (ingresos, entregas a cuadrilla, devoluciones, ajustes) y lo que ocurre dentro de cada cuadrilla (consumo en campo, traslados, mermas, saldo inicial). Cada entrega del almacén figura una sola vez.'
          : ambito === 'almacen' ? 'Solo almacén: no incluye el consumo en campo de las cuadrillas (míralo en «Solo cuadrillas» o en la pestaña Cuadrillas, que concilia con el Formato 8).'
          : 'Solo cuadrillas: entradas desde el almacén, consumo en campo, traslados, mermas y ajustes de cada cuadrilla; es lo que recoge el Formato 8.'}
      </p>

      {filasAlmacen == null && (
        <section className="space-y-1.5" data-ambito="almacen">
          <h3 className="text-[13px] font-semibold">Almacén {!movimientos.isLoading && <span className="text-muted-foreground font-normal">· {filas.length} movimiento{filas.length === 1 ? '' : 's'}{filas.length >= 2000 && ' · se muestran los 2,000 más recientes: acorta el periodo'}</span>}</h3>
          {movimientos.isLoading && <SkeletonList rows={4} />}
          {!movimientos.isLoading && filas.length === 0 && (
            <EmptyState icon={History} title="Sin movimientos de almacén en este periodo" description="Amplía las fechas o quita filtros. Los ingresos, entregas y ajustes del almacén aparecen aquí." />
          )}
          {!!filas.length && <TablaKardex filas={filas} conInsumo onAnular={can.admin ? setAnulando : undefined} />}
        </section>
      )}

      {ambito !== 'almacen' && (
        <section className="space-y-1.5" data-ambito="cuadrilla">
          <h3 className="text-[13px] font-semibold">Cuadrillas · campo {!deCuadrillas.isLoading && <span className="text-muted-foreground font-normal">· {filasCuadrilla.length} movimiento{filasCuadrilla.length === 1 ? '' : 's'}</span>}</h3>
          {deCuadrillas.isLoading && <SkeletonList rows={3} />}
          {!deCuadrillas.isLoading && filasCuadrilla.length === 0 && (
            <EmptyState icon={History} title="Sin movimientos de cuadrilla en este periodo" description="El consumo en campo, los traslados y las mermas aparecen aquí." />
          )}
          {!!filasCuadrilla.length && (
            <div className="w-0 min-w-full overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-[13px]">
                <thead className="bg-surface-subtle text-text-secondary text-xs text-left"><tr>
                  <th className="h-10 px-3 font-semibold">Fecha</th><th className="h-10 px-2 font-semibold">Cuadrilla</th><th className="h-10 px-2 font-semibold">Movimiento</th><th className="h-10 px-2 font-semibold">Insumo</th>
                  <th className="h-10 px-2 text-right font-semibold">Entrada</th><th className="h-10 px-3 text-right font-semibold">Salida</th>
                </tr></thead>
                <tbody>
                  {filasCuadrilla.map((k: any, i: number) => (
                    <tr key={k.id + i} className="border-t border-border">
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(k.occurred_on)}</td>
                      <td className="px-2 py-2">{k.crew_code ?? k.crew_name}</td>
                      <td className="px-2 py-2">{ETIQUETA_KARDEX[k.tipo] ?? k.tipo}{k.documento && <span className="text-muted-foreground"> · {k.documento}</span>}
                        {k.notes && <span className="text-muted-foreground block text-[12px]">{k.notes}</span>}
                        {k.work_order_id && <span className={`block text-[12px] ${k.confirmado ? 'text-success-ink' : 'text-warning-ink'}`}>{estadoKardex(k)}{k.validado_por ? ` · ${k.validado_por}` : ''}{k.validado_at ? ` · ${fmtDateTime(k.validado_at)}` : ''}</span>}</td>
                      <td className="px-2 py-2">{k.supply_name} <span className="text-muted-foreground">{k.unit_symbol}</span></td>
                      <td className="text-success-ink px-2 py-2 text-right tabular-nums">{Number(k.entrada) ? tres(k.entrada) : ''}</td>
                      <td className="text-destructive px-3 py-2 text-right tabular-nums">{Number(k.salida) ? tres(k.salida) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {anulando && (
        <AnularMovimiento
          fila={anulando}
          onClose={() => setAnulando(null)}
          onHecho={() => {
            setAnulando(null)
            qc.invalidateQueries({ queryKey: ['kardex'] })
            qc.invalidateQueries({ queryKey: ['insumos'] })
          }}
        />
      )}
    </div>
  )
}

/**
 * Anular un movimiento registrado por error.
 *
 * No se borra: deja de contar para el stock y queda en la auditoría con
 * quién lo anuló y por qué. Las entregas de un pedido no se anulan aquí:
 * se corrigen con una devolución, para que el pedido no quede mintiendo.
 */
function AnularMovimiento({ fila, onClose, onHecho }: { fila: any; onClose: () => void; onHecho: () => void }) {
  const sb = React.useMemo(() => createClient(), [])
  const [motivo, setMotivo] = React.useState('')
  const [enviando, setEnviando] = React.useState(false)

  const anular = async () => {
    if (!motivo.trim()) { toast.error('Escribe por qué se anula'); return }
    setEnviando(true)
    const { error } = await sb.from('stock_movements')
      .update({
        deleted_at: new Date().toISOString(),
        notes: [fila.notes, `Anulado: ${motivo.trim()}`].filter(Boolean).join(' · '),
      })
      .eq('id', fila.id)
    setEnviando(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success('Movimiento anulado')
    onHecho()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Anular movimiento</DialogTitle>
          <DialogDescription>
            {MOVIMIENTO[fila.kind as TipoMovimiento]?.label} de {cifra(Math.abs(Number(fila.delta)))} {fila.unit_symbol ?? ''} de {fila.supply_name}, del {fmtDate(fila.occurred_on)}.
            Deja de contar para el stock; queda en la auditoría.
          </DialogDescription>
        </DialogHeader>
        <Field label="Motivo">
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} autoFocus />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={enviando}>Cancelar</Button>
          <Button variant="destructive" loading={enviando} onClick={anular}><Ban /> Anular</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
