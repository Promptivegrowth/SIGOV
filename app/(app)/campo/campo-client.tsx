'use client'

import { coincideBusqueda } from '@/lib/busqueda'
import { metradoPorUnidad, textoPorUnidad, totalUnico } from '@/lib/metrados'
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  HardHat, Plus, Camera, CircleCheck, Clock, ChevronRight,
  CloudUpload, Users, CalendarDays, Sun, Cloudy, Wind, Search,
  ShieldCheck, ClipboardCheck,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { SkeletonList, SkeletonKpi } from '@/components/ui/skeleton'
import { BandejaPartes } from '@/components/campo/bandeja-partes'
import { EmptyState, DateRangeTabs, rangeFromPreset, DATE_PRESETS, type DatePresetKey } from '@/components/shared/misc'
import { StatCard } from '@/components/shared/stat-card'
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
        title={isField ? 'Mi trabajo en campo' : esBandeja ? 'Reporte Diario' : 'Ejecución en campo'}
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
                <Button variant="accent" size="lg" onClick={createToday}>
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
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <Link
              href={`/campo/${todayOrder.id}`}
              className="bg-brand-gradient group relative block overflow-hidden rounded-2xl p-5 text-white shadow-lg"
            >
              <div className="bg-mesh absolute inset-0 opacity-50" />
              <div className="relative flex items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
                  <HardHat className="size-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium tracking-wider text-white/60 uppercase">
                    Parte de hoy · {fmtDate(today, 'long')}
                  </p>
                  <p className="mt-0.5 text-[17px] font-bold">{todayOrder.crews?.name}</p>
                  <p className="text-[12.5px] text-white/70">
                    {todayOrder.work_entries?.[0]?.count ?? 0} registros ·{' '}
                    {WORK_ORDER_STATUS[todayOrder.status as keyof typeof WORK_ORDER_STATUS].label}
                  </p>
                </div>
                <ChevronRight className="size-5 shrink-0 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          </motion.div>
        )}

        {/* KPIs */}
        {stats.isLoading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonKpi key={i} />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard index={0} label="Registros (30 días)" value={stats.data?.registros ?? 0} icon={HardHat} tone="primary" />
            {/* Ronda 6 (REP-05): un solo número solo si todo es de la misma unidad; si no, subtotales por unidad */}
            {(() => {
              const pu = stats.data?.porUnidad ?? []
              const u = totalUnico(pu)
              return u
                ? <StatCard index={1} label="Metrado ejecutado (30 días)" value={u.valor} unit={u.unidad} decimals={Number.isInteger(u.valor) ? 0 : 2} icon={CircleCheck} tone="success" />
                : <StatCard index={1} label="Unidades de metrado (30 días)" value={pu.length} icon={CircleCheck} tone="success" hint={pu.length ? textoPorUnidad(pu) : 'Sin metrados'} />
            })()}
            <StatCard index={2} label="Evidencias (30 días)" value={stats.data?.evidencias ?? 0} icon={Camera} tone="info" />
            <StatCard index={3} label="Partes por validar (en el filtro)" value={stats.data?.porValidar ?? 0} icon={CloudUpload} tone={stats.data?.porValidar ? 'warning' : 'default'}
              hint={`${DATE_PRESETS.find((p) => p.key === preset)?.label ?? ''} · ${crewFilter === 'todas' ? 'todas las cuadrillas' : (crews.data ?? []).find((c: any) => c.id === crewFilter)?.name ?? 'cuadrilla'}`} />
          </div>
        )}
        {!!stats.data && stats.data.porValidarTotal > stats.data.porValidar && (
          <p className="bg-warning/10 text-warning flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-[12.5px]">
            Hay {stats.data.porValidarTotal - stats.data.porValidar} {stats.data.porValidarTotal - stats.data.porValidar === 1 ? 'parte' : 'partes'} por validar fuera de este rango o cuadrilla ({stats.data.porValidarTotal} en total).
            <button className="font-semibold underline" onClick={() => { setPreset('ytd'); setCrewFilter('todas') }}>Ver «Este año» y todas las cuadrillas</button>
          </p>
        )}

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative max-w-xs flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
            <Input placeholder="Buscar cuadrilla o fecha…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          {!esBandeja && <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-44">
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
              <SelectTrigger className="w-48"><SelectValue placeholder="Cuadrilla" /></SelectTrigger>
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
          <DateRangeTabs value={preset} onChange={setPreset} />
          {!esBandeja && <span className="text-muted-foreground ml-auto text-[12px] tabular-nums">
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
                action={isField && <Button variant="accent" onClick={createToday}><Plus className="size-4" />Abrir parte de hoy</Button>}
              />
            </CardContent>
          </Card>
        ) : (
          <ul className="stagger space-y-2">
            {filtered.map((o: any) => {
              const st = WORK_ORDER_STATUS[o.status as keyof typeof WORK_ORDER_STATUS]
              return (
                <li key={o.id}>
                  <Link
                    href={`/campo/${o.id}`}
                    className="bg-card group flex items-center gap-3.5 rounded-xl border border-border p-3.5 transition-all hover:border-primary/40 hover:shadow-sm"
                  >
                    <span
                      className="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg text-white"
                      style={{ background: o.crews?.color ?? 'var(--primary)' }}
                    >
                      <span className="text-[15px] font-bold leading-none tabular-nums">
                        {new Date(`${o.work_date}T12:00:00`).getDate()}
                      </span>
                      <span className="text-[8.5px] uppercase opacity-80">
                        {new Date(`${o.work_date}T12:00:00`).toLocaleDateString('es-PE', { month: 'short' })}
                      </span>
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{o.crews?.name ?? 'Cuadrilla'}</p>
                      <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px]">
                        <span className="flex items-center gap-1">
                          <CalendarDays className="size-3" />
                          {fmtDate(o.work_date, 'long')}
                        </span>
                        <span>{o.work_entries?.[0]?.count ?? 0} registros</span>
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
                      <Badge className={st.className}>{st.label}</Badge>
                      {o.reviewed_at && (
                        <span className="text-muted-foreground text-[10px]">
                          revisado {fmtRelative(o.reviewed_at)}
                        </span>
                      )}
                    </div>

                    <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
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
