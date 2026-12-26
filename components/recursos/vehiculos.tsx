'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import {
  Truck, CheckCircle2, XCircle, Wrench, Search, Plus, Eye, UserPlus, History, X, MapPin, Gauge, ShieldCheck, Info, AlertTriangle, Ban,
  ArrowLeftRight, CalendarDays, Users, Activity, FileText, Layers, Download, Clock, MoreVertical, Pencil, SlidersHorizontal, ChevronDown,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Kpi } from '@/components/gestion/gestion-nav'
import { StatStrip } from '@/components/shared/stat-card'
import { cn, fmtDate, fmtDateTime, fmtNumber, toISODate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { descargarExcel } from '@/lib/reports'

/** Dirección sobria (22/12): el tinte del estado → la variante del Badge */
const tonoBadge = (c?: string): 'default' | 'success' | 'warning' | 'danger' | 'info' | 'observado' =>
  !c ? 'default' : c.includes('success') ? 'success' : c.includes('warning') ? 'warning' : c.includes('danger') || c.includes('destructive') ? 'danger'
    : c.includes('observado') ? 'observado' : c.includes('info') || c.includes('primary') ? 'info' : 'default'

/**
 * Recursos operativos › Vehículos y Asignaciones (ADMIN_Recursos_Asignaciones
 * V2 y SUB_Asignaciones): el estado mecánico y el documental van por
 * separado —operativo mecánico no significa apto para circular—; con SOAT o
 * revisión técnica vencidos el vehículo es «No apto». Las asignaciones de
 * vehículos y equipos en una sola lista: Vigente, Programada, Finalizada.
 *
 * Rediseño UX (22/12), solo presentación: por debajo de lg las tablas son
 * tarjetas con sus acciones a la vista, los filtros se pliegan tras
 * «Filtros (n)» y la ficha o el detalle se traen a la vista al abrirlos.
 */
const hoy = () => toISODate(new Date())
export function aptitud(v: any) {
  const h = hoy()
  if (v.soat_expires_on && v.soat_expires_on < h) return { apto: false, motivo: 'SOAT vencido' }
  if (v.inspection_expires_on && v.inspection_expires_on < h) return { apto: false, motivo: 'Revisión técnica vencida' }
  if (['inoperativo', 'dado_de_baja'].includes(v.status)) return { apto: false, motivo: v.status === 'inoperativo' ? 'Inoperativo' : 'Dado de baja' }
  return { apto: true, motivo: null as string | null }
}
const mecanico = (v: any) => (v.status === 'taller' ? 'taller' : v.status === 'operativo' ? 'operativo' : 'inoperativo')
const estadoV = (v: any) => (v.status === 'taller' ? 'mantenimiento' : aptitud(v).apto ? 'apto' : 'no_apto')
const EST: Record<string, [string, string]> = { apto: ['Apto', 'bg-success-bg text-success-ink'], no_apto: ['No apto', 'bg-danger-bg text-danger-ink'], mantenimiento: ['Mantenimiento', 'bg-warning-bg text-warning-ink'] }
const MEC: Record<string, [string, string]> = { operativo: ['● Operativo', 'text-success-ink'], taller: ['🔧 Taller', 'text-info-ink'], inoperativo: ['● Inoperativo', 'text-destructive'] }

function Sel({ i: I, t, v, set, ops, todos = 'Todos' }: { i: any; t: string; v: string; set: (v: string) => void; ops: [string, string][]; todos?: string }) {
  return <label className="bg-card flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[13px] max-lg:min-h-11 max-lg:w-full"><I className="text-muted-foreground size-4 shrink-0" /><span className="font-semibold">{t}:</span>
    <select value={v} onChange={(e) => set(e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none lg:max-w-36 lg:flex-none"><option value="">{todos}</option>{ops.map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
}
/** «Filtros (n)»: en escritorio, rótulo; en el celular, botón que pliega o despliega los filtros */
function Filtros({ n, children }: { n: number; children: React.ReactNode }) {
  const [abierto, setAbierto] = React.useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}
        className="bg-card flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold max-lg:min-h-11 lg:pointer-events-none">
        <SlidersHorizontal className="size-4 lg:hidden" />Filtros ({n})<ChevronDown className={cn('size-4 transition-transform lg:hidden', abierto && 'rotate-180')} />
      </button>
      <div className={cn('contents', !abierto && 'max-lg:hidden')}>{children}</div>
    </div>
  )
}
/** En el celular la ficha queda debajo de la lista: al abrirla se trae a la vista */
function useTraerAVista(clave: unknown) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (clave && window.innerWidth < 1280) setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }, [clave])
  return ref
}
function Paginar({ total, pagina, setPagina, porPagina, setPorPagina, etiqueta }: { total: number; pagina: number; setPagina: (n: number) => void; porPagina: number; setPorPagina: (n: number) => void; etiqueta: string }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina))
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-[13px]">
      <span>Mostrando {Math.min(porPagina, Math.max(0, total - pagina * porPagina))} de {total} {etiqueta}</span>
      <span className="flex flex-wrap items-center gap-2">Filas por página: <select value={porPagina} onChange={(e) => { setPorPagina(Number(e.target.value)); setPagina(0) }} className="bg-card rounded-md border border-border px-2 py-0.5 max-lg:min-h-11">{[10, 25, 50].map((n) => <option key={n}>{n}</option>)}</select>
        <span className="flex items-center">
        <button type="button" aria-label="Primera página" disabled={pagina === 0} onClick={() => setPagina(0)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">«</button><button type="button" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">‹</button>
        <span className="bg-primary text-primary-foreground rounded-md px-2">{pagina + 1}</span>
        <button type="button" aria-label="Página siguiente" disabled={pagina >= paginas - 1} onClick={() => setPagina(pagina + 1)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">›</button><button type="button" aria-label="Última página" disabled={pagina >= paginas - 1} onClick={() => setPagina(paginas - 1)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">»</button></span></span>
    </div>
  )
}
function useHistorial(tablas: string[], ids: string[], activo: boolean) {
  const sb = React.useMemo(() => createClient(), [])
  return useQuery({
    queryKey: ['rec-hist', tablas.join(), ids.join()],
    enabled: activo && ids.length > 0,
    queryFn: async () => ((await sb.from('audit_log').select('id, created_at, actor_email, action, motivo, table_name').in('table_name', tablas).in('record_id', ids).order('created_at', { ascending: false }).limit(40)).data ?? []) as any[],
  })
}

