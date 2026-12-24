'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Wallet, ReceiptText, Landmark, Check, X, AlertTriangle, Eye, Banknote, ChevronRight,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input, Textarea, Field } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/primitives'
import { Rendiciones } from '@/components/caja/caja-presupuestal'
import { ResumenCaja, MovimientosCaja, ConciliacionCaja } from '@/components/caja/caja-pestanas'
import { useSearchParams } from 'next/navigation'
import { BarChart3, ArrowLeftRight, FileText, Layers } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { ImageViewer } from '@/components/shared/image-viewer'
import { SkeletonList } from '@/components/ui/skeleton'
import { EmptyState, DateRangeTabs, rangeFromPreset, type DatePresetKey } from '@/components/shared/misc'
import { cn, fmtDate } from '@/lib/utils'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

/** Los estados de un movimiento, con el tono que les corresponde. */
const MOVIMIENTO_ESTADO = {
  registrado: { label: 'Por revisar', variant: 'warning' as const },
  observado:  { label: 'Observado',   variant: 'observado' as const },
  aprobado:   { label: 'Aprobado',    variant: 'success' as const },
  anulado:    { label: 'Anulado',     variant: 'outline' as const },
}

/** Los seis estados que pidió Elvis (OBS-41). «Atendido» es el depósito hecho. */
const SOLICITUD_ESTADO = {
  solicitado:    { label: 'Solicitado',    variant: 'warning' as const },
  en_evaluacion: { label: 'En evaluación', variant: 'info' as const },
  aprobado:      { label: 'Aprobado',      variant: 'info' as const },
  observado:     { label: 'Observado',     variant: 'observado' as const },
  depositado:    { label: 'Atendido',      variant: 'success' as const },
  rechazado:     { label: 'Rechazado',     variant: 'destructive' as const },
}

/** Lo que administración todavía tiene que mover. */
const SOLICITUD_ABIERTA = ['solicitado', 'en_evaluacion', 'aprobado']

const TIPO_COMPROBANTE: Record<string, string> = {
  boleta: 'Boleta', factura: 'Factura', recibo: 'Recibo', ticket: 'Ticket',
  planilla: 'Planilla', sin_comprobante: 'Sin comprobante',
}

const soles = (n: number) =>
  'S/ ' + new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n ?? 0)

/**
 * Caja chica desde administración.
 *
 * El capataz anota el gasto con su boleta desde el celular; aquí es donde se
 * revisa, se aprueba u observa, y donde se responden las solicitudes de
 * depósito. Sin esta pantalla el dinero entra al sistema pero nunca se cierra.
 *
 * Rediseño UX (22/12), solo presentación: el saldo de cada caja manda en su
 * tarjeta, lo pendiente de decidir (gastos por revisar, solicitudes
 * abiertas) se anuncia arriba con su atajo, y en cada gasto o solicitud la
 * acción (Revisar / Responder) es el botón principal. Mismas condiciones.
 */
