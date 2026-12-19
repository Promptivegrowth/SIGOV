'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BellOff, CheckCheck, ChevronRight, Info, CircleCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDateTime } from '@/lib/utils'
import { agruparPorDia, hora } from './por-dia'

/**
 * Notificaciones (guía 9.10): un aviso agrupado por PCI y evento, no uno por
 * ítem. Abrirlo lleva a los casos; marcarlo leído no cierra observaciones ni
 * cambia permisos.
 *
 * Rediseño UX (22/12): solo presentación. Los avisos se agrupan por día
 * (Hoy, Ayer, …) en filas compactas que se abren con un toque; la consulta,
 * el filtro Vigentes/Todas y el «marcar leído» al abrir son los de siempre.
 */
export function NotificacionesClient() {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [filtro, setFiltro] = React.useState<'vigentes' | 'todas'>('vigentes')
  const lista = useQuery({
    queryKey: ['notificaciones', service.id, profile.id, filtro],
    queryFn: async () => {
      let c = sb.from('notifications').select('id, type, title, body, url, severity, read_at, created_at, actualizada_at, resuelta_at, data')
        .eq('profile_id', profile.id).eq('service_id', service.id).order('created_at', { ascending: false }).limit(100)
      if (filtro === 'vigentes') c = c.is('resuelta_at', null)
      return ((await c).data ?? []) as any[]
    },
  })
  const leer = async (ids: string[]) => {
    if (!ids.length) return
    await sb.from('notifications').update({ read_at: new Date().toISOString() } as any).in('id', ids)
    qc.invalidateQueries({ queryKey: ['notificaciones'] })
  }
  const filas = lista.data ?? []
  const noLeidas = filas.filter((n) => !n.read_at)
  const grupos = agruparPorDia(filas, (n) => n.created_at)

  return (
    <>
      <PageHeader
        icon={Bell}
        title="Notificaciones"
        description="Avisos agrupados por PCI; cada caso se revisa por separado."
        actions={
          <Button size="sm" variant="outline" disabled={!noLeidas.length} onClick={() => leer(noLeidas.map((n) => n.id))}>
            <CheckCheck className="size-4" />
            Marcar todas leídas
          </Button>
        }
      />
      <PageBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="tablist" aria-label="Filtro de avisos" className="bg-muted inline-flex rounded-xl p-1">
            {(['vigentes', 'todas'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filtro === k}
                onClick={() => setFiltro(k)}
                className={cn(
                  'min-h-11 rounded-lg px-4 text-[13px] font-semibold transition-colors lg:min-h-9',
                  filtro === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {k === 'vigentes' ? 'Vigentes' : 'Todas'}
              </button>
            ))}
          </div>
          {!lista.isLoading && filas.length > 0 && (
            <p className="text-muted-foreground text-[12.5px]">
              {filas.length} {filas.length === 1 ? 'aviso' : 'avisos'}
              {noLeidas.length > 0 && <span className="text-primary font-semibold"> · {noLeidas.length} sin leer</span>}
            </p>
          )}
        </div>

        {lista.isLoading ? <SkeletonList rows={5} /> : filas.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground flex flex-col items-center gap-2 p-8 text-center text-[13px]">
              <BellOff className="size-6" />
              {filtro === 'vigentes' ? 'Sin avisos vigentes. Revisa «Todas» para ver los ya atendidos.' : 'Sin notificaciones.'}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {grupos.map((g) => (
              <section key={g.clave} aria-label={g.titulo}>
                <h2 className="text-muted-foreground mb-1.5 px-1 text-[12px] font-semibold tracking-wide uppercase">
                  {g.titulo} <span className="font-normal normal-case">· {g.filas.length}</span>
                </h2>
                <Card className="overflow-hidden">
                  <ul className="divide-y divide-border">
                    {g.filas.map((n) => (
                      <li key={n.id}>
                        <FilaAviso n={n} alAbrir={() => !n.read_at && leer([n.id])} />
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            ))}
          </div>
        )}
        <p className="text-muted-foreground flex items-center gap-2 text-[12px]"><Info className="text-info size-3.5 shrink-0" />Marcar un aviso como leído no cierra las observaciones ni da conformidad.</p>
      </PageBody>
    </>
  )
}

const TONO_AVISO = (sev: string) =>
  sev === 'warning' ? 'text-warning bg-warning/12' : sev === 'danger' ? 'text-destructive bg-destructive/10' : 'text-info bg-info/10'

function FilaAviso({ n, alAbrir }: { n: any; alAbrir: () => void }) {
  const actualizada = n.actualizada_at && n.actualizada_at !== n.created_at
  const cuerpo = (
    <>
      <span className={cn('relative mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg', TONO_AVISO(n.severity))}>
        <Bell className="size-4" />
        {!n.read_at && <span className="bg-primary ring-card absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2" aria-label="Sin leer" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-[13px] leading-snug', !n.read_at ? 'font-semibold' : 'font-medium')}>{n.title}</span>
        {n.body && <span className="text-muted-foreground line-clamp-2 block text-[12.5px] leading-snug">{n.body}</span>}
        <span className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
          <span className="tabular-nums">{hora(n.created_at)}</span>
          {actualizada && <span>· actualizada {fmtDateTime(n.actualizada_at)}</span>}
          {n.resuelta_at && (
            <span className="bg-success/12 text-success inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium">
              <CircleCheck className="size-3" />
              Atendida: {n.data?.resuelta_motivo ?? 'ya no quedan ítems pendientes de este aviso'}
            </span>
          )}
        </span>
      </span>
    </>
  )
  if (!n.url) {
    return <div className={cn('flex items-start gap-3 px-4 py-3', !n.read_at && 'bg-primary/[0.04]')}>{cuerpo}</div>
  }
  return (
    <Link
      href={n.resuelta_at ? String(n.url).split('?')[0] : n.url}
      onClick={alAbrir}
      className={cn('group hover:bg-secondary/60 flex min-h-11 items-start gap-3 px-4 py-3 transition-colors', !n.read_at && 'bg-primary/[0.04]')}
    >
      {cuerpo}
      <span className="text-primary mt-1 flex shrink-0 items-center gap-0.5 text-[12.5px] font-semibold">
        <span className="hidden lg:inline">Abrir</span>
        <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  )
}