// ═══ Vehículos ════════════════════════════════════════════════════════════
export function VehiculosTab({ v, a, c, onEditar, onAsignar }: { v: any[]; a: any[]; c: any[]; onEditar: (x: any) => void; onAsignar: (x: any) => void }) {
  const [f, setF] = React.useState({ q: '', crew: '', mec: '', doc: '', est: '' })
  const [pagina, setPagina] = React.useState(0)
  const [porPagina, setPorPagina] = React.useState(10)
  const [abierto, setAbierto] = React.useState<{ id: string; tab: 'detalle' | 'asignacion' | 'historial' } | null>(null)
  const [menu, setMenu] = React.useState<string | null>(null)
  const crew = (id: string | null) => c.find((x) => x.id === id)
  // Lista desplegable del buscador: placa, código, tipo y marca de los vehículos
  const sugerencias = React.useMemo(() => sugerir(v.map((x) => x.plate), v.map((x) => x.code), v.map((x) => x.kind), v.map((x) => [x.brand, x.model].filter(Boolean).join(' '))), [v])
  const filas = v.filter((x) => (!f.crew || x.crew_id === f.crew) && (!f.mec || mecanico(x) === f.mec) && (!f.doc || (aptitud(x).apto ? 'apto' : 'no_apto') === f.doc)
    && (!f.est || estadoV(x) === f.est) && (!f.q || `${x.code ?? ''} ${x.plate ?? ''} ${x.kind ?? ''} ${x.brand ?? ''} ${x.model ?? ''}`.toLowerCase().includes(f.q.toLowerCase())))
  React.useEffect(() => setPagina(0), [f])
  const visibles = filas.slice(pagina * porPagina, (pagina + 1) * porPagina)
  const sel = v.find((x) => x.id === abierto?.id)
  const nFiltros = [f.crew, f.mec, f.doc, f.est].filter(Boolean).length
  const fichaRef = useTraerAVista(abierto ? `${abierto.id}:${abierto.tab}` : null)
  return (
    <div className="space-y-4">
      <StatStrip movil={2}>
        <Kpi icono={Truck} valor={fmtNumber(v.length)} etiqueta="Vehículos (total)" tono="azul" />
        <Kpi icono={CheckCircle2} valor={fmtNumber(v.filter((x) => estadoV(x) === 'apto').length)} etiqueta="Aptos para circular" tono="verde" />
        <Kpi icono={XCircle} valor={fmtNumber(v.filter((x) => estadoV(x) === 'no_apto').length)} etiqueta="No apto" tono="rojo" />
        <Kpi icono={Wrench} valor={fmtNumber(v.filter((x) => estadoV(x) === 'mantenimiento').length)} etiqueta="En mantenimiento" tono="ambar" />
      </StatStrip>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-64"><Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar por placa o recurso (ej. DEM001, camión...)" sugerencias={sugerencias} className="pl-9" /></div>
        <Button className="max-sm:w-full" onClick={() => onEditar({ status: 'operativo', kind: 'camioneta' })}><Plus className="size-4" />Registrar recurso</Button>
      </div>
      <Filtros n={nFiltros}>
        <Sel i={Users} t="Cuadrilla" v={f.crew} set={(x) => setF({ ...f, crew: x })} ops={c.map((x) => [x.id, `${x.code} · ${x.name}`])} todos="Todas" />
        <Sel i={Wrench} t="Mecánico" v={f.mec} set={(x) => setF({ ...f, mec: x })} ops={[['operativo', 'Operativo'], ['taller', 'Taller'], ['inoperativo', 'Inoperativo']]} />
        <Sel i={FileText} t="Documental" v={f.doc} set={(x) => setF({ ...f, doc: x })} ops={[['apto', 'Apto'], ['no_apto', 'No apto']]} />
        <Sel i={Activity} t="Estado" v={f.est} set={(x) => setF({ ...f, est: x })} ops={Object.entries(EST).map(([k, [t]]) => [k, t])} />
      </Filtros>
      {/* La ficha solo ocupa su columna con un vehículo elegido: vacía, la tabla usa todo el ancho */}
      <div className={cn('grid grid-cols-1 gap-4', sel && 'xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]')}>
        <Card className="min-w-0"><CardContent className="p-0">
          {!sel && <p className="text-muted-foreground hidden border-b border-border px-4 py-2 text-[12px] xl:block">Elige «Ver ficha» para ver la documentación, la asignación vigente y el historial.</p>}
          {/* Celular y tableta: una tarjeta por vehículo, con lo que decide si sale (apto o no) a la vista */}
          <ul className="divide-y divide-border lg:hidden">
            {visibles.length === 0 && <li className="text-muted-foreground px-4 py-8 text-center text-[13px]">Sin vehículos con estos filtros.</li>}
            {visibles.map((x) => {
              const ap = aptitud(x)
              const e = EST[estadoV(x)]
              const cr = crew(x.crew_id)
              return (
                <li key={x.id} className={cn('space-y-2 px-4 py-3 text-[13px]', abierto?.id === x.id && 'bg-surface-subtle')}>
                  <div className="flex items-start gap-3">
                    <span className="text-muted-foreground grid shrink-0 place-items-center"><Truck className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate"><strong>{x.plate ?? x.code}</strong> <span className="text-muted-foreground">{[x.kind, x.brand, x.model].filter(Boolean).join(' ')}</span></p>
                      <p className="text-muted-foreground truncate text-[12px]"><MapPin className="mr-1 inline size-3" />{cr?.name?.split('·').pop()?.trim() ?? 'Sin base'}{cr ? ` · Cuadrilla ${cr.code}` : ''}</p>
                    </div>
                    <Badge variant={tonoBadge(e[1])} className="shrink-0">{e[0]}</Badge>
                  </div>
                  <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
                    <span className={cn('font-semibold', MEC[mecanico(x)][1])}>{MEC[mecanico(x)][0]}</span>
                    {ap.apto ? <span className="text-success-ink font-semibold">✓ Apto para circular</span> : <span className="text-destructive font-semibold">⊗ No apto · <span className="font-normal">{ap.motivo}</span></span>}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" variant="outline" onClick={() => setAbierto({ id: x.id, tab: 'detalle' })}><Eye className="size-3.5" />Ver ficha</Button>
                    <Button size="sm" variant="outline" onClick={() => onAsignar({ vehicle_id: x.id })}><UserPlus className="size-3.5" />Asignar</Button>
                    <Button size="sm" variant="outline" onClick={() => setAbierto({ id: x.id, tab: 'historial' })}><History className="size-3.5" />Historial</Button>
                    <Button size="sm" variant="outline" onClick={() => onEditar(x)}><Pencil className="size-3.5" />Editar datos</Button>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="hidden overflow-x-auto lg:block"><table className="w-full text-[13px]">
            <thead className="bg-surface-subtle text-text-secondary text-xs text-left"><tr>
              <th className="h-10 px-3 font-semibold whitespace-nowrap">Recurso / Placa</th>
              <th className={cn('h-10 px-3 font-semibold', sel && 'max-2xl:hidden')}>Tipo</th>
              <th className={cn('h-10 px-3 font-semibold whitespace-nowrap', sel && 'max-2xl:hidden')}>Base / Cuadrilla</th>
              <th className="h-10 px-3 font-semibold">Mecánico</th><th className="h-10 px-3 font-semibold">Documental</th><th className="h-10 px-3 font-semibold">Estado</th>
              <th className="bg-surface-subtle sticky right-0 z-10 h-10 px-3 font-semibold shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">Acciones</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {visibles.length === 0 && <tr><td colSpan={7} className="text-muted-foreground px-3 py-8 text-center">Sin vehículos con estos filtros.</td></tr>}
              {visibles.map((x) => {
                const ap = aptitud(x)
                const e = EST[estadoV(x)]
                const cr = crew(x.crew_id)
                return (
                  <tr key={x.id} className={cn('group hover:bg-surface-subtle', abierto?.id === x.id && 'bg-surface-subtle')}>
                    <td className="min-w-44 px-3 py-2"><span className="flex items-center gap-2"><span className="text-muted-foreground grid shrink-0 place-items-center"><Truck className="size-4" /></span>
                      <span className="min-w-0"><strong className="whitespace-nowrap">{x.plate ?? x.code}</strong><span className="text-muted-foreground block">{[x.kind, x.brand, x.model].filter(Boolean).join(' ')}</span></span></span></td>
                    <td className={cn('px-3', sel && 'max-2xl:hidden')}><Badge>Vehículo</Badge></td>
                    <td className={cn('min-w-32 px-3', sel && 'max-2xl:hidden')}><MapPin className="text-muted-foreground mr-1 inline size-3.5" /><strong>{cr?.name?.split('·').pop()?.trim() ?? 'Sin base'}</strong><span className="text-muted-foreground block">{cr ? `Cuadrilla ${cr.code}` : '—'}</span></td>
                    <td className={cn('px-3 font-semibold whitespace-nowrap', MEC[mecanico(x)][1])}>{MEC[mecanico(x)][0]}</td>
                    <td className="px-3 whitespace-nowrap">{ap.apto ? <span className="text-success-ink font-semibold">✓ Apto</span> : <span className="text-destructive font-semibold">⊗ NO APTO<span className="block text-[12px] font-normal">{ap.motivo}</span></span>}</td>
                    <td className="px-3"><Badge variant={tonoBadge(e[1])}>{e[0]}</Badge></td>
                    {/* Acciones fijas a la derecha; con la ficha abierta, solo íconos por debajo de 2xl */}
                    <td className={cn('sticky right-0 z-[1] px-3 py-1.5 shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)] group-hover:bg-surface-subtle', abierto?.id === x.id ? 'bg-surface-subtle' : 'bg-card')}><div className="flex gap-1">
                      <Button size="sm" variant="outline" aria-label="Ver ficha" title="Ver ficha" onClick={() => setAbierto({ id: x.id, tab: 'detalle' })}><Eye className="size-3.5" /><span className={cn(sel && 'hidden 2xl:inline')}>Ver ficha</span></Button>
                      <Button size="sm" variant="outline" aria-label="Asignar" title="Asignar" onClick={() => onAsignar({ vehicle_id: x.id })}><UserPlus className="size-3.5" /><span className={cn(sel && 'hidden 2xl:inline')}>Asignar</span></Button>
                      <Button size="sm" variant="outline" aria-label="Historial" title="Historial" onClick={() => setAbierto({ id: x.id, tab: 'historial' })}><History className="size-3.5" /><span className={cn(sel && 'hidden 2xl:inline')}>Historial</span></Button>
                      <button onClick={() => setMenu(menu === x.id ? null : x.id)} className="hover:bg-secondary grid size-8 place-items-center rounded-md" aria-label="Más"><MoreVertical className="size-4" /></button>
                    </div>
                      {menu === x.id && (<>
                        <button className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(null)} aria-label="Cerrar" />
                        <div className="bg-popover absolute right-2 z-20 w-40 rounded-lg border border-border p-1 shadow-overlay">
                          <button onClick={() => { setMenu(null); onEditar(x) }} className="hover:bg-secondary flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px]"><Pencil className="size-3.5" />Editar datos</button>
                        </div>
                      </>)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
          <Paginar total={filas.length} pagina={pagina} setPagina={setPagina} porPagina={porPagina} setPorPagina={setPorPagina} etiqueta="vehículos" />
        </CardContent></Card>
        {sel ? <div ref={fichaRef} className="scroll-mt-24"><FichaVehiculo v={sel} a={a.filter((x) => x.vehicle_id === sel.id)} c={c} tab={abierto!.tab} setTab={(t) => setAbierto({ id: sel.id, tab: t })} cerrar={() => setAbierto(null)} onAsignar={onAsignar} /></div>
          : null}
      </div>
    </div>
  )
}

function FichaVehiculo({ v, a, c, tab, setTab, cerrar, onAsignar }: { v: any; a: any[]; c: any[]; tab: 'detalle' | 'asignacion' | 'historial'; setTab: (t: 'detalle' | 'asignacion' | 'historial') => void; cerrar: () => void; onAsignar: (x: any) => void }) {
  const ap = aptitud(v)
  const h = hoy()
  const cr = c.find((x) => x.id === v.crew_id)
  const ordenadas = [...a].sort((x, y) => String(y.start_on).localeCompare(String(x.start_on)))
  const vigente = ordenadas.find((x) => !x.end_on || x.end_on >= h)
  const anterior = vigente ? ordenadas.find((x) => x.id !== vigente.id && String(x.start_on) <= String(vigente.start_on)) : null
  const hist = useHistorial(['vehicles', 'crew_vehicle_assignments'], [v.id, ...a.map((x) => x.id)], tab === 'historial')
  const doc = (t: string, f: string | null, aviso = 0) => {
    const venc = f && f < h
    const prox = f && !venc && aviso && f <= toISODate(new Date(Date.now() + aviso * 86400000))
    return (
      <p className={cn('flex items-center justify-between rounded-md px-2.5 py-1.5', !f ? 'bg-surface-subtle' : venc ? 'bg-danger-bg text-danger-ink' : prox ? 'bg-warning-bg text-warning-ink' : 'bg-success-bg text-success-ink')}>
        <span className="flex items-center gap-1.5"><ShieldCheck className="size-3.5" />{t}</span><strong>{!f ? 'Sin dato' : venc ? `Vencido (${fmtDate(f)})` : `${aviso ? '' : 'Vigente '}(${fmtDate(f)})`}</strong></p>
    )
  }
  return (
    <Card className="h-fit"><CardContent className="space-y-3 p-4 text-[13px]">
      <div className="flex items-start gap-2">
        <span className="text-muted-foreground grid shrink-0 place-items-center"><Truck className="size-4" /></span>
        <div className="flex-1"><p className="text-sm font-semibold">{v.plate ?? v.code}</p><p className="text-muted-foreground">{[v.kind, v.brand, v.model].filter(Boolean).join(' ')}</p></div>
        <Badge variant={tonoBadge(EST[estadoV(v)][1])}>{EST[estadoV(v)][0]}</Badge>
        <button type="button" onClick={cerrar} aria-label="Cerrar" className="hover:bg-secondary -mt-1 grid size-8 place-items-center rounded-md max-lg:size-11"><X className="size-4" /></button>
      </div>
      <div className="bg-surface-subtle flex gap-0.5 rounded-md border border-border p-0.5">
        {([['detalle', 'Detalle'], ['asignacion', 'Asignación'], ['historial', 'Historial']] as const).map(([k, t]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn('flex-1 rounded-sm border py-1 font-medium max-lg:min-h-11', tab === k ? 'bg-card text-foreground border-border-strong' : 'text-text-secondary hover:text-foreground border-transparent')}>{t}</button>
        ))}
      </div>
      {tab === 'detalle' && (<>
        <p className="font-semibold">Información del recurso</p>
        <div className="grid grid-cols-2 gap-2">
          <p><span className="text-muted-foreground block text-[12px]">Placa</span><strong>{v.plate ?? '—'}</strong></p>
          <p><span className="text-muted-foreground block text-[12px]">Tipo</span><strong>Vehículo · {v.kind}</strong></p>
          <p><span className="text-muted-foreground block text-[12px]">Base / Cuadrilla</span><strong>{cr ? `${cr.name} / ${cr.code}` : 'Sin asignar'}</strong></p>
          <p><span className="text-muted-foreground block text-[12px]"><Gauge className="mr-1 inline size-3" />Kilometraje</span><strong>{v.odometer_km != null ? `${fmtNumber(v.odometer_km)} km` : '—'}</strong></p>
          <p><span className="text-muted-foreground block text-[12px]">Mecánico</span><strong className={MEC[mecanico(v)][1]}>{MEC[mecanico(v)][0]}</strong></p>
        </div>
        <p className="font-semibold">Documentación y control</p>
        <div className="space-y-1">{doc('SOAT', v.soat_expires_on)}{doc('Revisión técnica', v.inspection_expires_on)}{doc('Póliza', v.policy_expires_on)}{doc('Próx. mantenimiento', v.next_service_on, 15)}</div>
        <p className="bg-info-bg text-info-ink flex gap-1.5 rounded-md p-2 border-l-[3px] border-l-primary"><Info className="mt-0.5 size-4 shrink-0" />Operativo mecánico <strong>no significa apto para circular.</strong></p>
        <p className="flex items-center gap-2 font-semibold">Asignación vigente {vigente && <Badge variant={tonoBadge(vigente.start_on > h ? 'bg-warning-bg text-warning-ink' : 'bg-success-bg text-success-ink')}>{vigente.start_on > h ? 'Programada' : 'Vigente'}</Badge>}</p>
        {vigente ? (
          <div className="grid grid-cols-2 gap-2">
            <p><span className="text-muted-foreground block text-[12px]"><MapPin className="mr-1 inline size-3" />Origen</span><strong>{anterior?.crews?.name ?? 'Base'}</strong></p>
            <p><span className="text-muted-foreground block text-[12px]"><ArrowLeftRight className="mr-1 inline size-3" />Destino</span><strong>{vigente.crews?.name ?? '—'}</strong></p>
            <p><span className="text-muted-foreground block text-[12px]"><CalendarDays className="mr-1 inline size-3" />Desde</span><strong>{fmtDate(vigente.start_on)}</strong></p>
            <p><span className="text-muted-foreground block text-[12px]"><CalendarDays className="mr-1 inline size-3" />Hasta</span><strong>{vigente.end_on ? fmtDate(vigente.end_on) : 'Sin fecha'}</strong></p>
            <p className="col-span-2"><span className="text-muted-foreground block text-[12px]">Motivo</span><strong>{vigente.reason ?? '—'}</strong></p>
          </div>
        ) : <p className="text-muted-foreground">Sin asignación vigente.</p>}
        {!ap.apto && (<>
          <p className="bg-warning-bg text-warning-ink flex items-center gap-1.5 rounded-md p-2 border-l-[3px] border-l-warning"><AlertTriangle className="size-4" />Pendiente de habilitación documental</p>
          <p className="bg-danger-bg text-danger-ink flex items-center gap-1.5 rounded-md p-2 border-l-[3px] border-l-danger"><Ban className="size-4" />No permite circular mientras {ap.motivo?.toLowerCase()}.</p>
        </>)}
        <div className="flex flex-wrap gap-2"><Button onClick={() => onAsignar({ vehicle_id: v.id })}>Revisar asignación</Button><Button variant="outline" onClick={() => setTab('historial')}><History className="size-4" />Ver historial</Button></div>
      </>)}
      {tab === 'asignacion' && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {ordenadas.map((x) => <li key={x.id} className="p-2"><strong>{x.crews?.name ?? '—'}</strong> · {fmtDate(x.start_on)} – {x.end_on ? fmtDate(x.end_on) : 'vigente'} · {x.kind}<p className="text-muted-foreground">{x.reason}</p></li>)}
          {!ordenadas.length && <li className="text-muted-foreground p-2">Sin asignaciones.</li>}
        </ul>
      )}
      {tab === 'historial' && (
        <ul className="space-y-1.5 border-l-2 border-border pl-3">
          {(hist.data ?? []).map((x) => <li key={x.id}><span className="text-muted-foreground">{fmtDateTime(x.created_at)}</span> · <strong>{x.table_name === 'vehicles' ? (x.action === 'INSERT' ? 'Alta del vehículo' : 'Cambio de datos') : 'Asignación'}</strong> · {(x.actor_email ?? 'Sistema').split('@')[0]}{x.motivo ? ` · ${x.motivo}` : ''}</li>)}
          {!hist.isLoading && !(hist.data ?? []).length && <li className="text-muted-foreground">Sin eventos registrados.</li>}
        </ul>
      )}
    </CardContent></Card>
  )
}

// ═══ Asignaciones (vehículos y equipos) ═══════════════════════════════════
export function AsignacionesTab({ a, c, onNueva }: { a: any[]; c: any[]; onNueva: () => void }) {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const eq = useQuery({
    queryKey: ['rec-eq-asig', service.id],
    queryFn: async () => ((await sb.from('equipo_asignaciones' as any).select('*, equipos(codigo, nombre), crews(name, code)').eq('service_id', service.id).order('desde', { ascending: false })).data ?? []) as any[],
  })
  const h = hoy()
  const estado = (desde: string, hasta: string | null) => (hasta && hasta < h ? 'finalizada' : desde > h ? 'programada' : 'vigente')
  const todas = React.useMemo((): any[] => {
    const out: any[] = [
      ...a.map((x) => ({ id: x.id, tabla: 'crew_vehicle_assignments', tipo: 'vehiculo', codigo: x.vehicles?.code ?? x.vehicles?.plate, recurso: x.vehicles?.plate ?? x.vehicles?.code, rid: x.vehicle_id,
        crew_id: x.crew_id, destino: x.crews?.name, desde: x.start_on, hasta: x.end_on, motivo: x.reason, kind: x.kind })),
      ...((eq.data ?? []) as any[]).map((x) => ({ id: x.id, tabla: 'equipo_asignaciones', tipo: 'equipo', codigo: x.equipos?.codigo, recurso: x.equipos?.nombre, rid: x.equipo_id,
        crew_id: x.crew_id, destino: x.crews?.name, desde: x.desde, hasta: x.hasta, motivo: x.motivo, horas: x.horas })),
    ]
    return out.map((x) => {
      const previas = out.filter((y) => y.rid === x.rid && y.id !== x.id && String(y.desde) < String(x.desde)).sort((p, q) => String(q.desde).localeCompare(String(p.desde)))
      const choque = out.some((y) => y.rid === x.rid && y.id !== x.id && y.crew_id !== x.crew_id && String(y.desde) <= String(x.hasta ?? '9999') && String(x.desde) <= String(y.hasta ?? '9999'))
      return { ...x, origen: previas[0]?.destino ?? 'Base', estado: choque ? 'conflicto' : estado(x.desde, x.hasta) }
    })
  }, [a, eq.data, h])
  const [f, setF] = React.useState({ q: '', tipo: '', crew: '', desde: '', est: '' })
  const [pagina, setPagina] = React.useState(0)
  const [porPagina, setPorPagina] = React.useState(10)
  const [abierto, setAbierto] = React.useState<string | null>(null)
  // Lista desplegable del buscador: recursos, códigos, cuadrillas de destino y de origen
  const sugerencias = React.useMemo(() => sugerir(todas.map((x) => x.recurso), todas.map((x) => x.codigo), todas.map((x) => x.destino), todas.map((x) => x.origen)), [todas])
  const filas = todas.filter((x) => (!f.tipo || x.tipo === f.tipo) && (!f.crew || x.crew_id === f.crew) && (!f.est || x.estado === f.est) && (!f.desde || String(x.hasta ?? '9999') >= f.desde)
    && (!f.q || `${x.codigo ?? ''} ${x.recurso ?? ''} ${x.destino ?? ''} ${x.origen ?? ''}`.toLowerCase().includes(f.q.toLowerCase())))
  React.useEffect(() => setPagina(0), [f])
  const visibles = filas.slice(pagina * porPagina, (pagina + 1) * porPagina)
  const sel = todas.find((x) => x.id === abierto)
  const hist = useHistorial([sel?.tabla ?? 'crew_vehicle_assignments'], sel ? [sel.id] : [], !!sel)
  const detalleRef = useTraerAVista(abierto)
  const E: Record<string, [string, string, any]> = { vigente: ['Vigente', 'bg-success-bg text-success-ink', CheckCircle2], programada: ['Programada', 'bg-warning-bg text-warning-ink', Clock],
    finalizada: ['Finalizada', 'bg-secondary text-muted-foreground', CheckCircle2], conflicto: ['Conflicto', 'bg-danger-bg text-danger-ink', AlertTriangle] }
  const exportar = () => descargarExcel(`Asignaciones_${toISODate(new Date())}`, { titulo: 'Asignaciones de recursos', subtitulo: 'Uso interno SERVICON', servicio: service.name, periodo: `Al ${fmtDate(new Date())}`, generadoPor: profile.full_name },
    [{ name: 'Asignaciones', columns: [{ header: 'Asignación', key: 'codigo', width: 14 }, { header: 'Recurso', key: 'recurso', width: 22 }, { header: 'Tipo', key: 'tipo', width: 10 },
      { header: 'Origen', key: 'origen', width: 20 }, { header: 'Destino', key: 'destino', width: 20 }, { header: 'Desde', key: 'd', width: 12 }, { header: 'Hasta', key: 'h', width: 12 },
      { header: 'Estado', key: 'e', width: 12 }, { header: 'Motivo', key: 'motivo', width: 30 }],
      rows: filas.map((x) => ({ ...x, d: fmtDate(x.desde), h: x.hasta ? fmtDate(x.hasta) : '—', e: E[x.estado][0] })) }])
  return (
    <div className="space-y-4">
      <StatStrip movil={2}>
        <Kpi icono={CalendarDays} valor={fmtNumber(todas.length)} etiqueta="Asignaciones (total)" tono="azul" />
        <Kpi icono={CheckCircle2} valor={fmtNumber(todas.filter((x) => x.estado === 'vigente').length)} etiqueta="Asignación vigente" tono="verde" />
        <Kpi icono={Clock} valor={fmtNumber(todas.filter((x) => x.estado === 'programada').length)} etiqueta="Programada" tono="ambar" />
        <Kpi icono={AlertTriangle} valor={fmtNumber(todas.filter((x) => x.estado === 'conflicto').length)} etiqueta="Con conflicto" tono="rojo" />
      </StatStrip>
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <div className="relative col-span-2 min-w-0 sm:min-w-64 sm:flex-1"><Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar asignación (recurso, cuadrilla, destino...)" sugerencias={sugerencias} className="pl-9" /></div>
        <Button onClick={onNueva}><Plus className="size-4" />Nueva asignación</Button>
        <Button variant="outline" onClick={exportar} disabled={!filas.length}><Download className="size-4" />Exportar</Button>
      </div>
      <Filtros n={[f.tipo, f.crew, f.desde, f.est].filter(Boolean).length}>
        <Sel i={Layers} t="Recurso" v={f.tipo} set={(x) => setF({ ...f, tipo: x })} ops={[['vehiculo', 'Vehículos'], ['equipo', 'Equipos']]} />
        <Sel i={Users} t="Cuadrilla" v={f.crew} set={(x) => setF({ ...f, crew: x })} ops={c.map((x) => [x.id, `${x.code} · ${x.name}`])} todos="Todas" />
        <label className="bg-card flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[13px] max-lg:min-h-11 max-lg:w-full"><CalendarDays className="text-muted-foreground size-4" /><span className="font-semibold">Fecha:</span>
          <input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} className="min-w-0 flex-1 bg-transparent outline-none lg:flex-none" /></label>
        <Sel i={Activity} t="Estado" v={f.est} set={(x) => setF({ ...f, est: x })} ops={Object.entries(E).map(([k, [t]]) => [k, t])} />
      </Filtros>
      {/* El detalle solo ocupa su columna con una asignación elegida: vacío, la tabla usa todo el ancho */}
      <div className={cn('grid grid-cols-1 gap-4', sel && 'xl:grid-cols-[minmax(0,1fr)_minmax(340px,380px)]')}>
        <Card className="min-w-0"><CardContent className="p-0">
          {!sel && <p className="text-muted-foreground hidden border-b border-border px-4 py-2 text-[12px] xl:block">Elige «Ver» para el detalle y el historial de la asignación.</p>}
          {/* Celular y tableta: una tarjeta por asignación */}
          <ul className="divide-y divide-border lg:hidden">
            {visibles.length === 0 && <li className="text-muted-foreground px-4 py-8 text-center text-[13px]">Sin asignaciones con estos filtros.</li>}
            {visibles.map((x) => {
              const e = E[x.estado]
              const Ic = e[2]
              return (
                <li key={x.id}>
                  <button type="button" onClick={() => setAbierto(x.id)} className={cn('flex w-full items-start gap-3 px-4 py-3 text-left text-[13px]', abierto === x.id && 'bg-surface-subtle')}>
                    <span className="grid shrink-0 place-items-center pt-0.5">{x.tipo === 'vehiculo' ? <Truck className="text-muted-foreground size-4" /> : <Wrench className="text-muted-foreground size-4" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <strong className="min-w-0 truncate">{x.recurso}</strong>
                        <Badge variant={tonoBadge(e[1])} className="shrink-0"><Ic className="size-3" />{e[0]}</Badge>
                      </span>
                      <span className="block truncate text-[13px]">{x.origen} <ArrowLeftRight className="text-muted-foreground mx-0.5 inline size-3" /> <strong>{x.destino ?? '—'}</strong></span>
                      <span className="text-muted-foreground block text-[12px]">{x.codigo} · {fmtDate(x.desde)} – {x.hasta ? fmtDate(x.hasta) : 'sin fecha'}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="hidden overflow-x-auto lg:block"><table className="w-full text-[13px]">
            <thead className="bg-surface-subtle text-text-secondary text-xs text-left"><tr>
              <th className="h-10 px-3 font-semibold">Asignación</th><th className="h-10 px-3 font-semibold">Recurso</th>
              <th className={cn('h-10 px-3 font-semibold', sel && 'max-2xl:hidden')}>Origen</th><th className="h-10 px-3 font-semibold">Destino</th>
              <th className="h-10 px-3 font-semibold">Desde</th><th className={cn('h-10 px-3 font-semibold', sel && 'max-2xl:hidden')}>Hasta</th><th className="h-10 px-3 font-semibold">Estado</th>
              <th className="bg-surface-subtle sticky right-0 z-10 h-10 px-3 font-semibold shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">Acciones</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {visibles.length === 0 && <tr><td colSpan={8} className="text-muted-foreground px-3 py-8 text-center">Sin asignaciones con estos filtros.</td></tr>}
              {visibles.map((x) => {
                const e = E[x.estado]
                const Ic = e[2]
                return (
                  <tr key={x.id} className={cn('group hover:bg-surface-subtle', abierto === x.id && 'bg-surface-subtle')}>
                    {/* Códigos y placas en una sola línea: antes se partían letra a letra */}
                    <td className="px-3 py-2 font-semibold whitespace-nowrap"><Layers className="text-muted-foreground mr-1 inline size-3.5" />{x.codigo}</td>
                    <td className="min-w-32 px-3 py-2"><span className="flex items-center gap-1.5 font-medium whitespace-nowrap">{x.tipo === 'vehiculo' ? <Truck className="text-muted-foreground size-3.5 shrink-0" /> : <Wrench className="text-muted-foreground size-3.5 shrink-0" />}{x.recurso}</span>
                      {x.codigo && x.codigo !== x.recurso && <span className="text-muted-foreground block pl-5 whitespace-nowrap">{x.codigo}</span>}</td>
                    <td className={cn('min-w-32 px-3', sel && 'max-2xl:hidden')}><span className="flex items-start gap-1"><MapPin className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />{x.origen}</span></td>
                    <td className="min-w-40 px-3"><span className="flex items-start gap-1"><MapPin className="text-muted-foreground mt-0.5 size-3.5 shrink-0" /><strong>{x.destino ?? '—'}</strong></span></td>
                    <td className="px-3 whitespace-nowrap">{fmtDate(x.desde)}</td><td className={cn('px-3 whitespace-nowrap', sel && 'max-2xl:hidden')}>{x.hasta ? fmtDate(x.hasta) : 'Sin fecha'}</td>
                    <td className="px-3"><Badge variant={tonoBadge(e[1])}><Ic className="size-3" />{e[0]}</Badge></td>
                    <td className={cn('sticky right-0 z-[1] px-3 shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)] group-hover:bg-surface-subtle', abierto === x.id ? 'bg-surface-subtle' : 'bg-card')}><Button size="sm" variant="outline" aria-label="Ver detalle" onClick={() => setAbierto(x.id)}><Eye className="size-3.5" />Ver</Button></td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
          <Paginar total={filas.length} pagina={pagina} setPagina={setPagina} porPagina={porPagina} setPorPagina={setPorPagina} etiqueta="asignaciones" />
        </CardContent></Card>
        {sel ? (
          <div ref={detalleRef} className="scroll-mt-24">
          <Card className="h-fit"><CardContent className="space-y-3 p-4 text-[13px]">
            <div className="flex items-start gap-2">
              <span className="text-muted-foreground grid shrink-0 place-items-center">{sel.tipo === 'vehiculo' ? <Truck className="size-4" /> : <Wrench className="size-4" />}</span>
              <div className="flex-1"><p className="text-sm font-semibold">{sel.codigo}</p><p className="text-muted-foreground">{sel.recurso}</p></div>
              <Badge variant={tonoBadge(E[sel.estado][1])}>{E[sel.estado][0]}</Badge>
              <button type="button" onClick={() => setAbierto(null)} aria-label="Cerrar" className="hover:bg-secondary -mt-1 grid size-8 place-items-center rounded-md max-lg:size-11"><X className="size-4" /></button>
            </div>
            <p className="font-semibold">Detalle de la asignación</p>
            <div className="grid grid-cols-2 gap-2">
              <p><span className="text-muted-foreground block text-[12px]">Origen</span><strong>{sel.origen}</strong></p>
              <p><span className="text-muted-foreground block text-[12px]">Destino</span><strong>{sel.destino ?? '—'}</strong></p>
              <p><span className="text-muted-foreground block text-[12px]">Desde</span><strong>{fmtDate(sel.desde)}</strong></p>
              <p><span className="text-muted-foreground block text-[12px]">Hasta</span><strong>{sel.hasta ? fmtDate(sel.hasta) : 'Sin fecha'}</strong></p>
              <p className="col-span-2"><span className="text-muted-foreground block text-[12px]">Motivo</span><strong>{sel.motivo ?? '—'}</strong></p>
              {sel.tipo === 'equipo' && <p><span className="text-muted-foreground block text-[12px]">Horas de uso</span><strong>{fmtNumber(sel.horas, 1)} h</strong></p>}
            </div>
            {sel.estado === 'conflicto' && <p className="bg-danger-bg text-danger-ink rounded-md p-2 border-l-[3px] border-l-danger"><strong>Conflicto de horario: revisar disponibilidad.</strong> El recurso tiene otra asignación en el mismo rango.</p>}
            {(!sel.hasta || sel.hasta >= hoy()) && <FinalizarAsignacion sel={sel} />}
            <p className="text-muted-foreground">Las asignaciones registradas no se editan: se finalizan con fecha y motivo, o se registra una nueva (queda en el historial).</p>
            <p className="font-semibold">Historial</p>
            <ul className="space-y-1.5 border-l-2 border-border pl-3">
              {(hist.data ?? []).map((x) => <li key={x.id}><span className="text-muted-foreground">{fmtDateTime(x.created_at)}</span> · <strong>{x.action === 'INSERT' ? 'Asignación registrada' : 'Cambio'}</strong> · {(x.actor_email ?? 'Sistema').split('@')[0]}{x.motivo ? ` · ${x.motivo}` : ''}</li>)}
              {!hist.isLoading && !(hist.data ?? []).length && <li className="text-muted-foreground">Sin eventos registrados.</li>}
            </ul>
          </CardContent></Card>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Finalizar una asignación vigente (sin «Hasta» deja el recurso bloqueado), con fecha y motivo. */
function FinalizarAsignacion({ sel }: { sel: any }) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [v, setV] = React.useState<{ fin: string; motivo: string } | null>(null)
  const guardar = async () => {
    if (!v) return
    const { error } = await sb.rpc('asignacion_finalizar' as any, { p_tipo: sel.tipo, p_id: sel.id, p_fin: v.fin, p_motivo: v.motivo } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Asignación finalizada', { description: 'El recurso queda libre después de esa fecha.' })
    setV(null); qc.invalidateQueries()
  }
  if (!v) return <Button size="sm" variant="outline" onClick={() => setV({ fin: hoy(), motivo: '' })}>Finalizar asignación</Button>
  return (
    <div className="space-y-2 rounded-lg border border-border p-2.5">
      <p className="font-semibold">Finalizar {sel.codigo}</p>
      <label className="block"><span className="text-muted-foreground text-[12px]">Fecha de fin *</span><Input type="date" value={v.fin} min={sel.desde} onChange={(e) => setV({ ...v, fin: e.target.value })} className="h-9" /></label>
      <label className="block"><span className="text-muted-foreground text-[12px]">Motivo *</span><Textarea rows={2} value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} /></label>
      <div className="flex gap-2"><Button size="sm" onClick={guardar} disabled={!v.fin || !v.motivo.trim()}>Finalizar</Button><Button size="sm" variant="outline" onClick={() => setV(null)}>Cancelar</Button></div>
    </div>
  )
}
