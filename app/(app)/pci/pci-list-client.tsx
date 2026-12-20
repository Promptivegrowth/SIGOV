'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  TriangleAlert, Plus, FileText, Calendar, ChevronRight,
  Zap, Timer, Filter, LayoutDashboard, Search, Users, CalendarClock,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { EmptyState } from '@/components/shared/misc'
import { Kpi, Plegable, Etiqueta } from '@/components/pci/ux-pci'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SkeletonKpi, SkeletonList } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { FormDialog, type FormField } from '@/components/forms/form-dialog'
import { NuevoPci } from '@/components/pci/nuevo-pci'
import { PCI_ABIERTO, PCI_PRIORITY, SEMAFORO } from '@/lib/constants'
import { cn, fmtDate, fmtNumber, truncate, toISODate } from '@/lib/utils'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import { usePlazosPci, etiquetaPlazo } from '@/lib/hooks/use-plazos-pci'
import { usePendingCounts, type AlcancePci } from '@/lib/hooks/use-pending-counts'

export function PciListClient() {
  const { service, can, profile, role } = useSession()
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])
  const [q, setQ] = React.useState('')
  const [priority, setPriority] = React.useState<string>('todas')
  const [newOpen, setNewOpen] = React.useState(false)
  // W2: «Nuevo PCI» pide el N.º y el Excel; el formulario completo queda para «Sin Excel»
  const [nuevoOpen, setNuevoOpen] = React.useState(false)
  const { plazos } = usePlazosPci()
  // R7-SUP-01: el mismo alcance que la insignia del menú, dicho en la lista
  const { pciAlcance } = usePendingCounts()

  const pciFields: FormField[] = [
    { name: 'code', label: 'Código del PCI', type: 'text', required: true, placeholder: 'PCI-2026-048' },
    {
      name: 'source', label: 'Fuente', type: 'select', required: true, defaultValue: 'OSITRAN',
      options: ['OSITRAN', 'Concesionario', 'Interno', 'Supervisión'].map((o) => ({ value: o, label: o })),
    },
    { name: 'title', label: 'Título', type: 'text', required: true, span: 2, placeholder: 'Deficiencias en el sistema de drenaje transversal' },
    { name: 'description', label: 'Descripción del incumplimiento', type: 'textarea', span: 2, placeholder: 'Detalle de lo observado, alcance y exigencia del regulador…' },
    { name: 'notified_on', label: 'Fecha de notificación', type: 'date', required: true, defaultValue: toISODate(new Date()) },
    { name: 'received_on', label: 'Fecha de recepción', type: 'date' },
    {
      name: 'priority', label: 'Prioridad', type: 'select', required: true, defaultValue: 'media',
      options: Object.entries(PCI_PRIORITY).map(([k, v]) => ({ value: k, label: v.label })),
    },
    // Solo los plazos del contrato (OBS-08): son las carpetas de COVINCA
    { name: 'default_days', label: 'Plazo base', type: 'select', required: true,
      defaultValue: String(plazos.includes(7) ? 7 : plazos[plazos.length - 1]),
      options: plazos.map((d) => ({ value: String(d), label: etiquetaPlazo(d) })),
      hint: 'Se aplica a los ítems que no traigan plazo propio' },
  ]

  const createPci = async (v: any) => {
    const { data, error } = await sb.from('pcis').insert({
      service_id: service.id,
      code: v.code,
      title: v.title,
      description: v.description || null,
      source: v.source,
      notified_on: v.notified_on,
      received_on: v.received_on || null,
      priority: v.priority,
      default_days: Number(v.default_days) || 7,
      status: 'abierto',
      created_by: profile.id,
    }).select('id').single()

    if (error) {
      toast.error(error.code === '23505' ? 'Ya existe un PCI con ese código' : mensajeAmigable(error))
      return
    }
    toast.success('PCI creado como borrador', {
      description: 'Importa sus ítems, asígnalos a las cuadrillas y publícalo: hasta entonces las cuadrillas no lo ven.',
    })
    qc.invalidateQueries()
  }

  const { data, isLoading } = useQuery({
    queryKey: ['pcis', service.id],
    queryFn: async () => {
      const { data } = await sb
        .from('pcis')
        .select('*')
        .eq('service_id', service.id)
        .is('deleted_at', null)
        .order('notified_on', { ascending: false })
      return data ?? []
    },
  })

  const { data: semaforos } = useQuery({
    queryKey: ['pci-semaforos', service.id],
    queryFn: async () => {
      // Por páginas: la API corta en 1000 filas y un contrato con varios PCI
      // grandes las pasa de largo; sin esto los totales se quedaban cortos.
      const acc: Record<string, Record<string, number>> = {}
      const pagina = 1000
      for (let desde = 0; ; desde += pagina) {
        const { data } = await sb
          .from('v_pci_items')
          .select('pci_id, semaforo')
          .eq('service_id', service.id)
          .order('id')
          .range(desde, desde + pagina - 1)
        for (const r of data ?? []) {
          acc[r.pci_id!] ??= {}
          acc[r.pci_id!][r.semaforo!] = (acc[r.pci_id!][r.semaforo!] ?? 0) + 1
        }
        if (!data || data.length < pagina) break
      }
      return acc
    },
  })

  const filtered = (data ?? []).filter((p: any) => {
    if (priority !== 'todas' && p.priority !== priority) return false
    if (!q) return true
    const s = q.toLowerCase()
    return p.code.toLowerCase().includes(s) || p.title.toLowerCase().includes(s)
  })

  const totals = React.useMemo(() => {
    // Ronda 6 (PCI-05): un borrador no es un PCI abierto; sus ítems no cuentan como abiertos
    const publicados = new Set((data ?? []).filter((p: any) => p.published_at).map((p: any) => p.id))
    const all = Object.entries(semaforos ?? {}).filter(([id]) => publicados.has(id)).map(([, s]) => s).reduce(
      (acc, s) => {
        for (const [k, v] of Object.entries(s)) acc[k] = (acc[k] ?? 0) + v
        return acc
      },
      {} as Record<string, number>
    )
    const items = Object.values(all).reduce((a, b) => a + b, 0)
    return {
      items,
      vencidos: all.vencido ?? 0,
      criticos: all.rojo ?? 0,
      levantados: all.ok ?? 0,
      itemsAbiertos: items - (all.ok ?? 0),
      // Un PCI vencido sigue abierto: solo se cierra cuando todos sus ítems
      // se levantan. Contar solo 'abierto'/'en_atencion' dejaba el contador
      // en 0 justo cuando más PCI había por atender (OBS-12).
      abiertos: (data ?? []).filter((p: any) => p.published_at && PCI_ABIERTO.includes(p.status)).length,
      borradores: (data ?? []).filter((p: any) => !p.published_at).length,
      itemsBorrador: Object.entries(semaforos ?? {}).filter(([id]) => !publicados.has(id))
        .reduce((a, [, s]) => a + Object.values(s).reduce((x, y) => x + y, 0), 0),
    }
  }, [semaforos, data])

  const pendienteSuspension = (data ?? []).find(
    (p: any) => ['alta', 'critica'].includes(p.priority) && !p.suspension_applied_at
  )

  return (
    <>
      <PageHeader
        icon={TriangleAlert}
        title="PCIs · OSITRAN"
        description="Pedidos de Corrección de Incumplimiento: plazos por ítem, semáforo de vencimientos y evidencia de levantamiento."
        actions={
          <>
            <Button variant="outline" asChild className="max-sm:min-h-11 max-sm:flex-1">
              <Link href="/pci/tablero">
                <LayoutDashboard className="size-4" />
                Tablero
              </Link>
            </Button>
            {can.manage && (
              <>
                <Button variant="outline" asChild className="max-sm:min-h-11 max-sm:flex-1">
                  <Link href="/importar?kind=pci">
                    <FileText className="size-4" />
                    Importar Excel
                  </Link>
                </Button>
                <Button onClick={() => setNuevoOpen(true)} className="max-sm:min-h-11 max-sm:w-full">
                  <Plus className="size-4" />
                  Nuevo PCI
                </Button>
              </>
            )}
          </>
        }
      />

      <PageBody className="space-y-4 lg:space-y-5">
        {/* Cifras: dos por fila en el celular */}
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonKpi key={i} />)}
          </div>
        ) : (
          <section aria-label="Cifras de los PCI" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi etiqueta="N.º de PCI abiertos (publicados)" icono={FileText} tono="azul" valor={fmtNumber(totals.abiertos)}
              pie={`${totals.borradores ? `${fmtNumber(totals.borradores)} en borrador (aparte) · ` : ''}de ${fmtNumber(data?.length ?? 0)} PCI registrados`} />
            <Kpi etiqueta="N.º de ítems PCI abiertos" icono={Filter} tono="gris" valor={fmtNumber(totals.itemsAbiertos)}
              barra={totals.items > 0 ? (100 * totals.levantados) / totals.items : undefined}
              pie={`de ${fmtNumber(totals.items)} ítems publicados · ${fmtNumber(totals.levantados)} culminados${totals.itemsBorrador ? ` · ${fmtNumber(totals.itemsBorrador)} en borradores` : ''}`} />
            <Kpi etiqueta="Ítems críticos" icono={Timer} tono={totals.criticos ? 'ambar' : 'verde'} valor={fmtNumber(totals.criticos)} pie="20 % o menos del plazo" />
            <Kpi etiqueta="Ítems vencidos" icono={TriangleAlert} tono={totals.vencidos ? 'rojo' : 'verde'} valor={fmtNumber(totals.vencidos)} pie="pasaron la fecha límite" />
          </section>
        )}

        {pciAlcance && role !== 'visor' && <AlcancePendientes a={pciAlcance} />}

        {/* Aviso del motor de reprogramación */}
        {pendienteSuspension && can.manage && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-destructive/8 border-destructive/30 flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="bg-destructive/15 text-destructive pulse-ring flex size-9 shrink-0 items-center justify-center rounded-lg">
                <Zap className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold">
                  {pendienteSuspension.code} es un PCI {PCI_PRIORITY[pendienteSuspension.priority as keyof typeof PCI_PRIORITY].label.toLowerCase()} sin reprogramar
                </p>
                <p className="text-muted-foreground text-[12.5px] leading-snug">
                  El sistema puede suspender y reordenar automáticamente la programación semanal en conflicto.
                </p>
              </div>
            </div>
            <Button variant="destructive" size="sm" asChild className="max-sm:min-h-11 max-sm:w-full">
              <Link href={`/pci/${pendienteSuspension.id}?suspension=1`}>
                Revisar reprogramación
                <ChevronRight className="size-3.5" />
              </Link>
            </Button>
          </motion.div>
        )}

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto sm:min-w-72">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
            <Input
              placeholder="Buscar por código o título…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-9 max-sm:h-11"
              aria-label="Buscar PCI por código o título"
            />
          </div>
          <Select value={priority} onValueChange={setPriority}>
            <SelectTrigger className="w-full max-sm:h-11 sm:w-48" aria-label="Prioridad">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas las prioridades</SelectItem>
              {Object.entries(PCI_PRIORITY).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground w-full text-[12.5px] sm:ml-auto sm:w-auto">
            {filtered.length} de {data?.length ?? 0} PCIs
          </span>
        </div>

        {/* Lista */}
        {isLoading ? (
          <SkeletonList rows={4} />
        ) : !filtered.length ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState
                icon={TriangleAlert}
                title="Sin PCIs registrados"
                description="Importa el Excel de OSITRAN o crea un PCI manualmente para empezar a gestionar los plazos."
                action={can.manage && <Button asChild><Link href="/importar?kind=pci">Importar Excel</Link></Button>}
              />
            </CardContent>
          </Card>
        ) : (
          <ul className="stagger grid gap-3 lg:grid-cols-2">
            {filtered.map((p: any) => (
              <PciCard key={p.id} pci={p} semaforo={semaforos?.[p.id] ?? {}} visor={role === 'visor'} />
            ))}
          </ul>
        )}
      </PageBody>

      <NuevoPci open={nuevoOpen} onOpenChange={setNuevoOpen} alSinExcel={() => setNewOpen(true)} />

      <FormDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        title="Nuevo PCI"
        description="Registra la cabecera del Pedido de Corrección de Incumplimiento. Sus ítems se cargan después desde el Excel de OSITRAN o uno a uno."
        fields={pciFields}
        submitLabel="Crear PCI"
        onSubmit={createPci}
        footerNote="Si la prioridad es alta o crítica, al abrir el PCI podrás reprogramar automáticamente la semana en curso."
      />
    </>
  )
}

