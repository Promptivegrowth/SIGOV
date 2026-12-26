'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  Boxes, Search, Upload, Plus, MapPin, Wrench, Calendar,
  TriangleAlert, Download, ChevronRight, Pencil, Trash2, History,
} from 'lucide-react'
import { toast } from 'sonner'
import { createClient, fetchAll } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { SkeletonTable, SkeletonStatStrip } from '@/components/ui/skeleton'
import { EmptyState, Progresiva } from '@/components/shared/misc'
import { StatCard, StatStrip } from '@/components/shared/stat-card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/forms/form-dialog'
import { AssetForm, InterventionForm } from '@/components/inventario/asset-form'
import { MapaDeInventario } from '@/components/inventario/mapa-de-inventario'
import { ASSET_CONDITION } from '@/lib/constants'
import { cn, fmtDate, fmtDateTime, fmtNumber, parseFecha } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { codigoDeLado, etiquetaDeLado } from '@/lib/lados'

export function InventarioClient() {
  const { service, can } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [q, setQ] = React.useState('')
  const [type, setType] = React.useState('todos')
  const [condition, setCondition] = React.useState('todos')
  const [detail, setDetail] = React.useState<any>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<any>(null)
  const [intervening, setIntervening] = React.useState<any>(null)
  const [deleting, setDeleting] = React.useState<any>(null)
  // El supervisor de tramo mira el mapa; quien administra el catálogo, la lista
  const [vista, setVista] = React.useState<'mapa' | 'lista'>('mapa')
  const scrollRef = React.useRef<HTMLDivElement>(null)

  const types = useQuery({
    queryKey: ['asset-types'],
    queryFn: async () => {
      const { data } = await sb.from('asset_types').select('*').eq('is_active', true).order('name')
      return data ?? []
    },
    staleTime: 10 * 60_000,
  })

  const assets = useQuery({
    queryKey: ['assets', service.id],
    queryFn: () =>
      // Se pagina: un contrato grande pasa de los 3 600 elementos y PostgREST
      // corta en 1 000 sin avisar. El `id` desempata para no repetir filas.
      fetchAll((from, to) =>
        sb.from('v_road_assets')
          .select('*')
          .eq('service_id', service.id)
          .order('section_name')
          .order('progresiva_m')
          .order('id')
          .range(from, to)
      ),
  })

  /** Historial de intervenciones del elemento abierto en la ficha */
  const history = useQuery({
    queryKey: ['asset-history', detail?.id],
    enabled: !!detail?.id,
    queryFn: async () => {
      const { data } = await sb
        .from('asset_interventions')
        .select('id, intervened_on, action, condition_before, condition_after, notes, crews(name, color)')
        .eq('asset_id', detail.id)
        .order('intervened_on', { ascending: false })
        .limit(20)
      return data ?? []
    },
  })

  /** Visitas y última visita del elemento abierto (OBS 10 y 11) */
  const visita = useQuery({
    queryKey: ['asset-visitas', detail?.id],
    enabled: !!detail?.id,
    queryFn: async () => {
      const { data } = await sb.from('v_inventario')
        .select('visitas, ultima_visita_at, ultima_visita_estado, ultima_visita_comentario, ultima_visita_por, ultima_visita_con_hora')
        .eq('id', detail.id).maybeSingle()
      return data
    },
  })

  // Sugerencias del buscador: códigos, nombres, tramos y progresivas del inventario
  const sugerenciasInventario = React.useMemo(() => sugerir((assets.data ?? []).flatMap((r: any) => [r.code, r.name, r.section_name, r.progresiva_txt])), [assets.data])

  const filtered = React.useMemo(() => {
    let rows = assets.data ?? []
    if (type !== 'todos') rows = rows.filter((r: any) => r.type_id === type)
    if (condition !== 'todos') rows = rows.filter((r: any) => r.condition === condition)
    if (q) {
      const s = q.toLowerCase()
      rows = rows.filter(
        (r: any) =>
          r.code?.toLowerCase().includes(s) ||
          r.name?.toLowerCase().includes(s) ||
          r.section_name?.toLowerCase().includes(s) ||
          r.progresiva_txt?.includes(s)
      )
    }
    return rows
  }, [assets.data, type, condition, q])

  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    overscan: 14,
  })

  const stats = React.useMemo(() => {
    const rows = assets.data ?? []
    // Se compara día contra día: una inspección de hoy no está vencida
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
    const byCondition = rows.reduce((acc: any, r: any) => {
      acc[r.condition] = (acc[r.condition] ?? 0) + 1
      return acc
    }, {})
    const overdue = rows.filter(
      (r: any) => r.next_inspection_on && (parseFecha(r.next_inspection_on) ?? new Date()) < hoy
    ).length
    return {
      total: rows.length,
      critico: byCondition.critico ?? 0,
      malo: byCondition.malo ?? 0,
      overdue,
      byCondition,
    }
  }, [assets.data])

  return (
    <>
      <PageHeader
        icon={Boxes}
        title="Inventario vial"
        description="Cada elemento de la vía con su progresiva, su estado y cuándo se intervino por última vez. Lo que está en rojo es lo que hace tiempo que nadie toca."
        actions={
          <>
            <div className="bg-surface-subtle inline-flex rounded-md border border-border p-0.5">
              {([['mapa', 'Mapa'], ['lista', 'Lista']] as const).map(([k, t]) => (
                <button
                  key={k}
                  onClick={() => setVista(k)}
                  className={cn(
                    'h-8 rounded-sm border px-3 text-[13px] font-medium transition-colors',
                    vista === k ? 'bg-card text-foreground border-border-strong' : 'text-text-secondary hover:text-foreground border-transparent'
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
            {can.manage && (
              <>
                <Button variant="outline" asChild>
                  <Link href="/importar?kind=inventario">
                    <Upload className="size-4" />
                    Importar
                  </Link>
                </Button>
                <Button onClick={() => { setEditing(null); setFormOpen(true) }}>
                  <Plus className="size-4" />
                  Nuevo elemento
                </Button>
              </>
            )}
          </>
        }
      />

      <PageBody className="space-y-4">
        {vista === 'mapa' ? (
          <MapaDeInventario />
        ) : (
        <>
        {assets.isLoading ? (
          <SkeletonStatStrip cells={4} movil={1} />
        ) : (
          <StatStrip>
            <StatCard index={0} label="Elementos registrados" value={stats.total} icon={Boxes} hint={`${types.data?.length ?? 0} tipos distintos`} />
            <StatCard index={1} label="En estado malo" value={stats.malo} icon={Wrench} hint="requieren intervención" />
            <StatCard index={2} label="En estado crítico" value={stats.critico} icon={TriangleAlert} tone={stats.critico ? 'danger' : 'default'} hint="atención prioritaria" />
            <StatCard index={3} label="Inspección vencida" value={stats.overdue} icon={Calendar} tone={stats.overdue ? 'danger' : 'default'} hint="pasó la fecha prevista" />
          </StatStrip>
        )}

        {/* Distribución por estado */}
        {!assets.isLoading && (
          <Card>
            <CardContent className="p-4">
              <p className="text-text-secondary mb-2.5 text-[13px] font-medium">
                Estado de conservación del inventario
              </p>
              <div className="sigov-revela flex h-2.5 overflow-hidden rounded-full">
                {(['bueno', 'regular', 'malo', 'critico', 'no_evaluado'] as const).map((k) => {
                  const v = stats.byCondition[k] ?? 0
                  if (!v) return null
                  return (
                    <span
                      key={k}
                      title={`${ASSET_CONDITION[k].label}: ${v}`}
                      className="h-full first:rounded-l-full last:rounded-r-full"
                      style={{ width: `${(v / stats.total) * 100}%`, background: ASSET_CONDITION[k].dot }}
                    />
                  )
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5">
                {(['bueno', 'regular', 'malo', 'critico', 'no_evaluado'] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setCondition(condition === k ? 'todos' : k)}
                    className={cn(
                      'flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[12px] transition-colors',
                      condition === k ? 'bg-surface-subtle ring-1 ring-border-strong' : 'hover:bg-surface-subtle'
                    )}
                  >
                    <span className="size-2 rounded-full" style={{ background: ASSET_CONDITION[k].dot }} />
                    <span className="text-muted-foreground">{ASSET_CONDITION[k].label}</span>
                    <span className="font-semibold tabular-nums">{fmtNumber(stats.byCondition[k] ?? 0)}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative max-w-sm flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
            <Input placeholder="Buscar código, tramo o progresiva…" sugerencias={sugerenciasInventario} value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-52"><SelectValue placeholder="Tipo de elemento" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los tipos</SelectItem>
              {(types.data ?? []).map((t: any) => (
                <SelectItem key={t.id} value={t.id}>
                  <span className="flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: t.color }} />
                    {t.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={condition} onValueChange={setCondition}>
            <SelectTrigger className="w-40"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los estados</SelectItem>
              {Object.entries(ASSET_CONDITION).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground ml-auto text-[12px] tabular-nums">
            {fmtNumber(filtered.length)} de {fmtNumber(stats.total)}
          </span>
        </div>

        {/* Tabla virtualizada — miles de elementos sin perder fluidez */}
        {assets.isLoading ? (
          <SkeletonTable rows={12} cols={6} />
        ) : !filtered.length ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState icon={Boxes} title="Sin elementos" description="Ajusta los filtros o importa el inventario desde Excel." />
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="bg-surface-subtle text-text-secondary flex h-10 items-center gap-3 border-b border-border px-4 text-xs font-semibold">
              <span className="w-32">Código</span>
              <span className="flex-1">Elemento</span>
              <span className="hidden w-40 md:block">Tramo</span>
              <span className="w-24">Progresiva</span>
              <span className="hidden w-20 lg:block">Lado</span>
              <span className="w-24">Estado</span>
              <span className="hidden w-24 xl:block">Inspección</span>
              <span className="w-6" />
            </div>
            <div ref={scrollRef} className="max-h-[calc(var(--vh)_*_58)] overflow-auto">
              <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map((v) => {
                  const r: any = filtered[v.index]
                  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
                  const cond = ASSET_CONDITION[r.condition as keyof typeof ASSET_CONDITION]
                  const overdue = r.next_inspection_on && (parseFecha(r.next_inspection_on) ?? new Date()) < hoy
                  return (
                    <button
                      key={r.id}
                      onClick={() => setDetail(r)}
                      className="hover:bg-surface-subtle absolute inset-x-0 flex items-center gap-3 border-b border-border px-4 text-left text-[13px] transition-colors"
                      style={{ height: v.size, transform: `translateY(${v.start}px)` }}
                    >
                      <span className="w-32 truncate font-mono text-[12px]">{r.code}</span>
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: r.type_color }} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{r.name ?? r.type_name}</span>
                          <span className="text-muted-foreground block truncate text-[12px]">{r.type_name}</span>
                        </span>
                      </span>
                      <span className="text-muted-foreground hidden w-40 truncate md:block">{r.section_name ?? '—'}</span>
                      <span className="w-24">
                        <Progresiva from={r.progresiva_m} />
                      </span>
                      <span className="text-muted-foreground hidden w-20 lg:block">{codigoDeLado(r.side)}</span>
                      <span className="w-24">
                        <Badge variant={cond.variant}>{cond.label}</Badge>
                      </span>
                      <span className={cn('hidden w-24 text-[12px] tabular-nums xl:block', overdue && 'text-destructive font-semibold')}>
                        {r.next_inspection_on ? fmtDate(r.next_inspection_on) : '—'}
                      </span>
                      <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
                    </button>
                  )
                })}
              </div>
            </div>
          </Card>
        )}
        </>
        )}
      </PageBody>

      {/* Ficha del elemento */}
      <Dialog open={!!detail} onOpenChange={() => setDetail(null)}>
        <DialogContent size="md">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2.5">
                  <span className="size-3 rounded-full" style={{ background: detail.type_color }} />
                  {detail.name ?? detail.code}
                </DialogTitle>
                <DialogDescription>
                  {detail.type_name} · {detail.type_category} · código {detail.code}
                </DialogDescription>
              </DialogHeader>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
                {[
                  ['Tramo', detail.section_name],
                  ['Progresiva', detail.progresiva_txt],
                  ['Lado', etiquetaDeLado(detail.side)],
                  ['Condición base del inventario', ASSET_CONDITION[detail.condition as keyof typeof ASSET_CONDITION]?.label ?? '—'],
                  ['Año de instalación', detail.install_year],
                  ['Última inspección', detail.last_inspected_on ? fmtDate(detail.last_inspected_on) : '—'],
                  ['Próxima inspección', detail.next_inspection_on ? fmtDate(detail.next_inspection_on) : '—'],
                  // Visitas: días distintos en el elemento, no cada foto (OBS 10)
                  ['Visitas', visita.data?.visitas ?? '—'],
                  ['Última visita', visita.data?.ultima_visita_at
                    ? [visita.data.ultima_visita_con_hora ? fmtDateTime(visita.data.ultima_visita_at) : fmtDate(visita.data.ultima_visita_at), visita.data.ultima_visita_estado === 'observado' ? 'Observado' : 'Conforme', visita.data.ultima_visita_por]
                        .filter(Boolean).join(' · ')
                    : '—'],
                  ['Comentario de la última visita', visita.data?.ultima_visita_comentario ?? '—'],
                  ['Coordenadas', `${detail.lat?.toFixed(5)}, ${detail.lng?.toFixed(5)}`],
                ].map(([k, v]) => (
                  <div key={String(k)}>
                    <dt className="text-muted-foreground text-[12px]">{k}</dt>
                    <dd className="font-medium capitalize">{v ?? '—'}</dd>
                  </div>
                ))}
              </dl>

              {detail.attributes && Object.keys(detail.attributes).length > 0 && (
                <div className="border-border border-t pt-3">
                  <p className="text-text-secondary mb-2 text-[13px] font-medium">
                    Atributos técnicos
                  </p>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px]">
                    {Object.entries(detail.attributes).map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-muted-foreground text-[12px] capitalize">{k.replace(/_/g, ' ')}</dt>
                        <dd className="font-medium">{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {/* Historial de intervenciones */}
              <div className="border-border border-t pt-3">
                <p className="text-text-secondary mb-2 flex items-center gap-1.5 text-[13px] font-medium">
                  <History className="size-3.5" />
                  Historial de intervenciones
                </p>
                {history.isLoading ? (
                  <p className="text-muted-foreground text-[12px]">Cargando…</p>
                ) : !history.data?.length ? (
                  <p className="text-muted-foreground text-[12px]">
                    Todavía no se ha registrado ninguna intervención sobre este elemento.
                  </p>
                ) : (
                  <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {history.data.map((h: any) => (
                      <li key={h.id} className="flex items-start gap-2.5 rounded-md border border-border px-3 py-2 text-[12px]">
                        <span className="text-muted-foreground w-20 shrink-0 tabular-nums">
                          {fmtDate(h.intervened_on)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{h.action}</span>
                          {h.notes && <span className="text-muted-foreground block truncate">{h.notes}</span>}
                          {h.crews?.name && (
                            <span className="text-muted-foreground flex items-center gap-1.5 text-[12px]">
                              <span className="size-1.5 rounded-full" style={{ background: h.crews.color }} />
                              {h.crews.name}
                            </span>
                          )}
                        </span>
                        {h.condition_after && (
                          <Badge variant={ASSET_CONDITION[h.condition_after as keyof typeof ASSET_CONDITION]?.variant ?? 'neutral'} className="shrink-0">
                            {ASSET_CONDITION[h.condition_after as keyof typeof ASSET_CONDITION]?.label}
                          </Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="flex-1" asChild>
                  <Link href={`/mapa?focus=${detail.id}`}>
                    <MapPin className="size-4" />
                    Ver en el mapa
                  </Link>
                </Button>
                {can.manage && (
                  <>
                    <Button className="flex-1" onClick={() => setIntervening(detail)}>
                      <Wrench className="size-4" />
                      Registrar intervención
                    </Button>
                    <Button variant="outline" size="icon" title="Editar elemento"
                      onClick={() => { setEditing(detail); setFormOpen(true); setDetail(null) }}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="outline" size="icon" title="Eliminar elemento"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleting(detail)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Alta y edición */}
      <AssetForm
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        onSaved={() => setEditing(null)}
      />

      {/* Registro de intervención */}
      <InterventionForm
        asset={intervening}
        onClose={() => setIntervening(null)}
        onSaved={() => setDetail(null)}
      />

      {/* Baja lógica: el elemento sale del inventario pero su historial se conserva */}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`¿Eliminar ${deleting?.code ?? ''}?`}
        description="El elemento deja de figurar en el inventario y en el mapa. Su historial de intervenciones se conserva y un administrador puede recuperarlo."
        confirmLabel="Eliminar elemento"
        onConfirm={async () => {
          const { error } = await sb
            .from('road_assets')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', deleting.id)
          if (error) { toast.error(mensajeAmigable(error)); return }
          toast.success('Elemento eliminado del inventario')
          qc.invalidateQueries({ queryKey: ['assets'] })
          setDeleting(null)
          setDetail(null)
        }}
      />
    </>
  )
}
