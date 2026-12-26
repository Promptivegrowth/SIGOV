'use client'

import * as React from 'react'
import Link from 'next/link'
import { MenuFila } from '@/components/shared/menu-fila'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { MessageSquareWarning, MessagesSquare, CheckCircle2, Search, Eye, Info, Calendar, User, Layers } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from "@/components/ui/badge"
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtNumber } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { AtajosFecha } from '@/components/paquetes/descarga-ui'

/**
 * Bandeja de observaciones de revisión (maquetas V03/V07; guía 9.4).
 * Una sola lista de casos con origen SERVICON o COVINCA, por estado;
 * «Ver detalle» abre el mismo ítem en su pestaña Observaciones. Los avisos
 * van agrupados por PCI, pero cada observación permanece individual.
 */
const PESTANAS = [
  { k: 'abierta', t: 'Abiertas', d: 'Sin respuesta aún', icono: MessageSquareWarning, c: 'text-observado', activo: 'border-observado ring-observado/25' },
  { k: 'respondida', t: 'Respondidas', d: 'Con respuesta, por cerrar', icono: MessagesSquare, c: 'text-info', activo: 'border-info ring-info/25' },
  { k: 'cerrada', t: 'Cerradas', d: 'Resueltas', icono: CheckCircle2, c: 'text-success', activo: 'border-success ring-success/25' },
] as const
const ESTADO: Record<string, 'observado' | 'info' | 'success'> = {
  abierta: 'observado', respondida: 'info', cerrada: 'success',
}
const fase = (f?: string | null) => ({ antes: 'Antes', durante: 'Durante', despues: 'Después', general: 'General', metrado: 'Metrado' } as Record<string, string>)[f ?? ''] ?? null

