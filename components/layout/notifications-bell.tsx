'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BellOff, CheckCheck, TriangleAlert, Info, CircleCheck, Siren } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverTrigger, PopoverContent, ScrollArea } from '@/components/ui/primitives'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { cn, fmtRelative } from '@/lib/utils'
import { enablePush, pushSupported, pushPermission } from '@/lib/push'
import { toast } from 'sonner'

const ICONS = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: Siren,
} as const

export function NotificationsBell() {
  const { profile } = useSession()
  const qc = useQueryClient()
  const [pushState, setPushState] = React.useState<NotificationPermission | 'unsupported'>('default')

  React.useEffect(() => {
    setPushState(pushSupported() ? pushPermission() : 'unsupported')
  }, [])

  const { data: items = [] } = useQuery({
    queryKey: ['notifications', profile.id],
    queryFn: async () => {
      const sb = createClient()
      const { data } = await sb
        .from('notifications')
        .select('id, type, title, body, url, severity, read_at, created_at, actualizada_at, resuelta_at, data')
        .order('created_at', { ascending: false })
        .limit(25)
      return data ?? []
    },
    refetchInterval: 90_000,
  })

  // VIS-03: un aviso cuya cola ya quedó vacía (resuelto) no cuenta como pendiente ni lleva a un filtro vacío
  const unread = items.filter((n: any) => !n.read_at && !n.resuelta_at).length
  const marcarLeido = async (id: string) => {
    await createClient().from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null)
    qc.invalidateQueries({ queryKey: ['notifications'] })
    qc.invalidateQueries({ queryKey: ['pending-counts'] })
  }

  const markAll = async () => {
    const sb = createClient()
    await sb
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null)
      .eq('profile_id', profile.id)
    qc.invalidateQueries({ queryKey: ['notifications'] })
    qc.invalidateQueries({ queryKey: ['pending-counts'] })
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread > 0 ? `Notificaciones: ${unread} sin leer` : 'Notificaciones'}>
          <Bell className={cn('size-4.5', unread > 0 && 'sigov-campana')} />
          {unread > 0 && (
            // El número cabe entero (antes un punto de 16 px con texto de 12 px recortaba el «9+»)
            <span aria-hidden className="sigov-contador bg-primary text-primary-foreground ring-card absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-[4px] px-1 text-[12px] leading-none font-semibold tabular-nums ring-2">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h4 className="text-sm font-semibold">Notificaciones</h4>
            <p className="text-muted-foreground text-[12px] leading-4">
              {unread > 0 ? `${unread} sin leer` : 'Todo al día'}
            </p>
          </div>
          {unread > 0 && (
            <Button variant="ghost" size="sm" onClick={markAll} className="text-[12px]">
              <CheckCheck className="size-3.5" />
              Marcar leídas
            </Button>
          )}
        </div>

        {pushState !== 'granted' && pushState !== 'unsupported' && (
          <div className="bg-surface-subtle border-b border-border px-4 py-3">
            <p className="text-text-secondary text-[12px] leading-4">
              Activa las notificaciones push para enterarte de PCIs por vencer y partes observados
              incluso con la app cerrada.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2 text-[12px]"
              onClick={async () => {
                const ok = await enablePush()
                setPushState(pushPermission())
                toast[ok ? 'success' : 'error'](
                  ok ? 'Notificaciones activadas' : 'No se pudieron activar las notificaciones'
                )
              }}
            >
              <Bell className="size-3" />
              Activar notificaciones
            </Button>
          </div>
        )}

        <ScrollArea className="max-h-[400px]">
          {items.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-12">
              <BellOff aria-hidden className="size-4" />
              <p className="text-[13px]">Sin notificaciones</p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((n: any) => {
                const Icon = ICONS[n.severity as keyof typeof ICONS] ?? Info
                const color =
                  n.severity === 'danger' ? 'text-destructive'
                  : n.severity === 'warning' ? 'text-warning'
                  : n.severity === 'success' ? 'text-success'
                  : 'text-muted-foreground'
                const body = (
                  <div className={cn('flex gap-3 px-4 py-3 transition-colors', !n.read_at && !n.resuelta_at && 'bg-primary/[0.04]', n.resuelta_at && 'opacity-75')}>
                    <Icon className={cn('mt-0.5 size-4 shrink-0', color)} />
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-[13px] leading-5', !n.read_at && !n.resuelta_at && 'font-medium')}>
                        {n.title}
                      </p>
                      {n.resuelta_at && (
                        <p className="text-success mt-0.5 text-[12px] leading-4 font-medium">Atendido {fmtRelative(n.resuelta_at)}: {n.data?.resuelta_motivo ?? 'ya no quedan ítems pendientes de este aviso'}</p>
                      )}
                      {n.body && (
                        <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[12px] leading-4">
                          {n.body}
                        </p>
                      )}
                      <p className="text-muted-foreground mt-1 text-[12px] leading-4">{fmtRelative(n.actualizada_at ?? n.created_at)}{n.actualizada_at ? ' (cifra actualizada)' : ''}</p>
                    </div>
                    {!n.read_at && !n.resuelta_at && <span className="bg-primary mt-1.5 size-1.5 shrink-0 rounded-full" />}
                  </div>
                )
                return (
                  <li key={n.id} className="hover:bg-surface-subtle">
                    {/* Resuelto: abre el PCI con todos sus estados, no el filtro que ya quedó vacío */}
                    {n.url ? <Link href={n.resuelta_at ? String(n.url).split('?')[0] : n.url} onClick={() => !n.read_at && marcarLeido(n.id)}>{body}</Link> : body}
                  </li>
                )
              })}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
