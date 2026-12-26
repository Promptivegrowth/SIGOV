'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Users, ClipboardCheck, FileText, TriangleAlert, Filter, Search, Plus, Download, Eye, Bell, RefreshCw, ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { StatStrip } from '@/components/shared/stat-card'
import { cn, fmtDate, fmtDateTime, fmtNumber, toISODate, addDays } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { descargarExcel } from '@/lib/reports'
import { ChipSsoma, TipoInspeccion, TIPOS_INSPECCION, KpiSsoma, PanelFiltros } from './comun-ssoma'
import { LoadError, EmptyState } from '@/components/shared/misc'
import { DocumentosSsoma } from './documentos-ssoma'
import { HallazgosSsoma } from './hallazgos-ssoma'

/**
 * «Control SSOMA» (SSOMA_01/03): KPIs (cuadrillas, revisiones pendientes,
 * documentos vencidos, hallazgos abiertos), filtros, pestañas Inspecciones ·
 * Documentos · Hallazgos, bandeja de inspecciones con sus estados separados
 * y alertas prioritarias. La revisión SSOMA no valida ejecución PCI.
 */
type Pestana = 'inspecciones' | 'documentos' | 'hallazgos'
const RUTA: Record<Pestana, string> = { inspecciones: '/ssoma/inspecciones', documentos: '/ssoma/documentos', hallazgos: '/ssoma/hallazgos' }

