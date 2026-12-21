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
    ? { icon: CloudOff, texto: pending ? `${pending} en cola` : 'Sin señal', clase: 'bg-[#011A36] text-white' }
    : state.running
      ? { icon: RefreshCw, texto: 'Enviando', clase: 'bg-info/12 text-info-ink', gira: true }
      : failed > 0
        ? { icon: CloudAlert, texto: `${failed} con error`, clase: 'bg-destructive/12 text-danger-ink' }
        : pending > 0
          ? { icon: CloudUpload, texto: `${pending} por enviar`, clase: 'bg-accent/12 text-accent-ink' }
          : { icon: CloudCheck, texto: 'Al día', clase: 'bg-success/12 text-success-ink' }
  const Icono = s.icon

  return (
    <Link
      href="/sincronizacion"
      aria-label={`Sincronización: ${s.texto}`}
      className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold transition-colors lg:hidden', s.clase)}
    >
      <Icono className={cn('size-4', 'gira' in s && s.gira && 'animate-spin')} />
      <span className="max-[359px]:sr-only">{s.texto}</span>
    </Link>
  )
}
