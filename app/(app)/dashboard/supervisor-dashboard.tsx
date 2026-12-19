'use client'

import * as React from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import {
  LayoutDashboard, Users, ClipboardCheck, TriangleAlert, Boxes, Camera,
  ArrowRight, CircleAlert, Clock, MapPin, ShieldCheck, CalendarRange, Hammer,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { EmptyState, ProgressBar } from '@/components/shared/misc'
import { SelectorDeSemana, useSemana } from '@/components/shared/semana'
import { Anillo } from '@/components/dashboard/anillo'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardAction } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useEstadoDeSesion } from '@/lib/hooks/use-estado-sesion'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'
import { FichaDeCuadrilla } from '@/components/dashboard/ficha-cuadrilla'
import { Badge } from '@/components/ui/badge'
import { SkeletonKpi, SkeletonChart, SkeletonList } from '@/components/ui/skeleton'
import { fmtNumber, fmtRelative, cn, fmtMetrado } from '@/lib/utils'
import { totalesPorUnidad, type FilaAvanceUnidad } from '@/lib/avance-unidad'

/**
 * Ronda 7 (R7-MR-03): el estado del parte junto a cada metrado. Un borrador
 * aún no se envió y lo enviado no está validado: ninguno cuenta como validado.
 */
const ESTADO_PARTE: Record<string, { label: string; className: string }> = {
  borrador:  { label: 'Borrador · sin enviar', className: 'bg-secondary text-muted-foreground border-border' },
  enviado:   { label: 'Enviado · por validar', className: 'bg-warning/15 text-warning border-warning/35' },
  observado: { label: 'Observado · por corregir', className: 'bg-destructive/10 text-destructive border-destructive/30' },
  validado:  { label: 'Validado', className: 'bg-success/12 text-success border-success/30' },
}

const MiniMap = dynamic(() => import('@/components/dashboard/mini-map').then((m) => m.MiniMap), {
  ssr: false,
  loading: () => <div className="skeleton h-[320px] rounded-xl" />,
})

/**
 * El panel del Supervisor de campo (lámina 5.2 de la especificación).
 *
 * La diferencia con el panel general no es de maquetación sino de alcance:
 * aquí solo salen las cuadrillas que el supervisor tiene a cargo. El recorte
 * lo hace la base de datos a partir de quién pregunta, no esta pantalla; si
 * viajara en la consulta, bastaría con editarla para ver las de otro.
 *
 * Y la unidad de tiempo es la semana, porque así se publica la programación.
 */

// ── Cómo se dice cada estado de cuadrilla en la tabla ─────────────────────
const ESTADO_CUADRILLA: Record<string, { label: string; className: string }> = {
  culminada:    { label: 'Culminada',    className: 'bg-success/12 text-success border-success/30' },
  en_ejecucion: { label: 'En ejecución', className: 'bg-info/12 text-info border-info/30' },
  con_retraso:  { label: 'Con retraso',  className: 'bg-warning/15 text-warning border-warning/35' },
  normal:       { label: 'En plazo',     className: 'bg-secondary text-muted-foreground border-border' },
  sin_programa: { label: 'Sin programa', className: 'bg-secondary text-muted-foreground border-border' },
}

interface FilaCuadrilla {
  crew_id: string
  code: string
  name: string
  color: string | null
  leader_name: string | null
  actividades: number
  ejecutadas: number
  avance: number
  /** Ítems de PCI sin levantar de la cuadrilla (no documentos PCI) */
  pci_abiertos: number
  estado: string
}

interface FilaUltima {
  id: string
  reportado_en: string
  work_date: string
  crew_name: string | null
  crew_color: string | null
  activity_name: string | null
  progresiva: string
  cantidad: number | null
  unidad: string | null
  evidencias: number
  estado: string | null
}

