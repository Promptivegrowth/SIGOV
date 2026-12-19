'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { TriangleAlert, ClipboardList, CheckCircle2, CalendarX, Search, Filter, Download, Eye, MessageSquare, Paperclip, History, ClipboardCheck } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate, fmtDateTime, toISODate, addDays } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { descargarExcel } from '@/lib/reports'
import { ChipSsoma, NotaSsoma, abrirArchivoSsoma, usePagina, Paginador, KpiSsoma, PanelFiltros } from './comun-ssoma'
import { LoadError, EmptyState } from '@/components/shared/misc'
import { ChevronRight } from 'lucide-react'
import { Elegir } from './control-ssoma'

/**
 * «Seguimiento de hallazgos» (SSOMA_09/10). Flujo: Abierto → Subsanación
 * enviada → Por verificar → Cerrado. «Vencido» es la condición de la fecha
 * límite pasada, no un estado aparte. SSOMA verifica antes de cerrar; no
 * cambia avance PCI ni genera cierre automático.
 */
export const PASOS_HALLAZGO = [['abierto', 'Abierto'], ['subsanacion_enviada', 'Subsanación enviada'], ['por_verificar', 'Por verificar'], ['cerrado', 'Cerrado']] as const

export function FlujoHallazgo({ estado }: { estado: string }) {
  const orden = ['abierto', 'subsanacion_enviada', 'por_verificar', 'cerrado']
  const actual = estado === 'por_verificar' ? 2 : orden.indexOf(estado)
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
      {PASOS_HALLAZGO.map(([k, t], i) => (
        <React.Fragment key={k}>
          <span className={cn('rounded-md border px-2.5 py-1 font-semibold',
            i === actual ? 'border-warning bg-warning/15 text-warning' : i < actual ? 'border-success/40 bg-success/10 text-success' : 'border-border text-muted-foreground',
            i === actual && k === 'cerrado' && 'border-success bg-success/15 text-success', i === actual && k === 'abierto' && 'border-destructive bg-destructive/10 text-destructive')}>
            {i < actual ? '✓ ' : ''}{t}</span>
          {i < 3 && <span className="text-muted-foreground">›</span>}
        </React.Fragment>
      ))}
    </div>
  )
}

