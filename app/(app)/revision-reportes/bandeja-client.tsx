'use client'

import * as React from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ClipboardList, AlertCircle, CheckCircle2, Layers, Search, MapPin, Send, Users, HardHat, Calendar, ArrowLeft,
  ChevronRight, ChevronDown, SlidersHorizontal, ShieldCheck, ArrowRight, Camera, X, type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SkeletonList } from '@/components/ui/skeleton'
import { RevisionRapida } from '@/components/pci/revision-item'
import { cn, fmtNumber, fmtProgresiva, fmtRelative } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { SegmentedControl } from '@/components/ui/primitives'

/**
 * «Revisión de reportes» (Supervisor, sus cuadrillas) y «Revisión del
 * contrato» (Residente y Administrador, todas). Maquetas
 * 03_SUPERVISOR_MOVIL_REVISION y 03_RESIDENTE_MOVIL_REVISION; guía 3.5–3.6.
 *
 * Lista lo que la cuadrilla reportó con sus fases A/D/Dp y, al elegir un
 * ítem, el mismo panel de decisión de la página del ítem: Validar SERVICON o
 * Devolver al jefe; el Residente además publica a COVINCA (uno o varios).
 * La regla vive en el servidor (pci_validar / pci_publicar).
 *
 * Rediseño UX 22/12 (W1/W5): solo presentación. Misma consulta
 * (`bandeja_revision`), mismos filtros y mismas acciones; se destaca lo que
 * falta revisar y el siguiente paso, y la lista pasa a tarjetas en el celular.
 */
type Tab = 'por_validar' | 'observados' | 'validados' | 'todos' | 'por_publicar' | 'historial'

const PESTANAS: Record<'supervisor' | 'residente', { k: Tab; t: string; i: LucideIcon }[]> = {
  supervisor: [
    { k: 'por_validar', t: 'Por validar', i: ClipboardList },
    { k: 'observados', t: 'Observados', i: AlertCircle },
    { k: 'validados', t: 'Historial', i: Layers },
  ],
  residente: [
    { k: 'todos', t: 'Todos', i: ClipboardList },
    { k: 'por_publicar', t: 'Validados', i: CheckCircle2 },
    { k: 'historial', t: 'Historial', i: Layers },
  ],
}

const CHIP: Record<string, { t: string; c: string; barra: string }> = {
  por_validar: { t: 'Por validar', c: 'border-info-border bg-info-bg text-info-ink', barra: 'bg-primary' },
  observados: { t: 'Observado', c: 'border-observado-border bg-observado-bg text-observado-ink', barra: 'bg-observado' },
  por_publicar: { t: 'Validado SERVICON', c: 'border-success-border bg-success-bg text-success-ink', barra: 'bg-success' },
  en_covinca: { t: 'Publicado · por revisar COVINCA', c: 'border-neutral-border bg-neutral-bg text-neutral-ink', barra: 'bg-info' },
  conformes: { t: 'Conforme COVINCA', c: 'border-success-border bg-success-bg text-success-ink', barra: 'bg-success' },
}

type Tono = 'azul' | 'naranja' | 'verde'
const TONO: Record<Tono, { chip: string; texto: string; borde: string }> = {
  azul: { chip: 'bg-info-bg text-info-ink', texto: 'text-foreground', borde: '' },
  naranja: { chip: 'bg-observado-bg text-observado-ink', texto: 'text-observado-ink', borde: '' },
  verde: { chip: 'bg-success-bg text-success-ink', texto: 'text-foreground', borde: '' },
}

const pciCorto = (c: unknown) => String(c ?? '').replace(/^PCI-\d{4}-0*/, 'PCI ')
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)

/** Reportes por tanda en la lista */
const POR_TANDA = 10

