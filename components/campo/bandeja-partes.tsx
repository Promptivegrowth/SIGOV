'use client'

import { coincideBusqueda } from '@/lib/busqueda'
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Users, User, MapPin, ChevronRight, Info, CircleCheck, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Textarea } from '@/components/ui/input'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { usePuede } from '@/lib/permisos'
import { WORK_ORDER_STATUS } from '@/lib/constants'

/**
 * «Reporte Diario» del Supervisor y del Residente (lámina ROL02): contexto
 * visible, pestañas Por validar / Observados / Revisados, la bandeja de
 * revisión con «Abrir parte ›» y, del parte elegido, sus actividades y las
 * acciones en el mismo parte: «Pedir subsanación» o «Validar revisión».
 * Validar no publica: publicar a COVINCA es del Residente.
 */
type Pestana = 'enviado' | 'observado' | 'validado'
const PESTANAS: [Pestana, string][] = [['enviado', 'Por validar'], ['observado', 'Observados'], ['validado', 'Revisados']]
/** El tono del estado sale de WORK_ORDER_STATUS (lib/constants) */
const chip = (s: string) => WORK_ORDER_STATUS[s as keyof typeof WORK_ORDER_STATUS]?.variant ?? 'neutral'
const ESTADO: Record<string, string> = { enviado: 'Por validar', observado: 'Observado', validado: 'Revisado', borrador: 'Borrador' }