export function RevisionClient() {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const f = {
    estado: sp.get('estado') ?? 'abierta', pci: sp.get('pci') ?? '', plazo: sp.get('plazo') ?? '', crew: sp.get('crew') ?? '',
    desde: sp.get('desde') ?? '', hasta: sp.get('hasta') ?? '', q: sp.get('q') ?? '', origen: sp.get('origen') ?? '',
  }
  const fijar = (c: Partial<typeof f>) => {
    const n = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(c)) { if (v) n.set(k, v); else n.delete(k) }
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const [q, setQ] = React.useState(f.q)
  React.useEffect(() => { const t = setTimeout(() => q !== f.q && fijar({ q }), 400); return () => clearTimeout(t) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  const [limite, setLimite] = React.useState(25)

  const pcis = useQuery({
    queryKey: ['rev-pcis', service.id],
    queryFn: async () => ((await sb.from('pcis').select('id, code').eq('service_id', service.id).is('deleted_at', null).order('code', { ascending: false })).data ?? []) as any[],
  })
  const cuadrillas = useCuadrillasDelAlcance('id, code, name')
  const datos = useQuery({
    queryKey: ['bandeja-obs', service.id, f, limite],
    queryFn: async () => {
      const { data, error } = await sb.rpc('bandeja_observaciones', {
        p_service: service.id, p_estado: f.estado, p_pci: f.pci || null, p_plazo: f.plazo ? Number(f.plazo) : null,
        p_crew: f.crew || null, p_desde: f.desde || null, p_hasta: f.hasta || null, p_q: f.q || null,
        p_origen: f.origen || null, p_limite: limite, p_desde_fila: 0,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  const d = datos.data
  const filas = (d?.filas ?? []) as any[]
  // Sugerencias del buscador: códigos de PCI, ítems y motivos (la búsqueda va al servidor: se acumula lo visto)
  const vistosRevision = React.useRef<string[]>([])
  const sugerenciasRevision = React.useMemo(() => {
    vistosRevision.current = sugerir(vistosRevision.current,
      ((pcis.data ?? []) as any[]).map((p) => p.code),
      ((d?.filas ?? []) as any[]).flatMap((o) => [o.motivo, o.codigo, o.item != null && String(o.item)]))
    return vistosRevision.current
  }, [pcis.data, d])

  return (
    <>
      <PageHeader title="Observaciones" description="Observaciones de revisión SERVICON y COVINCA sobre la misma intervención." />
      <PageBody className="space-y-4">
        {/* Las tres tarjetas son las pestañas (antes había además un segmentado con lo mismo) */}
        <div className="bg-border grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border" role="tablist" aria-label="Estado de la observación">
          {PESTANAS.map((p) => {
            const n = d?.[p.k === 'abierta' ? 'abiertas' : p.k === 'respondida' ? 'respondidas' : 'cerradas'] ?? 0
            const activa = f.estado === p.k
            return (
              <button key={p.k} type="button" role="tab" aria-selected={activa} onClick={() => fijar({ estado: p.k })}
                className={cn('bg-card focus-visible:ring-ring flex min-h-11 flex-col items-start px-3 py-3 text-left transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-4',
                  activa ? 'shadow-[inset_0_-2px_0_var(--primary)]' : 'hover:bg-surface-subtle')}>
                <span className="min-w-0">
                  <span className={cn('flex items-center gap-2 text-[13px] leading-4', activa ? 'text-primary font-semibold' : 'text-text-secondary font-medium')}>
                    {p.k === 'abierta' && <span aria-hidden className="bg-observado size-2 shrink-0 rounded-full" />}{p.t}</span>
                  <strong className="mt-1.5 block text-xl leading-7 font-semibold tabular-nums sm:text-[28px] sm:leading-8">{fmtNumber(n)}</strong>
                  <span className="text-muted-foreground hidden text-[12px] sm:block">{p.d}</span>
                </span>
              </button>
            )
          })}
        </div>
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <div className="relative min-w-60 flex-[2]">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar PCI, ítem o motivo..." sugerencias={sugerenciasRevision} className="pl-8" />
            </div>
            <Filtro valor={f.pci} todos="PCI: Todos" alCambiar={(v) => fijar({ pci: v })} opciones={(pcis.data ?? []).map((p) => ({ v: p.id, t: p.code }))} />
            <Filtro valor={f.plazo} todos="Plazo: Todos" alCambiar={(v) => fijar({ plazo: v })} opciones={[1, 2, 3, 7, 10, 14, 15, 20, 30, 45].map((n) => ({ v: String(n), t: `${n} ${n === 1 ? 'día' : 'días'}` }))} />
            <Filtro valor={f.crew} todos="Cuadrilla: Todas" alCambiar={(v) => fijar({ crew: v })} opciones={(cuadrillas.data ?? []).map((c) => ({ v: c.id, t: c.name }))} />
            <Filtro valor={f.origen} todos="Origen: Todos" alCambiar={(v) => fijar({ origen: v })} opciones={[{ v: 'SERVICON', t: 'SERVICON' }, { v: 'COVINCA', t: 'COVINCA' }]} />
            <div className="flex w-full flex-wrap items-end gap-3">
              <label className="text-[12px]"><span className="text-muted-foreground mb-1 block">Desde</span><Input type="date" value={f.desde} onChange={(e) => fijar({ desde: e.target.value })} /></label>
              <label className="text-[12px]"><span className="text-muted-foreground mb-1 block">Hasta</span><Input type="date" value={f.hasta} onChange={(e) => fijar({ hasta: e.target.value })} /></label>
              <AtajosFecha desde={f.desde} hasta={f.hasta} alElegir={(desde, hasta) => fijar({ desde, hasta })} />
              {(f.desde || f.hasta) && (
                <button type="button" onClick={() => fijar({ desde: '', hasta: '' })} className="text-primary min-h-9 text-[13px] font-medium hover:underline max-lg:min-h-11">Quitar fechas</button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="overflow-x-auto p-0">
            <div className="flex items-center justify-between px-4 py-3 text-[13px]">
              <strong>Observaciones registradas</strong>
              <span className="text-muted-foreground">{fmtNumber(d?.total ?? 0)} observaciones</span>
            </div>
            {datos.isLoading ? <div className="p-4"><SkeletonList rows={5} /></div> : datos.error ? (
              <p className="text-destructive px-4 pb-4 text-[13px]">No se pudo cargar: {mensajeAmigable(datos.error)}</p>
            ) : filas.length === 0 ? (
              <p className="text-muted-foreground px-4 pb-6 text-[13px]">Sin observaciones en este filtro.</p>
            ) : (
              <>
              {/* Celular y tableta: una tarjeta por observación */}
              <ul className="divide-y divide-border border-t border-border lg:hidden">
                {filas.map((o) => {
                  const href = o.item_id ? `/pci/${o.pci_id}/item/${o.item_id}?tab=observaciones` : o.work_order_id ? `/campo/${o.work_order_id}` : null
                  return (
                    <li key={o.id} className="space-y-2 px-4 py-3 text-[13px]">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">
                            {o.item ? `Ítem ${o.item}` : 'Reporte'}{o.pci ? ` · PCI ${String(o.pci).replace(/^PCI-\d{4}-0*/, '')}` : ''}
                          </p>
                          <p className="text-muted-foreground text-[12px]">
                            {o.plazo ? `Plazo ${o.plazo} ${o.plazo === 1 ? 'día' : 'días'} · ` : ''}{o.cuadrilla ?? 'Sin cuadrilla'} · {o.origen}
                          </p>
                        </div>
                        <Badge variant={ESTADO[o.estado] ?? 'neutral'} className="capitalize">{o.estado}</Badge>
                      </div>
                      <div>
                        <p className="font-medium">{o.motivo}</p>
                        <p className="text-muted-foreground text-[12px]">{o.codigo}{fase(o.fase) ? ` · Foto ${fase(o.fase)}` : ''}{o.ultima_respuesta ? ` · Última respuesta: ${o.ultima_respuesta}` : ''}</p>
                        <p className="text-muted-foreground text-[12px]">{new Date(o.creada_at).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {href && <Link href={href} className="flex-1"><Button variant="outline" className="w-full"><Eye className="size-4" />Ver detalle</Button></Link>}
                        <MenuFila opciones={[
                          { t: 'Ver evidencia del ítem', href: `/pci/${o.pci_id}/item/${o.item_id}?tab=evidencia`, oculta: !o.item_id },
                          { t: 'Historial del ítem', href: `/pci/${o.pci_id}/item/${o.item_id}?tab=historial`, oculta: !o.item_id },
                          { t: 'Ver reporte diario', href: `/campo/${o.work_order_id}`, oculta: !o.work_order_id },
                        ]} />
                      </div>
                    </li>
                  )
                })}
              </ul>
              <table className="w-full text-[13px] max-lg:hidden [&_td]:h-10 [&_td]:px-3 [&_td]:py-2 [&_th]:h-10 [&_th]:px-3">
                <thead className="bg-surface-subtle text-text-secondary text-xs"><tr>
                  <th className="px-3 py-2 text-left font-semibold">PCI</th><th className="text-left font-semibold">Ítem</th>
                  <th className="text-left font-semibold">Plazo</th><th className="text-left font-semibold">Observación</th>
                  <th className="text-left font-semibold">Cuadrilla</th><th className="text-left font-semibold">Origen</th>
                  <th className="text-left font-semibold">Fecha</th><th className="text-left font-semibold">Estado</th><th />
                </tr></thead>
                <tbody>
                  {filas.map((o) => (
                    <tr key={o.id} className="border-t border-border">
                      <td className="px-3 py-2 whitespace-nowrap">{String(o.pci ?? '').replace(/^PCI-\d{4}-0*/, '')}</td>
                      <td>{o.item ?? '—'}</td>
                      <td className="whitespace-nowrap"><Calendar className="mr-1 inline size-3" />{o.plazo ? `${o.plazo} ${o.plazo === 1 ? 'día' : 'días'}` : '—'}</td>
                      <td className="max-w-80">
                        <strong>{o.motivo}</strong>
                        <span className="text-muted-foreground block text-[12px]">{o.codigo}{fase(o.fase) ? ` · Fase ${fase(o.fase)}` : ''}{o.ultima_respuesta ? ` · Última respuesta: ${o.ultima_respuesta}` : ''}</span>
                      </td>
                      <td className="whitespace-nowrap"><User className="mr-1 inline size-3" />{o.cuadrilla ?? '—'}</td>
                      <td><Layers className="mr-1 inline size-3" />{o.origen}</td>
                      <td className="whitespace-nowrap">{new Date(o.creada_at).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                      <td><Badge variant={ESTADO[o.estado] ?? 'neutral'} className="capitalize">{o.estado}</Badge></td>
                      <td className="pr-3 text-right">
                        <span className="inline-flex items-center gap-1">
                        {o.item_id ? (
                          <Link href={`/pci/${o.pci_id}/item/${o.item_id}?tab=observaciones`}><Button size="sm" variant="outline"><Eye className="size-3.5" />Ver detalle</Button></Link>
                        ) : o.work_order_id ? (
                          <Link href={`/campo/${o.work_order_id}`}><Button size="sm" variant="outline"><Eye className="size-3.5" />Ver detalle</Button></Link>
                        ) : null}
                        <MenuFila opciones={[
                          { t: 'Ver detalle', href: o.item_id ? `/pci/${o.pci_id}/item/${o.item_id}?tab=observaciones` : o.work_order_id ? `/campo/${o.work_order_id}` : undefined, oculta: !o.item_id && !o.work_order_id },
                          { t: 'Ver evidencia del ítem', href: `/pci/${o.pci_id}/item/${o.item_id}?tab=evidencia`, oculta: !o.item_id },
                          { t: 'Historial del ítem', href: `/pci/${o.pci_id}/item/${o.item_id}?tab=historial`, oculta: !o.item_id },
                          { t: 'Ver reporte diario', href: `/campo/${o.work_order_id}`, oculta: !o.work_order_id },
                        ]} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </>
            )}
            {filas.length > 0 && (
              <div className="flex items-center justify-between px-4 py-3 text-[13px]">
                <span className="text-muted-foreground">Mostrando {filas.length} de {fmtNumber(d?.total ?? 0)}</span>
                {filas.length < (d?.total ?? 0) && <Button size="sm" onClick={() => setLimite((l) => l + 25)}>Ver más</Button>}
              </div>
            )}
          </CardContent>
        </Card>
        <p className="text-muted-foreground flex items-center gap-2 text-[12px]"><Info className="text-info size-3.5" />Avisos agrupados por PCI; cada observación permanece individual. Cerrar internamente no cierra una observación del cliente.</p>
      </PageBody>
    </>
  )
}

function Filtro({ valor, todos, alCambiar, opciones }: { valor: string; todos: string; alCambiar: (v: string) => void; opciones: { v: string; t: string }[] }) {
  return (
    <Select value={valor || '__t'} onValueChange={(v) => alCambiar(v === '__t' ? '' : v)}>
      <SelectTrigger className="h-9 min-w-36 flex-1"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="__t">{todos}</SelectItem>
        {opciones.map((o) => <SelectItem key={o.v} value={o.v}>{o.t}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