export function BandejaClient() {
  const { service, role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const esSupervisor = role === 'supervisor'
  const pestanas = PESTANAS[esSupervisor ? 'supervisor' : 'residente']
  const f = {
    tab: (sp.get('tab') as Tab) || pestanas[0].k, item: sp.get('item') ?? '', crew: sp.get('crew') ?? '', pci: sp.get('pci') ?? '',
    sup: sp.get('sup') ?? '', desde: sp.get('desde') ?? '', hasta: sp.get('hasta') ?? '', q: sp.get('q') ?? '',
  }
  const fijar = (c: Partial<typeof f>) => {
    const n = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(c)) { if (v) n.set(k, v); else n.delete(k) }
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const [q, setQ] = React.useState(f.q)
  React.useEffect(() => { const t = setTimeout(() => q !== f.q && fijar({ q }), 400); return () => clearTimeout(t) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  const [marcados, setMarcados] = React.useState<string[]>([])
  // En el celular los filtros se pliegan para que la lista quede a la vista
  const [verFiltros, setVerFiltros] = React.useState(false)
  // RES-01: en el celular la ficha va debajo de la lista; «Revisar» lleva hasta ella y «Volver a la lista» regresa a la fila
  const fichaRef = React.useRef<HTMLDivElement>(null)
  const ultimaFila = React.useRef<string>('')
  React.useEffect(() => {
    if (!f.item) return
    ultimaFila.current = f.item
    if (window.innerWidth < 1024) setTimeout(() => fichaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }, [f.item])
  const volverALista = () => {
    const id = ultimaFila.current
    fijar({ item: '' })
    setTimeout(() => document.getElementById('fila-' + id)?.scrollIntoView({ block: 'center' }), 80)
  }
  const [publicando, setPublicando] = React.useState(false)

  const datos = useQuery({
    queryKey: ['bandeja-revision', service.id, f.tab, f.crew, f.pci, f.sup, f.desde, f.hasta, f.q],
    queryFn: async () => {
      const { data, error } = await sb.rpc('bandeja_revision' as any, {
        p_service: service.id, p_tab: f.tab, p_crew: f.crew || null, p_pci: f.pci || null, p_supervisor: f.sup || null,
        p_desde: f.desde || null, p_hasta: f.hasta || null, p_q: f.q || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  const d = datos.data
  const filas = (d?.filas ?? []) as any[]
  // Lista desplegable del buscador: PCI, cuadrillas y actividades de la bandeja cargada
  const sugerencias = React.useMemo(() => {
    const fs: any[] = d?.filas ?? []
    return sugerir(fs.map((x) => x.pci_code), fs.map((x) => x.cuadrilla_nombre ?? x.cuadrilla), fs.map((x) => x.actividad))
  }, [d])
  // La lista se muestra de a 10 (26/12): «Ver más» suma otros 10; vuelve a 10 al cambiar pestaña, filtros o búsqueda
  const [mostrar, setMostrar] = React.useState(POR_TANDA)
  React.useEffect(() => { setMarcados([]); setMostrar(POR_TANDA) }, [f.tab, f.crew, f.pci, f.sup, f.desde, f.hasta, f.q])

  const publicarVarios = async () => {
    setPublicando(true)
    const { data, error } = await sb.rpc('pci_publicar', { p_items: marcados, p_nota: null } as any)
    setPublicando(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    const omitidos = ((data as any)?.omitidos ?? []) as any[]
    const hechos = marcados.length - omitidos.length
    toast.success(`${hechos} ${hechos === 1 ? 'ítem publicado' : 'ítems publicados'} a COVINCA`,
      omitidos.length ? { description: `No se publicó: ${omitidos.map((o) => `ítem ${o.item} (${o.motivo})`).join(', ')}` } : undefined)
    setMarcados([])
    qc.invalidateQueries({ queryKey: ['bandeja-revision'] })
    qc.invalidateQueries({ queryKey: ['inicio-pci'] })
  }

  const c = d?.conteos ?? {}
  const contadores: { n: number | undefined; t: string; pie: string; i: LucideIcon; tono: Tono; tab: Tab }[] = esSupervisor
    ? [{ n: c.por_validar, t: 'Por validar', pie: 'Esperan tu decisión', i: ClipboardList, tono: 'azul', tab: 'por_validar' },
       { n: c.observados, t: 'Observados', pie: 'Devueltos, en corrección', i: AlertCircle, tono: 'naranja', tab: 'observados' },
       { n: c.validados, t: 'Validados', pie: 'Ya pasaron a COVINCA', i: CheckCircle2, tono: 'verde', tab: 'validados' }]
    : [{ n: c.por_validar, t: 'Por revisar', pie: 'Validación SERVICON', i: ClipboardList, tono: 'azul', tab: 'todos' },
       { n: c.observados, t: 'Observados', pie: 'Devueltos, en corrección', i: AlertCircle, tono: 'naranja', tab: 'todos' },
       { n: c.por_publicar, t: 'Validados por publicar', pie: 'Listos para COVINCA', i: CheckCircle2, tono: 'verde', tab: 'por_publicar' }]
  const puedePublicar = role === 'residente' && f.tab === 'por_publicar'
  const total: number | undefined = c[f.tab]
  const todosMarcados = filas.length > 0 && marcados.length === filas.length

  // Siguiente reporte de la lista (si el actual ya salió del filtro al decidir, el primero que queda)
  const idxActual = filas.findIndex((x) => x.id === f.item)
  const siguiente = filas.length ? (idxActual >= 0 ? filas[idxActual + 1] : filas[0]) : undefined
  const actual = idxActual >= 0 ? filas[idxActual] : undefined
  // Si el reporte elegido (o el «Siguiente») cae más abajo de lo mostrado, la lista se abre hasta él
  React.useEffect(() => {
    if (idxActual >= mostrar) setMostrar(Math.ceil((idxActual + 1) / POR_TANDA) * POR_TANDA)
  }, [idxActual, mostrar])
  const visibles = filas.slice(0, mostrar)
  const restantes = filas.length - visibles.length
  const porValidar = Number(c.por_validar ?? 0)
  const filtrosActivos = [f.crew, f.pci, f.sup, f.desde, f.hasta].filter(Boolean).length
  const pestanaActual = pestanas.find((p) => p.k === f.tab) ?? pestanas[0]

  return (
    <>
      <PageHeader
        title={esSupervisor ? 'Revisión de reportes' : 'Revisión del contrato'}
        description={esSupervisor ? 'Mis cuadrillas · lo reportado por la cuadrilla, por validar o devolver.' : 'Todas las cuadrillas · validar, publicar a COVINCA u observar.'}
      />
      <PageBody className="space-y-4">
        {/* ═══ Cifras: cada una lleva a su pestaña (franja con divisores) ═══ */}
        <section aria-label="Resumen de la bandeja" className="border-border bg-border grid grid-cols-3 gap-px overflow-hidden rounded-lg border [&>*]:bg-card">
          {contadores.map((x) => {
            const t = TONO[x.tono]
            const activa = f.tab === x.tab && (esSupervisor || x.tono !== 'naranja')
            const cero = x.n != null && Number(x.n) === 0
            return (
              <button key={x.t} type="button" onClick={() => fijar({ tab: x.tab, item: '' })} aria-pressed={activa}
                className={cn('relative flex min-h-[88px] flex-col px-3 py-3 text-left transition-colors duration-150 outline-none sm:px-5 sm:py-4',
                  'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset',
                  activa ? '!bg-surface-subtle after:bg-primary after:absolute after:inset-x-0 after:bottom-0 after:h-0.5' : 'hover:!bg-surface-subtle')}>
                <span className="flex items-center gap-2">
                  {x.tono === 'naranja' && !cero && <span aria-hidden className="bg-observado size-2 shrink-0 rounded-full" />}
                  <span className="text-text-secondary text-xs leading-4 font-medium sm:text-[13px]">{x.t}</span>
                </span>
                <span className={cn('mt-2 text-2xl leading-8 font-semibold tabular-nums sm:text-[28px]', cero ? 'text-muted-foreground' : t.texto)}>
                  {x.n == null ? '—' : fmtNumber(x.n)}
                </span>
                <span className="text-muted-foreground mt-1 hidden text-xs leading-4 sm:block">{x.pie}</span>
              </button>
            )
          })}
        </section>

        {/* ═══ Siguiente paso ═══════════════════════════════════════════ */}
        {d && !datos.isLoading && (esSupervisor ? f.tab === 'por_validar' : f.tab === 'todos') && (
          porValidar > 0 ? (
            <div className="border-info-border bg-info-bg border-l-primary flex flex-wrap items-center gap-3 rounded-md border border-l-[3px] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-5 font-semibold">
                  {fmtNumber(porValidar)} {plural(porValidar, 'reporte espera', 'reportes esperan')} tu {esSupervisor ? 'validación' : 'revisión'}
                </p>
                <p className="text-text-secondary text-[13px] leading-5">
                  Mira sus fotos Antes, Durante y Después y decide: validar SERVICON o devolver al jefe con un motivo.
                </p>
              </div>
              {siguiente && !f.item && (
                <Button className="min-h-11 w-full sm:min-h-9 sm:w-auto" onClick={() => fijar({ item: filas[0].id })}>
                  Revisar el primero <ArrowRight className="size-4" />
                </Button>
              )}
            </div>
          ) : !filtrosActivos && !f.q ? (
            <div className="bg-success-bg border-success-border border-l-success flex items-center gap-3 rounded-md border border-l-[3px] px-4 py-3">
              <p className="text-[13px] font-medium">Al día: no hay reportes esperando tu {esSupervisor ? 'validación' : 'revisión'}.</p>
            </div>
          ) : null
        )}

        {/* ═══ Pestañas + filtros ═══════════════════════════════════════ */}
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="Pestañas de la bandeja"
            mode="tabs"
            fill
            value={f.tab}
            onChange={(k) => fijar({ tab: k, item: '' })}
            optionClassName="px-2 sm:px-3.5 [&>svg]:hidden sm:[&>svg]:block"
            options={pestanas.map((p) => {
              const n = c[p.k] as number | undefined
              return { value: p.k, label: p.t, icon: p.i, count: n != null && Number(n) > 0 ? fmtNumber(n) : undefined }
            })}
          />
          <Button variant="outline" className="min-h-11 lg:hidden" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros}>
            <SlidersHorizontal className="size-4" />Filtros{filtrosActivos ? ` · ${filtrosActivos}` : ''}
            <ChevronDown className={cn('size-4 transition-transform', verFiltros && 'rotate-180')} />
          </Button>
          <div className="relative min-w-0 flex-1 basis-56">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} sugerencias={sugerencias} className="h-11 pl-9 sm:h-9" aria-label="Buscar"
              placeholder={esSupervisor ? 'Buscar por PCI, ítem, actividad o progresiva...' : 'Buscar PCI, ítem, cuadrilla o progresiva...'} />
          </div>
        </div>

        <div className={cn('bg-card grid-cols-2 items-end gap-3 rounded-lg border border-border p-3 lg:flex lg:flex-wrap lg:p-3.5', verFiltros ? 'grid' : 'hidden lg:flex')}>
          <Filtro icono={Users} valor={f.crew} cambiar={(v) => fijar({ crew: v, item: '' })} todos="Cuadrilla: Todas"
            opciones={(d?.cuadrillas ?? []).map((x: any) => ({ v: x.id, t: x.nombre ?? x.codigo }))} />
          {!esSupervisor && (
            <Filtro icono={HardHat} valor={f.sup} cambiar={(v) => fijar({ sup: v, item: '' })} todos="Supervisor: Todos"
              opciones={(d?.supervisores ?? []).map((x: any) => ({ v: x.id, t: x.nombre }))} />
          )}
          <Filtro icono={MapPin} valor={f.pci} cambiar={(v) => fijar({ pci: v, item: '' })} todos="PCI: Todos"
            opciones={(d?.pcis ?? []).map((x: any) => ({ v: x.id, t: pciCorto(x.codigo) }))} />
          <label className="col-span-1 block min-w-0 text-xs"><span className="text-muted-foreground mb-1 flex items-center gap-1"><Calendar className="size-3.5" />Desde</span>
            <Input type="date" value={f.desde} onChange={(e) => fijar({ desde: e.target.value, item: '' })} className="h-11 lg:h-9" /></label>
          <label className="col-span-1 block min-w-0 text-xs"><span className="text-muted-foreground mb-1 flex items-center gap-1"><Calendar className="size-3.5" />Hasta</span>
            <Input type="date" value={f.hasta} onChange={(e) => fijar({ hasta: e.target.value, item: '' })} className="h-11 lg:h-9" /></label>
          {filtrosActivos > 0 && (
            <Button variant="ghost" className="text-primary col-span-2 min-h-11 lg:min-h-9" onClick={() => fijar({ crew: '', pci: '', sup: '', desde: '', hasta: '', item: '' })}>
              <X className="size-4" />Quitar filtros
            </Button>
          )}
        </div>

        {datos.error && <p className="text-destructive text-[13px]">No se pudo cargar: {mensajeAmigable(datos.error)}</p>}

        {/* ═══ Lista + ficha de decisión ════════════════════════════════ */}
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_440px]">
          <section aria-labelledby="titulo-lista" className="bg-card min-w-0 overflow-hidden rounded-lg border border-border">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <h2 id="titulo-lista" className="sigov-titulo text-sm font-semibold">
                  {esSupervisor ? 'Reportes recibidos' : 'Reportes disponibles'} · {pestanaActual.t}
                </h2>
                <p className="text-muted-foreground text-[13px]">
                  {esSupervisor ? `${fmtNumber(filas.length)} ${filas.length === 1 ? 'reporte' : 'reportes'}`
                    : `${fmtNumber(filas.length)} de ${fmtNumber(c.todos ?? 0)} reportes`}
                  {total != null && total > filas.length ? ` · se muestran los ${filas.length} más recientes` : ''}
                </p>
              </div>
              {puedePublicar && (
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <Button size="sm" variant="outline" className="min-h-11 flex-1 sm:min-h-8 sm:flex-none" disabled={!filas.length}
                    onClick={() => setMarcados(todosMarcados ? [] : filas.map((x) => x.id))}>
                    {todosMarcados ? 'Quitar selección' : 'Seleccionar todos'}
                  </Button>
                  <Button size="sm" className="min-h-11 flex-1 sm:min-h-8 sm:flex-none" disabled={!marcados.length} loading={publicando} onClick={publicarVarios}>
                    <Send className="size-4" />Publicar a COVINCA{marcados.length ? ` (${marcados.length})` : ''}
                  </Button>
                </div>
              )}
            </header>
            {datos.isLoading ? <div className="p-4"><SkeletonList rows={6} /></div> : filas.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <ClipboardList className="text-muted-foreground size-4" aria-hidden />
                <p className="text-[13px] font-medium">Sin reportes en este filtro.</p>
                {(filtrosActivos > 0 || f.q) && <p className="text-muted-foreground text-[13px]">Prueba quitando filtros o cambiando la búsqueda.</p>}
              </div>
            ) : (
              <>
              <ul className="sigov-escalonado divide-y divide-border">
                {visibles.map((x) => {
                  const sel = f.item === x.id
                  const chip = CHIP[x.grupo] ?? CHIP.por_validar
                  const faltan = [x.antes > 0 ? null : 'Antes', x.durante > 0 ? null : 'Durante', x.despues > 0 ? null : 'Después'].filter(Boolean) as string[]
                  const cuadrilla = x.cuadrilla_nombre ?? x.cuadrilla
                  return (
                    <li key={x.id} id={'fila-' + x.id}
                      className={cn('relative flex scroll-mt-24 items-stretch transition-colors', sel ? 'bg-info-bg' : 'hover:bg-surface-subtle')}>
                      
                      {puedePublicar && (
                        <label className="flex min-w-11 cursor-pointer items-center justify-center pl-3">
                          <input type="checkbox" className="accent-primary size-5" aria-label={`Elegir ítem ${x.item}`}
                            checked={marcados.includes(x.id)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, x.id] : marcados.filter((m) => m !== x.id))} />
                        </label>
                      )}
                      <button type="button" onClick={() => fijar({ item: sel ? '' : x.id })} aria-pressed={sel}
                        className={cn('flex min-w-0 flex-1 items-center gap-3 py-3 pr-3 text-left outline-none focus-visible:bg-surface-subtle', puedePublicar ? 'pl-1' : 'pl-4')}>
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <strong className="text-sm leading-5">Ítem {x.item}</strong>
                            <span className="text-muted-foreground text-[13px]">{pciCorto(x.pci_code)}</span>
                            {cuadrilla && <span className="border-neutral-border bg-neutral-bg text-neutral-ink rounded-sm border px-1.5 py-0.5 text-xs font-medium">{cuadrilla}</span>}
                            {(!esSupervisor || x.grupo !== 'por_validar') && (
                              <span className={cn('rounded-sm border px-1.5 py-0.5 text-xs leading-4 font-medium', chip.c)}>
                                {x.grupo === 'en_covinca' ? `Publicado v${x.version}` : chip.t}
                                {!esSupervisor && x.grupo === 'observados' ? ` · ${x.observado_por ?? 'SERVICON'}` : ''}
                              </span>
                            )}
                          </span>
                          <span className="text-muted-foreground line-clamp-2 block text-[13px] leading-5 sm:truncate">{x.actividad}</span>
                          <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{fmtProgresiva(x.prog_ini)}{x.prog_fin && x.prog_fin !== x.prog_ini ? ` – ${fmtProgresiva(x.prog_fin)}` : ''}</span>
                            {x.reportado && <span>Reportado {fmtRelative(x.reportado)}</span>}
                          </span>
                          {x.motivo && (
                            <span className="text-text-secondary border-l-observado block border-l-2 pl-2 text-[13px] leading-5">«{x.motivo}»</span>
                          )}
                          <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Fase t="A" titulo="Antes" n={x.antes} /><Fase t="D" titulo="Durante" n={x.durante} /><Fase t="Dp" titulo="Después" n={x.despues} />
                            {faltan.length > 0 && (
                              <span className="text-warning-ink inline-flex items-center gap-1 text-xs font-medium"><Camera className="size-3.5" />Falta {faltan.join(', ')}</span>
                            )}
                          </span>
                        </span>
                        <span className={cn('hidden h-9 min-w-24 shrink-0 items-center justify-center rounded-lg border px-3 text-[13px] font-semibold sm:inline-flex',
                          sel ? 'border-primary bg-primary text-primary-foreground' : 'text-primary border-border bg-card')}>
                          {sel ? 'Revisando' : 'Revisar'}
                        </span>
                        <ChevronRight className={cn('size-5 shrink-0 sm:hidden', sel ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {restantes > 0 && (
                <div className="border-border bg-surface-subtle/60 flex flex-col items-center gap-1.5 border-t px-4 py-3">
                  <Button variant="outline" className="sigov-chip min-h-11 px-5 lg:min-h-9" onClick={() => setMostrar((m) => m + POR_TANDA)}
                    aria-label={`Ver ${Math.min(POR_TANDA, restantes)} reportes más de ${restantes} restantes`}>
                    <ChevronDown className="size-4" />Ver más
                    <span className="sigov-chip-cuenta">{fmtNumber(restantes)} restantes</span>
                  </Button>
                  <p className="text-muted-foreground text-xs">Mostrando {fmtNumber(visibles.length)} de {fmtNumber(filas.length)}</p>
                </div>
              )}
              </>
            )}
          </section>

          {/* La ficha queda fija a la vista y se desplaza sola (26/12): fotos, descarga y decisión
              sin bajar por toda la lista */}
          <div ref={fichaRef} className="min-w-0 scroll-mt-24 space-y-3 xl:sticky xl:top-20 xl:max-h-[calc(var(--vh)_*_100_-_6rem)] xl:overflow-y-auto xl:overscroll-contain xl:pr-1">
            {f.item ? (
              <>
                <div className="bg-card flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 xl:sticky xl:top-0 xl:z-10 xl:shadow-[0_6px_12px_-10px_rgb(15_27_45/.35)]">
                  <Button size="sm" variant="ghost" className="min-h-11 lg:hidden" onClick={volverALista}><ArrowLeft className="size-4" />Volver a la lista</Button>
                  <p className="text-muted-foreground hidden min-w-0 flex-1 text-[13px] lg:block">
                    {actual ? <>Revisando <strong className="text-foreground">ítem {actual.item}</strong> · {idxActual + 1} de {filas.length}</> : 'Revisando el reporte elegido'}
                  </p>
                  <span className="flex-1 lg:hidden" />
                  {siguiente && siguiente.id !== f.item && (
                    <Button size="sm" variant="outline" className="min-h-11 lg:min-h-8" onClick={() => fijar({ item: siguiente.id })}>
                      Siguiente <ChevronRight className="size-4" />
                    </Button>
                  )}
                </div>
                <RevisionRapida key={f.item} itemId={f.item} />
              </>
            ) : (
              <div className="bg-card rounded-lg border border-dashed border-border p-5">
                <p className="text-sm font-semibold">Cómo revisar un reporte</p>
                <ol className="text-muted-foreground mt-3 space-y-2.5 text-[13px]">
                  {[
                    'Elige un reporte de la lista (o «Revisar el primero»).',
                    'Comprueba sus fotos Antes, Durante y Después y la progresiva.',
                    esSupervisor ? 'Valida SERVICON o devuélvelo al jefe con el motivo.' : 'Valida, observa o publica a COVINCA.',
                  ].map((t, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="text-foreground w-4 shrink-0 font-semibold tabular-nums">{i + 1}.</span>
                      <span className="leading-5">{t}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      </PageBody>
    </>
  )
}

function Fase({ t, titulo, n }: { t: string; titulo: string; n: number }) {
  const ok = n > 0
  return (
    <span title={ok ? `${titulo}: ${n} foto(s)` : `${titulo}: falta`} aria-label={ok ? `${titulo}: ${n} foto(s)` : `${titulo}: falta`}
      className={cn('inline-flex min-w-9 items-center justify-center rounded-sm border px-1.5 py-0.5 text-xs font-medium',
        ok ? 'border-success-border bg-success-bg text-success-ink' : 'border-warning-border bg-warning-bg text-warning-ink')}>{t}{ok ? ' ✓' : ' –'}</span>
  )
}

function Filtro({ icono: I, valor, cambiar, todos, opciones }: { icono: LucideIcon; valor: string; cambiar: (v: string) => void; todos: string; opciones: { v: string; t: string }[] }) {
  return (
    <Select value={valor || '__t'} onValueChange={(v) => cambiar(v === '__t' ? '' : v)}>
      <SelectTrigger className={cn('h-11 w-full min-w-0 lg:h-9 lg:w-auto lg:min-w-44', valor && 'border-primary/50 text-primary')}>
        <I className="text-muted-foreground size-3.5" /><SelectValue />
      </SelectTrigger>
      <SelectContent><SelectItem value="__t">{todos}</SelectItem>
        {opciones.map((o) => <SelectItem key={o.v} value={o.v}>{o.t}</SelectItem>)}</SelectContent>
    </Select>
  )
}
