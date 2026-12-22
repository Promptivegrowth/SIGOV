'use client'

import * as React from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { WifiOff, RefreshCw, CloudUpload } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { subscribeSync, syncNow, type SyncState } from '@/lib/offline/sync'
import { db } from '@/lib/offline/db'

export function OfflineBanner() {
  const [state, setState] = React.useState<SyncState>({
    running: false, lastSyncAt: null, lastResult: null, online: true,
  })

  React.useEffect(() => subscribeSync(setState), [])

  const pending = useLiveQuery(
    () => db.outbox.where('status').anyOf('pendiente', 'error').count(),
    [],
    0
  )

  const show = !state.online || (pending > 0 && !state.running)

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          // Fijo bajo la barra superior: no se pierde al bajar por el parte
          className="sticky top-14 z-20 overflow-hidden"
        >
          <div
            className={
              !state.online
                // Aviso: fondo tenue, borde izquierdo de 3 px del estado, acción outline
                ? 'bg-surface-subtle border-border text-foreground flex items-center gap-2.5 border-b border-l-[3px] border-l-[#3D4B5F] px-4 py-2 lg:px-8 dark:border-l-[#A9B6C7]'
                : 'bg-surface-subtle border-border flex items-center gap-2.5 border-b border-l-[3px] border-l-primary px-4 py-2 lg:px-8'
            }
          >
            {!state.online ? (
              <>
                <WifiOff aria-hidden className="text-text-secondary size-4 shrink-0" />
                <p className="flex-1 text-[13px] leading-5 font-medium">
                  Trabajando sin conexión. Todo lo que registres se guarda en el dispositivo y se
                  enviará al recuperar señal.
                </p>
                {pending > 0 && (
                  <span className="border-border-strong text-text-secondary rounded-[4px] border px-1.5 text-[12px] leading-5 font-semibold tabular-nums">
                    {pending} en cola
                  </span>
                )}
              </>
            ) : (
              <>
                <CloudUpload aria-hidden className="text-primary size-4 shrink-0" />
                <p className="flex-1 text-[13px] leading-5">
                  <span className="font-semibold tabular-nums">{pending}</span>{' '}
                  {pending === 1 ? 'registro pendiente' : 'registros pendientes'} de enviar al servidor.
                </p>
                {/* 44 px en el celular: se toca con guantes */}
                <button
                  onClick={() => void syncNow()}
                  className="border-border-strong bg-card hover:bg-surface-subtle text-foreground focus-visible:ring-ring flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none lg:min-h-8"
                >
                  <RefreshCw className="size-4" />
                  Sincronizar
                </button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