export function CajaClient() {
  const { service, profile, can, role } = useSession()
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])

  const [preset, setPreset] = React.useState<DatePresetKey>('30d')
  // Caja presupuestal (admin y residente): KPIs, rendiciones y conciliación
  const presupuestal = ['admin', 'residente'].includes(role)
  const [caja, setCaja] = React.useState<string>('todas')
  const [revisando, setRevisando] = React.useState<any>(null)
  const [resolviendo, setResolviendo] = React.useState<any>(null)
  const [comprobante, setComprobante] = React.useState<string | null>(null)

  const rango = React.useMemo(() => rangeFromPreset(preset), [preset])

  // ─── Las cajas y sus saldos ───────────────────────────────────────────
  const cajas = useQuery({
    queryKey: ['cajas', service.id],
    queryFn: async () => {
      const { data, error } = await sb
        .from('v_cash_boxes')
        .select('*')
        .eq('service_id', service.id)
        .order('code')
      if (error) throw error
      return data ?? []
    },
  })

  // ─── Los movimientos del periodo ──────────────────────────────────────
  const movimientos = useQuery({
    queryKey: ['caja-movimientos', service.id, caja, rango.from, rango.to],
    queryFn: async () => {
      let q = sb
        .from('v_cash_movements')
        .select('*')
        .eq('service_id', service.id)
        .gte('occurred_on', rango.from)
        .lte('occurred_on', rango.to)
        .order('occurred_on', { ascending: false })
      if (caja !== 'todas') q = q.eq('cash_box_id', caja)
      const { data, error } = await q
      if (error) throw error
      return data ?? []
    },
  })

  const solicitudes = useQuery({
    queryKey: ['caja-solicitudes', service.id],
    queryFn: async () => {
      const { data, error } = await sb
        .from('deposit_requests')
        .select('*, cash_boxes(code, name, crew_id)')
        .eq('service_id', service.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      // Lo abierto arriba y, dentro de eso, lo urgente primero
      const peso = (s: any) =>
        (SOLICITUD_ABIERTA.includes(s.status) ? 0 : 2) + (s.priority === 'urgente' ? 0 : 1)
      return [...(data ?? [])].sort((a: any, b: any) => peso(a) - peso(b))
    },
  })

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['cajas'] })
    qc.invalidateQueries({ queryKey: ['caja-movimientos'] })
    qc.invalidateQueries({ queryKey: ['caja-solicitudes'] })
  }

  /** Ver la boleta: la ruta se firma al vuelo, el bucket no es público. Un PDF se abre aparte. */
  const verComprobante = async (ruta: string) => {
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(ruta, 3600)
    if (error || !data) { toast.error('No se pudo abrir el comprobante'); return }
    if (/\.pdf$/i.test(ruta)) { window.open(data.signedUrl, '_blank', 'noopener'); return }
    setComprobante(data.signedUrl)
  }

  const resolverMovimiento = async (id: string, estado: 'aprobado' | 'observado' | 'anulado', nota?: string) => {
    const { error } = await sb.rpc('caja_gasto_revisar' as any, { p_id: id, p_estado: estado, p_nota: nota?.trim() || null } as any)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success(
      estado === 'aprobado' ? 'Gasto aprobado'
        : estado === 'observado' ? 'Gasto observado, el capataz lo verá en su celular'
        : 'Gasto anulado'
    )
    setRevisando(null)
    refrescar()
  }

  const sp = useSearchParams()
  const [tab, setTab] = React.useState<string>(() => (presupuestal ? (sp.get('tab') ?? 'resumen') : 'gastos'))
  const [nuevoMov, setNuevoMov] = React.useState(false)
  const irA = (t: string) => { setNuevoMov(t.endsWith(':nuevo')); setTab(t.replace(':nuevo', '')) }
  /** Revisar un gasto desde la tabla del período (puede estar fuera del rango de la lista) */
  const revisarPorId = async (id: string) => {
    const { data, error } = await sb.from('v_cash_movements').select('*').eq('id', id).single()
    if (error || !data) { toast.error('No se pudo abrir el movimiento'); return }
    setRevisando(data)
  }

  const pendientes = movimientos.data?.filter((m: any) => m.status === 'registrado') ?? []
  const solicitudesAbiertas = solicitudes.data?.filter((s: any) => SOLICITUD_ABIERTA.includes(s.status)) ?? []

  const listaDepositos = (
          <>
            {solicitudes.isLoading && <SkeletonList rows={4} />}

            {solicitudes.data?.length === 0 && (
              <EmptyState
                icon={Landmark}
                title="Sin solicitudes"
                description="Cuando una cuadrilla se quede sin fondo, su pedido aparecerá aquí."
              />
            )}

            {solicitudes.data?.map((s: any) => {
              const estado = SOLICITUD_ESTADO[s.status as keyof typeof SOLICITUD_ESTADO]
              return (
                <Card key={s.id}>
                  <CardContent className="flex flex-wrap items-start gap-x-3 gap-y-2 p-4">
                    <div className="min-w-0 flex-1 basis-48">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{s.reason}</p>
                        <Badge variant={estado?.variant ?? 'outline'}>{estado?.label ?? s.status}</Badge>
                        {s.priority === 'urgente' && <Badge variant="destructive">Urgente</Badge>}
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-[13px]">
                        {[
                          s.cash_boxes?.code,
                          fmtDate(s.created_at),
                          s.needed_by && `Para el ${fmtDate(s.needed_by)}`,
                          s.approved_amount != null && Number(s.approved_amount) !== Number(s.amount)
                            && `${s.status === 'depositado' ? 'Depositado' : 'Aprobado'} ${soles(Number(s.approved_amount))}`,
                          s.bank_reference && `Operación ${s.bank_reference}`,
                        ].filter(Boolean).join(' · ')}
                      </p>
                      {s.resolution_note && (
                        <p className="text-muted-foreground mt-1 text-[13px]">«{s.resolution_note}»</p>
                      )}
                    </div>

                    <p className="text-base font-semibold whitespace-nowrap tabular-nums">{soles(Number(s.amount))}</p>

                    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                      {s.voucher_path && (
                        <Button size="sm" variant="outline" onClick={() => verComprobante(s.voucher_path)}>
                          <ReceiptText /> Comprobante
                        </Button>
                      )}

                      {/* Solo el administrador las atiende (Elvis, P47) */}
                      {can.admin && !['depositado', 'rechazado'].includes(s.status) && (
                        <Button size="sm" className={cn(!s.voucher_path && 'col-span-2')} onClick={() => setResolviendo(s)}>
                          <Banknote /> Responder
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </>
  )

  return (
    <>
      <PageHeader
        title={presupuestal ? 'Caja presupuestal' : 'Caja chica'}
        description={presupuestal ? 'Uso interno SERVICON · No visible para COVINCA.' : 'Saldos por cuadrilla, revisión de gastos y solicitudes de depósito'}
        icon={Wallet}
        actions={presupuestal ? undefined : <DateRangeTabs value={preset} onChange={setPreset} />}
      />

      <PageBody>
        {/* Lo que espera una decisión, con su atajo (solo cuenta lo ya cargado) */}
        {!presupuestal && (pendientes.length > 0 || solicitudesAbiertas.length > 0) && (
          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            {pendientes.length > 0 && (
              <button type="button" onClick={() => setTab('gastos')}
                className="border-warning-border bg-warning-bg hover:border-warning flex min-h-12 items-center gap-3 rounded-md border px-4 py-2.5 text-left transition-colors border-l-[3px] border-l-warning">
                <ReceiptText className="text-warning-ink size-4 shrink-0" />
                <span className="min-w-0 flex-1 text-sm"><strong className="tabular-nums">{pendientes.length}</strong> {pendientes.length === 1 ? 'gasto por revisar' : 'gastos por revisar'} <span className="text-muted-foreground text-[13px]">en el período</span></span>
                <ChevronRight className="text-muted-foreground size-4 shrink-0" />
              </button>
            )}
            {solicitudesAbiertas.length > 0 && (
              <button type="button" onClick={() => setTab('depositos')}
                className="border-info-border bg-info-bg hover:border-primary flex min-h-12 items-center gap-3 rounded-md border px-4 py-2.5 text-left transition-colors border-l-[3px] border-l-primary">
                <Landmark className="text-info-ink size-4 shrink-0" />
                <span className="min-w-0 flex-1 text-sm"><strong className="tabular-nums">{solicitudesAbiertas.length}</strong> {solicitudesAbiertas.length === 1 ? 'solicitud de depósito abierta' : 'solicitudes de depósito abiertas'}</span>
                <ChevronRight className="text-muted-foreground size-4 shrink-0" />
              </button>
            )}
          </div>
        )}

        {/* Los saldos: lo primero que administración necesita ver (la caja presupuestal los resume en sus KPIs) */}
        {!presupuestal && <h2 className="text-foreground mb-2 text-base font-semibold">Saldo por caja{caja !== 'todas' && <span className="sigov-titulo text-muted-foreground text-[13px] font-normal"> · toca de nuevo la caja elegida para ver todas</span>}</h2>}
        <div className={cn('grid gap-3 sm:grid-cols-2 xl:grid-cols-3', presupuestal && 'hidden')}>
          {cajas.isLoading && <SkeletonList rows={3} />}
          {/* Sin esto el título quedaba suelto sobre un hueco */}
          {!cajas.isLoading && cajas.data?.length === 0 && (
            <p className="text-muted-foreground border-border rounded-lg border border-dashed px-4 py-3 text-[13px] sm:col-span-2 xl:col-span-3">
              No hay cajas abiertas para mostrar todavía.
            </p>
          )}
          {cajas.data?.map((c: any) => {
            const bajo = Number(c.balance) <= Number(c.low_balance_threshold)
            const elegida = caja === c.id
            return (
              <Card
                key={c.id}
                role="button"
                tabIndex={0}
                aria-pressed={elegida}
                onClick={() => setCaja(elegida ? 'todas' : c.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCaja(elegida ? 'todas' : c.id) } }}
                className={cn(
                  'hover:bg-surface-subtle cursor-pointer transition-colors',
                  elegida && 'border-primary ring-primary ring-1'
                )}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold">{c.crew_name ?? c.name}</p>
                      <p className="text-muted-foreground text-[12px]">Saldo disponible</p>
                      <p className={cn('text-2xl font-semibold tabular-nums', bajo ? 'text-destructive' : 'text-foreground')}>
                        {soles(Number(c.balance))}
                      </p>
                      <p className="text-muted-foreground mt-0.5 truncate text-[12px]">
                        {c.holder_name ?? 'Sin responsable'}
                      </p>
                    </div>
                    {bajo && (
                      <Badge variant="destructive" className="shrink-0">
                        <AlertTriangle /> Saldo bajo
                      </Badge>
                    )}
                  </div>

                  {(Number(c.pending_review) > 0 || Number(c.observed) > 0) && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {Number(c.pending_review) > 0 && (
                        <Badge variant="warning">{c.pending_review} por revisar</Badge>
                      )}
                      {Number(c.observed) > 0 && (
                        <Badge variant="observado">{c.observed} observado</Badge>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>

        <Tabs value={tab} onValueChange={setTab} className={cn('min-w-0', presupuestal ? '' : 'mt-6')}>
          {/* w-0 + min-w-full: la fila de pestañas no ensancha la página en el celular; se desliza */}
          <TabsList className="max-lg:w-0 max-lg:min-w-full">
            {presupuestal && <>
              <TabsTrigger value="resumen"><BarChart3 className="size-3.5" />Resumen</TabsTrigger>
              <TabsTrigger value="movimientos"><ArrowLeftRight className="size-3.5" />Movimientos{solicitudesAbiertas.length > 0 && <Badge variant="warning" className="ml-1.5">{solicitudesAbiertas.length}</Badge>}</TabsTrigger>
              <TabsTrigger value="rendiciones"><FileText className="size-3.5" />Rendiciones</TabsTrigger>
              <TabsTrigger value="conciliacion"><Layers className="size-3.5" />Conciliación</TabsTrigger>
            </>}
            {!presupuestal && <TabsTrigger value="gastos">
              Gastos {pendientes.length > 0 && <Badge variant="warning" className="ml-1.5">{pendientes.length}</Badge>}
            </TabsTrigger>}
            {!presupuestal && <TabsTrigger value="depositos">
              Depósitos {solicitudesAbiertas.length > 0 && (
                <Badge variant="warning" className="ml-1.5">{solicitudesAbiertas.length}</Badge>
              )}
            </TabsTrigger>}
          </TabsList>

          {presupuestal && <TabsContent value="resumen" className="mt-4"><ResumenCaja cajas={cajas.data ?? []} onRevisar={revisarPorId} verComprobante={verComprobante} irA={irA} /></TabsContent>}
          {presupuestal && <TabsContent value="movimientos" className="mt-4">
            <MovimientosCaja cajas={cajas.data ?? []} onRevisar={revisarPorId} verComprobante={verComprobante} nuevo={nuevoMov}
              extra={<div className="space-y-2"><p className="text-sm font-semibold">Solicitudes de depósito de las cuadrillas</p>{listaDepositos}</div>} />
          </TabsContent>}

          {/* ─── Gastos ───────────────────────────────────────────────── */}
          <TabsContent value="gastos" className="mt-4 space-y-2">
            {movimientos.isLoading && <SkeletonList rows={6} />}

            {movimientos.data?.length === 0 && (
              <EmptyState
                icon={ReceiptText}
                title="Sin movimientos en el periodo"
                description="Amplía el rango de fechas o revisa otra caja."
              />
            )}

            {movimientos.data?.map((m: any) => {
              const estado = MOVIMIENTO_ESTADO[m.status as keyof typeof MOVIMIENTO_ESTADO]
              const entra = Number(m.signed_amount) >= 0
              const porRevisar = can.admin && m.status !== 'aprobado' && m.kind !== 'apertura'
              return (
                <Card key={m.id}>
                  <CardContent className="flex flex-wrap items-start gap-x-3 gap-y-2 p-4">
                    <div className="min-w-0 flex-1 basis-48">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{m.description}</p>
                        <Badge variant={estado?.variant ?? 'outline'}>{estado?.label ?? m.status}</Badge>
                        {m.receipt_kind === 'sin_comprobante' ? (
                          <Badge variant="warning">Sin comprobante</Badge>
                        ) : m.kind === 'gasto' && !m.storage_path && (
                          <Badge variant="destructive">Falta la foto</Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-[13px]">
                        {[
                          fmtDate(m.occurred_on),
                          m.box_code,
                          m.category,
                          m.supplier,
                          m.receipt_number,
                          m.created_by_name,
                        ].filter(Boolean).join(' · ')}
                      </p>
                      {m.justification && m.receipt_kind === 'sin_comprobante' && (
                        <p className="mt-1 text-[13px]">
                          <span className="text-muted-foreground">Por qué no hay comprobante: </span>{m.justification}
                        </p>
                      )}
                      {m.review_note && (
                        <p className="text-destructive mt-1 text-[13px]">«{m.review_note}»</p>
                      )}
                    </div>

                    <p className={'text-base font-semibold whitespace-nowrap tabular-nums'}>
                      {entra ? '+' : '−'}{soles(Math.abs(Number(m.signed_amount)))}
                    </p>

                    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                      {m.storage_path && (
                        <Button size="sm" variant="outline" className={cn(!porRevisar && 'col-span-2')} onClick={() => verComprobante(m.storage_path)}>
                          <Eye /> Comprobante
                        </Button>
                      )}
                      {porRevisar && (
                        <Button size="sm" className={cn(!m.storage_path && 'col-span-2')} onClick={() => setRevisando(m)}>
                          <Check /> Revisar
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </TabsContent>

          {/* ─── Solicitudes de depósito ──────────────────────────────── */}
          <TabsContent value="depositos" className="mt-4 space-y-2">
            {listaDepositos}
          </TabsContent>
          {presupuestal && <TabsContent value="rendiciones" className="mt-4"><Rendiciones cajas={cajas.data ?? []} /></TabsContent>}
          {presupuestal && <TabsContent value="conciliacion" className="mt-4"><ConciliacionCaja cajas={cajas.data ?? []} /></TabsContent>}
        </Tabs>
      </PageBody>

      <RevisionDialog
        movimiento={revisando}
        onClose={() => setRevisando(null)}
        onResolver={resolverMovimiento}
        onVerComprobante={verComprobante}
      />

      <DepositoDialog
        solicitud={resolviendo}
        profileId={profile.id}
        serviceId={service.id}
        onClose={() => setResolviendo(null)}
        onHecho={() => { setResolviendo(null); refrescar() }}
      />

      {/* El comprobante, con zoom: el importe de una boleta térmica no se
          lee sin acercar. */}
      <Dialog open={!!comprobante} onOpenChange={(o) => !o && setComprobante(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Comprobante</DialogTitle>
            <DialogDescription>
              Rueda del ratón o doble clic para acercar
            </DialogDescription>
          </DialogHeader>
          {comprobante && (
            <ImageViewer
              src={comprobante}
              alt="Comprobante del gasto"
              descargar="comprobante.jpg"
              className="h-[calc(var(--vh)_*_70)] w-full"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Aprobar, observar o anular un gasto. */
function RevisionDialog({
  movimiento,
  onClose,
  onResolver,
  onVerComprobante,
}: {
  movimiento: any
  onClose: () => void
  onResolver: (id: string, estado: 'aprobado' | 'observado' | 'anulado', nota?: string) => Promise<void>
  onVerComprobante: (ruta: string) => void
}) {
  const [nota, setNota] = React.useState('')
  const [enviando, setEnviando] = React.useState(false)

  React.useEffect(() => { setNota('') }, [movimiento?.id])

  if (!movimiento) return null

  const ejecutar = async (estado: 'aprobado' | 'observado' | 'anulado') => {
    if (estado !== 'aprobado' && !nota.trim()) {
      toast.error('Escribe el motivo: el capataz necesita saber qué corregir')
      return
    }
    setEnviando(true)
    await onResolver(movimiento.id, estado, nota)
    setEnviando(false)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Revisar gasto</DialogTitle>
          <DialogDescription>{movimiento.description}</DialogDescription>
        </DialogHeader>

        <p className="bg-surface-subtle flex items-baseline justify-between rounded-md border border-border px-3 py-2">
          <span className="text-muted-foreground text-[13px]">Importe</span>
          <span className="text-xl font-semibold tabular-nums">{soles(Number(movimiento.amount))}</span>
        </p>
        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          <Dato titulo="Fecha" valor={fmtDate(movimiento.occurred_on)} />
          <Dato titulo="Rubro" valor={movimiento.category ?? '—'} />
          <Dato titulo="Caja" valor={movimiento.box_code} />
          <Dato titulo="Proveedor" valor={movimiento.supplier ?? '—'} />
          <Dato titulo="Comprobante" valor={
            [TIPO_COMPROBANTE[movimiento.receipt_kind] ?? movimiento.receipt_kind, movimiento.receipt_number].filter(Boolean).join(' ') || '—'
          } />
        </dl>

        {movimiento.receipt_kind === 'sin_comprobante' && (
          <div className="bg-warning-bg rounded-md px-3 py-2 text-[13px] border-l-[3px] border-l-warning">
            <p className="font-medium">Sin comprobante</p>
            <p className="text-muted-foreground">{movimiento.justification ?? 'Sin justificación'}</p>
          </div>
        )}

        {movimiento.storage_path ? (
          <Button variant="outline" onClick={() => onVerComprobante(movimiento.storage_path)}>
            <Eye /> Ver el comprobante
          </Button>
        ) : (
          <p className={movimiento.receipt_kind === 'sin_comprobante' ? 'text-muted-foreground text-[13px]' : 'text-destructive text-[13px]'}>
            {movimiento.receipt_kind === 'sin_comprobante'
              ? 'Sin foto: en un gasto sin comprobante es opcional.'
              : 'Este gasto llegó sin foto de comprobante.'}
          </p>
        )}

        <Field label="Motivo" hint="Obligatorio si lo observas o lo anulas">
          <Textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Falta el número de boleta, el importe no coincide…"
            rows={3}
          />
        </Field>

        {/* En el celular «Aprobar» queda arriba, a mano; Anular, la más grave, al final */}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" disabled={enviando} onClick={() => ejecutar('anulado')} className="text-destructive">
            <X /> Anular
          </Button>
          <Button variant="outline" disabled={enviando} onClick={() => ejecutar('observado')} className="text-observado">
            <AlertTriangle /> Observar
          </Button>
          <Button variant="success" disabled={enviando} onClick={() => ejecutar('aprobado')}>
            <Check /> Aprobar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Responder una solicitud de depósito.
 *
 * El administrador la mueve por sus estados —en evaluación, aprobada,
 * observada, rechazada— hasta atenderla. Atender no es solo cambiar un
 * estado: el dinero entra a la caja como movimiento en la misma operación,
 * o el saldo del capataz no sube. Se atiende con el comprobante del
 * depósito (Elvis, P47); el número de operación es opcional.
 */
function DepositoDialog({
  solicitud,
  serviceId,
  onClose,
  onHecho,
}: {
  solicitud: any
  profileId: string
  serviceId: string
  onClose: () => void
  onHecho: () => void
}) {
  const sb = React.useMemo(() => createClient(), [])
  const [monto, setMonto] = React.useState('')
  const [operacion, setOperacion] = React.useState('')
  const [nota, setNota] = React.useState('')
  const [voucher, setVoucher] = React.useState<File | null>(null)
  const [enviando, setEnviando] = React.useState(false)

  React.useEffect(() => {
    setMonto(solicitud ? String(solicitud.approved_amount ?? solicitud.amount) : '')
    setOperacion('')
    setNota('')
    setVoucher(null)
  }, [solicitud?.id])

  if (!solicitud) return null

  const importe = () => {
    const n = Number(monto.replace(',', '.'))
    return Number.isFinite(n) && n > 0 ? n : null
  }

  const depositar = async () => {
    const n = importe()
    if (n == null) { toast.error('Escribe el monto depositado'); return }
    if (!voucher) { toast.error('Adjunta el comprobante del depósito'); return }
    if (voucher.size > 10 * 1024 * 1024) { toast.error('El comprobante pesa más de 10 MB'); return }
    setEnviando(true)
    const extension = (voucher.name.match(/\.(jpe?g|png|webp|pdf)$/i)?.[1] ?? 'jpg').toLowerCase()
    const ruta = `${serviceId}/caja/depositos/${solicitud.id}-${Date.now()}.${extension}`
    const subida = await sb.storage.from('documentos').upload(ruta, voucher, { contentType: voucher.type || undefined })
    if (subida.error) {
      setEnviando(false)
      toast.error('No se pudo subir el comprobante', { description: mensajeAmigable(subida.error) })
      return
    }
    const { error } = await sb.rpc('atender_solicitud_deposito', {
      p_id: solicitud.id,
      p_monto: n,
      p_comprobante: ruta,
      p_operacion: operacion.trim() || undefined,
      p_nota: nota.trim() || undefined,
    })
    setEnviando(false)
    if (error) {
      // Que no quede un comprobante suelto de un depósito que no se registró
      void sb.storage.from('documentos').remove([ruta])
      toast.error(mensajeAmigable(error))
      return
    }
    toast.success('Depósito registrado. El capataz verá el saldo actualizado.')
    onHecho()
  }

  const mover = async (estado: 'en_evaluacion' | 'aprobado' | 'observado' | 'rechazado') => {
    if ((estado === 'observado' || estado === 'rechazado') && !nota.trim()) {
      toast.error(estado === 'observado' ? 'Escribe qué debe corregir' : 'Escribe por qué se rechaza')
      return
    }
    const cambios: { status: typeof estado; resolution_note?: string; approved_amount?: number } = { status: estado }
    if (nota.trim()) cambios.resolution_note = nota.trim()
    if (estado === 'aprobado') {
      const n = importe()
      if (n == null) { toast.error('Escribe el monto que apruebas'); return }
      cambios.approved_amount = n
    }
    setEnviando(true)
    const { error } = await sb.from('deposit_requests').update(cambios).eq('id', solicitud.id)
    setEnviando(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success({
      en_evaluacion: 'Solicitud en evaluación',
      aprobado: 'Solicitud aprobada. Falta registrar el depósito.',
      observado: 'Solicitud observada. El capataz la corregirá desde su celular.',
      rechazado: 'Solicitud rechazada',
    }[estado])
    onHecho()
  }

  const estado = SOLICITUD_ESTADO[solicitud.status as keyof typeof SOLICITUD_ESTADO]

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Responder solicitud</DialogTitle>
          <DialogDescription>
            {solicitud.reason} · pidió {soles(Number(solicitud.amount))}
            {solicitud.priority === 'urgente' && ' · URGENTE'} · {estado?.label ?? solicitud.status}
          </DialogDescription>
        </DialogHeader>

        <Field label="Monto" hint="El que apruebas o el que depositaste">
          <Input value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" />
        </Field>

        <Field label="Comprobante del depósito" hint="Foto o PDF del voucher: obligatorio para registrar el depósito">
          <Input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setVoucher(e.target.files?.[0] ?? null)}
          />
        </Field>

        <Field label="Número de operación" hint="Opcional">
          <Input
            value={operacion}
            onChange={(e) => setOperacion(e.target.value)}
            placeholder="0012345678"
          />
        </Field>

        <Field label="Nota para el capataz" hint="Obligatoria si la observas o la rechazas">
          <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} />
        </Field>

        <p className="text-text-secondary text-[13px] font-medium">Cambiar estado</p>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {solicitud.status === 'solicitado' && (
            <Button size="sm" variant="outline" disabled={enviando} onClick={() => mover('en_evaluacion')}>
              <Eye /> En evaluación
            </Button>
          )}
          {solicitud.status !== 'aprobado' && (
            <Button size="sm" variant="outline" disabled={enviando} onClick={() => mover('aprobado')}>
              <Check /> Aprobar
            </Button>
          )}
          {solicitud.status !== 'observado' && (
            <Button size="sm" variant="outline" disabled={enviando} onClick={() => mover('observado')}>
              <AlertTriangle /> Observar
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={enviando} onClick={() => mover('rechazado')}>
            <X /> Rechazar
          </Button>
        </div>

        <DialogFooter>
          <Button variant="success" className="w-full sm:w-auto" disabled={enviando} onClick={depositar}>
            <Banknote /> Registrar depósito
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-muted-foreground text-[12px]">{titulo}</dt>
      <dd className="font-medium">{valor}</dd>
    </div>
  )
}