export function HallazgosSsoma() {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [f, setF] = React.useState({ q: '', crew: '', responsable: '', estado: '', desde: toISODate(addDays(new Date(), -60)), hasta: toISODate(new Date()) })
  const [aplicado, setAplicado] = React.useState(f)
  const [sel, setSel] = React.useState('')
  const datos = useQuery({
    queryKey: ['ssoma-hallazgos', service.id, aplicado],
    queryFn: async () => {
      const { data, error } = await sb.rpc('ssoma_hallazgos_lista' as any, {
        p_service: service.id, p_crew: aplicado.crew || null, p_responsable: aplicado.responsable || null, p_estado: aplicado.estado || null,
        p_desde: aplicado.desde || null, p_hasta: aplicado.hasta || null, p_q: aplicado.q || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  // Selector de cuadrillas con el alcance del rol (el Jefe, solo la suya)
  const cuadrillas = useCuadrillasDelAlcance('id, code, name')
  // Ronda 7 (R7-SSO-02): orden elegido y recordado; por defecto vence primero, desempate por código
  const [ordenLista, setOrdenLista] = React.useState<'vence' | 'reciente' | 'codigo'>('vence')
  React.useEffect(() => {
    const g = localStorage.getItem('sigov.hallazgos.orden')
    if (g === 'vence' || g === 'reciente' || g === 'codigo') setOrdenLista(g)
  }, [])
  const ordenar = (o: 'vence' | 'reciente' | 'codigo') => { setOrdenLista(o); localStorage.setItem('sigov.hallazgos.orden', o) }
  const filas = React.useMemo(() => {
    const porCodigo = (a: any, b: any) => String(a.codigo ?? '').localeCompare(String(b.codigo ?? ''), 'es', { numeric: true })
    const cerrado = (x: any) => (x.estado === 'cerrado' ? 1 : 0)
    return [...((datos.data?.filas ?? []) as any[])].sort((a, b) =>
      ordenLista === 'codigo' ? porCodigo(a, b)
        : ordenLista === 'reciente' ? String(b.creado_at ?? '').localeCompare(String(a.creado_at ?? '')) || porCodigo(a, b)
        : cerrado(a) - cerrado(b) || String(a.fecha_limite ?? '9999').localeCompare(String(b.fecha_limite ?? '9999')) || porCodigo(a, b))
  }, [datos.data, ordenLista])
  const pag = usePagina(filas)
  const k = datos.data?.kpis ?? {}
  const h = filas.find((x) => x.id === sel) ?? filas[0]
  const exportar = () => descargarExcel('Hallazgos_SSOMA', { titulo: 'Seguimiento de hallazgos', servicio: service.name, periodo: `${fmtDate(aplicado.desde)} – ${fmtDate(aplicado.hasta)}`, generadoPor: profile.full_name },
    [{ name: 'Hallazgos', columns: [
      { header: 'Hallazgo', key: 'codigo', width: 10 }, { header: 'Descripción', key: 'descripcion', width: 40 }, { header: 'Inspección origen', key: 'inspeccion_codigo', width: 14 },
      { header: 'Cuadrilla', key: 'crew_name', width: 22 }, { header: 'Responsable', key: 'responsable', width: 22 }, { header: 'Fecha límite', key: 'limite', width: 12 },
      { header: 'Estado', key: 'estado_txt', width: 16 }, { header: 'Respuesta más reciente', key: 'resp', width: 40 },
    ], rows: filas.map((x) => ({ ...x, limite: fmtDate(x.fecha_limite), estado_txt: x.vencido ? `${x.estado} (vencido)` : x.estado, resp: x.respuesta?.detalle ?? '' })) }])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiSsoma icono={TriangleAlert} valor={k.abiertos} texto="Abiertos" tono="rojo" cargando={datos.isLoading} />
        <KpiSsoma icono={ClipboardList} valor={k.por_verificar} texto="Por verificar" tono="ambar" cargando={datos.isLoading} />
        <KpiSsoma icono={CheckCircle2} valor={k.cerrados} texto="Cerrados" tono="verde" cargando={datos.isLoading} />
        <KpiSsoma icono={CalendarX} valor={k.vencidos} texto="Vencidos" tono="rojo" cargando={datos.isLoading} />
      </div>
      <PanelFiltros activos={[aplicado.q, aplicado.crew, aplicado.responsable, aplicado.estado].filter(Boolean).length}>
      <Card>
        <CardContent className="grid grid-cols-2 items-end gap-3 p-4 lg:flex lg:flex-wrap">
          <div className="relative col-span-2 min-w-0 flex-1 lg:min-w-64"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && setAplicado(f)} placeholder="Buscar código o descripción del hallazgo..." className="pl-8" /></div>
          <Elegir etiqueta="Cuadrilla:" valor={f.crew} cambiar={(v) => setF({ ...f, crew: v })} todos="Todas" opciones={(cuadrillas.data ?? []).map((c) => [c.id, c.name])} />
          <Elegir etiqueta="Responsable:" valor={f.responsable} cambiar={(v) => setF({ ...f, responsable: v })} todos="Todos" opciones={((datos.data?.responsables ?? []) as any[]).map((r) => [r.id, r.nombre])} />
          <Elegir etiqueta="Estado:" valor={f.estado} cambiar={(v) => setF({ ...f, estado: v })} todos="Todos" opciones={[['abierto', 'Abierto'], ['por_verificar', 'Por verificar'], ['cerrado', 'Cerrado'], ['vencido', 'Vencido (fecha límite pasada)']]} />
          <label className="min-w-0 text-[12px]"><span className="text-muted-foreground block">Desde:</span><Input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} className="h-9" /></label>
          <label className="min-w-0 text-[12px]"><span className="text-muted-foreground block">Hasta:</span><Input type="date" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} className="h-9" /></label>
          <Elegir etiqueta="Ordenar:" valor={ordenLista === 'vence' ? '' : ordenLista} cambiar={(v) => ordenar((v || 'vence') as any)} todos="Vence primero" opciones={[['reciente', 'Más recientes'], ['codigo', 'Código']]} />
          <Button onClick={() => setAplicado(f)}><Filter className="size-4" />Aplicar</Button>
          <SiPuede modulo="ssoma" accion="exportar"><Button variant="outline" onClick={exportar} disabled={!filas.length}><Download className="size-4" />Exportar</Button></SiPuede>
        </CardContent>
      </Card>
      </PanelFiltros>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          {/* Rediseño UX (22/12): carga, error y vacío se distinguen. Antes un error
              del servidor se pintaba igual que «Sin hallazgos en el filtro». */}
          {datos.isLoading ? <div className="p-4"><SkeletonList rows={4} /></div> : datos.isError ? (
            <LoadError message={mensajeAmigable(datos.error)} onRetry={() => datos.refetch()} />
          ) : !filas.length ? (
            <EmptyState icon={TriangleAlert} title="Sin hallazgos en el filtro"
              description={`No hay hallazgos registrados entre el ${fmtDate(aplicado.desde)} y el ${fmtDate(aplicado.hasta)} con estos filtros. Amplía las fechas o quita filtros.`} className="py-10" />
          ) : (
            <>
            {/* Celular y tableta: una tarjeta por hallazgo, que abre su detalle */}
            <ul className="divide-y divide-border lg:hidden">
              {pag.visibles.map((x) => (
                <li key={x.id}>
                  <Link href={`/ssoma/hallazgos/${x.id}`} className={cn('hover:bg-secondary/40 flex items-start gap-3 border-l-4 px-4 py-3.5',
                    x.estado === 'cerrado' ? 'border-l-success' : x.vencido || x.estado === 'abierto' ? 'border-l-destructive' : 'border-l-warning')}>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-[14px] leading-snug"><strong>{x.codigo}</strong> <span className="text-muted-foreground">{x.descripcion}</span></p>
                      <p className="text-muted-foreground text-[12.5px]">{x.crew_name ?? 'Sin cuadrilla'} · {x.responsable ?? 'Sin responsable'}</p>
                      <p className="flex flex-wrap items-center gap-1.5">
                        <ChipSsoma estado={x.estado} />{x.vencido && <ChipSsoma estado="vencido" />}
                        <span className={cn('text-[12.5px]', x.vencido ? 'text-destructive font-semibold' : 'text-muted-foreground')}>Límite {fmtDate(x.fecha_limite)}</span>
                      </p>
                    </div>
                    <ChevronRight className="text-muted-foreground mt-1 size-5 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
            <table className="hidden w-full text-[13px] lg:table">
              <thead className="bg-secondary/60 text-muted-foreground text-[12px]"><tr>
                {['Hallazgo', 'Inspección origen', 'Cuadrilla', 'Responsable', 'Fecha límite', 'Estado', 'Acciones'].map((t) => (
                  <th key={t} className="px-3 py-2 text-left font-medium">
                    {t === 'Fecha límite'
                      ? <button className="underline-offset-2 hover:underline" onClick={() => ordenar(ordenLista === 'vence' ? 'codigo' : 'vence')} title="Ordenar por fecha límite">{t}{ordenLista === 'vence' ? ' ↑' : ''}</button>
                      : t}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {pag.visibles.map((x) => (
                  <tr key={x.id} onClick={() => setSel(x.id)} className={cn('cursor-pointer border-t border-border', h?.id === x.id && 'bg-info/[0.07]')}>
                    <td className="px-3 py-2"><strong>{x.codigo}</strong> <span className="text-muted-foreground">{x.descripcion}</span></td>
                    <td className="px-3">{x.inspeccion_id ? <Link href={`/ssoma/inspecciones/${x.inspeccion_id}`} className="text-primary underline" onClick={(e) => e.stopPropagation()}>{x.inspeccion_codigo}</Link> : '—'}</td>
                    <td className="px-3">{x.crew_name ?? '—'}</td>
                    <td className="px-3">{x.responsable ?? '—'}</td>
                    <td className={cn('px-3 whitespace-nowrap', x.vencido && 'text-destructive font-semibold')}>{fmtDate(x.fecha_limite)}</td>
                    <td className="px-3"><span className="flex flex-wrap gap-1"><ChipSsoma estado={x.estado} />{x.vencido && <ChipSsoma estado="vencido" />}</span></td>
                    <td className="px-3"><Link href={`/ssoma/hallazgos/${x.id}`} onClick={(e) => e.stopPropagation()}><Button size="sm" variant="outline"><Eye className="size-3.5" />Ver detalle</Button></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            </>
          )}
          <Paginador p={pag} />
        </CardContent>
      </Card>
      {h && !datos.isError && (
        <div className="hidden gap-4 lg:grid lg:grid-cols-2">
          <Card>
            <CardHeader className="bg-info/[0.07] pb-2"><CardTitle className="text-[14px]">Hallazgo seleccionado: {h.codigo} – {h.descripcion}</CardTitle></CardHeader>
            <CardContent className="space-y-2 pt-3 text-[12.5px]">
              {h.respuesta ? (
                <>
                  <p className="flex items-center gap-2"><MessageSquare className="size-4" /><strong>Respuesta del responsable</strong> · {fmtDateTime(h.respuesta.cuando)} · {h.respuesta.actor_nombre}</p>
                  <p className="bg-secondary rounded-md px-3 py-2 italic">“{h.respuesta.detalle}”</p>
                </>
              ) : <p className="text-muted-foreground">Aún sin respuesta del responsable.</p>}
              <div className="flex flex-wrap gap-2">
                <Link href={`/ssoma/hallazgos/${h.id}?tab=historial`}><Button size="sm" variant="outline"><MessageSquare className="size-3.5" />Ver respuesta</Button></Link>
                <Link href={`/ssoma/hallazgos/${h.id}?tab=evidencias`}><Button size="sm" variant="outline"><Paperclip className="size-3.5" />Ver archivo</Button></Link>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-[14px]">Flujo del hallazgo</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <FlujoHallazgo estado={h.estado} />
              <div className="flex flex-wrap gap-2">
                {h.inspeccion_id && <Link href={`/ssoma/inspecciones/${h.inspeccion_id}`}><Button size="sm"><ClipboardCheck className="size-3.5" />Ver inspección</Button></Link>}
                <Link href={`/ssoma/hallazgos/${h.id}?tab=historial`}><Button size="sm" variant="outline"><History className="size-3.5" />Ver historial</Button></Link>
                <Link href={`/ssoma/hallazgos/${h.id}`}><Button size="sm" className="bg-success hover:bg-success/90"><CheckCircle2 className="size-3.5" />Revisar respuesta</Button></Link>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
      <NotaSsoma><strong>SSOMA verifica antes de cerrar;</strong> no cambia avance PCI. No se genera nueva captura ni cierre automático.</NotaSsoma>
    </div>
  )
}