export function ControlSsoma({ pestana, titulo, subtitulo, esInicio }: { pestana: Pestana; titulo: string; subtitulo: string; esInicio?: boolean }) {
  const { service, role, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const f = {
    desde: sp.get('desde') ?? toISODate(addDays(new Date(), -21)), hasta: sp.get('hasta') ?? toISODate(new Date()),
    crew: sp.get('crew') ?? '', tipo: sp.get('tipo') ?? '', estado: sp.get('estado') ?? '', q: sp.get('q') ?? '', p: Number(sp.get('p') ?? 0),
  }
  const [borrador, setBorrador] = React.useState(f)
  React.useEffect(() => { setBorrador(f) }, [sp.toString()]) // eslint-disable-line react-hooks/exhaustive-deps
  const aplicar = (c: Partial<typeof f>) => {
    const n = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...borrador, ...c, p: c.p ?? 0 })) if (v !== '' && v != null && !(k === 'p' && !v)) n.set(k, String(v))
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const POR = 10
  const panel = useQuery({
    queryKey: ['ssoma-panel', service.id, f],
    queryFn: async () => {
      const { data, error } = await sb.rpc('ssoma_panel' as any, {
        p_service: service.id, p_desde: f.desde, p_hasta: f.hasta, p_crew: f.crew || null, p_tipo: f.tipo || null,
        p_estado: f.estado || null, p_q: f.q || null, p_limite: POR, p_desde_fila: f.p * POR,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  // Selector de cuadrillas con el alcance del rol (el Jefe, solo la suya)
  const cuadrillas = useCuadrillasDelAlcance('id, code, name')
  const d = panel.data
  const k = d?.kpis ?? {}
  // Lista desplegable del buscador: inspecciones y objetos de la página cargada, y las cuadrillas del alcance
  const sugerencias = React.useMemo(() => {
    const fs: any[] = d?.filas ?? []
    const cs: any[] = (cuadrillas.data ?? []) as any[]
    return sugerir(fs.map((x) => x.codigo), fs.map((x) => x.objeto), cs.map((c) => c.name), cs.map((c) => c.code), fs.map((x) => x.crew_name))
  }, [d, cuadrillas.data])
  const puedeRevisar = ['ing_seguridad', 'admin'].includes(role)
  const [nueva, setNueva] = React.useState(false)
  // La hora se pinta en el navegador: renderizarla en el servidor no coincidiría al hidratar
  const [ahora, setAhora] = React.useState('')
  React.useEffect(() => { setAhora(fmtDateTime(new Date())) }, [panel.dataUpdatedAt])
  const total = Number(d?.total ?? 0)
  const exportar = async () => {
    const { data } = await sb.rpc('ssoma_panel' as any, { p_service: service.id, p_desde: f.desde, p_hasta: f.hasta, p_crew: f.crew || null, p_tipo: f.tipo || null,
      p_estado: f.estado || null, p_q: f.q || null, p_limite: 5000, p_desde_fila: 0 } as any)
    await descargarExcel('Inspecciones_SSOMA', { titulo: 'Inspecciones SSOMA', servicio: service.name, periodo: `${fmtDate(f.desde)} – ${fmtDate(f.hasta)}`, generadoPor: profile.full_name },
      [{ name: 'Inspecciones', columns: [
        { header: 'Inspección', key: 'codigo', width: 10 }, { header: 'Cuadrilla', key: 'crew_name', width: 22 }, { header: 'Tipo', key: 'tipo', width: 12 },
        { header: 'Objeto', key: 'objeto', width: 12 }, { header: 'Fecha', key: 'fecha_txt', width: 12 }, { header: 'Vigencia', key: 'vigencia', width: 12 },
        { header: 'Última revisión', key: 'ultima_revision', width: 14 }, { header: 'Aptitud', key: 'aptitud', width: 10 }, { header: 'Hallazgos', key: 'hallazgos', width: 10 },
      ], rows: ((data as any)?.filas ?? []).map((x: any) => ({ ...x, fecha_txt: fmtDate(x.fecha) })) }])
  }

  return (
    <>
      <PageHeader title={titulo} description={subtitulo}>
        {!esInicio && <Link href="/dashboard" className="text-primary -my-2 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium lg:min-h-0"><ArrowLeft className="size-4" />Control SSOMA</Link>}
      </PageHeader>
      <PageBody className="space-y-4">
        {pestana === 'inspecciones' && (
          <StatStrip movil={2}>
            <KpiSsoma icono={Users} valor={k.cuadrillas} texto="Cuadrillas" tono="info" cargando={panel.isLoading} />
            <KpiSsoma icono={ClipboardCheck} valor={k.revisiones_pendientes} texto="Revisiones pendientes" tono="ambar" cargando={panel.isLoading} />
            <KpiSsoma icono={FileText} valor={k.documentos_vencidos} texto="Documentos vencidos" tono="rojo" cargando={panel.isLoading} />
            <KpiSsoma icono={TriangleAlert} valor={k.hallazgos_abiertos} texto="Hallazgos abiertos" tono="rojo" cargando={panel.isLoading} />
          </StatStrip>
        )}

        {/* Selector de sección: grupo segmentado con borde (44 px en el celular) */}
        <nav aria-label="Secciones de SSOMA" className="bg-surface-subtle border-border grid grid-cols-3 gap-0.5 rounded-md border p-0.5 sm:inline-grid sm:w-auto">
          {([['inspecciones', 'Inspecciones', ClipboardCheck], ['documentos', 'Documentos', FileText], ['hallazgos', 'Hallazgos', TriangleAlert]] as const).map(([t, l, I]) => (
            <Link key={t} href={esInicio && t === 'inspecciones' ? '/dashboard' : RUTA[t]} aria-current={pestana === t ? 'page' : undefined}
              className={cn('flex min-h-11 items-center justify-center gap-1.5 rounded-sm border px-2 text-[13px] font-medium transition-colors sm:px-4 lg:min-h-8',
                pestana === t ? 'bg-card border-border text-foreground font-semibold' : 'text-text-secondary hover:text-foreground border-transparent')}><I className="text-muted-foreground size-4 shrink-0 max-sm:hidden" /><span className="truncate">{l}</span></Link>
          ))}
        </nav>

        {pestana === 'documentos' ? <DocumentosSsoma /> : pestana === 'hallazgos' ? <HallazgosSsoma /> : (
          <>
            <PanelFiltros activos={[f.crew, f.tipo, f.estado].filter(Boolean).length}>
            <Card>
              <CardContent className="grid grid-cols-2 items-end gap-3 p-4 text-[12px] lg:flex lg:flex-wrap">
                <label className="min-w-0"><span className="text-muted-foreground block">Fecha inicial:</span><Input type="date" value={borrador.desde} onChange={(e) => setBorrador({ ...borrador, desde: e.target.value })} className="h-9" /></label>
                <label className="min-w-0"><span className="text-muted-foreground block">Fecha final:</span><Input type="date" value={borrador.hasta} onChange={(e) => setBorrador({ ...borrador, hasta: e.target.value })} className="h-9" /></label>
                <Elegir etiqueta="Cuadrilla:" valor={borrador.crew} cambiar={(v) => setBorrador({ ...borrador, crew: v })} todos="Todas"
                  opciones={(cuadrillas.data ?? []).map((c) => [c.id, c.name])} />
                <Elegir etiqueta="Tipo:" valor={borrador.tipo} cambiar={(v) => setBorrador({ ...borrador, tipo: v })} todos="Todos"
                  opciones={Object.entries(TIPOS_INSPECCION).map(([k2, v]) => [k2, v.t])} />
                <Elegir etiqueta="Estado:" valor={borrador.estado} cambiar={(v) => setBorrador({ ...borrador, estado: v })} todos="Todos"
                  opciones={[['pendiente', 'Revisión pendiente'], ['observado', 'Observado'], ['conforme', 'Conforme'], ['vencido', 'Vencido'], ['no_apto', 'No apto']]} />
                <Button variant="outline" onClick={() => aplicar({})} className="col-span-2 lg:col-span-1"><Filter className="size-4" />Aplicar</Button>
              </CardContent>
            </Card>
            </PanelFiltros>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 basis-64 max-sm:basis-full"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                <Input value={borrador.q} onChange={(e) => setBorrador({ ...borrador, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && aplicar({})} sugerencias={sugerencias}
                  placeholder="Buscar inspección, cuadrilla o equipo..." className="pl-8" /></div>
              {puedeRevisar && <Button onClick={() => setNueva(true)} className="max-sm:flex-1"><Plus className="size-4" />Nueva inspección</Button>}
              <SiPuede modulo="ssoma" accion="exportar"><Button variant="outline" onClick={exportar}><Download className="size-4" />Exportar</Button></SiPuede>
            </div>
            {/* Antes, un error de carga se veía como «Sin inspecciones»: ahora se dice y se puede reintentar */}
            {panel.isError && <Card><LoadError message={mensajeAmigable(panel.error)} onRetry={() => panel.refetch()} /></Card>}
            <div className="grid gap-4 2xl:grid-cols-[1fr_300px]">
              <Card className={cn('min-w-0', panel.isError && 'hidden')}>
                <CardContent className="overflow-x-auto p-0">
                  {panel.isLoading ? <div className="p-4"><SkeletonList rows={6} /></div> : !(d?.filas ?? []).length ? (
                    <EmptyState icon={ClipboardCheck} title="Sin inspecciones en el filtro" description="Cambia las fechas, la cuadrilla o el estado para ver otras inspecciones." className="py-10" />
                  ) : (
                    <>
                    {/* Celular y tableta: una tarjeta por inspección */}
                    <ul className="divide-y divide-border lg:hidden">
                      {(d?.filas ?? []).map((x: any) => (
                        <li key={x.id}>
                          <Link href={`/ssoma/inspecciones/${x.id}`} className="hover:bg-surface-subtle flex items-start gap-3 px-4 py-3.5 transition-colors">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <p className="flex flex-wrap items-center gap-x-2 text-[14px]"><span className="font-mono text-[13px] font-medium">{x.codigo}</span><span className="text-muted-foreground text-[13px]"><TipoInspeccion tipo={x.tipo} />{x.objeto ? ` · ${x.objeto}` : ''}</span></p>
                              <p className="text-muted-foreground text-[13px]">{x.crew_name ?? 'Sin cuadrilla'} · {fmtDate(x.fecha)}{Number(x.hallazgos) > 0 ? ` · ${x.hallazgos} hallazgo${Number(x.hallazgos) === 1 ? '' : 's'}` : ''}</p>
                              <p className="flex flex-wrap gap-1.5"><ChipSsoma estado={x.ultima_revision} /><ChipSsoma estado={x.vigencia} /><ChipSsoma estado={x.aptitud} /></p>
                            </div>
                            <Eye className="text-muted-foreground mt-1 size-5 shrink-0" aria-label="Ver detalle" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Table className="hidden text-[13px] lg:table">
                      <TableHeader><TableRow className="hover:bg-transparent">
                        {['Inspección', 'Cuadrilla', 'Tipo', 'Fecha', 'Vigencia', 'Última revisión', 'Aptitud', 'Hallazgos', ''].map((t, i) => <TableHead key={t || i} className={cn(t === 'Hallazgos' && 'text-right')}>{t || <span className="sr-only">Acción</span>}</TableHead>)}
                      </TableRow></TableHeader>
                      <TableBody>
                        {(d?.filas ?? []).map((x: any) => (
                          <TableRow key={x.id}>
                            <TableCell className="font-mono font-medium">{x.codigo}</TableCell>
                            <TableCell>{x.crew_name ?? '—'}</TableCell>
                            <TableCell><TipoInspeccion tipo={x.tipo} />{x.objeto && <span className="text-muted-foreground"> · {x.objeto}</span>}</TableCell>
                            <TableCell className="whitespace-nowrap tabular-nums">{fmtDate(x.fecha)}</TableCell>
                            <TableCell><ChipSsoma estado={x.vigencia} /></TableCell>
                            <TableCell><ChipSsoma estado={x.ultima_revision} /></TableCell>
                            <TableCell><ChipSsoma estado={x.aptitud} /></TableCell>
                            <TableCell className="text-right tabular-nums">{x.hallazgos}</TableCell>
                            <TableCell className="text-right"><Link href={`/ssoma/inspecciones/${x.id}`}><Button size="sm" variant="outline"><Eye className="size-3.5" />Ver detalle</Button></Link></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-[13px]">
                    <span className="text-muted-foreground">{total ? `${f.p * POR + 1}–${Math.min((f.p + 1) * POR, total)} de ${fmtNumber(total)}` : '0 de 0'}</span>
                    <span className="flex gap-1">
                      <Button size="sm" variant="outline" disabled={f.p === 0} onClick={() => aplicar({ p: f.p - 1 })}>‹ Anterior</Button>
                      <Button size="sm" variant="outline" disabled={(f.p + 1) * POR >= total} onClick={() => aplicar({ p: f.p + 1 })}>Siguiente ›</Button>
                    </span>
                  </div>
                </CardContent>
              </Card>
              <Card className="h-fit">
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-[14px]"><Bell className="text-muted-foreground size-4" />Alertas prioritarias</CardTitle></CardHeader>
                <CardContent className="space-y-1">
                  {(d?.alertas ?? []).length === 0 && <p className="text-muted-foreground text-[13px]">{panel.isLoading ? 'Cargando…' : 'Sin alertas.'}</p>}
                  {(d?.alertas ?? []).map((a: any, i: number) => {
                    // Fila de lista: punto de estado + texto, sin recuadro de color
                    const cuerpo = <p className={cn('flex min-h-11 items-start gap-2.5 rounded-md px-2 py-2 text-[13px] transition-colors', a.id && 'hover:bg-surface-subtle')}>
                      <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', a.nivel === 'rojo' ? 'bg-sem-rojo' : 'bg-sem-ambar')} />
                      <span><span className="font-semibold">{a.texto}</span><span className="text-muted-foreground">{a.cuadrilla ? ` · ${a.cuadrilla}` : ''} · {a.estado}</span></span></p>
                    return a.id ? <Link key={i} href={`/ssoma/hallazgos/${a.id}`}>{cuerpo}</Link> : <div key={i}>{cuerpo}</div>
                  })}
                </CardContent>
              </Card>
            </div>
          </>
        )}
        <p className="text-muted-foreground flex items-center gap-2 text-[12px]"><RefreshCw className="size-3.5" />Última sincronización: {ahora || '—'} · La revisión SSOMA no valida ejecución PCI.</p>
      </PageBody>
      {nueva && <NuevaInspeccion cerrar={() => setNueva(false)} cuadrillas={cuadrillas.data ?? []} alCrear={(id) => { qc.invalidateQueries({ queryKey: ['ssoma-panel'] }); router.push(`/ssoma/inspecciones/${id}`) }} />}
    </>
  )
}

function NuevaInspeccion({ cerrar, cuadrillas, alCrear }: { cerrar: () => void; cuadrillas: any[]; alCrear: (id: string) => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [v, setV] = React.useState({ tipo: 'vehiculo', crew: '', objeto: '', notas: '' })
  const objetos = useQuery({
    queryKey: ['ssoma-objetos', service.id, v.tipo, v.crew],
    enabled: ['vehiculo', 'extintor', 'botiquin', 'equipo'].includes(v.tipo),
    queryFn: async () => v.tipo === 'vehiculo'
      ? ((await sb.from('vehicles').select('id, code, plate').eq('service_id', service.id).is('deleted_at', null).order('code')).data ?? []).map((x: any) => [x.id, x.code ?? x.plate])
      : ((await sb.from('safety_equipment').select('id, code, kind').eq('service_id', service.id).is('deleted_at', null).order('code')).data ?? [])
          .filter((x: any) => v.tipo === 'equipo' || x.kind === v.tipo).map((x: any) => [x.id, x.code ?? x.kind]),
  })
  const crear = async () => {
    const { data, error } = await sb.rpc('ssoma_inspeccion_crear' as any, {
      p_service: service.id, p_tipo: v.tipo, p_crew: v.crew || null, p_vehicle: v.tipo === 'vehiculo' ? v.objeto || null : null,
      p_equipment: ['extintor', 'botiquin', 'equipo'].includes(v.tipo) ? v.objeto || null : null, p_notas: v.notas || null,
    } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(`Inspección ${(data as any).codigo} registrada`)
    alCrear((data as any).id)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nueva inspección</DialogTitle>
          <DialogDescription>Una inspección propia de SSOMA. Lo que la cuadrilla registra en campo ya entra solo a la bandeja.</DialogDescription></DialogHeader>
        <div className="space-y-3 text-[13px]">
          <Elegir etiqueta="Tipo" valor={v.tipo} cambiar={(x) => setV({ ...v, tipo: x || 'otro', objeto: '' })} opciones={Object.entries(TIPOS_INSPECCION).map(([k, d]) => [k, d.t])} />
          <Elegir etiqueta="Cuadrilla" valor={v.crew} cambiar={(x) => setV({ ...v, crew: x })} todos="Sin cuadrilla" opciones={cuadrillas.map((c) => [c.id, c.name])} />
          {objetos.data && <Elegir etiqueta={v.tipo === 'vehiculo' ? 'Vehículo' : 'Equipo'} valor={v.objeto} cambiar={(x) => setV({ ...v, objeto: x })} todos="Elegir" opciones={objetos.data as any} />}
          <Textarea rows={2} value={v.notas} onChange={(e) => setV({ ...v, notas: e.target.value })} placeholder="Notas (opcional)" />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={cerrar}>Cancelar</Button><Button onClick={crear}><Plus className="size-4" />Registrar</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function Elegir({ etiqueta, valor, cambiar, opciones, todos }: { etiqueta: string; valor: string; cambiar: (v: string) => void; opciones: [string, string][]; todos?: string }) {
  return (
    <label className="block min-w-0 text-[12px]"><span className="text-muted-foreground block">{etiqueta}</span>
      <Select value={valor || '__'} onValueChange={(v) => cambiar(v === '__' ? '' : v)}>
        <SelectTrigger className="h-9 w-full min-w-32"><SelectValue /></SelectTrigger>
        <SelectContent>{todos && <SelectItem value="__">{todos}</SelectItem>}{opciones.map(([k, t]) => <SelectItem key={k} value={k}>{t}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  )
}
