'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import {
  ClipboardList, Calendar, Users, User, MapPin, Wallet, CloudUpload,
  CalendarRange, TriangleAlert, FileText, Camera, ArrowRight, CircleCheck,
  Play, Clock, Flag, Package,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { EmptyState, ProgressBar } from '@/components/shared/misc'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { SkeletonList } from '@/components/ui/skeleton'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'
import { fmtDate, fmtNumber, toISODate, cn, startOfWeek, isoWeek } from '@/lib/utils'
import { semanaDelContrato } from '@/lib/covinca'
import { PLAN_ITEM_STATUS } from '@/lib/constants'

/**
 * Mi Jornada (apartado 4.3).
 *
 * Lo primero que abre el jefe de cuadrilla al llegar al frente: qué le toca
 * hoy, con quién, cuánto lleva y qué le falta por cerrar. No duplica las
 * otras pantallas — las resume y lleva a ellas.
 *
 * Todo lo de aquí sale del día de hoy. Mirar la jornada de ayer es otra
 * cosa y se hace desde Programación, que sí tiene selector de fecha.
 */
export function JornadaClient() {
  const { service, profile, crew } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const pendientes = usePendingCounts()
  // Ronda 7 (R7-MR-05): la fecha se recalcula en cada visita (no queda fija si la
  // pestaña sigue abierta de un día para otro) y la semana sale de esa misma fecha
  const hoy = toISODate(new Date())
  const lunes = toISODate(startOfWeek(new Date(hoy + 'T12:00:00')))
  const nSemana = semanaDelContrato(lunes)
  const semanaTxt = String(nSemana >= 1 ? nSemana : isoWeek(new Date(lunes + 'T12:00:00'))).padStart(2, '0')
  const semana = useQuery({
    queryKey: ['mi-jornada-semana', service.id, lunes],
    queryFn: async () => {
      const { data } = await sb.from('weekly_plans').select('status, version_publicada, cambios_sin_publicar')
        .eq('service_id', service.id).eq('starts_on', lunes).is('deleted_at', null).maybeSingle()
      return (data ?? null) as { status: string; version_publicada: number | null; cambios_sin_publicar: boolean | null } | null
    },
    staleTime: 0,
  })
  const estadoSemana = semana.isLoading ? 'consultando…'
    : !semana.data ? 'sin programación'
    : semana.data.status === 'publicado' ? `publicada · versión ${semana.data.version_publicada ?? 1}${semana.data.cambios_sin_publicar ? ' (con cambios por publicar)' : ''}`
    : semana.data.status === 'suspendido' ? 'suspendida por PCI'
    : 'sin publicar a la cuadrilla'

  const dia = useQuery({
    queryKey: ['mi-jornada', service.id, crew?.id, hoy],
    queryFn: async () => {
      const [plan, pci, caja, parte] = await Promise.all([
        sb.from('v_plan_items').select('*')
          .eq('service_id', service.id).eq('scheduled_on', hoy)
          .eq('crew_id', crew?.id ?? '').order('sort_order'),
        sb.from('v_pci_items').select('id, pci_id, status, days_left, semaforo')
          .eq('service_id', service.id).eq('assigned_crew_id', crew?.id ?? '')
          .in('status', ['pendiente', 'en_atencion']),
        sb.from('v_cash_boxes').select('balance, currency')
          .eq('service_id', service.id).eq('crew_id', crew?.id ?? '').maybeSingle(),
        sb.from('work_orders').select('id, status, start_time, end_time')
          .eq('service_id', service.id).eq('crew_id', crew?.id ?? '')
          .eq('work_date', hoy).is('deleted_at', null).maybeSingle(),
      ])
      return {
        plan: plan.data ?? [],
        pci: pci.data ?? [],
        caja: caja.data,
        parte: parte.data,
      }
    },
    enabled: !!crew?.id,
  })

  const supervisor = useQuery({
    queryKey: ['mi-supervisor', service.id, crew?.id],
    queryFn: async () => {
      const { data } = await sb.from('crews')
        .select('profiles!crews_supervisor_id_fkey(full_name)')
        .eq('id', crew!.id).maybeSingle()
      return (data as any)?.profiles?.full_name ?? null
    },
    enabled: !!crew?.id,
  })

  // Sin cuadrilla no hay jornada que mostrar, y decirlo es más útil que
  // pintar seis tarjetas en cero.
  if (!crew) {
    return (
      <>
        <PageHeader icon={ClipboardList} title="Mi jornada"
          description="El resumen del día de tu cuadrilla." />
        <PageBody>
          <Card><CardContent className="p-0">
            <EmptyState icon={Users} title="No diriges ninguna cuadrilla"
              description="Pide al administrador que te asigne una para poder ver tu jornada."
              className="py-14" />
          </CardContent></Card>
        </PageBody>
      </>
    )
  }

  const d = dia.data
  const plan = d?.plan ?? []
  const culminadas = plan.filter((p: any) => ['ejecutado', 'por_validar'].includes(p.status)).length
  const enCurso = plan.filter((p: any) => p.status === 'en_curso').length
  const observadas = plan.filter((p: any) => ['suspendido', 'reprogramado'].includes(p.status)).length
  const pendientesPlan = plan.filter((p: any) => p.status === 'programado').length
  const avance = plan.length ? Math.round((culminadas / plan.length) * 100) : 0
  const tramo = plan[0]?.section_name ?? null

  const contexto = [
    { icon: Calendar, label: 'Fecha', valor: fmtDate(hoy), tono: 'primary' as const },
    { icon: Users, label: 'Cuadrilla', valor: crew.code, tono: 'success' as const },
    { icon: User, label: 'Supervisor asignado', valor: supervisor.data ?? 'Sin asignar', tono: 'primary' as const },
    { icon: MapPin, label: 'Sector / Tramo', valor: tramo ?? '—', tono: 'accent' as const },
    { icon: Wallet, label: 'Saldo disponible',
      valor: d?.caja ? `S/ ${fmtNumber(Number(d.caja.balance), 2)}` : '—', tono: 'success' as const },
    { icon: CloudUpload, label: 'Registros pendientes',
      valor: String(pendientes.pendingSync), tono: 'accent' as const },
  ]

  const atajos = [
    { href: `/programacion?fecha=${hoy}`, icon: CalendarRange, titulo: 'Actividades del día',
      detalle: `${plan.length} asignadas`, tono: 'primary' as const },
    // Ítems y documentos por separado: «314 PCI» eran 314 ítems de un solo PCI
    { href: '/pci', icon: TriangleAlert, titulo: 'Ítems PCI asignados',
      detalle: `${d?.pci.length ?? 0} por atender en ${new Set((d?.pci ?? []).map((p: any) => p.pci_id)).size} PCI`,
      tono: 'accent' as const },
    { href: '/campo', icon: FileText, titulo: 'Reporte diario',
      detalle: d?.parte ? `En ${d.parte.status}` : 'Sin abrir', tono: 'primary' as const },
    { href: '/evidencias', icon: Camera, titulo: 'Fotos y evidencias',
      detalle: 'Antes · durante · después', tono: 'success' as const },
    { href: '/caja', icon: Wallet, titulo: 'Mi caja', detalle: 'Gastos y depósitos', tono: 'success' as const },
    { href: '/materiales', icon: Package, titulo: 'Materiales', detalle: 'Solicitar insumos', tono: 'primary' as const },
  ]

  return (
    <>
      <PageHeader
        icon={ClipboardList}
        title="Mi jornada"
        description={`${profile.full_name.split(' ')[0]} · ${crew.name}. Consulta y gestiona tu jornada de trabajo.`}
      />

      <PageBody className="space-y-5">
        {/* ═══ El contexto del día ══════════════════════════════════════ */}
        <div className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border lg:grid-cols-3 xl:grid-cols-6">
          {contexto.map((c) => (
            <div key={c.label} className="bg-card min-w-0 px-3 py-2.5">
              <span className="text-muted-foreground block text-xs leading-4">{c.label}</span>
              <span className="mt-0.5 block truncate text-[13px] leading-5 font-semibold">{c.valor}</span>
            </div>
          ))}
        </div>

        {/* ═══ Funciones rápidas ════════════════════════════════════════ */}
        <section aria-label="Funciones rápidas">
          <h2 className="sigov-titulo mb-2 text-base font-semibold">
            Funciones rápidas
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {atajos.map((a) => (
              <Link key={a.href + a.titulo} href={a.href}
                className="group bg-card flex items-center gap-3 rounded-md border border-border p-3.5 transition-colors duration-150 hover:bg-surface-subtle">
                <a.icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{a.titulo}</span>
                  <span className="text-muted-foreground block text-xs">{a.detalle}</span>
                </span>
                <ArrowRight className="text-muted-foreground size-4 shrink-0" />
              </Link>
            ))}
          </div>
        </section>

        {/* ═══ Resumen del día y estado ═════════════════════════════════ */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Resumen del día</CardTitle>
              <CardDescription className="text-xs">
                Lo que el supervisor te asignó para hoy, {fmtDate(hoy)} · Semana {semanaTxt} {estadoSemana}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {dia.isLoading ? (
                <SkeletonList rows={4} />
              ) : (
                <>
                  <div className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border sm:grid-cols-4">
                    <Mini icon={CircleCheck} label="Completadas" valor={culminadas} tono="success" />
                    <Mini icon={Play} label="En proceso" valor={enCurso} tono="info" />
                    <Mini icon={Clock} label="Pendientes" valor={pendientesPlan} tono="muted" />
                    <Mini icon={Flag} label="Observadas" valor={observadas} tono="warning" />
                  </div>

                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Avance de actividades</span>
                      <span className="font-semibold tabular-nums">{avance}%</span>
                    </div>
                    <ProgressBar value={avance} showValue={false} />
                  </div>

                  {plan.length > 0 && (
                    <ul className="mt-4 space-y-0.5">
                      {plan.slice(0, 6).map((a: any) => {
                        const st = PLAN_ITEM_STATUS[a.status as keyof typeof PLAN_ITEM_STATUS]
                        return (
                          <li key={a.id} className="hover:bg-surface-subtle flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors">
                            <span className="size-2 shrink-0 rounded-full"
                              style={{ background: a.activity_color ?? 'var(--primary)' }} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium">{a.activity_name}</span>
                              <span className="text-muted-foreground block truncate text-xs">
                                {a.section_name} · {a.prog_start_txt}
                              </span>
                            </span>
                            <Badge variant={st?.variant ?? 'neutral'} className={cn('shrink-0', a.status === 'cancelado' && 'line-through')}>
                              {st?.label ?? a.status}
                            </Badge>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Estado de la jornada</CardTitle>
              <CardDescription className="text-xs">Tu parte diario de hoy</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className={cn(
                'rounded-md border-l-[3px] px-3.5 py-3',
                d?.parte ? 'bg-success-bg border-l-success' : 'bg-surface-subtle border-l-border-strong'
              )}>
                <p className="text-[13px] font-semibold">
                  {d?.parte ? 'Jornada en curso' : 'Jornada sin iniciar'}
                </p>
                <p className="text-muted-foreground text-xs">
                  {d?.parte?.start_time
                    ? `Iniciada a las ${d.parte.start_time}`
                    : 'Se abre al registrar la primera actividad.'}
                </p>
              </div>

              <Button variant="outline" className="w-full" asChild>
                <Link href="/campo">
                  <FileText className="size-4" />
                  {d?.parte ? 'Continuar el reporte' : 'Abrir el reporte del día'}
                </Link>
              </Button>

              {pendientes.pendingSync > 0 && (
                <Link href="/sincronizacion"
                  className="bg-info-bg border-l-info flex items-center gap-2.5 rounded-md border-l-[3px] px-3.5 py-3 transition-colors">
                  <CloudUpload className="text-info size-4 shrink-0" />
                  <span className="text-xs">
                    <span className="block font-semibold">
                      {pendientes.pendingSync} {pendientes.pendingSync === 1 ? 'registro' : 'registros'} por sincronizar
                    </span>
                    <span className="text-muted-foreground">Completa tus registros del día.</span>
                  </span>
                </Link>
              )}

              {observadas > 0 && (
                <Link href={`/programacion?fecha=${hoy}`}
                  className="bg-observado-bg border-l-observado flex items-center gap-2.5 rounded-md border-l-[3px] px-3.5 py-3 transition-colors">
                  <Flag className="text-observado size-4 shrink-0" />
                  <span className="text-xs">
                    <span className="block font-semibold">
                      {observadas} {observadas === 1 ? 'actividad observada' : 'actividades observadas'}
                    </span>
                    <span className="text-muted-foreground">Revisa lo que reportaste como impedido.</span>
                  </span>
                </Link>
              )}
            </CardContent>
          </Card>
        </div>
      </PageBody>
    </>
  )
}

function Mini({
  icon: Icon, label, valor, tono,
}: {
  icon: React.ElementType
  label: string
  valor: number
  tono: 'success' | 'info' | 'warning' | 'muted'
}) {
  // Celda sobria: etiqueta → valor, sin burbuja de ícono (el tono se acepta por compatibilidad)
  void Icon; void tono
  return (
    <div className="bg-card px-3 py-2.5">
      <span className="text-text-secondary block text-[13px] leading-4 font-medium">{label}</span>
      <span className="mt-1 block text-xl leading-7 font-semibold tabular-nums">{fmtNumber(valor)}</span>
    </div>
  )
}