/**
 * R7-SUP-01: «Mis pendientes» (la insignia del menú), «Total del contrato» y lo que
 * aún no tiene cuadrilla, por separado. Un Supervisor sin cuadrillas lo lee explícito.
 * En el celular va plegado con la cifra principal a la vista.
 */
function AlcancePendientes({ a }: { a: AlcancePci }) {
  const n = (x: number) => fmtNumber(Number(x ?? 0))
  const sinCuadrillas = a.acotado && a.cuadrillas === 0
  const chips: [string, string, string][] = [
    [a.acotado ? 'Mis pendientes' : 'Pendientes del contrato', n(a.mis_pendientes),
      a.acotado ? `en tus ${n(a.cuadrillas)} cuadrilla${a.cuadrillas === 1 ? '' : 's'} · es el número del menú` : 'es el número del menú'],
    ...(a.acotado ? [['Total del contrato', n(a.total_contrato), 'informativo, todas las cuadrillas'] as [string, string, string]] : []),
    ['Sin cuadrilla asignada', n(a.sin_cuadrilla), 'ítems publicados que aún no tienen cuadrilla'],
    ...(a.en_borrador ? [['En borradores', n(a.en_borrador), 'aparte: no son pendientes de ninguna cuadrilla'] as [string, string, string]] : []),
  ]
  return (
    <div data-alcance-pci>
      <Plegable
        icono={sinCuadrillas ? Users : CalendarClock}
        tono={sinCuadrillas ? 'ambar' : 'naranja'}
        abiertoInicial={sinCuadrillas}
        className={cn(sinCuadrillas && 'border-warning/40 bg-warning/8')}
        titulo={sinCuadrillas ? 'Sin cuadrillas asignadas' : 'Ítems de PCI vencidos o por vencer en 7 días'}
        resumen={sinCuadrillas ? undefined : <>{chips[0][0]}: <strong className="text-foreground tabular-nums">{chips[0][1]}</strong></>}
      >
        <p className="text-muted-foreground text-[12.5px] leading-snug">
          {sinCuadrillas
            ? 'No tienes cuadrillas a tu cargo en este contrato, así que no tienes pendientes de PCI. La lista de abajo es el catálogo del contrato, solo de consulta.'
            : a.acotado
              ? 'Tus pendientes son los de tus cuadrillas; el total del contrato es solo de referencia.'
              : 'Solo PCI publicados; los borradores se cuentan aparte.'}
        </p>
        <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
          {chips.map(([t, v, h]) => (
            <div key={t} className="text-[12.5px] leading-snug">
              <dt className="text-muted-foreground">{t}</dt>
              <dd><strong className="text-[15px] tabular-nums">{v}</strong> <span className="text-muted-foreground text-[12px]">· {h}</span></dd>
            </div>
          ))}
        </dl>
      </Plegable>
    </div>
  )
}

