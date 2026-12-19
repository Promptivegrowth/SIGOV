'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell, BellOff, CircleAlert, TriangleAlert, Info, ShieldCheck,
  CheckCheck, ChevronRight, ChevronDown, Settings2,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { EmptyState } from '@/components/shared/misc'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SkeletonList } from '@/components/ui/skeleton'
import { fmtNumber, fmtRelative, cn } from '@/lib/utils'
import { agruparPorDia, hora } from '../notificaciones/por-dia'

/**
 * Alertas: lo que exige una decisión hoy.
 *
 * Dos cosas distintas conviven aquí y conviene no confundirlas. Arriba, lo
 * que la operación tiene abierto ahora mismo —PCI vencidos, partes sin
 * validar, documentos por caducar—, que se calcula a cada visita y solo
 * desaparece cuando el problema se resuelve. Abajo, las notificaciones,
 * que son avisos puntuales y se marcan como leídas.
 *
 * Una alerta que no se pueda atender desde alguna pantalla no debería
 * estar en esta lista: por eso todas llevan su destino.
 *
 * Rediseño UX (22/12), solo presentación: primero lo que exige una decisión
 * (estado de la operación) en filas compactas; las alertas técnicas del
 * administrador se pliegan en el celular, y las notificaciones se agrupan
 * por día y muestran las 8 más recientes (el resto, al tocar «Ver más»).
 * Mismas consultas, mismo «marcar como leídas».
 */

const SEVERIDAD = {
  critica: {
    label: 'Crítica',
    icon: CircleAlert,
    caja: 'bg-destructive/8 border-destructive/25',
    cajaLg: 'lg:bg-destructive/8 lg:border-destructive/25',
    texto: 'text-destructive',
  },
  alta: {
    label: 'Alta',
    icon: TriangleAlert,
    caja: 'bg-warning/10 border-warning/30',
    cajaLg: 'lg:bg-warning/10 lg:border-warning/30',
    texto: 'text-warning',
  },
  media: {
    label: 'Media',
    icon: Info,
    caja: 'bg-info/8 border-info/25',
    cajaLg: 'lg:bg-info/8 lg:border-info/25',
    texto: 'text-info',
  },
  baja: {
    label: 'Baja',
    icon: Info,
    caja: 'bg-secondary border-border',
    cajaLg: 'lg:bg-secondary lg:border-border',
    texto: 'text-muted-foreground',
  },
} as const

type Severidad = keyof typeof SEVERIDAD

interface Alerta {
  clave: string
  severidad: Severidad
  titulo: string
  detalle: string
  cantidad: number
  url: string
  orden: number
}

import { AlertasSistema } from '@/components/gestion/alertas-sistema'


/** Notificaciones que se muestran antes de «Ver más» */
const AVISOS_VISIBLES = 8