export function BandejaPartes({ desde, hasta, crewFilter, crews, q = '' }: { desde: string; hasta: string; crewFilter: string; crews: any[]; q?: string }) {
  const { service, role, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const puede = usePuede()
  const [tab, setTab] = React.useState<Pestana>('enviado')
  const [sel, setSel] = React.useState<string | null>(null)
  const [nota, setNota] = React.useState('')
  const [ocupado, setOcupado] = React.useState(false)
  // El supervisor ve sus cuadrillas; el residente y el administrador, todo el contrato
  const misCrews = role === 'supervisor' ? crews.filter((c) => c.supervisor_id === profile.id) : crews
  const ids = crewFilter !== 'todas' ? [crewFilter] : misCrews.map((c) => c.id)
  const partes = useQuery({
    queryKey: ['bandeja-partes', service.id, desde, hasta, ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await sb.from('work_orders')
        .select('id, work_date, status, crew_id, submitted_at, reviewed_at, review_notes, crews(code, name, sectores), work_entries(id, pci_item_id, plan_item_id, deleted_at)')
        .eq('service_id', service.id).is('deleted_at', null).in('crew_id', ids)
        .in('status', ['enviado', 'observado', 'validado']).gte('work_date', desde).lte('work_date', hasta)
        .order('work_date', { ascending: false }).order('submitted_at', { ascending: false }).limit(300)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  // Ronda 7 (R7-REP-08): la búsqueda escrita filtra las filas y los contadores de las pestañas
  const codigoDe = (x: any) => `RD-${x.crews?.code ?? ''}-${String(x.work_date).slice(8, 10)}${String(x.work_date).slice(5, 7)}`
  const todos = (partes.data ?? []).filter((x) => coincideBusqueda(q, [codigoDe(x), x.crews?.name, x.crews?.code, ESTADO[x.status], x.review_notes], [x.work_date]))
  const filas = todos.filter((p) => p.status === tab)
  const conteo = (t: Pestana) => todos.filter((p) => p.status === t).length
  const p = filas.find((x) => x.id === sel) ?? filas[0]
  const entradas = (x: any) => ((x?.work_entries ?? []) as any[]).filter((e) => !e.deleted_at)
  const origen = (x: any) => {
    const e = entradas(x); const pci = e.some((y) => y.pci_item_id); const mr = e.some((y) => !y.pci_item_id)
    return pci && mr ? 'MR + PCI' : pci ? 'PCI' : 'MR'
  }
  const codigo = (x: any) => `RD-${x.crews?.code ?? ''}-${String(x.work_date).slice(8, 10)}${String(x.work_date).slice(5, 7)}`
  const items = useQuery({
    queryKey: ['bandeja-items', p?.id],
    enabled: !!p,
    queryFn: async () => {
      const ids2 = entradas(p).map((e) => e.pci_item_id).filter(Boolean)
      if (!ids2.length) return [] as any[]
      return ((await sb.from('v_pci_items').select('id, pci_id, pci_code, item_number, activity_name').in('id', ids2)).data ?? []) as any[]
    },
  })
  const crewSel = crewFilter !== 'todas' ? crews.find((c) => c.id === crewFilter) : null
  const supervisorNombre = role === 'supervisor' ? profile.full_name : crewSel?.supervisor_id ? (crewSel.profiles?.full_name ?? '—') : 'Todos'
  const sectores = crewSel?.sectores?.length ? `Sectores ${crewSel.sectores.join(', ')}` : 'Sectores asignados'

  const revisar = async (validar: boolean) => {
    if (!p) return
    setOcupado(true)
    const { error } = await sb.rpc('revisar_parte' as any, { p_id: p.id, p_validar: validar, p_nota: nota.trim() || null } as any)
    setOcupado(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(validar ? 'Revisión validada' : 'Subsanación pedida a la cuadrilla', { description: validar ? 'Validar no publica a COVINCA.' : 'El jefe recibe el aviso con tu motivo.' })
    setNota(''); setSel(null); qc.invalidateQueries({ queryKey: ['bandeja-partes'] }); qc.invalidateQueries({ queryKey: ['work-orders'] })
  }
  const puedeValidar = puede('reporte_diario', 'validar') && ['supervisor', 'residente', 'admin'].includes(role)

  const etiquetaTab = PESTANAS.find(([k]) => k === tab)?.[1] ?? ''
  const rango = desde === hasta ? fmtDate(desde) : `${fmtDate(desde)} – ${fmtDate(hasta)}`
  const vacio = q.trim() ? `Sin resultados para «${q.trim()}» en ${etiquetaTab.toLowerCase()}.` : `Sin partes ${etiquetaTab.toLowerCase()} en este filtro.`
  const actividades = (x: any) => { const n = entradas(x).length; return `${n} ${n === 1 ? 'actividad' : 'actividades'}` }

  return (
    <div className="space-y-4">
      {/* Contexto: una sola franja (antes cuatro bloques oscuros) */}
      <div className="bg-card text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-border px-4 py-2.5 text-[13px]">
        {([[CalendarDays, 'Fecha', rango], [Users, 'Cuadrilla', crewSel?.name ?? (role === 'supervisor' ? 'Mis cuadrillas' : 'Todas')],
          [User, 'Supervisor', supervisorNombre], [MapPin, 'Sector', sectores]] as const).map(([I, k, v]) => (
          <span key={k} className="inline-flex min-w-0 items-center gap-1.5">
            <I className="size-3.5 shrink-0" />{k}: <strong className="text-foreground truncate font-semibold" title={String(v)}>{v}</strong>
          </span>
        ))}
      </div>

      <div role="tablist" aria-label="Estado de los partes" className="bg-surface-subtle grid w-full grid-cols-3 gap-0.5 rounded-md border border-border p-0.5 sm:inline-flex sm:w-auto">
        {PESTANAS.map(([k, t]) => {
          const n = conteo(k)
          const on = tab === k
          return (
            <button key={k} role="tab" aria-selected={on} onClick={() => { setTab(k); setSel(null) }}
              className={cn('flex min-h-11 items-center justify-center gap-1.5 rounded-sm border px-3 text-[13px] font-medium transition-colors duration-150 sm:min-h-8 sm:px-3.5',
                on ? 'bg-card border-border text-foreground' : 'text-text-secondary hover:text-foreground border-transparent')}>
              {t}
              <span className={cn('text-xs tabular-nums', on ? 'text-primary font-semibold' : 'text-muted-foreground')}>{n}</span>
            </button>
          )
        })}
      </div>
      {q.trim() && <p className="text-muted-foreground text-[12px]">Búsqueda: «{q.trim()}»</p>}

      {/* Siguiente paso */}
      {tab === 'enviado' && !partes.isLoading && (conteo('enviado') > 0 ? (
        <div className="bg-info-bg border-primary flex items-center gap-3 rounded-md border-l-[3px] px-4 py-3">
          <p className="min-w-0 flex-1 text-[13px] leading-snug">
            <strong className="block text-[14px]">{conteo('enviado')} {conteo('enviado') === 1 ? 'parte espera' : 'partes esperan'} revisión</strong>
            <span className="text-muted-foreground">Elige uno, mira sus actividades y fotos{puedeValidar ? ', y valida o pide subsanación con un motivo.' : '.'}</span>
          </p>
        </div>
      ) : !q.trim() && (
        <div className="bg-success-bg border-sem-verde flex items-center gap-3 rounded-md border-l-[3px] px-4 py-3">
          <p className="text-sm font-medium">Al día: ningún parte espera revisión en este filtro.</p>
        </div>
      ))}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-labelledby="titulo-bandeja-partes" className="bg-card min-w-0 overflow-hidden rounded-lg border border-border">
          <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 id="titulo-bandeja-partes" className="sigov-titulo text-[14px] font-semibold">Bandeja de revisión: {etiquetaTab.toLowerCase()}</h2>
            <span className="text-muted-foreground text-[12px] tabular-nums">{filas.length} {filas.length === 1 ? 'parte' : 'partes'}</span>
          </header>
          {partes.isLoading ? <div className="p-4"><SkeletonList rows={4} /></div> : filas.length === 0 ? (
            <p className="text-muted-foreground px-4 py-8 text-center text-[13px]">{vacio}</p>
          ) : (
            <>
              {/* Escritorio: tabla */}
              <Table className="hidden text-[13px] lg:table">
                <TableHeader><TableRow className="hover:bg-transparent">
                  {['Parte / fecha', 'Cuadrilla y alcance', 'Detalle', 'Estado', 'Acción'].map((t) => <TableHead key={t}>{t}</TableHead>)}
                </TableRow></TableHeader>
                <TableBody>
                  {filas.map((x) => (
                    <TableRow key={x.id} onClick={() => setSel(x.id)} data-state={p?.id === x.id ? 'selected' : undefined} className="cursor-pointer">
                      <TableCell><span className="font-mono text-[13px] font-medium whitespace-nowrap">{codigo(x)}</span><span className="text-muted-foreground block text-xs tabular-nums">{fmtDate(x.work_date)}</span></TableCell>
                      <TableCell>{x.crews?.name}{x.crews?.sectores?.length ? ` · ${x.crews.sectores.join(', ')}` : ''}</TableCell>
                      <TableCell>{origen(x)} · {actividades(x)}</TableCell>
                      <TableCell><Badge variant={chip(x.status)}>{ESTADO[x.status]}</Badge></TableCell>
                      <TableCell><Link href={`/campo/${x.id}`} onClick={(e) => e.stopPropagation()} className="text-primary inline-flex items-center gap-0.5 font-medium whitespace-nowrap hover:underline">Abrir parte <ChevronRight className="size-3.5" /></Link></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {/* Celular y tableta: tarjetas */}
              <ul className="divide-y divide-border lg:hidden">
                {filas.map((x) => {
                  const on = p?.id === x.id
                  return (
                    <li key={x.id} className={cn('flex items-stretch', on && 'bg-surface-subtle')}>
                      <button type="button" onClick={() => setSel(x.id)} aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left">
                        <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-md border border-border">
                          <span className="text-base leading-none font-semibold tabular-nums">{Number(String(x.work_date).slice(8, 10))}</span>
                          <span className="text-muted-foreground mt-0.5 text-xs leading-none">
                            {new Date(`${x.work_date}T12:00:00`).toLocaleDateString('es-PE', { month: 'short' }).replace('.', '')}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{x.crews?.name}</span>
                          <span className="text-muted-foreground block text-[12px]">{codigo(x)} · {origen(x)} · {actividades(x)}</span>
                          <Badge variant={chip(x.status)} className="mt-1">{ESTADO[x.status]}</Badge>
                        </span>
                      </button>
                      <Link href={`/campo/${x.id}`} aria-label={`Abrir parte ${codigo(x)}`}
                        className="text-primary flex min-w-12 items-center justify-center border-l border-border px-3 text-[13px] font-medium">
                        Abrir <ChevronRight className="size-4" />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        <div className="space-y-3 xl:sticky xl:top-20">
          {p ? (
            <>
              <section className="bg-card rounded-lg border border-border">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <div className="min-w-0">
                    <h3 className="font-mono text-[14px] font-semibold">{codigo(p)}</h3>
                    <p className="text-muted-foreground text-[12px]">{p.crews?.name} · {fmtDate(p.work_date)}</p>
                  </div>
                  <Badge variant={chip(p.status)}>{ESTADO[p.status]}</Badge>
                </header>
                <div className="space-y-1 px-4 py-3 text-[13px]">
                  <p className="text-text-secondary text-xs font-semibold">Actividades y evidencias</p>
                  {(items.data ?? []).length === 0 && <p className="text-muted-foreground">{entradas(p).length} {entradas(p).length === 1 ? 'actividad' : 'actividades'} MR. Abre el parte para ver ejecución y fotos.</p>}
                  <ul className="divide-y divide-border">
                    {(items.data ?? []).map((i) => (
                      <li key={i.id}>
                        <Link href={`/pci/${i.pci_id}/item/${i.id}?tab=evidencia`} className="hover:text-primary flex min-h-11 items-center justify-between gap-2">
                          <span className="min-w-0 truncate">{String(i.pci_code ?? '').replace(/^PCI-\d{4}-0*/, 'PCI ')} · Ítem {i.item_number}</span>
                          <span className="text-primary inline-flex shrink-0 items-center text-[13px] font-medium">Ver ítem <ChevronRight className="size-4" /></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {(items.data ?? []).length > 0 && <p className="text-muted-foreground text-[12px]">Abrir Antes, Durante y Después desde el detalle.</p>}
                  <Button asChild variant="outline" className="mt-2 min-h-11 w-full sm:min-h-9">
                    <Link href={`/campo/${p.id}`}>Abrir parte completo <ChevronRight className="size-4" /></Link>
                  </Button>
                </div>
              </section>
              {p.status === 'enviado' && puedeValidar && (
                <section className="bg-card rounded-lg border border-border">
                  <header className="border-b border-border px-4 py-3">
                    <h3 className="text-[14px] font-semibold">Tu decisión</h3>
                    <p className="text-muted-foreground text-[13px]">Pedir subsanación o validar revisión interna. Validar no lo publica automáticamente.</p>
                  </header>
                  <div className="space-y-2.5 px-4 py-3 text-[13px]">
                    <label className="block">
                      <span className="mb-1 block text-[13px] font-medium">Motivo <span className="text-muted-foreground font-normal">· obligatorio para pedir subsanación</span></span>
                      <Textarea rows={2} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: falta la foto Después del tramo 2" />
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button className="min-h-11 sm:order-2" onClick={() => revisar(true)} loading={ocupado}><CircleCheck className="size-4" />Validar revisión</Button>
                      <Button variant="outline" className="min-h-11 sm:order-1" onClick={() => revisar(false)} loading={ocupado} disabled={!nota.trim()}><RotateCcw className="size-4" />Pedir subsanación</Button>
                    </div>
                  </div>
                </section>
              )}
              {p.status === 'observado' && p.review_notes && <p className="bg-observado-bg text-observado-ink border-observado rounded-md border-l-[3px] px-3 py-2 text-[13px]">Subsanación pedida: {p.review_notes}</p>}
            </>
          ) : <p className="text-muted-foreground rounded-lg border border-dashed border-border p-5 text-center text-[13px]">Elige un parte para ver sus actividades.</p>}
          <p className="text-muted-foreground flex gap-2 text-[12px]"><Info className="mt-0.5 size-3.5 shrink-0" />El Residente ve el contrato y publica lo autorizado. SSOMA revisa seguridad. El Visor COVINCA accede solo a lo publicado. El Jefe mantiene su Mi Jornada.</p>
        </div>
      </div>
    </div>
  )
}
