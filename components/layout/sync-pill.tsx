'use client'

import * as React from 'react'
import Link from 'next/link'
import { useLiveQuery } from 'dexie-react-hooks'
import { RefreshCw, CloudOff, CloudCheck, CloudAlert, CloudUpload } from 'lucide-react'
import { outboxCounts } from '@/lib/offline/db'
import { subscribeSync, type SyncState } from '@/lib/offline/sync'
import { cn } from '@/lib/utils'

/**
 * El estado de la sincronización, siempre a la vista en el celular.
 *
 * En escritorio vive al pie del menú lateral; en el celular ese menú está
 * escondido tras la hamburguesa y la cuadrilla no sabía si lo del día ya
 * llegó al servidor. Lee el mismo estado que el indicador del menú y lleva a
 * «Sincronización», donde están el detalle y el botón de reintento.
 */
export function SyncPill() {
  const [state, setState] = React.useState<SyncState>({
    running: false, lastSyncAt: null, lastResult: null, online: true,
  })
  React.useEffect(() => subscribeSync(setState), [])
  const counts = useLiveQuery(() => outboxCounts(), [], {
    pendiente: 0, sincronizando: 0, error: 0, total: 0, sincronizado: 0,
  })
  const pending = counts.pendiente + counts.sincronizando
  const failed = counts.error

  const s = !state.online
    // Un chip con borde, neutro salvo el estado que es dato (error en rojo, al día en verde)
    ? { icon: CloudOff, texto: pending ? `${pending} en cola` : 'Sin señal', clase: 'border-border-strong text-foreground' }
    : state.running
      ? { icon: RefreshCw, texto: 'Enviando', clase: 'border-border-strong text-primary', gira: true }
      : failed > 0
        ? { icon: CloudAlert, texto: `${failed} con error`, clase: 'border-destructive/40 text-destructive' }
        : pending > 0
          ? { icon: CloudUpload, texto: `${pending} por enviar`, clase: 'border-border-strong text-text-secondary' }
          : { icon: CloudCheck, texto: 'Al día', clase: 'border-border text-success' }
  const Icono = s.icon

  return (
    <Link
      href="/sincronizacion"
      aria-label={`Sincronización: ${s.texto}`}
      className={cn('bg-card hover:bg-surface-subtle inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[12px] leading-4 font-medium transition-colors lg:hidden', s.clase)}
    >
      <Icono aria-hidden className={cn('size-4', 'gira' in s && s.gira && 'animate-spin motion-reduce:animate-none')} />
      <span className="max-[359px]:sr-only">{s.texto}</span>
    </Link>
  )
}
