'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import dynamic from 'next/dynamic'
import {
  TriangleAlert, Filter, ArrowRight, ListChecks, Camera, Users, Route,
  CalendarClock, FileDown, Plus, ClipboardList, Layers, MapPinned, ImageOff,
  ChevronDown, SlidersHorizontal,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { EmptyState, SemaforoBadge, ProgressBar } from '@/components/shared/misc'
import { Anillo } from '@/components/dashboard/anillo'
import { Kpi, Pestanas, Segmentado, Etiqueta, BarraAvance } from '@/components/pci/ux-pci'

// Recharts pesa más que el resto del tablero junto: las cifras y las tablas
// se pintan mientras los gráficos llegan.
const PciPorPlazo = dynamic(() => import('@/components/dashboard/pci-charts').then((m) => m.PciPorPlazo), {
  ssr: false,
  loading: () => <SkeletonChart />,
})
const PciTendencia = dynamic(() => import('@/components/dashboard/pci-charts').then((m) => m.PciTendencia), {
  ssr: false,
  loading: () => <SkeletonChart />,
})
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { SkeletonKpi, SkeletonChart, SkeletonList } from '@/components/ui/skeleton'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import type { LucideIcon } from 'lucide-react'
import { fmtNumber, fmtDate, toISODate, addDays, cn } from '@/lib/utils'
import { PCI_ITEM_STATUS } from '@/lib/constants'

/**
 * El tablero de PCI (lámina 5.5 de la especificación).
 *
 * Un PCI vencido es plata: el cliente descuenta por cada día de retraso.
 * Por eso lo primero que se ve no es cuántos hay, sino cuántos plazos se
 * están reventando y quién los arrastra.
 *
 * Los filtros de arriba estrechan todo el tablero a la vez —periodo, plazo,
 * tramo y cuadrilla—, porque la pregunta real nunca es «cuántos PCI hay»
 * sino «cuántos PCI de 7 días tiene la cuadrilla 2 en el tramo AQP-01».
 */

const PERIODOS = [
  { key: '30d', label: 'Últimos 30 días', dias: 30 },
  { key: '90d', label: 'Últimos 90 días', dias: 90 },
  { key: '180d', label: 'Últimos 6 meses', dias: 180 },
  { key: '365d', label: 'Último año', dias: 365 },
] as const

type PeriodoKey = (typeof PERIODOS)[number]['key']

const TODOS = '__todos__'

export function PciTableroClient() {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])

  const [periodo, setPeriodo] = React.useState<PeriodoKey>('90d')
  const [plazo, setPlazo] = React.useState<string>(TODOS)
  const [tramo, setTramo] = React.useState<string>(TODOS)
  const [cuadrilla, setCuadrilla] = React.useState<string>(TODOS)
  // Un PCI en particular: todos sus ítems, sin importar el periodo
  const [pciSel, setPciSel] = React.useState<string>(TODOS)
  // Solo presentación: pestaña visible, agrupación en el celular y filtros plegados
  const [vista, setVista] = React.useState<'resumen' | 'desglose' | 'ultimos'>('resumen')
  const [dimension, setDimension] = React.useState<'cuadrilla' | 'tramo' | 'defecto' | 'sector'>('cuadrilla')
  const [filtrosAbiertos, setFiltrosAbiertos] = React.useState(false)

  const rango = React.useMemo(() => {
    const dias = PERIODOS.find((p) => p.key === periodo)!.dias
    return { from: toISODate(addDays(new Date(), -dias)), to: toISODate(new Date()) }
  }, [periodo])

  // ── Catálogos para los filtros ─────────────────────────────────────────
  const tramos = useQuery({
    queryKey: ['tramos', service.id],
    queryFn: async () => {
      const { data } = await sb
        .from('road_sections')
        .select('id, code, name')
        .eq('service_id', service.id)
        .is('deleted_at', null)
        .eq('is_active', true)
        .order('code')
      return data ?? []
    },
    staleTime: 10 * 60_000,
  })

  const cuadrillasTodas = useCuadrillasDelAlcance('id, code, name, is_active')
  const cuadrillas = useQuery({
    queryKey: ['cuadrillas-activas-alcance', service.id, (cuadrillasTodas.data ?? []).length],
    enabled: !!cuadrillasTodas.data,
    queryFn: async () => {
      return (cuadrillasTodas.data ?? []).filter((c: any) => c.is_active)
    },
    staleTime: 10 * 60_000,
  })

  const documentos = useQuery({
    queryKey: ['pcis-tablero', service.id],
    queryFn: async () => {
      const { data } = await sb
        .from('pcis')
        .select('id, code, title')
        .eq('service_id', service.id)
        .is('deleted_at', null)
        .order('registered_on', { ascending: false })
      return data ?? []
    },
    staleTime: 5 * 60_000,
  })

  // ── El tablero completo, en un solo viaje ──────────────────────────────
  const tablero = useQuery({
    queryKey: ['pci-tablero', service.id, rango.from, rango.to, plazo, tramo, cuadrilla, pciSel],
    queryFn: async () => {
      const { data, error } = await sb.rpc('pci_tablero', {
        p_service_id: service.id,
        p_from: rango.from,
        p_to: rango.to,
        p_term: plazo === TODOS ? undefined : Number(plazo),
        p_section: tramo === TODOS ? undefined : tramo,
        p_crew: cuadrilla === TODOS ? undefined : cuadrilla,
        p_pci: pciSel === TODOS ? undefined : pciSel,
      })
      if (error) throw error
      return data as any
    },
  })

  const t = tablero.data
  const resumen = t?.resumen

  // Un PCI entra con cien ítems el mismo día, así que el conteo diario deja
  // la línea de levantamientos pegada al eje. Acumulado sí se lee: la brecha
  // entre ambas líneas es el pasivo abierto.
  const acumulado = React.useMemo(() => {
    let entran = 0
    let salen = 0
    return ((t?.tendencia ?? []) as any[]).map((d) => {
      entran += Number(d.agregados) || 0
      salen += Number(d.atendidos) || 0
      return {
        label: new Date(`${d.dia}T12:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }),
        Agregados: entran,
        Levantados: salen,
      }
    })
  }, [t])
  const conFiltro = plazo !== TODOS || tramo !== TODOS || cuadrilla !== TODOS || pciSel !== TODOS
  const pciElegido = (documentos.data ?? []).find((d: any) => d.id === pciSel)

  const limpiar = () => {
    setPciSel(TODOS)
    setPlazo(TODOS)
    setTramo(TODOS)
    setCuadrilla(TODOS)
  }

  const nFiltros = [plazo, tramo, cuadrilla, pciSel].filter((x) => x !== TODOS).length
  const periodoTxt = pciElegido ? `Todo el ${pciElegido.code}` : PERIODOS.find((p) => p.key === periodo)!.label
  const ultimos = (t?.ultimos ?? []) as any[]

  return (
    <>
      <PageHeader
        icon={TriangleAlert}
        title="Tablero de PCI"
        description="Cumplimiento, plazos y responsables de los requerimientos de OSITRAN."
        actions={
          <Button variant="outline" size="sm" asChild className="max-sm:min-h-11">
            <Link href="/pci">
              <ClipboardList className="size-3.5" />
              Ver documentos
            </Link>
          </Button>
        }
      >
        <Pestanas
          etiqueta="Secciones del tablero"
          valor={vista}
          cambiar={setVista}
          className="-mb-4 border-b-0 lg:-mb-6"
          opciones={[
            { v: 'resumen', t: 'Resumen' },
            { v: 'desglose', t: 'Responsables y zonas' },
            { v: 'ultimos', t: 'Últimos ítems', n: tablero.isLoading ? null : ultimos.length },
          ]}
        />
      </PageHeader>

      <PageBody className="space-y-4 lg:space-y-5">
        {/* ═══ Filtros: estrechan todo el tablero; plegados en el celular ═══ */}
        <section className="bg-card rounded-xl border border-border" aria-label="Filtros del tablero">
          <button
            type="button"
            onClick={() => setFiltrosAbiertos((a) => !a)}
            aria-expanded={filtrosAbiertos}
            className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left lg:hidden"
          >
            <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg"><SlidersHorizontal className="size-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold">Filtros{nFiltros > 0 && <span className="text-primary"> · {nFiltros} {nFiltros === 1 ? 'activo' : 'activos'}</span>}</span>
              <span className="text-muted-foreground block truncate text-[12.5px]">{periodoTxt}</span>
            </span>
            <ChevronDown className={cn('text-muted-foreground size-5 shrink-0 transition-transform', filtrosAbiertos && 'rotate-180')} aria-hidden />
          </button>
          <div className={cn('grid grid-cols-1 gap-3 px-4 pt-1 pb-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end lg:py-4', !filtrosAbiertos && 'max-lg:hidden')}>
            <Campo label="PCI">
              <Select value={pciSel} onValueChange={setPciSel}>
                <SelectTrigger className="w-full max-lg:h-11 lg:w-[190px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todos los PCI</SelectItem>
                  {(documentos.data ?? []).map((d: any) => (
                    <SelectItem key={d.id} value={d.id}>{d.code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            <Campo label="Periodo">
              <Select value={periodo} onValueChange={(v) => setPeriodo(v as PeriodoKey)} disabled={pciSel !== TODOS}>
                <SelectTrigger className="w-full max-lg:h-11 lg:w-[168px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PERIODOS.map((p) => (
                    <SelectItem key={p.key} value={p.key}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            <Campo label="Plazo">
              <Select value={plazo} onValueChange={setPlazo}>
                <SelectTrigger className="w-full max-lg:h-11 lg:w-[168px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todos los plazos</SelectItem>
                  {(t?.por_plazo ?? []).map((p: any) => (
                    <SelectItem key={p.plazo} value={String(p.plazo)}>
                      {p.plazo} días
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            <Campo label="Tramo">
              <Select value={tramo} onValueChange={setTramo}>
                <SelectTrigger className="w-full max-lg:h-11 lg:w-[210px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todos los tramos</SelectItem>
                  {(tramos.data ?? []).map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            <Campo label="Cuadrilla">
              <Select value={cuadrilla} onValueChange={setCuadrilla}>
                <SelectTrigger className="w-full max-lg:h-11 lg:w-[210px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todas las cuadrillas</SelectItem>
                  {(cuadrillas.data ?? []).map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>{c.code} · {c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            {conFiltro && (
              <Button variant="ghost" size="sm" onClick={limpiar} className="max-lg:min-h-11 lg:mb-0.5">
                <Filter className="size-3.5" />
                Quitar filtros
              </Button>
            )}
          </div>
        </section>

        {/* ═══ Resumen: cifras, cumplimiento, plazos y tendencia ═══════════ */}
        {vista === 'resumen' && (
          <>
            {tablero.isLoading ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => <SkeletonKpi key={i} />)}
              </div>
            ) : (
              <section aria-label="Cifras del periodo" className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Kpi
                  etiqueta={pciElegido ? `Ítems del ${pciElegido.code}` : 'Ítems en el periodo'}
                  icono={ListChecks} tono="azul"
                  valor={fmtNumber(Number(resumen?.total ?? 0))}
                  pie={pciElegido ? 'todo el PCI' : `del ${fmtDate(rango.from)} al ${fmtDate(rango.to)}`}
                />
                <Kpi etiqueta="Vencidos" icono={TriangleAlert} tono={Number(resumen?.vencidos ?? 0) > 0 ? 'rojo' : 'verde'}
                  valor={fmtNumber(Number(resumen?.vencidos ?? 0))} pie={`${fmtNumber(resumen?.por_vencer ?? 0)} por vencer`} />
                <Kpi etiqueta="Pendientes" icono={ClipboardList} tono="ambar" valor={fmtNumber(Number(resumen?.pendientes ?? 0))} pie="sin empezar" />
                <Kpi etiqueta="En atención" icono={CalendarClock} tono="info" valor={fmtNumber(Number(resumen?.en_atencion ?? 0))} pie="cuadrilla trabajando" />
                {/* OBS 8: lo que espera revisión y lo conforme, aparte */}
                <Kpi etiqueta="Por validar" icono={ListChecks} tono="info" valor={fmtNumber(Number(resumen?.levantados ?? 0))} pie="culminados, en revisión" />
                <Kpi etiqueta="Conformes COVINCA" icono={ListChecks} tono="verde" valor={fmtNumber(Number(resumen?.validados ?? 0))} pie="con la conformidad" />
                <Kpi etiqueta="Sin evidencia" icono={Camera} tono={Number(resumen?.sin_evidencia ?? 0) > 0 ? 'ambar' : 'verde'}
                  valor={fmtNumber(Number(resumen?.sin_evidencia ?? 0))} pie="abiertos y exigen foto" />
                <Kpi etiqueta="Fotos observadas" icono={ImageOff} tono={Number(resumen?.fotos_observadas ?? 0) > 0 ? 'naranja' : 'verde'}
                  valor={fmtNumber(Number(resumen?.fotos_observadas ?? 0))} pie="COVINCA pide tomarlas de nuevo" />
              </section>
            )}

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <Tarjeta titulo="% de cumplimiento" nota="Levantados sobre el total del periodo">
                {tablero.isLoading ? <SkeletonChart /> : (
                  <div className="flex items-center gap-4 sm:flex-col sm:gap-3 sm:pb-2">
                    <Anillo
                      valor={Number(resumen?.cumplimiento ?? 0)}
                      detalle={`${fmtNumber(Number(resumen?.levantados ?? 0) + Number(resumen?.validados ?? 0))}/${fmtNumber(resumen?.total ?? 0)}`}
                      tamano={150}
                      className="max-sm:hidden"
                    />
                    <Anillo
                      valor={Number(resumen?.cumplimiento ?? 0)}
                      detalle={`${fmtNumber(Number(resumen?.levantados ?? 0) + Number(resumen?.validados ?? 0))}/${fmtNumber(resumen?.total ?? 0)}`}
                      tamano={112}
                      className="shrink-0 sm:hidden"
                    />
                    <p className="text-muted-foreground text-[12.5px] leading-snug sm:text-center">
                      {Number(resumen?.vencidos ?? 0) > 0
                        ? `${fmtNumber(resumen.vencidos)} ítems pasaron su fecha límite.`
                        : 'Ningún ítem pasó su fecha límite.'}
                    </p>
                  </div>
                )}
              </Tarjeta>

              <Tarjeta titulo="PCI por plazo" nota="Cuántos se atienden y cuántos se vencen en cada plazo contractual" className="xl:col-span-2">
                {tablero.isLoading ? <SkeletonChart /> : !t?.por_plazo?.length ? (
                  <EmptyState icon={CalendarClock} title="Sin ítems en el periodo" description="Amplía el periodo o quita los filtros." className="py-10" />
                ) : (
                  <PciPorPlazo data={t.por_plazo} />
                )}
              </Tarjeta>
            </div>

            <Tarjeta titulo="Estado de atención" nota="Acumulado de ítems que entran contra los que se levantan. La distancia entre las dos líneas es lo que sigue abierto.">
              {tablero.isLoading ? <SkeletonChart /> : (
                <PciTendencia data={acumulado} />
              )}
            </Tarjeta>
          </>
        )}

        {/* ═══ Por cuadrilla, tramo, defecto y sector ═════════════════════ */}
        {vista === 'desglose' && (
          <>
            <Segmentado
              etiqueta="Agrupar los ítems por"
              valor={dimension}
              cambiar={setDimension}
              className="xl:hidden"
              opciones={[
                { v: 'cuadrilla', t: 'Cuadrilla', icono: Users },
                { v: 'tramo', t: 'Tramo', icono: Route },
                { v: 'defecto', t: 'Defecto', icono: Layers },
                { v: 'sector', t: 'Sector', icono: MapPinned },
              ]}
            />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <TablaCumplimiento
                titulo="Ítems PCI por cuadrilla"
                descripcion="Quién arrastra los requerimientos abiertos"
                icono={Users}
                className={cn(dimension !== 'cuadrilla' && 'max-xl:hidden')}
                filas={(t?.por_cuadrilla ?? []).map((f: any) => ({
                  clave: f.crew_id ?? f.cuadrilla,
                  nombre: f.cuadrilla,
                  ...f,
                }))}
                cargando={tablero.isLoading}
              />
              <TablaCumplimiento
                titulo="Ítems PCI por tramo"
                descripcion="Dónde se concentran los incumplimientos"
                icono={Route}
                className={cn(dimension !== 'tramo' && 'max-xl:hidden')}
                filas={(t?.por_tramo ?? []).map((f: any) => ({
                  clave: f.section_id ?? f.tramo,
                  nombre: f.codigo ? `${f.codigo} · ${f.tramo}` : f.tramo,
                  ...f,
                }))}
                cargando={tablero.isLoading}
              />
              {/* Por defecto y por sector: como Elvis lleva su control */}
              <TablaCumplimiento
                titulo="Ítems PCI por defecto"
                descripcion="Qué defectos no admitidos se repiten"
                icono={Layers}
                className={cn(dimension !== 'defecto' && 'max-xl:hidden')}
                filas={(t?.por_defecto ?? []).map((f: any) => ({ clave: f.defecto, nombre: f.defecto, ...f }))}
                cargando={tablero.isLoading}
              />
              <TablaCumplimiento
                titulo="Ítems PCI por sector"
                descripcion="Sector de la progresiva de cada ítem (2.1, 2.2…)"
                icono={MapPinned}
                className={cn(dimension !== 'sector' && 'max-xl:hidden')}
                filas={(t?.por_sector ?? []).map((f: any) => ({ clave: f.sector, nombre: f.sector === 'Sin sector' ? f.sector : `Sector ${f.sector}`, ...f }))}
                cargando={tablero.isLoading}
              />
            </div>
          </>
        )}

        {/* ═══ Últimos agregados ══════════════════════════════════════════ */}
        {vista === 'ultimos' && (
          <section className="bg-card overflow-hidden rounded-xl border border-border" aria-labelledby="ultimos-pci">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 id="ultimos-pci" className="text-[15px] font-semibold">Últimos PCI agregados</h2>
                <p className="text-muted-foreground text-[12.5px]">Los más recientes del periodo filtrado</p>
              </div>
              <Button variant="outline" size="sm" asChild className="max-sm:min-h-11">
                <Link href="/pci">
                  Ver todos
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            {tablero.isLoading ? (
              <div className="px-4 pb-4"><SkeletonList rows={6} /></div>
            ) : !ultimos.length ? (
              <EmptyState icon={ListChecks} title="Sin ítems" description="No hay ítems de PCI que cumplan con el filtro." className="py-10" />
            ) : (
              <>
                {/* Celular y tableta: una tarjeta por ítem */}
                <ul className="divide-y divide-border border-t border-border lg:hidden">
                  {ultimos.map((i: any) => {
                    const st = PCI_ITEM_STATUS[i.status as keyof typeof PCI_ITEM_STATUS]
                    return (
                      <li key={i.id}>
                        <Link href={`/pci/${i.pci_id ?? ''}`} className="hover:bg-secondary/40 flex flex-col gap-1.5 px-4 py-3">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[13.5px] font-semibold">{i.pci_code ?? '—'}</span>
                            <span className="text-muted-foreground text-[12.5px]">· ítem {i.item_number}</span>
                            <span className="ml-auto"><SemaforoBadge value={i.semaforo} days={i.days_left} /></span>
                          </span>
                          <span className="line-clamp-2 text-[13.5px] leading-snug">{i.description}</span>
                          <span className="text-muted-foreground text-[12px] leading-snug">
                            {i.activity_name ?? '—'} · plazo {i.term_days} d
                          </span>
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                            <span className="text-muted-foreground flex items-center gap-1"><Users className="size-3.5" />{i.crew_name ?? 'Sin asignar'}</span>
                            <span className="text-muted-foreground flex items-center gap-1"><Route className="size-3.5" />{i.section_name ?? '—'}{i.prog_start_txt ? ` · ${i.prog_start_txt}` : ''}</span>
                            <Badge variant="outline" className={cn('ml-auto text-[12px]', st?.className)}>{st?.label ?? i.status}</Badge>
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
                {/* Escritorio: tabla */}
                <div className="hidden overflow-x-auto border-t border-border lg:block">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-muted-foreground border-b border-border text-left text-[12px]">
                        <th className="px-5 py-2.5 font-medium">PCI</th>
                        <th className="px-3 py-2.5 font-medium">Requerimiento</th>
                        <th className="px-3 py-2.5 font-medium">Cuadrilla</th>
                        <th className="px-3 py-2.5 font-medium">Tramo</th>
                        <th className="px-3 py-2.5 font-medium">Vence</th>
                        <th className="px-5 py-2.5 font-medium">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ultimos.map((i: any) => (
                        <tr key={i.id} className="hover:bg-secondary/40 border-b border-border/60 last:border-0">
                          <td className="px-5 py-2.5 whitespace-nowrap">
                            <Link href={`/pci/${i.pci_id ?? ''}`} className="font-semibold hover:underline">
                              {i.pci_code ?? '—'}
                            </Link>
                            <span className="text-muted-foreground block text-[12px]">ítem {i.item_number}</span>
                          </td>
                          <td className="max-w-[320px] px-3 py-2.5">
                            <span className="block truncate">{i.description}</span>
                            <span className="text-muted-foreground block truncate text-[12px]">
                              {i.activity_name ?? '—'} · plazo {i.term_days} d
                            </span>
                          </td>
                          <td className="text-muted-foreground px-3 py-2.5">{i.crew_name ?? 'Sin asignar'}</td>
                          <td className="text-muted-foreground px-3 py-2.5">
                            {i.section_name ?? '—'}
                            {i.prog_start_txt && (
                              <span className="block text-[12px]">{i.prog_start_txt}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <SemaforoBadge value={i.semaforo} days={i.days_left} />
                          </td>
                          <td className="px-5 py-2.5">
                            <Badge
                              variant="outline"
                              className={PCI_ITEM_STATUS[i.status as keyof typeof PCI_ITEM_STATUS]?.className}
                            >
                              {PCI_ITEM_STATUS[i.status as keyof typeof PCI_ITEM_STATUS]?.label ?? i.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* ═══ Acciones rápidas ═════════════════════════════════════════ */}
        <section aria-labelledby="acciones-rapidas">
          <h2 id="acciones-rapidas" className="text-muted-foreground mb-2 px-1 text-[12.5px] font-semibold tracking-wide uppercase">
            Acciones rápidas
          </h2>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              { href: '/pci', icon: Plus, titulo: 'Registrar un PCI', detalle: 'Cargar un nuevo requerimiento del cliente' },
              { href: '/importar', icon: FileDown, titulo: 'Importar desde Excel', detalle: 'Subir el PCI tal como lo envía OSITRAN' },
              { href: '/programacion', icon: CalendarClock, titulo: 'Programar el levantamiento', detalle: 'Llevar los ítems al plan de la semana' },
              { href: '/reportes', icon: ClipboardList, titulo: 'Reporte de cumplimiento', detalle: 'Generar el sustento para el cliente' },
            ].map((a) => (
              <Link
                key={a.href + a.titulo}
                href={a.href}
                className="group bg-card hover:border-primary/40 flex min-h-16 items-start gap-3 rounded-xl border border-border p-3 transition-all hover:shadow-sm sm:p-4"
              >
                <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
                  <a.icon className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-snug font-semibold">{a.titulo}</span>
                  <span className="text-muted-foreground hidden text-[12px] leading-snug sm:block">{a.detalle}</span>
                </span>
                <ArrowRight className="text-muted-foreground mt-1 hidden size-4 shrink-0 transition-transform group-hover:translate-x-0.5 sm:block" />
              </Link>
            ))}
          </div>
        </section>
      </PageBody>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-[12px] font-medium">{label}</span>
      {children}
    </label>
  )
}

function Tarjeta({ titulo, nota, className, children }: { titulo: string; nota?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('bg-card min-w-0 rounded-xl border border-border p-4 sm:p-5', className)}>
      <h2 className="text-[15px] font-semibold">{titulo}</h2>
      {nota && <p className="text-muted-foreground mb-3 text-[12.5px] leading-snug">{nota}</p>}
      {children}
    </section>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function TablaCumplimiento({
  titulo,
  descripcion,
  icono: Icono,
  filas,
  cargando,
  className,
}: {
  titulo: string
  descripcion: string
  icono: LucideIcon
  filas: any[]
  cargando: boolean
  className?: string
}) {
  return (
    <section className={cn('bg-card min-w-0 overflow-hidden rounded-xl border border-border', className)}>
      <div className="flex items-start gap-3 px-4 py-3 sm:px-5">
        <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg"><Icono className="size-4" /></span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{titulo}</h2>
          <p className="text-muted-foreground text-[12.5px]">{descripcion}</p>
        </div>
      </div>
      {cargando ? (
        <div className="px-4 pb-4"><SkeletonList rows={5} /></div>
      ) : !filas.length ? (
        <EmptyState icon={Icono} title="Sin datos" description="No hay ítems que cumplan con el filtro." className="py-10" />
      ) : (
        <>
          {/* Celular y tableta: filas con barra */}
          <ul className="divide-y divide-border border-t border-border lg:hidden">
            {filas.map((f) => {
              const venc = Number(f.vencidos)
              return (
                <li key={f.clave} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-[13.5px] leading-snug font-medium">{f.nombre}</span>
                    {venc > 0
                      ? <Etiqueta tono="rojo">{fmtNumber(venc)} {venc === 1 ? 'vencido' : 'vencidos'}</Etiqueta>
                      : <Etiqueta tono="verde">Sin vencidos</Etiqueta>}
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <BarraAvance valor={Number(f.cumplimiento)} className="flex-1" tono={Number(f.cumplimiento) >= 100 ? 'verde' : venc > 0 ? 'rojo' : 'verde'} />
                    <span className="w-12 shrink-0 text-right text-[13px] font-semibold tabular-nums">{fmtNumber(Number(f.cumplimiento))} %</span>
                  </div>
                  <p className="text-muted-foreground mt-1 text-[12px]">{fmtNumber(f.total)} ítems · {fmtNumber(f.atendidos)} levantados</p>
                </li>
              )
            })}
          </ul>
          {/* Escritorio: tabla */}
          <div className="hidden overflow-x-auto border-t border-border lg:block">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-muted-foreground border-b border-border text-left text-[12px]">
                  <th className="px-5 py-2.5 font-medium">Nombre</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th className="px-3 py-2.5 text-right font-medium">Vencidos</th>
                  <th className="px-5 py-2.5 font-medium">% cumplimiento</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.clave} className="hover:bg-secondary/40 border-b border-border/60 last:border-0">
                    <td className="max-w-[240px] px-5 py-2.5">
                      <span className="block truncate font-medium" title={f.nombre}>{f.nombre}</span>
                      <span className="text-muted-foreground block text-[12px]">
                        {fmtNumber(f.atendidos)} levantados
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(f.total)}</td>
                    <td className={cn('px-3 py-2.5 text-right font-semibold tabular-nums', Number(f.vencidos) > 0 && 'text-destructive')}>
                      {fmtNumber(f.vencidos)}
                    </td>
                    <td className="px-5 py-2.5">
                      <ProgressBar value={Number(f.cumplimiento)} className="min-w-[110px]" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