export function AlertasClient() {
  const { service, profile, role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [verTodosAvisos, setVerTodosAvisos] = React.useState(false)
  // Las alertas técnicas del administrador (largas) se pliegan en el celular
  const [sistemaAbierto, setSistemaAbierto] = React.useState(true)
  React.useEffect(() => {
    if (window.matchMedia('(max-width: 1023px)').matches) setSistemaAbierto(false)
  }, [])

  const alertas = useQuery({
    queryKey: ['alertas-operativas', service.id],
    queryFn: async () => {
      const { data, error } = await sb.rpc('alertas_operativas', { p_service_id: service.id })
      if (error) throw error
      return (data ?? []) as unknown as Alerta[]
    },
    refetchInterval: 120_000,
    // Ronda 7 (SUP-06): al volver a Alertas se consulta de nuevo; un parte ya
    // observado o validado no sigue figurando «por validar» por la copia en memoria
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  const avisos = useQuery({
    queryKey: ['notificaciones', profile.id],
    queryFn: async () => {
      const { data } = await sb
        .from('notifications')
        .select('id, type, title, body, url, severity, read_at, created_at, resuelta_at, data')
        .eq('profile_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(40)
      return data ?? []
    },
    refetchInterval: 120_000,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  const sinLeer = (avisos.data ?? []).filter((n: any) => !n.read_at).length

  const marcarTodo = async () => {
    await sb
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null)
      .eq('profile_id', profile.id)
    qc.invalidateQueries({ queryKey: ['notificaciones'] })
    qc.invalidateQueries({ queryKey: ['notifications'] })
  }

  const filas = alertas.data ?? []
  const criticas = filas.filter((a) => a.severidad === 'critica').length
  const listaAvisos = (avisos.data ?? []) as any[]
  const avisosVisibles = verTodosAvisos ? listaAvisos : listaAvisos.slice(0, AVISOS_VISIBLES)
  const gruposAvisos = agruparPorDia(avisosVisibles, (n: any) => n.created_at)

  return (
    <>
      <PageHeader
        icon={Bell}
        title={role === 'admin' ? 'Alertas del sistema' : 'Alertas'}
        description="Lo que está abierto en la operación y los avisos dirigidos a ti."
        actions={
          sinLeer > 0 && (
            <Button variant="outline" size="sm" onClick={marcarTodo}>
              <CheckCheck className="size-3.5" />
              Marcar {sinLeer} como leídas
            </Button>
          )
        }
      />

      <PageBody className="space-y-6">
        {/* ═══ Lo que está abierto ══════════════════════════════════════ */}
        <section aria-label="Alertas de la operación">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-[15px] font-bold">Estado de la operación</h2>
            {!alertas.isLoading && filas.length > 0 && (
              <span className="text-muted-foreground text-[12px]">
                {filas.length} {filas.length === 1 ? 'alerta abierta' : 'alertas abiertas'}
                {criticas > 0 && <span className="text-destructive font-semibold"> · {criticas} crítica{criticas === 1 ? '' : 's'}</span>}
              </span>
            )}
          </div>

          {alertas.isLoading ? (
            <SkeletonList rows={3} />
          ) : !filas.length ? (
            <div className="bg-success/8 border-success/25 flex items-center gap-3 rounded-xl border px-4 py-3.5">
              <ShieldCheck className="text-success size-5 shrink-0" />
              <div>
                <p className="text-[13.5px] font-semibold">La operación está al día</p>
                <p className="text-muted-foreground text-[12.5px]">
                  Sin ítems de PCI vencidos, sin partes por validar y sin documentos por caducar.
                </p>
              </div>
            </div>
          ) : (
            <ul className="stagger divide-y divide-border overflow-hidden rounded-xl border border-border bg-card lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent">
              {filas.map((a) => {
                const s = SEVERIDAD[a.severidad] ?? SEVERIDAD.baja
                return (
                  <li key={a.clave}>
                    <Link
                      href={a.url}
                      className={cn(
                        'group flex min-h-11 min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50',
                        'lg:h-full lg:items-start lg:rounded-xl lg:border lg:py-3.5 lg:hover:shadow-sm',
                        s.cajaLg
                      )}
                    >
                      <span className={cn('grid h-10 min-w-10 shrink-0 place-items-center rounded-lg px-1.5 text-[17px] font-bold tabular-nums lg:hidden', s.texto, s.caja.split(' ')[0])}>
                        {fmtNumber(a.cantidad)}
                      </span>
                      <s.icon className={cn('mt-0.5 hidden size-5 shrink-0 lg:block', s.texto)} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline gap-2 text-[13.5px] font-semibold leading-snug">
                          <span className={cn('hidden text-[17px] tabular-nums lg:inline', s.texto)}>
                            {fmtNumber(a.cantidad)}
                          </span>
                          {a.titulo}
                        </p>
                        <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[12px] leading-snug lg:line-clamp-none">
                          {a.detalle}
                        </p>
                      </div>
                      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold lg:hidden', s.texto)}>{s.label}</span>
                      <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 lg:mt-1" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* ═══ Alertas técnicas (solo administrador) ═════════════════════ */}
        {role === 'admin' && (
          <section aria-label="Alertas del sistema" className="rounded-xl border border-border bg-card">
            <button
              type="button"
              aria-expanded={sistemaAbierto}
              onClick={() => setSistemaAbierto((v) => !v)}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-secondary/40"
            >
              <span className="bg-primary/10 text-primary grid size-9 shrink-0 place-items-center rounded-lg"><Settings2 className="size-4.5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold">Alertas del sistema</span>
                <span className="text-muted-foreground block text-[12px] leading-snug">Sincronización, usuarios, caja, vehículos, programación y datos inconsistentes</span>
              </span>
              <ChevronDown className={cn('text-muted-foreground size-5 shrink-0 transition-transform', sistemaAbierto && 'rotate-180')} />
            </button>
            {sistemaAbierto && <div className="border-t border-border p-3 lg:p-4"><AlertasSistema /></div>}
          </section>
        )}

        {/* ═══ Avisos dirigidos ═════════════════════════════════════════ */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-[15px]">
                  Notificaciones
                  {sinLeer > 0 && <span className="bg-primary text-primary-foreground ml-2 rounded-full px-2 py-0.5 align-middle text-[12px] font-semibold">{sinLeer} sin leer</span>}
                </CardTitle>
                <CardDescription className="text-[12.5px]">
                  Avisos dirigidos a ti. A diferencia de las alertas de arriba, estos se
                  marcan como leídos y no vuelven.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="ghost" className="text-primary">
                <Link href="/notificaciones">Ver todas<ChevronRight className="size-3.5" /></Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="px-3 pb-3">
            {avisos.isLoading ? (
              <SkeletonList rows={4} />
            ) : !listaAvisos.length ? (
              <EmptyState
                icon={BellOff}
                title="Sin notificaciones"
                description="Cuando el sistema tenga algo que avisarte, aparecerá aquí."
                className="py-8"
              />
            ) : (
              <div className="space-y-3">
                {gruposAvisos.map((g) => (
                  <div key={g.clave}>
                    <p className="text-muted-foreground px-2 pb-1 text-[12px] font-semibold tracking-wide uppercase">{g.titulo}</p>
                    <ul className="space-y-0.5">
                      {g.filas.map((n: any) => {
                        const s = SEVERIDAD[(n.severity as Severidad)] ?? SEVERIDAD.baja
                        const cuerpo = (
                          <>
                            <span
                              className={cn(
                                'mt-1.5 size-2 shrink-0 rounded-full',
                                n.read_at ? 'bg-border' : s.texto.replace('text-', 'bg-')
                              )}
                            />
                            <span className="min-w-0 flex-1">
                              <span className={cn('block text-[13px] leading-snug', n.read_at ? 'font-normal' : 'font-semibold')}>
                                {n.title}
                              </span>
                              {n.body && (
                                <span className="text-muted-foreground line-clamp-2 block text-[12px] leading-snug">{n.body}</span>
                              )}
                              {/* Ronda 6 (SUP-06): lo ya resuelto se dice, con su motivo */}
                              {n.resuelta_at && (
                                <span className="text-success block text-[12px] font-medium">Atendida: {n.data?.resuelta_motivo ?? 'ya no requiere acción'}</span>
                              )}
                              <span className="text-muted-foreground mt-0.5 block text-[12px] tabular-nums" title={fmtRelative(n.created_at)}>
                                {hora(n.created_at)}
                              </span>
                            </span>
                          </>
                        )
                        return (
                          <li key={n.id}>
                            {n.url ? (
                              <Link href={n.url} className="group hover:bg-secondary/60 flex min-h-11 items-start gap-3 rounded-lg px-2 py-2.5 transition-colors">
                                {cuerpo}
                                <ChevronRight className="text-muted-foreground mt-1 size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                              </Link>
                            ) : (
                              <div className="flex items-start gap-3 rounded-lg px-2 py-2.5">{cuerpo}</div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
                {listaAvisos.length > AVISOS_VISIBLES && (
                  <Button variant="outline" size="sm" className="w-full" onClick={() => setVerTodosAvisos((v) => !v)}>
                    {verTodosAvisos ? 'Ver menos' : `Ver ${listaAvisos.length - AVISOS_VISIBLES} más`}
                    <ChevronDown className={cn('size-3.5 transition-transform', verTodosAvisos && 'rotate-180')} />
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </PageBody>
    </>
  )
}
