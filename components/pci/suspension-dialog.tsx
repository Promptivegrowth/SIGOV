'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Zap, ArrowRight, CalendarX2, CalendarPlus, TriangleAlert,
  RotateCcw, CircleCheck, Info,
} from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { createClient } from '@/lib/supabase/client'
import { fmtDate, cn, truncate } from '@/lib/utils'
import { PCI_PRIORITY } from '@/lib/constants'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

/**
 * MOTOR DE REPROGRAMACIÓN POR PCI PRIORITARIO
 *
 * Requisito crítico de la propuesta. El flujo es:
 *   simular (dry-run) → mostrar el diff antes/después → aplicar en transacción.
 * Nada se toca hasta que el supervisor ve exactamente qué va a cambiar.
 */
export function SuspensionDialog({
  open,
  onOpenChange,
  pci,
  onApplied,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  pci: any
  onApplied?: () => void
}) {
  const sb = React.useMemo(() => createClient(), [])
  const [applying, setApplying] = React.useState(false)
  const [result, setResult] = React.useState<any>(null)

  const preview = useQuery({
    queryKey: ['pci-suspension-preview', pci.id, open],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await sb.rpc('preview_pci_suspension', { p_pci_id: pci.id })
      if (error) throw error
      return data as any
    },
  })

  const applied = !!pci.suspension_applied_at

  const apply = async () => {
    setApplying(true)
    const { data, error } = await sb.rpc('apply_pci_suspension', { p_pci_id: pci.id })
    setApplying(false)
    if (error) {
      toast.error(mensajeAmigable(error))
      return
    }
    const r = data as any
    if (!r?.applied) {
      toast.warning(r?.reason ?? 'No se aplicó la reprogramación')
      return
    }
    setResult(r)
    toast.success(
      `Programación reordenada: ${r.items_suspended} ítems suspendidos, ${r.items_created} creados para atender el PCI`
    )
    onApplied?.()
  }

  const revert = async () => {
    const { data: susp } = await sb
      .from('plan_suspensions')
      .select('id')
      .eq('pci_id', pci.id)
      .is('reverted_at', null)
      .limit(1)
      .single()
    if (!susp) return toast.error('No hay una suspensión activa para revertir')

    const { data, error } = await sb.rpc('revert_pci_suspension', { p_suspension_id: susp.id })
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(`Reprogramación revertida (${(data as any)?.restored ?? 0} ítems restaurados)`)
    setResult(null)
    onApplied?.()
    onOpenChange(false)
  }

  const pv = preview.data
  const toSuspend = pv?.to_suspend ?? []
  const toCreate = pv?.to_create ?? []
  const prio = PCI_PRIORITY[pci.priority as keyof typeof PCI_PRIORITY]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[calc(var(--vh)_*_90)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span className="text-muted-foreground flex size-5 items-center justify-center">
              <Zap className="size-4.5" />
            </span>
            Reprogramación automática por PCI prioritario
          </DialogTitle>
          <DialogDescription>
            {pci.code} · <Badge variant="neutral" className="ml-1">{['alta', 'critica'].includes(pci.priority) && <span aria-hidden className="bg-destructive size-1.5 rounded-full" />}{prio.label}</Badge>
            <span className="mt-1.5 block">
              El sistema detecta los ítems de la programación semanal que colisionan con este PCI
              (mismo tramo y solapamiento de progresivas), los suspende y los reordena, y crea los
              ítems necesarios para atenderlo con prioridad máxima.
            </span>
          </DialogDescription>
        </DialogHeader>

        {preview.isLoading ? (
          <div className="space-y-2 py-8">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-12 rounded-lg" />
            ))}
          </div>
        ) : !pv?.ok ? (
          <div className="bg-muted/60 flex items-start gap-3 rounded-lg p-4">
            <Info className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            <p className="text-[13px]">{pv?.reason ?? 'No se pudo simular la reprogramación.'}</p>
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto">
            {/* Contexto del plan afectado */}
            <div className="bg-muted/50 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg px-4 py-3 text-[13px]">
              <span>
                <span className="text-muted-foreground">Semana afectada: </span>
                <strong>N.º {pv.plan.week}</strong>
              </span>
              <span>
                <span className="text-muted-foreground">Del </span>
                <strong>{fmtDate(pv.plan.starts_on)}</strong>
                <span className="text-muted-foreground"> al </span>
                <strong>{fmtDate(pv.plan.ends_on)}</strong>
              </span>
              {applied && (
                <Badge variant="danger" className="ml-auto">
                  <CircleCheck className="size-2.5" />
                  Ya aplicada
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* ── Se suspende ─────────────────────────────────────── */}
              <section>
                <h4 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                  <CalendarX2 className="text-muted-foreground size-4" />
                  Se suspende y reprograma
                  <Badge variant="neutral">{toSuspend.length}</Badge>
                </h4>
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                  {!toSuspend.length ? (
                    <p className="text-muted-foreground rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs">
                      Ningún ítem de la programación colisiona con este PCI.
                    </p>
                  ) : (
                    toSuspend.map((it: any, i: number) => (
                      <div
                        key={it.id}
                        className="bg-card rounded-md border border-border px-3 py-2"
                      >
                        <p className="truncate text-[13px] font-medium">{it.actividad}</p>
                        <p className="text-muted-foreground truncate text-xs">
                          {it.tramo} · {it.progresiva}
                          {it.cuadrilla ? ` · ${it.cuadrilla}` : ''}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-xs">
                          <span className="text-muted-foreground line-through">{fmtDate(it.fecha_actual)}</span>
                          <ArrowRight className="text-muted-foreground size-3" />
                          <span className="text-foreground font-semibold">{fmtDate(it.fecha_propuesta)}</span>
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* ── Se crea ─────────────────────────────────────────── */}
              <section>
                <h4 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                  <CalendarPlus className="text-muted-foreground size-4" />
                  Se agrega para atender el PCI
                  <Badge variant="neutral">{Math.min(toCreate.length, 60)}</Badge>
                </h4>
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                  {!toCreate.length ? (
                    <p className="text-muted-foreground rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs">
                      No hay ítems del PCI listos para programar (requieren tramo y actividad).
                    </p>
                  ) : (
                    toCreate.slice(0, 60).map((it: any, i: number) => (
                      <div
                        key={it.item_number}
                        className="bg-card rounded-md border border-border px-3 py-2"
                      >
                        <p className="truncate text-[13px] font-medium">
                          Ítem {it.item_number} · {truncate(it.descripcion, 60)}
                        </p>
                        <p className="text-muted-foreground truncate text-xs">{it.tramo}</p>
                        <p className="mt-1 flex items-center gap-2 text-xs">
                          <span className="text-foreground font-semibold">
                            Programar {fmtDate(it.fecha_propuesta)}
                          </span>
                          <span className="text-muted-foreground">vence {fmtDate(it.vence)}</span>
                        </p>
                      </div>
                    ))
                  )}
                  {toCreate.length > 60 && (
                    <p className="text-muted-foreground px-3 py-2 text-center text-xs">
                      + {toCreate.length - 60} ítems más se programarán en las semanas siguientes
                    </p>
                  )}
                </div>
              </section>
            </div>

            {result && (
              <div className="bg-success-bg border-success-border border-l-success flex items-start gap-3 rounded-md border border-l-[3px] px-4 py-3">
                <CircleCheck className="text-success-ink mt-0.5 size-4 shrink-0" />
                <p className="text-[13px]">
                  Aplicado: <strong>{result.items_suspended}</strong> ítems suspendidos y reprogramados,{' '}
                  <strong>{result.items_created}</strong> creados con prioridad 1. Se notificó por push
                  a las cuadrillas afectadas.
                </p>
              </div>
            )}

            {!applied && (
              <div className="bg-warning-bg border-warning-border border-l-warning flex items-start gap-3 rounded-md border border-l-[3px] px-4 py-3">
                <TriangleAlert className="text-warning-ink mt-0.5 size-4 shrink-0" />
                <p className="text-[13px] leading-5">
                  La operación se aplica en una sola transacción y queda registrada en el historial de
                  suspensiones. Es reversible desde esta misma pantalla.
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          {applied ? (
            <Button variant="outline" onClick={revert}>
              <RotateCcw className="size-4" />
              Revertir reprogramación
            </Button>
          ) : (
            <Button
              variant="destructive"
              onClick={apply}
              loading={applying}
              disabled={!pv?.ok || (!toSuspend.length && !toCreate.length)}
            >
              <Zap className="size-4" />
              Aplicar reprogramación
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
