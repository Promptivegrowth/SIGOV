'use client'

import { coincideBusqueda } from '@/lib/busqueda'
import { metradoPorUnidad, textoPorUnidad, totalUnico } from '@/lib/metrados'
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import {
  HardHat, Plus, Camera, CircleCheck, ChevronRight,
  CloudUpload, Users, CalendarDays, Sun, Cloudy, Wind, Search,
  ShieldCheck, ClipboardCheck,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { StatCard, StatStrip } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { SkeletonList, SkeletonStatStrip } from '@/components/ui/skeleton'
import { BandejaPartes } from '@/components/campo/bandeja-partes'
import { EmptyState, rangeFromPreset, DATE_PRESETS, type DatePresetKey } from '@/components/shared/misc'
import { useEstadoDeSesion, usePosicionDeSesion } from '@/lib/hooks/use-estado-sesion'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { WORK_ORDER_STATUS } from '@/lib/constants'
import { cn, fmtDate, fmtNumber, fmtRelative, toISODate } from '@/lib/utils'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

export function CampoClient() {
  const { service, crew, role, can, profile, hasModule } = useSession()
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])
  // Filtros conservados al abrir un parte y volver (ronda 5, VIS-01)
  const [status, setStatus] = useEstadoDeSesion('campo:estado:' + service.id, 'todos')
  const [q, setQ] = useEstadoDeSesion('campo:q:' + service.id, '')
  const [crewFilter, setCrewFilter] = useEstadoDeSesion('campo:cuadrilla:' + service.id, 'todas')
  // CP-04: desde la ficha de «Mis cuadrillas» llega ?crew= ya elegido
  const crewDeEnlace = useSearchParams().get('crew')
  React.useEffect(() => { if (crewDeEnlace) setCrewFilter(crewDeEnlace) }, [crewDeEnlace, setCrewFilter])
  const [preset, setPreset] = useEstadoDeSesion<DatePresetKey>('campo:rango:' + service.id, '30d')
  const range = React.useMemo(() => rangeFromPreset(preset), [preset])

  const isField = role === 'jefe_cuadrilla'
  // ROL02: Supervisor, Residente y Administrador trabajan desde la bandeja de revisión
  const esBandeja = ['supervisor', 'residente', 'admin'].includes(role)
  const today = toISODate(new Date())

  // CP-03: el selector solo ofrece las cuadrillas del alcance del rol
  const crews = useCuadrillasDelAlcance('id, code, name, color, supervisor_id, sectores, profiles:supervisor_id(full_name)')

  const orders = useQuery({
    queryKey: ['work-orders', service.id, crew?.id, isField, range.from, range.to, crewFilter],
    queryFn: async () => {
      let query = sb
        .from('work_orders')
        .select('*, crews(id, name, color), work_entries(count), profiles:created_by(full_name)')
        .eq('service_id', service.id)
        .is('deleted_at', null)
        .gte('work_date', range.from)
        .lte('work_date', range.to)
        .order('work_date', { ascending: false })
        .limit(150)
      if (isField && crew) query = query.eq('crew_id', crew.id)
      else if (crewFilter !== 'todas') query = query.eq('crew_id', crewFilter)
      const { data } = await query
      return data ?? []
    },
  })

  const stats = useQuery({
    queryKey: ['campo-stats', service.id, crew?.id, range.from, range.to, crewFilter],
    queryFn: async () => {
      const from = toISODate(new Date(Date.now() - 30 * 86400000))
      // ADM-01: «por validar» con el mismo rango y cuadrilla que la bandeja, y aparte el total
      let enFiltro = sb.from('work_orders').select('id', { count: 'exact', head: true })
        .eq('service_id', service.id).eq('status', 'enviado').is('deleted_at', null)
        .gte('work_date', range.from).lte('work_date', range.to)
      if (!isField && crewFilter !== 'todas') enFiltro = enFiltro.eq('crew_id', crewFilter)
      const [entries, evidences, pending, pendientesFiltro] = await Promise.all([
        // Ronda 6 (REP-05): con la unidad, para no sumar m³ con und
        sb.from('v_work_entries').select('quantity, unit_symbol', { count: 'exact' })
          .eq('service_id', service.id).gte('created_at', from),
        sb.from('evidences').select('id', { count: 'exact', head: true })
          .eq('service_id', service.id).is('deleted_at', null).gte('taken_at', from),
        sb.from('work_orders').select('id', { count: 'exact', head: true })
          .eq('service_id', service.id).eq('status', 'enviado').is('deleted_at', null),
        enFiltro,
      ])
      const porUnidad = metradoPorUnidad(entries.data ?? [], (r: any) => r.quantity, (r: any) => r.unit_symbol)
      return {
        registros: entries.count ?? 0,
        porUnidad,
        evidencias: evidences.count ?? 0,
        porValidar: pendientesFiltro.count ?? 0,
        porValidarTotal: pending.count ?? 0,
      }
    },
  })

  usePosicionDeSesion('campo:' + service.id, !orders.isLoading)

  const todayOrder = (orders.data ?? []).find(
    (o: any) => o.work_date === today && (!isField || o.crew_id === crew?.id)
  )

  // Sugerencias del buscador: cuadrillas y fechas de los partes cargados
  const sugerenciasPartes = React.useMemo(() => sugerir(
    (orders.data ?? []).flatMap((o: any) => [o.crews?.name, o.crews?.code]),
    (orders.data ?? []).map((o: any) => o.work_date && fmtDate(o.work_date)),
  ), [orders.data])

  const filtered = (orders.data ?? []).filter((o: any) => {
    if (status !== 'todos' && o.status !== status) return false
    // Ronda 7 (R7-REP-08): misma búsqueda que la bandeja y el Centro de reportes (30/11/2026 o 2026-11-30)
    return coincideBusqueda(q, [o.crews?.name, o.crews?.code], [o.work_date])
  })

  const createToday = async () => {
    if (!crew) return toast.error('Tu usuario no tiene una cuadrilla asignada')
    const { data, error } = await sb
      .from('work_orders')
      .insert({
        service_id: service.id,
        crew_id: crew.id,
        work_date: today,
        status: 'borrador',
        created_by: profile.id,
      })
      .select('id')
      .single()
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Parte diario creado')
    qc.invalidateQueries({ queryKey: ['work-orders'] })
    window.location.href = `/campo/${data.id}`
  }

  return (
    <>
      <PageHeader
        icon={HardHat}
        title={isField ? 'Mi trabajo en campo' : esBandeja ? 'Reporte diario' : 'Ejecución en campo'}
        description={
          isField
            ? 'Registra actividades, metrados y evidencia fotográfica. Funciona sin conexión: todo se guarda en el dispositivo y se envía al recuperar señal.'
            : esBandeja ? 'Revisar la ejecución y las fotos sin volver a registrar el trabajo.' : 'Partes diarios enviados por las cuadrillas, con su ejecución y evidencia georreferenciada.'
        }
        actions={
          isField && (
            <>
              {/* Lo previo al frente: el ATS y el checklist se llenan antes de
                  empezar, así que se llega a ellos desde aquí en un toque. */}
              {hasModule('ssoma') && (
                <>
                  <Button variant="outline" asChild>
                    <Link href="/ssoma?nuevo=ats">
                      <ShieldCheck className="size-4" />
                      ATS
                    </Link>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link href="/ssoma?nuevo=checklist">
                      <ClipboardCheck className="size-4" />
                      Checklist
                    </Link>
                  </Button>
                </>
              )}
              {!todayOrder && (
                <Button size="lg" onClick={createToday}>
                  <Plus className="size-4" />
                  Abrir parte de hoy
                </Button>
              )}
            </>
          )
        }
      />

      <PageBody className="space-y-5">
        {/* Parte de hoy — acceso directo para campo */}
        {isField && todayOrder && (
          <Link
            href={`/campo/${todayOrder.id}`}
            className="bg-card hover:bg-surface-subtle focus-visible:ring-ring group flex min-h-16 items-center gap-4 rounded-lg border border-border px-4 py-3 transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
          >
            <HardHat aria-hidden className="text-muted-foreground size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-text-secondary text-[13px] leading-4 font-medium">
                Parte de hoy · {fmtDate(today, 'long')}
              </p>
              <p className="mt-1 truncate text-base leading-6 font-semibold">{todayOrder.crews?.name}</p>
              <p className="text-muted-foreground text-xs leading-4 tabular-nums">
                {todayOrder.work_entries?.[0]?.count ?? 0} registros ·{' '}
                {WORK_ORDER_STATUS[todayOrder.status as keyof typeof WORK_ORDER_STATUS].label}
              </p>
            </div>
            <span className="text-primary flex shrink-0 items-center gap-1 text-sm font-medium">
              <span className="hidden sm:inline">Abrir parte</span>
              <ChevronRight aria-hidden className="size-4" />
            </span>
          </Link>
        )}

        {/* KPIs: lo que espera revisión primero (rediseño 22/12) */}
        {stats.isLoading ? (
          <SkeletonStatStrip cells={3} columnas={3} />
        ) : (() => {
          const pu = stats.data?.porUnidad ?? []
          const u = totalUnico(pu)
          const porValidar = stats.data?.porValidar ?? 0
          const kpiValidar = (
            <Cifra key="validar" etiqueta={esBandeja ? 'Por revisar (en el filtro)' : 'Partes por validar (en el filtro)'} icono={CloudUpload}
              tono={porValidar ? 'ambar' : 'gris'} valor={fmtNumber(porValidar)}
              pie={`${DATE_PRESETS.find((p) => p.key === preset)?.label ?? ''} · ${crewFilter === 'todas' ? 'todas las cuadrillas' : (crews.data ?? []).find((c: any) => c.id === crewFilter)?.name ?? 'cuadrilla'}`} />
          )
          const resto = [
            <Cifra key="reg" etiqueta="Registros (30 días)" icono={HardHat} tono="azul" valor={fmtNumber(stats.data?.registros ?? 0)} />,
            // Ronda 6 (REP-05): un solo número solo si todo es de la misma unidad; si no, subtotales por unidad
            u
              ? <Cifra key="met" etiqueta="Metrado ejecutado (30 días)" icono={CircleCheck} tono="verde" valor={fmtNumber(u.valor, Number.isInteger(u.valor) ? 0 : 2)} unidad={u.unidad} />
              : <Cifra key="met" etiqueta="Unidades de metrado (30 días)" icono={CircleCheck} tono="verde" valor={fmtNumber(pu.length)} pie={pu.length ? textoPorUnidad(pu) : 'Sin metrados'} />,
            <Cifra key="ev" etiqueta="Evidencias (30 días)" icono={Camera} tono="azul" valor={fmtNumber(stats.data?.evidencias ?? 0)} />,
          ]
          return (
            <StatStrip aria-label="Cifras del periodo" movil={2} columnas={3}>
              {esBandeja ? [kpiValidar, ...resto] : [...resto, kpiValidar]}
            </StatStrip>
          )
        })()}
        {!!stats.data && stats.data.porValidarTotal > stats.data.porValidar && (
          <p className="bg-warning-bg border-sem-ambar flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border-l-[3px] px-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1">Hay {stats.data.porValidarTotal - stats.data.porValidar} {stats.data.porValidarTotal - stats.data.porValidar === 1 ? 'parte' : 'partes'} por validar fuera de este rango o cuadrilla ({stats.data.porValidarTotal} en total).</span>
            <button className="text-primary min-h-11 font-medium underline underline-offset-2 sm:min-h-0" onClick={() => { setPreset('ytd'); setCrewFilter('todas') }}>Ver «Este año» y todas las cuadrillas</button>
          </p>
        )}

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 sm:max-w-xs sm:flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input placeholder="Buscar cuadrilla o fecha…" aria-label="Buscar cuadrilla o fecha" sugerencias={sugerenciasPartes} value={q} onChange={(e) => setQ(e.target.value)} className="h-11 pl-9 sm:h-9" />
          </div>
          {!esBandeja && <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-11 min-w-0 flex-1 sm:h-9 sm:w-44 sm:flex-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los estados</SelectItem>
              {Object.entries(WORK_ORDER_STATUS).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>}
          {!isField && (
            <Select value={crewFilter} onValueChange={setCrewFilter}>
              <SelectTrigger className="h-11 min-w-0 flex-1 sm:h-9 sm:w-52 sm:flex-none"><SelectValue placeholder="Cuadrilla" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas las cuadrillas</SelectItem>
                {(crews.data ?? []).map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {/* Mismos rangos que DateRangeTabs, con toques de 44 px en el celular */}
          <div role="tablist" aria-label="Rango de fechas" className="bg-surface-subtle grid w-full grid-cols-4 gap-0.5 rounded-md border border-border p-0.5 sm:inline-flex sm:h-9 sm:w-auto">
            {DATE_PRESETS.map((p) => (
              <button key={p.key} role="tab" aria-selected={preset === p.key} onClick={() => setPreset(p.key)}
                className={cn('min-h-11 rounded-sm border px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 sm:min-h-0',
                  preset === p.key ? 'bg-card border-border text-foreground' : 'text-text-secondary hover:text-foreground border-transparent')}>
                {p.label}
              </button>
            ))}
          </div>
          {!esBandeja && <span className="text-muted-foreground text-[12px] tabular-nums sm:ml-auto">
            {filtered.length} de {orders.data?.length ?? 0} partes
          </span>}
        </div>

        {/* Lista de partes */}
        {esBandeja ? (
          <BandejaPartes desde={range.from} hasta={range.to} crewFilter={crewFilter} crews={crews.data ?? []} q={q} />
        ) : orders.isLoading ? (
          <SkeletonList rows={6} />
        ) : !filtered.length ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState
                icon={HardHat}
                title="Sin partes diarios"
                description={isField ? 'Abre el parte de hoy para empezar a registrar tu trabajo.' : 'Aún no hay partes enviados por las cuadrillas.'}
                action={isField && <Button variant="outline" onClick={createToday}><Plus className="size-4" />Abrir parte de hoy</Button>}
              />
            </CardContent>
          </Card>
        ) : (
          <ul className="bg-card divide-y divide-border overflow-hidden rounded-lg border border-border">
            {filtered.map((o: any) => {
              const st = WORK_ORDER_STATUS[o.status as keyof typeof WORK_ORDER_STATUS]
              return (
                <li key={o.id}>
                  <Link
                    href={`/campo/${o.id}`}
                    className="hover:bg-surface-subtle focus-visible:ring-ring group flex min-h-16 items-center gap-3.5 px-4 py-3 transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <span className="border-border flex size-12 shrink-0 flex-col items-center justify-center rounded-md border">
                      <span className="text-base leading-none font-semibold tabular-nums">
                        {new Date(`${o.work_date}T12:00:00`).getDate()}
                      </span>
                      <span className="text-muted-foreground mt-0.5 text-xs leading-none">
                        {new Date(`${o.work_date}T12:00:00`).toLocaleDateString('es-PE', { month: 'short' })}
                      </span>
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 items-center gap-2 text-[14px] font-semibold">
                        {o.crews?.color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: o.crews.color }} />}
                        <span className="max-sm:line-clamp-2 sm:truncate">{o.crews?.name ?? 'Cuadrilla'}</span>
                      </p>
                      <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px]">
                        <span className="flex items-center gap-1">
                          <CalendarDays className="size-3" />
                          {/* El recuadro ya dice día y mes: aquí basta el día de la semana */}
                          <span className="capitalize sm:hidden">{new Date(`${o.work_date}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long' })}</span>
                          <span className="max-sm:hidden">{fmtDate(o.work_date, 'long')}</span>
                        </span>
                        <span>{o.work_entries?.[0]?.count ?? 0} {(o.work_entries?.[0]?.count ?? 0) === 1 ? 'registro' : 'registros'}</span>
                        {o.weather && (
                          <span className="flex items-center gap-1">
                            <WeatherIcon w={o.weather} />
                            {o.weather}
                          </span>
                        )}
                        {o.headcount && (
                          <span className="flex items-center gap-1">
                            <Users className="size-3" />
                            {o.headcount}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge variant={st.variant}>{st.label}</Badge>
                      {o.reviewed_at && (
                        <span className="text-muted-foreground hidden text-[12px] sm:inline">
                          revisado {fmtRelative(o.reviewed_at)}
                        </span>
                      )}
                    </div>

                    <ChevronRight className="text-muted-foreground group-hover:text-primary size-4 shrink-0 transition-colors" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </PageBody>
    </>
  )
}

function WeatherIcon({ w }: { w: string }) {
  const s = w.toLowerCase()
  if (s.includes('despej')) return <Sun className="size-3" />
  if (s.includes('vent')) return <Wind className="size-3" />
  return <Cloudy className="size-3" />
}

type TonoCifra = 'azul' | 'verde' | 'ambar' | 'gris'

/** Cifra del periodo: una celda de la franja de indicadores (DESIGN.md). El
 *  tono y el ícono se aceptan pero ya no se pintan: ninguna cifra es un
 *  incumplimiento. */
function Cifra({ etiqueta, valor, unidad, pie }: {
  etiqueta: string; icono?: React.ComponentType<{ className?: string }>; tono?: TonoCifra; valor: string; unidad?: string; pie?: string
}) {
  return <StatCard label={etiqueta} value={valor} unit={unidad} hint={pie} />
}