const ORDEN_SEMAFORO = ['ok', 'verde', 'ambar', 'rojo', 'vencido'] as const

function PciCard({ pci, semaforo, visor }: { pci: any; semaforo: Record<string, number>; visor?: boolean }) {
  // El Visor solo ve lo publicado: la cifra es de esos ítems, no del total del PCI (ronda 5, PCI 41 «0/48»)
  const visibles = Object.values(semaforo).reduce((a, b) => a + b, 0)
  // Ronda 6 (VIS-06): sin denominador no hay proporción; el Visor nunca cuenta lo interno (items_done)
  const total = visibles || (visor ? 0 : Number(pci.items_total ?? 0))
  const done = visor ? (semaforo.ok ?? 0) : (semaforo.ok ?? pci.items_done ?? 0)
  const pct = total > 0 ? (done / total) * 100 : 0
  const prio = PCI_PRIORITY[pci.priority as keyof typeof PCI_PRIORITY]
  const overdue = semaforo.vencido ?? 0
  const titulo = pci.title && pci.title !== pci.code ? pci.title : null

  return (
    <li className="min-w-0">
      <Link
        href={`/pci/${pci.id}`}
        className="bg-card group flex h-full flex-col gap-2.5 rounded-xl border border-border p-4 transition-all hover:border-primary/40 hover:shadow-md"
      >
        {/* Código, etiquetas y flecha */}
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <span className="mr-0.5 font-mono text-[14px] font-bold tracking-tight">{pci.code}</span>
            <span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', prio.className)}>{prio.label}</span>
            {!pci.published_at && (
              <Etiqueta tono="ambar" title="Las cuadrillas no lo ven hasta que se publique">Borrador</Etiqueta>
            )}
            {pci.suspends_plan && (
              <Etiqueta tono="rojo"><Zap className="size-3" />Programación reordenada</Etiqueta>
            )}
            {overdue > 0 && (
              <Etiqueta tono="rojo">{fmtNumber(overdue)} vencido{overdue === 1 ? '' : 's'}</Etiqueta>
            )}
          </div>
          <ChevronRight className="text-muted-foreground mt-0.5 size-5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
        </div>

        {titulo && <h3 className="line-clamp-2 text-[14.5px] leading-snug font-semibold">{titulo}</h3>}
        {pci.description && (
          <p className="text-muted-foreground line-clamp-2 hidden text-[12.5px] leading-snug sm:block">{truncate(pci.description, 190)}</p>
        )}
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px]">
          <span className="flex items-center gap-1"><Calendar className="size-3.5" />Notificado {fmtDate(pci.notified_on)}</span>
          <span>Plazo base {etiquetaPlazo(pci.default_days)}</span>
          <span>{pci.source}</span>
        </p>

        {/* Avance y semáforo: el color ES el dato */}
        <div className="mt-auto border-t border-border pt-2.5">
          {total === 0 ? (
            <div data-sin-publicados>
              <span className="text-[13px] font-semibold">{visor ? 'Sin ítems publicados' : 'Sin ítems'}</span>
              {visor && <p className="text-muted-foreground text-[12px]">0 publicados · {fmtNumber(pci.items_total ?? 0)} ítems en el PCI (universo)</p>}
            </div>
          ) : (
            <>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-muted-foreground text-[12.5px]">{visor ? 'Atendidos / publicados' : 'Levantamiento'}</span>
                <span className="text-[14px] font-bold tabular-nums">
                  {fmtNumber(done)}<span className="text-muted-foreground font-medium">/{fmtNumber(total)}</span>
                  <span className="text-muted-foreground ml-1.5 text-[12px] font-medium">{fmtNumber(pct, 0)} %</span>
                </span>
              </div>
              {visor && (pci.items_total ?? 0) > visibles && (
                <p className="text-muted-foreground mb-1 text-[12px]">{fmtNumber(visibles)} publicados a COVINCA de {fmtNumber(pci.items_total)} ítems del PCI (universo)</p>
              )}
              <div className="bg-secondary flex h-2 overflow-hidden rounded-full" role="img" aria-label={`${done} de ${total} culminados`}>
                {ORDEN_SEMAFORO.map((k) => {
                  const v = semaforo[k] ?? 0
                  if (!v) return null
                  return (
                    <span
                      key={k}
                      title={`${SEMAFORO[k].label}: ${v}`}
                      className="h-full"
                      style={{ width: `${(v / total) * 100}%`, background: `var(--sem-${k})` }}
                    />
                  )
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {ORDEN_SEMAFORO.map((k) => {
                  const v = semaforo[k] ?? 0
                  if (!v) return null
                  return (
                    <span key={k} className="flex items-center gap-1.5 text-[12px]">
                      <span className="size-2 rounded-full" style={{ background: `var(--sem-${k})` }} />
                      <span className="text-muted-foreground">{SEMAFORO[k].label}</span>
                      <span className="font-semibold tabular-nums">{fmtNumber(v)}</span>
                    </span>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </Link>
    </li>
  )
}