export function SupervisorDashboard() {
  const { service, profile, hasModule } = useSession()
  const { semana, mover, volverAHoy } = useSemana()
  const sb = React.useMemo(() => createClient(), [])
  // CP-04: del resumen global a una cuadrilla; la elección se conserva al
  // volver de un detalle (la base acota dentro del alcance del supervisor)
  const [crewSel, setCrewSel] = useEstadoDeSesion<string>('mis-cuadrillas:crew', '')
  // R7-SUP-01: mismo alcance que la insignia de PCI del menú
  const { pciAlcance } = usePendingCounts()

  const resumen = useQuery({
    queryKey: ['panel-resumen', service.id, semana.from, crewSel],
    queryFn: async () => {
      const { data, error } = await sb.rpc('panel_resumen' as any, {
        p_service_id: service.id,
        p_from: semana.from,
        p_to: semana.to,
        p_crew: crewSel || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })

  const cuadrillas = useQuery({
    queryKey: ['panel-cuadrillas', service.id, semana.from],
    queryFn: async () => {
      const { data, error } = await sb.rpc('panel_cuadrillas', {
        p_service_id: service.id,
        p_from: semana.from,
        p_to: semana.to,
      })
      if (error) throw error
      return (data ?? []) as unknown as FilaCuadrilla[]
    },
  })

  const ultimas = useQuery({
    queryKey: ['panel-ultimas', service.id, crewSel],
    queryFn: async () => {
      const { data, error } = await sb.rpc('panel_ultimas' as any, {
        p_service_id: service.id,
        p_limite: 10,
        p_crew: crewSel || null,
      } as any)
      if (error) throw error
      return (data ?? []) as unknown as FilaUltima[]
    },
    refetchInterval: 60_000,
  })

  // Ronda 7 (R7-MR-03): metrado de la semana por unidad, registrado vs validado
  const metrado = useQuery({
    queryKey: ['panel-metrado-unidad', service.id, semana.from, crewSel],
    queryFn: async () => {
      const { data, error } = await sb.rpc('avance_diario_por_unidad' as any, {
        p_service_id: service.id, p_from: semana.from, p_to: semana.to, p_crew: crewSel || null,
      } as any)
      if (error) throw error
      return totalesPorUnidad((data ?? []) as unknown as FilaAvanceUnidad[]).filter((t) => t.registrado > 0 || t.meta > 0)
    },
  })

  const r = resumen.data
  const materiales = r?.materiales ?? {}
  const todas = cuadrillas.data ?? []
  // Si la cuadrilla guardada ya no está a cargo, se vuelve a «Todas»
  React.useEffect(() => {
    if (crewSel && cuadrillas.data && !cuadrillas.data.some((c) => c.crew_id === crewSel)) setCrewSel('')
  }, [crewSel, cuadrillas.data, setCrewSel])
  const filasCuadrillas = crewSel ? todas.filter((c) => c.crew_id === crewSel) : todas
  const elegida = todas.find((c) => c.crew_id === crewSel)

  const saludo = (() => {
    const h = new Date().getHours()
    return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
  })()

  return (
    <>
      <PageHeader
        icon={LayoutDashboard}
        title="Mis cuadrillas"
        description={elegida ? `${elegida.name} (${elegida.code}) · una de tus ${fmtNumber(todas.length)} cuadrillas en ${service.name}.` : `${fmtNumber(r?.cuadrillas ?? 0)} cuadrillas a tu cargo en ${service.name}.`}
        actions={<SelectorDeSemana semana={semana} onMover={mover} onHoy={volverAHoy} />}
      />

      <PageBody className="space-y-6">
        {/* ═══ Ámbito: todas o una cuadrilla (CP-04) ═══════════════════ */}
        {todas.length > 1 && (
          <div role="tablist" aria-label="Cuadrilla" className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-[12.5px]">Ver:</span>
            {[{ crew_id: '', name: 'Todas mis cuadrillas', code: '', color: null as string | null }, ...todas].map((c) => (
              <button
                key={c.crew_id || 'todas'}
                role="tab"
                aria-selected={crewSel === c.crew_id}
                onClick={() => setCrewSel(c.crew_id)}
                className={cn('flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors sm:min-h-8 sm:px-3 sm:text-[12.5px]',
                  crewSel === c.crew_id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-secondary')}
              >
                {c.crew_id && <span className="size-2 rounded-full" style={{ background: c.color ?? 'var(--primary)' }} />}
                {c.code || c.name}
              </button>
            ))}
          </div>
        )}
        {/* R7-SUP-01: sin cuadrillas, se dice; el contrato es solo referencia */}
        {!resumen.isLoading && !cuadrillas.isLoading && todas.length === 0 && (
          <div className="border-warning/40 bg-warning/8 rounded-xl border px-4 py-3" data-sin-cuadrillas>
            <p className="text-[13.5px] font-semibold">Sin cuadrillas asignadas</p>
            <p className="text-muted-foreground text-[12.5px]">
              No tienes cuadrillas a tu cargo en {service.name}: no tienes programación ni pendientes de PCI propios.
              Pide al Residente o al Administrador que te asigne una cuadrilla.
              {pciAlcance ? ` Como referencia, el contrato tiene ${fmtNumber(pciAlcance.total_contrato)} ítems de PCI vencidos o por vencer en 7 días.` : ''}
            </p>
          </div>
        )}
        {elegida && <FichaDeCuadrilla crewId={elegida.crew_id} desde={semana.from} hasta={semana.to} />}

        {/* ═══ Cuadrillas a cargo: lo primero (rediseño 22/12) ═══════════ */}
        <TablaCuadrillas
          filas={filasCuadrillas}
          cargando={cuadrillas.isLoading}
          semana={semana.etiqueta}
        />

        {/* ═══ Los seis contadores de la semana (compactos) ═════════════ */}
        <section aria-label="Resumen de la semana">
          {resumen.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => <SkeletonKpi key={i} />)}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 2xl:grid-cols-6">
              <Cifra etiqueta="Cuadrillas" icono={Users} tono="azul" valor={Number(r?.cuadrillas ?? 0)} pie={elegida ? `elegida: ${elegida.code}` : 'a tu cargo'} />
              <Cifra etiqueta="Actividades asignadas" icono={CalendarRange} tono="azul" valor={Number(r?.asignadas ?? 0)} pie="en la semana" href="/programacion" />
              <Cifra etiqueta="En ejecución" icono={Hammer} tono="azul" valor={Number(r?.en_ejecucion ?? 0)} pie="empezadas y sin cerrar" />
              <Cifra etiqueta="Culminadas" icono={ClipboardCheck} tono="verde" valor={Number(r?.culminadas ?? 0)} pie={`de ${fmtNumber(r?.asignadas ?? 0)} programadas`} />
              <Cifra
                etiqueta="Ítems de PCI vencidos" icono={TriangleAlert}
                tono={Number(r?.pci_vencidos ?? 0) > 0 ? 'rojo' : 'verde'}
                valor={Number(r?.pci_vencidos ?? 0)}
                pie={`${fmtNumber(r?.pci_activos ?? 0)} ítems abiertos en ${fmtNumber(r?.pcis_abiertos ?? 0)} PCI`}
                href="/pci"
              />
              <Cifra
                etiqueta="Pedidos por atender" icono={Boxes}
                tono={Number(materiales.pendientes ?? 0) > 0 ? 'ambar' : 'gris'}
                valor={Number(materiales.pendientes ?? 0) + Number(materiales.aprobadas ?? 0)}
                pie={`${fmtNumber(materiales.pendientes ?? 0)} sin aprobar`}
                href="/materiales"
              />
            </div>
          )}
        </section>

        {/* ═══ Avance, PCI y materiales ═════════════════════════════════ */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-[15px]">Avance de la programación</CardTitle>
              <CardDescription className="text-[12px]">Semana {String(semana.numero).padStart(2, '0')} · {semana.etiqueta}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-row items-center gap-4 pb-5 lg:flex-col">
              {resumen.isLoading ? (
                <SkeletonChart />
              ) : (
                <>
                  <Anillo
                    tamano={104}
                    grosor={10}
                    valor={Number(r?.avance ?? 0)}
                    detalle={`${fmtNumber(r?.culminadas ?? 0)}/${fmtNumber(r?.asignadas ?? 0)}`}
                  />
                  <div className="grid w-full min-w-0 flex-1 grid-cols-1 gap-1.5 text-center min-[420px]:grid-cols-3 lg:gap-2">
                    <Mini label="Pendientes" value={Number(r?.pendientes ?? 0)} />
                    <Mini label="En curso" value={Number(r?.en_ejecucion ?? 0)} tone="info" />
                    <Mini label="Observadas" value={Number(r?.observadas ?? 0)} tone="warning" />
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-[15px]">Estado de los PCI</CardTitle>
              <CardDescription className="text-[12px]">
                {resumen.isLoading
                  ? 'Ítems de tus cuadrillas'
                  : `${fmtNumber(r?.pcis_abiertos ?? 0)} PCI abiertos · cifras por ítem`}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-row items-center gap-4 pb-5 lg:flex-col">
              {resumen.isLoading ? (
                <SkeletonChart />
              ) : (
                <>
                  <Anillo
                    tamano={104}
                    grosor={10}
                    valor={Number(r?.pci_cumplimiento ?? 0)}
                    detalle="levantados"
                  />
                  <div className="grid w-full min-w-0 flex-1 grid-cols-1 gap-1.5 text-center min-[420px]:grid-cols-3 lg:gap-2">
                    <Mini label="Ítems abiertos" value={Number(r?.pci_activos ?? 0)} />
                    <Mini label="Ítems atendidos" value={Number(r?.pci_atendidos ?? 0)} tone="success" />
                    <Mini label="Ítems vencidos" value={Number(r?.pci_vencidos ?? 0)} tone="danger" />
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start gap-2 pb-1">
              <div className="min-w-0">
                <CardTitle className="text-[15px]">Solicitudes de materiales</CardTitle>
                <CardDescription className="text-[12px]">Pedidos de tus cuadrillas</CardDescription>
              </div>
              <CardAction className="ml-auto shrink-0">
                <Button variant="outline" size="sm" asChild>
                  <Link href="/materiales">
                    Ver
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-2">
              {resumen.isLoading ? (
                <SkeletonList rows={4} />
              ) : (
                [
                  { label: 'Pendientes de aprobación', value: Number(materiales.pendientes ?? 0), color: 'var(--warning)' },
                  { label: 'Aprobadas, sin entregar', value: Number(materiales.aprobadas ?? 0), color: 'var(--info)' },
                  { label: 'Entregadas parcialmente', value: Number(materiales.parciales ?? 0), color: 'var(--primary)' },
                  { label: 'Entregadas', value: Number(materiales.entregadas ?? 0), color: 'var(--success)' },
                ].map((f) => (
                  <div key={f.label} className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground flex min-w-0 items-center gap-2 text-[12.5px]">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: f.color }} />
                      <span className="truncate">{f.label}</span>
                    </span>
                    <span className="shrink-0 text-[15px] font-bold tabular-nums">{fmtNumber(f.value)}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* ═══ Mapa + lo último reportado ═══════════════════════════════ */}
        {/* El mapa no debe estirarse hasta la altura de la lista: se alinea
            arriba y la lista lleva su propio desplazamiento */}
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
          {hasModule('mapa') && (
            <Card className="overflow-hidden xl:col-span-2">
              <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <CardTitle className="text-[15px]">Mapa de ejecución</CardTitle>
                  <CardDescription className="text-[12px]">
                    Dónde está trabajando cada cuadrilla esta semana
                  </CardDescription>
                </div>
                <CardAction className="ml-0 shrink-0 sm:ml-auto">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/mapa">
                      Ver mapa completo
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="p-0">
                <MiniMap serviceId={service.id} from={semana.from} to={semana.to} crewId={crewSel || undefined} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-[15px]">Últimas actividades reportadas</CardTitle>
              <CardDescription className="text-[12px]">En vivo desde tus cuadrillas · cada metrado con el estado de su parte</CardDescription>
            </CardHeader>
            <CardContent className="max-h-[420px] overflow-y-auto px-3 pb-3 lg:max-h-[520px]">
              {/* Totales de la semana por unidad: lo registrado no es lo validado */}
              {!!metrado.data?.length && (
                <div className="mb-2 overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-[12px] tabular-nums">
                    <caption className="text-muted-foreground px-2 pt-1.5 text-left text-[12px] font-semibold">Metrado de la semana por unidad</caption>
                    <thead>
                      <tr className="text-muted-foreground">
                        <th className="px-2 py-1 text-left font-medium">Unidad</th>
                        <th className="px-2 py-1 text-right font-medium whitespace-nowrap">Registrado</th>
                        <th className="px-2 py-1 text-right font-medium whitespace-nowrap">Por validar</th>
                        <th className="px-2 py-1 text-right font-medium whitespace-nowrap">Validado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {metrado.data.map((t) => (
                        <tr key={t.unidad}>
                          <td className="px-2 py-1 font-semibold">{t.unidad}</td>
                          <td className="px-2 py-1 text-right" title={t.borrador > 0 ? `${fmtMetrado(t.borrador)} ${t.unidad} en borrador` : undefined}>
                            {fmtMetrado(t.registrado)}{t.borrador > 0 && <span className="text-muted-foreground block text-[12px]">borrador {fmtMetrado(t.borrador)}</span>}
                          </td>
                          <td className="px-2 py-1 text-right">{fmtMetrado(t.por_validar + t.observado)}</td>
                          <td className="text-success px-2 py-1 text-right font-semibold">{fmtMetrado(t.validado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {ultimas.isLoading ? (
                <SkeletonList rows={5} />
              ) : !ultimas.data?.length ? (
                <EmptyState
                  icon={Hammer}
                  title="Sin reportes todavía"
                  description="Cuando tus cuadrillas registren actividad desde la app, aparecerá aquí."
                  className="py-8"
                />
              ) : (
                <ul className="space-y-0.5">
                  {ultimas.data.map((e) => (
                    <li
                      key={e.id}
                      className="hover:bg-secondary/60 flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors"
                    >
                      <span
                        className="mt-1.5 size-2 shrink-0 rounded-full"
                        style={{ background: e.crew_color ?? 'var(--primary)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{e.activity_name ?? 'Actividad'}</p>
                        <p className="text-muted-foreground flex items-center gap-1 truncate text-[12px]">
                          <MapPin className="size-3 shrink-0" />
                          {e.progresiva}
                        </p>
                        <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px]">
                          <Clock className="size-3" />
                          {fmtRelative(e.reportado_en)} · {e.crew_name ?? '—'}
                          {e.evidencias > 0 && (
                            <span className="text-success flex items-center gap-0.5">
                              <Camera className="size-3" />
                              {e.evidencias}
                            </span>
                          )}
                        </p>
                      </div>
                      <span className="shrink-0 text-right">
                        <span className="block text-[13px] font-bold tabular-nums">
                          {fmtMetrado(e.cantidad ?? 0)}
                        </span>
                        <span className="text-muted-foreground block text-[12px]">{e.unidad ?? ''}</span>
                        {e.estado && (
                          <Badge variant="outline" className={cn('mt-0.5 h-auto px-1.5 py-0 text-[12px] whitespace-nowrap', ESTADO_PARTE[e.estado]?.className)}>
                            {ESTADO_PARTE[e.estado]?.label ?? e.estado}
                          </Badge>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ═══ Alertas y notificaciones ═════════════════════════════════ */}
        <AlertasDelSupervisor resumen={r} cuadrillas={filasCuadrillas} />
      </PageBody>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function Mini({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone?: 'info' | 'warning' | 'danger' | 'success'
}) {
  const color = {
    info: 'text-info',
    warning: 'text-warning',
    danger: 'text-destructive',
    success: 'text-success',
  }
  return (
    <div className="bg-secondary/50 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 min-[420px]:block min-[420px]:px-2 min-[420px]:py-2">
      <span className={cn('order-2 block text-[16px] font-bold tabular-nums', tone && color[tone])}>
        {fmtNumber(value)}
      </span>
      <span className="text-muted-foreground block text-[12px] leading-tight">{label}</span>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function TablaCuadrillas({
  filas,
  cargando,
  semana,
}: {
  filas: FilaCuadrilla[]
  cargando: boolean
  semana: string
}) {
  return (
    <Card>
      <CardHeader className="flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="text-[15px]">Cuadrillas a cargo</CardTitle>
          <CardDescription className="text-[12px]">Avance del {semana}</CardDescription>
        </div>
        <CardAction className="ml-0 shrink-0 sm:ml-auto">
          <Button variant="outline" size="sm" asChild>
            <Link href="/programacion">
              Ver programación
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="px-0 pb-2">
        {cargando ? (
          <div className="px-4"><SkeletonList rows={5} /></div>
        ) : !filas.length ? (
          <EmptyState
            icon={Users}
            title="Sin cuadrillas asignadas"
            description="Ninguna cuadrilla te figura como responsable. Pide al administrador que te las asigne."
            className="py-10"
          />
        ) : (
          <>
          <ul className="grid grid-cols-1 gap-2.5 px-4 pb-2 sm:grid-cols-2 lg:hidden">
            {filas.map((c) => {
              const estado = ESTADO_CUADRILLA[c.estado] ?? ESTADO_CUADRILLA.normal
              return (
                <li key={c.crew_id} className="rounded-xl border border-border p-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: c.color ?? 'var(--primary)' }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold">{c.code} <span className="text-muted-foreground font-normal">· {c.name}</span></p>
                      <p className="text-muted-foreground truncate text-[12px]">{c.leader_name ?? 'Sin jefe asignado'}</p>
                    </div>
                    <Badge variant="outline" className={cn('shrink-0 text-[12px]', estado.className)}>{estado.label}</Badge>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <ProgressBar value={Number(c.avance)} className="min-w-0 flex-1" />
                  </div>
                  <p className="text-muted-foreground mt-1.5 flex items-center justify-between gap-2 text-[12px]">
                    <span><strong className="text-foreground tabular-nums">{fmtNumber(c.ejecutadas)}</strong> / {fmtNumber(c.actividades)} actividades</span>
                    {c.pci_abiertos > 0 ? (
                      <Link href="/pci" className="text-warning inline-flex min-h-11 items-center font-semibold">{fmtNumber(c.pci_abiertos)} ítems PCI abiertos</Link>
                    ) : <span>0 ítems PCI abiertos</span>}
                  </p>
                </li>
              )
            })}
          </ul>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead>
                <tr className="text-muted-foreground border-b border-border text-left text-[12px] uppercase tracking-wide">
                  <th className="px-4 py-2 font-medium">Cuadrilla</th>
                  <th className="px-3 py-2 font-medium">Jefe</th>
                  <th className="px-3 py-2 text-right font-medium">Actividades</th>
                  <th className="px-3 py-2 font-medium">Avance</th>
                  <th className="px-3 py-2 text-right font-medium">Ítems PCI abiertos</th>
                  <th className="px-4 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((c) => {
                  const estado = ESTADO_CUADRILLA[c.estado] ?? ESTADO_CUADRILLA.normal
                  return (
                    <tr key={c.crew_id} className="hover:bg-secondary/40 border-b border-border/60 last:border-0">
                      <td className="px-4 py-2.5">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ background: c.color ?? 'var(--primary)' }}
                          />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{c.name}</span>
                            <span className="text-muted-foreground block text-[12px]">{c.code}</span>
                          </span>
                        </span>
                      </td>
                      <td className="text-muted-foreground px-3 py-2.5">
                        {c.leader_name ?? <span className="text-muted-foreground/60">Sin jefe asignado</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {fmtNumber(c.ejecutadas)} <span className="text-muted-foreground">/ {fmtNumber(c.actividades)}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <ProgressBar value={Number(c.avance)} className="min-w-[110px]" />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {c.pci_abiertos > 0 ? (
                          <Link href="/pci" className="text-warning font-semibold hover:underline">
                            {fmtNumber(c.pci_abiertos)}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline" className={estado.className}>{estado.label}</Badge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function AlertasDelSupervisor({
  resumen,
  cuadrillas,
}: {
  resumen: any
  cuadrillas: FilaCuadrilla[]
}) {
  // Mientras no haya datos no se afirma nada: decir "ninguna alerta" antes
  // de haber mirado sería peor que no decir nada.
  if (!resumen) return null

  const conRetraso = cuadrillas.filter((c) => c.estado === 'con_retraso')
  const sinPrograma = cuadrillas.filter((c) => c.estado === 'sin_programa')

  // Las cifras se leen antes de armar los textos: mientras la consulta viaja
  // `resumen` llega vacío, y el título se evalúa aunque la alerta no se pinte.
  const vencidos = Number(resumen?.pci_vencidos ?? 0)
  const pedidos = Number(resumen?.materiales?.pendientes ?? 0)

  const alertas = [
    {
      show: vencidos > 0,
      tone: 'danger' as const,
      icon: CircleAlert,
      title: `${fmtNumber(vencidos)} ítems de PCI vencidos en tus cuadrillas`,
      body: 'Pasaron la fecha límite. Cada día suma penalidad.',
      href: '/pci/tablero',
      cta: 'Atender',
    },
    {
      show: conRetraso.length > 0,
      tone: 'warning' as const,
      icon: CalendarRange,
      title: `${conRetraso.length} cuadrilla${conRetraso.length === 1 ? '' : 's'} con actividades observadas`,
      body: conRetraso.map((c) => c.code).join(', '),
      href: '/programacion',
      cta: 'Revisar',
    },
    {
      show: pedidos > 0,
      tone: 'warning' as const,
      icon: Boxes,
      title: `${fmtNumber(pedidos)} solicitudes de material sin aprobar`,
      body: 'Las cuadrillas esperan tu visto bueno para salir a campo.',
      href: '/materiales',
      cta: 'Aprobar',
    },
    {
      show: sinPrograma.length > 0,
      tone: 'info' as const,
      icon: ClipboardCheck,
      title: `${sinPrograma.length} cuadrilla${sinPrograma.length === 1 ? '' : 's'} sin programa esta semana`,
      body: sinPrograma.map((c) => c.code).join(', '),
      href: '/programacion',
      cta: 'Programar',
    },
  ].filter((a) => a.show)

  if (!alertas.length) {
    return (
      <div className="bg-success/8 border-success/25 flex items-center gap-3 rounded-xl border px-4 py-3">
        <ShieldCheck className="text-success size-5 shrink-0" />
        <p className="text-[13px] font-medium">
          Ninguna alerta abierta en tus cuadrillas esta semana.
        </p>
      </div>
    )
  }

  const tonos = {
    danger: 'bg-destructive/8 border-destructive/25 text-destructive',
    warning: 'bg-warning/10 border-warning/30 text-warning',
    info: 'bg-info/8 border-info/25 text-info',
  }

  return (
    <section aria-label="Alertas y notificaciones">
      <h2 className="text-muted-foreground mb-2 text-[12px] font-semibold uppercase tracking-wide">
        Alertas y notificaciones
      </h2>
      <div className="stagger grid grid-cols-1 gap-3 md:grid-cols-2">
        {alertas.map((a) => (
          <Link
            key={a.title}
            href={a.href}
            className={cn(
              'group flex min-w-0 items-center gap-3 rounded-xl border px-3.5 py-3 transition-all hover:shadow-sm sm:px-4',
              tonos[a.tone]
            )}
          >
            <a.icon className="size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-foreground text-[13px] font-semibold leading-snug">{a.title}</p>
              <p className="text-muted-foreground truncate text-[12px]">{a.body}</p>
            </div>
            <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold">
              <span className="hidden sm:inline">{a.cta}</span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
type TonoCifra = 'azul' | 'verde' | 'ambar' | 'rojo' | 'gris'
const TONO_CIFRA: Record<TonoCifra, { chip: string; texto: string }> = {
  azul: { chip: 'bg-primary/10 text-primary', texto: 'text-primary' },
  verde: { chip: 'bg-success/12 text-success', texto: 'text-success' },
  ambar: { chip: 'bg-warning/15 text-warning', texto: 'text-warning' },
  rojo: { chip: 'bg-destructive/10 text-destructive', texto: 'text-destructive' },
  gris: { chip: 'bg-secondary text-muted-foreground', texto: 'text-foreground' },
}

/** Cifra compacta (mismo estilo que el Resumen del Inicio): dos por fila en el celular */
function Cifra({ etiqueta, icono: Icono, tono, valor, pie, href }: {
  etiqueta: string; icono: React.ComponentType<{ className?: string }>; tono: TonoCifra; valor: number; pie?: string; href?: string
}) {
  const t = TONO_CIFRA[tono]
  const clase = cn('bg-card flex h-full flex-col gap-1.5 rounded-xl border border-border p-3 sm:p-4',
    href && 'hover:border-primary/40 transition-colors hover:shadow-sm')
  const contenido = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-[12px] leading-snug font-medium sm:text-[13px]">{etiqueta}</span>
        <span className={cn('hidden size-8 shrink-0 items-center justify-center rounded-lg sm:flex', t.chip)}><Icono className="size-4" /></span>
      </span>
      <span className={cn('text-[24px] leading-none font-bold tabular-nums sm:text-[28px]', t.texto)}>{fmtNumber(valor)}</span>
      {pie && <span className="text-muted-foreground mt-auto line-clamp-2 text-[12px] leading-snug">{pie}</span>}
    </>
  )
  return href ? <Link href={href} className={clase}>{contenido}</Link> : <div className={clase}>{contenido}</div>
}
