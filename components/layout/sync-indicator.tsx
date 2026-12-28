'use client'

import * as React from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { RefreshCw, CloudOff, CloudCheck, CloudAlert, Cloud } from 'lucide-react'
import { db, outboxCounts, storageEstimate } from '@/lib/offline/db'
import { subscribeSync, syncNow, retryFailed, type SyncState } from '@/lib/offline/sync'
import { cn, fmtRelative, bytes } from '@/lib/utils'
import { Tip } from '@/components/ui/primitives'
import { Button } from '@/components/ui/button'
import {
  Popover, PopoverTrigger, PopoverContent,
} from '@/components/ui/primitives'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

export function SyncIndicator({ collapsed }: { collapsed?: boolean }) {
  const [state, setState] = React.useState<SyncState>({
    running: false, lastSyncAt: null, lastResult: null, online: true,
  })
  const [storage, setStorage] = React.useState<{ usage: number; quota: number; pct: number } | null>(null)

  React.useEffect(() => subscribeSync(setState), [])
  React.useEffect(() => {
    void storageEstimate().then(setStorage)
  }, [state.lastSyncAt])

  const counts = useLiveQuery(() => outboxCounts(), [], {
    pendiente: 0, sincronizando: 0, error: 0, total: 0, sincronizado: 0,
  })

  const pending = counts.pendiente + counts.sincronizando
  const failed = counts.error

  const status = !state.online
    ? 'offline'
    : state.running
      ? 'syncing'
      : failed > 0
        ? 'error'
        : pending > 0
          ? 'pending'
          : 'ok'

  const meta = {
    // `barra`: el tono sobre el navy de la barra lateral (blanco/80 o lima, legible);
    // `color`/`dot`: el tono dentro del panel, sobre la superficie clara
    offline: { icon: CloudOff, label: 'Sin conexión', barra: 'text-text-secondary', color: 'text-muted-foreground', dot: 'bg-muted-foreground' },
    syncing: { icon: RefreshCw, label: 'Sincronizando…', barra: 'text-foreground', color: 'text-primary', dot: 'bg-primary' },
    error: { icon: CloudAlert, label: `${failed} con error`, barra: 'text-destructive', color: 'text-destructive', dot: 'bg-destructive' },
    pending: { icon: Cloud, label: `${pending} pendiente${pending === 1 ? '' : 's'}`, barra: 'text-warning-ink', color: 'text-text-secondary', dot: 'bg-white/80' },
    ok: { icon: CloudCheck, label: 'Todo sincronizado', barra: 'text-text-secondary', color: 'text-success', dot: 'bg-success' },
  }[status]

  const Icon = meta.icon

  const trigger = (
    <button
      className={cn(
        'flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-left transition-colors duration-150 ease-out hover:bg-surface-subtle lg:min-h-10',
        collapsed && 'lg:justify-center lg:px-0'
      )}
    >
      <span className="relative">
        <Icon className={cn('size-4', meta.barra, state.running && 'animate-spin motion-reduce:animate-none')} />
        {/* El punto dice el estado: lima = al día (solo sobre navy), rojo = error */}
        {(pending > 0 || failed > 0 || status === 'ok') && !state.running && (
          <span className={cn('absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-sidebar', status === 'error' ? 'bg-[#F04438]' : status === 'ok' ? 'bg-success' : 'bg-warning')} />
        )}
      </span>
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-[12px] leading-4 font-medium', meta.barra)}>
            {meta.label}
          </span>
          <span className="block truncate text-[12px] leading-4 text-muted-foreground">
            {state.lastSyncAt ? fmtRelative(new Date(state.lastSyncAt)) : 'sin sincronizar aún'}
          </span>
        </span>
      )}
    </button>
  )

  return (
    <Popover>
      <PopoverTrigger asChild>
        {collapsed ? <Tip label={meta.label} side="right">{trigger}</Tip> : trigger}
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold">Estado de sincronización</h4>
          <span className={cn('flex items-center gap-1.5 text-[12px] font-medium', meta.color)}>
            <span className={cn('size-1.5 rounded-full', meta.dot)} />
            {state.online ? 'En línea' : 'Sin conexión'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            { label: 'Pendientes', value: counts.pendiente, cls: 'text-foreground' },
            { label: 'Enviados', value: counts.sincronizado, cls: 'text-foreground' },
            { label: 'Con error', value: counts.error, cls: counts.error > 0 ? 'text-destructive' : 'text-foreground' },
          ].map((s) => (
            <div key={s.label} className="border-border rounded-md border p-2.5 text-center">
              <div className={cn('text-[20px] leading-7 font-semibold tabular-nums', s.cls)}>{s.value}</div>
              <div className="text-muted-foreground text-[12px] leading-4">{s.label}</div>
            </div>
          ))}
        </div>

        {state.lastResult && (
          <p className="text-muted-foreground mt-3 text-[12px] leading-4">
            Última sincronización: {state.lastResult.pushed} enviados, {state.lastResult.pulled} recibidos
            {state.lastResult.blobs > 0 && `, ${state.lastResult.blobs} fotos`} en {state.lastResult.durationMs} ms.
          </p>
        )}

        {storage && (
          <div className="mt-3">
            <div className="text-muted-foreground flex justify-between text-[12px] leading-4">
              <span>Almacenamiento del dispositivo</span>
              <span className="tabular-nums">
                {bytes(storage.usage)} / {bytes(storage.quota)}
              </span>
            </div>
            <div className="bg-muted mt-1 h-1 overflow-hidden rounded-[2px]">
              <div
                className={cn('sigov-crece h-full rounded-[2px]', storage.pct > 85 ? 'bg-destructive' : 'bg-primary')}
                style={{ width: `${Math.min(storage.pct, 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-4 flex gap-2">
          <Button
            size="sm"
            className="flex-1"
            loading={state.running}
            onClick={async () => {
              const r = await syncNow()
              if (r.error === 'offline') toast.error('Sin conexión. Se sincronizará al recuperar señal.')
              else toast.success(`Sincronizado: ${r.pushed} enviados, ${r.pulled} recibidos`)
            }}
          >
            <RefreshCw className="size-3.5" />
            Sincronizar ahora
          </Button>
          {failed > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await retryFailed()
                toast.info('Reintentando registros con error')
              }}
            >
              Reintentar {failed}
            </Button>
          )}
        </div>

        {failed > 0 && <FailedList />}
      </PopoverContent>
    </Popover>
  )
}

function FailedList() {
  const failed = useLiveQuery(
    () => db.outbox.where('status').equals('error').limit(4).toArray(),
    [],
    []
  )
  if (!failed.length) return null
  return (
    <div className="border-border mt-3 space-y-1.5 border-t pt-3">
      {failed.map((f) => (
        <div key={f.client_id} className="text-[12px] leading-4">
          <div className="text-destructive font-medium">{f.label}</div>
          <div className="text-muted-foreground truncate">{mensajeAmigable(f.last_error)}</div>
        </div>
      ))}
    </div>
  )
}
