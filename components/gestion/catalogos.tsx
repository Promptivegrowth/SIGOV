'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { List, Gauge, Layers, Box, Image as ImageIcon, Search, Lock, Save, Plus, Pencil, Copy, Trash2, Clock, Info, Users, Eye, Link2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate, fmtDateTime, fmtNumber } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { GestionNav, SubPestanas } from './gestion-nav'
import { LoadError } from '@/components/shared/misc'
import { MenuFila } from '@/components/shared/menu-fila'
import { ChevronRight } from 'lucide-react'
import { Elegir } from '@/components/ssoma/control-ssoma'
import { ReglasEvidenciaPorModulo } from './reglas-evidencia-modulos'

/**
 * «Catálogos oficiales» (A05/A06, SUB_A01/A02): Actividades (código y
 * descripción oficiales con candado; fuente, unidad, método y estado con
 * motivo; los cambios no reescriben reportes anteriores), Rendimientos por
 * jornada (general o por cuadrilla; el de la cuadrilla prevalece),
 * Unidades, Materiales (consumo referencial por partida) y Evidencias
 * (reglas por contrato).
 */
type Tab = 'actividades' | 'rendimientos' | 'unidades' | 'materiales' | 'evidencias'
const METODOS = ['Manual', 'Mecánico', 'Mixto']

export function GestionCatalogos() {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [tab, setTab] = React.useState<Tab>('actividades')
  const base = useQuery({
    queryKey: ['cat-base', service.id],
    queryFn: async () => {
      const [{ data: a }, { data: u }, { data: c }] = await Promise.all([
        sb.from('activities_catalog').select('*').eq('service_id', service.id).is('deleted_at', null).order('code'),
        sb.from('units').select('*').or(`service_id.is.null,service_id.eq.${service.id}`).order('code'),
        sb.from('crews').select('id, name').eq('service_id', service.id).is('deleted_at', null).order('code'),
      ])
      return { acts: (a ?? []) as any[], units: (u ?? []) as any[], crews: (c ?? []) as any[] }
    },
  })
  const d = base.data
  return (
    <>
      <PageHeader title="Catálogos oficiales" description="Base oficial de actividades y recursos" tabs={<GestionNav activo="/gestion/catalogos" />} />
      <PageBody className="space-y-4">
        <SubPestanas valor={tab} cambiar={setTab} opciones={[['actividades', 'Actividades', List], ['rendimientos', 'Rendimientos', Gauge], ['unidades', 'Unidades', Layers], ['materiales', 'Materiales', Box], ['evidencias', 'Evidencias', ImageIcon]] as const} />
        {/* Rediseño UX (22/12): un error de carga ya no deja el esqueleto girando para siempre */}
        {base.isError ? <Card><LoadError message={mensajeAmigable(base.error)} onRetry={() => base.refetch()} /></Card> : !d ? <SkeletonList rows={6} /> : tab === 'actividades' ? <Actividades d={d} ir={setTab} /> : tab === 'rendimientos' ? <Rendimientos d={d} />
          : tab === 'unidades' ? <Unidades d={d} /> : tab === 'materiales' ? <Materiales d={d} /> : <Evidencias />}
        <p className="border-l-[3px] border-info bg-info-bg text-info-ink flex items-start gap-2 rounded-md px-3 py-2 text-[13px]"><Info className="mt-px size-4 shrink-0" />El reporte diario se genera de forma digital en el sistema, no se carga como archivo.</p>
        <p className="text-muted-foreground flex items-center gap-2 text-[12px]"><Users className="size-3.5" />La configuración por cuadrilla es específica y prevalece sobre la configuración general.</p>
      </PageBody>
    </>
  )
}

function Actividades({ d, ir }: { d: any; ir: (t: Tab) => void }) {
  const sb = React.useMemo(() => createClient(), [])
  const { service } = useSession()
  const [panel, setPanel] = React.useState<'ver' | 'editar' | 'asociaciones' | 'historial'>('editar')
  const qc = useQueryClient()
  const [f, setF] = React.useState({ q: '', estado: '', unidad: '' })
  const [sel, setSel] = React.useState<any | null>(null)
  const [v, setV] = React.useState<any>(null)
  const hist = useQuery({ queryKey: ['act-hist', sel?.id], enabled: !!sel, queryFn: async () => ((await sb.rpc('registro_historial' as any, { p_tabla: 'activities_catalog', p_id: sel.id } as any)).data ?? []) as any[] })
  const unidad = (id: string) => d.units.find((u: any) => u.id === id)?.symbol ?? '—'
  // Lista del buscador: códigos y nombres del catálogo
  const sugerencias = React.useMemo(() => sugerir((d.acts as any[]).map((a) => a.code), (d.acts as any[]).map((a) => a.name)), [d.acts])
  const filas = d.acts.filter((a: any) => (!f.estado || (f.estado === 'activo') === !!a.is_active) && (!f.unidad || a.unit_id === f.unidad)
    && (!f.q || `${a.code} ${a.name}`.toLowerCase().includes(f.q.toLowerCase())))
  // En el celular el panel va arriba de la lista: al abrir se lleva a la vista
  const refPanel = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (sel && window.matchMedia('(max-width: 1279px)').matches) refPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [sel?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const abrir = (a: any, modo: 'ver' | 'editar' | 'asociaciones' | 'historial' = 'editar') => { setPanel(modo); setSel(a); setV({ fuente: a.fuente ?? 'Anexo 7', unit: a.unit_id ?? '', metodo: a.metodo ?? 'Manual', activa: !!a.is_active, motivo: '' }) }
  // Asociaciones: materiales (consumo referencial), rendimiento por jornada e ítems PCI/partidas que la usan
  const asoc = useQuery({
    queryKey: ['act-asoc', sel?.id], enabled: !!sel && panel === 'asociaciones',
    queryFn: async () => {
      const [{ data: mats }, { data: rj }, { count: pci }, { count: plan }] = await Promise.all([
        sb.from('rendimientos').select('cantidad, supplies(name, units(symbol))').eq('activity_id', sel.id),
        sb.from('rendimientos_jornada').select('cantidad, metodo, crew_id').eq('activity_id', sel.id).is('deleted_at', null),
        sb.from('pci_items').select('id', { count: 'exact', head: true }).eq('service_id', service.id).eq('activity_id', sel.id).is('deleted_at', null),
        sb.from('plan_items').select('id', { count: 'exact', head: true }).eq('service_id', service.id).eq('activity_id', sel.id).is('deleted_at', null),
      ])
      return { mats: (mats ?? []) as any[], rj: (rj ?? []) as any[], pci: pci ?? 0, plan: plan ?? 0 }
    },
  })
  const guardar = async () => {
    const { error } = await sb.rpc('actividad_guardar' as any, { p_id: sel.id, p_fuente: v.fuente, p_unit: v.unit || null, p_metodo: v.metodo, p_activa: v.activa, p_motivo: v.motivo } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Actividad actualizada', { description: 'Los cambios no reescriben reportes anteriores.' })
    qc.invalidateQueries({ queryKey: ['cat-base'] }); qc.invalidateQueries({ queryKey: ['act-hist'] }); setV({ ...v, motivo: '' })
  }
  return (
    <div className={cn('grid gap-4', sel && 'xl:grid-cols-[1fr_420px]')}>
      <Card className="min-w-0">
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {([['unidades', 'Unidades de medida', 'Las unidades del contrato y la base del sistema.', Layers], ['rendimientos', 'Rendimientos', 'Rendimiento por jornada y consumo de materiales.', Gauge]] as const).map(([k, t, dsc, I]) => (
              <button key={k} onClick={() => ir(k)} className="hover:bg-surface-subtle flex items-center gap-3 rounded-lg border border-border p-3 text-left">
                <I className="text-info size-5" /><span className="flex-1"><strong className="block text-[13px]">{t}</strong><span className="text-muted-foreground text-[12px]">{dsc}</span></span><span className="text-primary font-semibold">Abrir ›</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="relative min-w-56 flex-1"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar código o actividad" className="pl-8" sugerencias={sugerencias} /></div>
            <Elegir etiqueta="Estado:" valor={f.estado} cambiar={(x) => setF({ ...f, estado: x })} todos="Todos" opciones={[['activo', 'Activo'], ['inactivo', 'Inactivo']]} />
            <Elegir etiqueta="Unidad:" valor={f.unidad} cambiar={(x) => setF({ ...f, unidad: x })} todos="Todas" opciones={d.units.map((u: any) => [u.id, u.symbol])} />
          </div>
          {/* Celular y tableta: una fila táctil por actividad; abre el panel con Detalle · Editar · Asociaciones · Historial */}
          <ul className="max-h-[calc(var(--vh)_*_60)] divide-y divide-border overflow-auto rounded-lg border border-border lg:hidden">
            {filas.map((a: any) => (
              <li key={a.id}>
                <button type="button" onClick={() => abrir(a, 'ver')} className={cn('flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left', sel?.id === a.id ? 'bg-surface-subtle' : 'hover:bg-surface-subtle')}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug"><span className="mr-1.5 font-mono text-[13px] font-semibold">{a.code}</span>{a.oficial && <Lock className="text-muted-foreground mr-1 inline size-3.5" aria-label="Código oficial" />}{a.name}</p>
                    <p className="mt-1 flex items-center gap-2 text-[12px]">
                      <span className="text-muted-foreground">Unidad: {unidad(a.unit_id)}</span>
                      <span className={cn('rounded-sm border px-1.5 py-0.5 text-xs font-medium', a.is_active ? 'border-success-border bg-success-bg text-success-ink' : 'border-neutral-border bg-neutral-bg text-neutral-ink')}>{a.is_active ? 'Activo' : 'Inactivo'}</span>
                    </p>
                  </div>
                  <ChevronRight className="text-muted-foreground size-5 shrink-0" />
                </button>
              </li>
            ))}
            {!filas.length && <li className="text-muted-foreground p-4 text-center text-[13px]">Sin actividades con estos filtros.</li>}
          </ul>
          <div className="hidden max-h-[calc(var(--vh)_*_60)] overflow-auto lg:block">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-subtle text-text-secondary sticky top-0 text-left text-xs"><tr>{['', 'Código', 'Actividad', 'Unidad', 'Estado', 'Acciones'].map((t, i) => <th key={i} className="h-10 px-3 text-left font-semibold">{t}</th>)}</tr></thead>
              <tbody>
                {filas.map((a: any) => (
                  <tr key={a.id} className={cn('border-t border-border', sel?.id === a.id && 'bg-surface-subtle')}>
                    <td className="pl-3"><input type="radio" readOnly checked={sel?.id === a.id} onClick={() => abrir(a)} /></td>
                    <td className="px-3 py-1.5 font-mono text-[13px] font-medium whitespace-nowrap">{a.code}{a.oficial && <Lock className="text-muted-foreground ml-1 inline size-3" />}</td>
                    <td className="px-3">{a.name}</td><td className="px-3">{unidad(a.unit_id)}</td>
                    <td className="px-3"><span className={cn('rounded-sm border px-1.5 py-0.5 text-xs font-medium', a.is_active ? 'border-success-border bg-success-bg text-success-ink' : 'border-neutral-border bg-neutral-bg text-neutral-ink')}>{a.is_active ? 'Activo' : 'Inactivo'}</span></td>
                    {/* Una acción visible (la más usada) y el resto en el menú: la fila no se parte en dos */}
                    <td className="px-3"><span className="flex items-center gap-1 whitespace-nowrap">
                      <Button size="sm" variant="outline" onClick={() => abrir(a, 'editar')}><Pencil className="size-3.5" />Editar</Button>
                      <MenuFila etiqueta={`Más acciones para ${a.code}`} opciones={[
                        { t: 'Ver ficha', icono: Eye, onClick: () => abrir(a, 'ver') },
                        { t: 'Asociaciones', icono: Link2, onClick: () => abrir(a, 'asociaciones') },
                        { t: 'Historial', icono: Clock, onClick: () => abrir(a, 'historial') },
                      ]} />
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-[12px]">{fmtNumber(filas.length)} actividades · {fmtNumber(d.acts.filter((a: any) => a.oficial).length)} oficiales COVINCA (candado)</p>
        </CardContent>
      </Card>
      {sel && v && (
        <Card ref={refPanel} className="h-fit scroll-mt-20 max-xl:order-first">
          <CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-sm">{sel.code} · {panel === 'ver' ? 'Detalle' : panel === 'editar' ? 'Editar' : panel === 'asociaciones' ? 'Asociaciones' : 'Historial'}
            <button onClick={() => setSel(null)} aria-label="Cerrar" className="text-muted-foreground hover:bg-secondary flex size-9 items-center justify-center rounded-md text-xl max-lg:size-11">×</button></CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-[13px]">
            <div className="bg-secondary no-scrollbar flex max-w-full gap-0.5 overflow-x-auto rounded-lg p-0.5 text-[13px]">
              {(['ver', 'editar', 'asociaciones', 'historial'] as const).map((k) => (
                <button key={k} onClick={() => setPanel(k)} className={cn('min-h-11 shrink-0 rounded-md px-3 font-semibold capitalize lg:min-h-8', panel === k ? 'bg-card ring-1 ring-border-strong' : 'text-muted-foreground')}>{k === 'ver' ? 'Detalle' : k}</button>
              ))}
            </div>
            {panel === 'ver' && (
              <div className="space-y-1">
                {[['Código', sel.code], ['Descripción', sel.name], ['Unidad', unidad(sel.unit_id)], ['Fuente', sel.fuente ?? 'Anexo 7'], ['Método', sel.metodo ?? 'Manual'],
                  ['Estado', sel.is_active ? 'Activa' : 'Inactiva'], ['Oficial COVINCA', sel.oficial ? 'Sí (código bloqueado)' : 'No']].map(([k, x]) => (
                  <p key={k} className="flex justify-between gap-3"><span className="text-muted-foreground">{k}</span><strong className="text-right">{x}</strong></p>
                ))}
              </div>
            )}
            {panel === 'asociaciones' && (
              <div className="space-y-2">
                <p className="font-semibold">Materiales (consumo referencial)</p>
                {(asoc.data?.mats ?? []).length === 0 && <p className="text-muted-foreground">Sin materiales asociados.</p>}
                {(asoc.data?.mats ?? []).map((m: any, i: number) => <p key={i} className="flex justify-between"><span>{m.supplies?.name}</span><span>{fmtNumber(Number(m.cantidad), 4)} {m.supplies?.units?.symbol ?? ''}/{unidad(sel.unit_id)}</span></p>)}
                <p className="pt-1 font-semibold">Rendimiento por jornada</p>
                {(asoc.data?.rj ?? []).length === 0 && <p className="text-muted-foreground">Por configurar.</p>}
                {(asoc.data?.rj ?? []).map((r: any, i: number) => <p key={i} className="flex justify-between"><span>{r.crew_id ? d.crews.find((c: any) => c.id === r.crew_id)?.name : 'General'} · {r.metodo}</span><span>{fmtNumber(Number(r.cantidad), 2)} {unidad(sel.unit_id)}/jornada</span></p>)}
                <p className="pt-1 font-semibold">Uso en el contrato</p>
                <p className="flex justify-between"><span>Ítems PCI</span><strong>{fmtNumber(asoc.data?.pci ?? 0)}</strong></p>
                <p className="flex justify-between"><span>Partidas programadas</span><strong>{fmtNumber(asoc.data?.plan ?? 0)}</strong></p>
                <div className="flex gap-2 pt-1"><Button size="sm" variant="outline" onClick={() => ir('materiales')}>Editar materiales ›</Button><Button size="sm" variant="outline" onClick={() => ir('rendimientos')}>Editar rendimientos ›</Button></div>
              </div>
            )}
            {panel === 'editar' && (<>
            <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Código</span><div className="relative"><Input value={sel.code} disabled={sel.oficial} readOnly className="h-9" />{sel.oficial && <Lock className="text-muted-foreground absolute top-2.5 right-2.5 size-4" />}</div></label>
            <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Descripción</span><div className="relative"><Input value={sel.name} disabled={sel.oficial} readOnly className="h-9" />{sel.oficial && <Lock className="text-muted-foreground absolute top-2.5 right-2.5 size-4" />}</div></label>
            <Elegir etiqueta="Fuente" valor={v.fuente} cambiar={(x) => setV({ ...v, fuente: x || v.fuente })} opciones={[['Anexo 7', 'Anexo 7'], ['Contrato', 'Contrato'], ['Propia', 'Propia']]} />
            <Elegir etiqueta="Unidad" valor={v.unit} cambiar={(x) => setV({ ...v, unit: x })} opciones={d.units.map((u: any) => [u.id, `${u.symbol} (${u.name})`])} />
            <Elegir etiqueta="Método" valor={v.metodo} cambiar={(x) => setV({ ...v, metodo: x || v.metodo })} opciones={METODOS.map((m) => [m, m])} />
            <label className="flex min-h-11 cursor-pointer items-center gap-3 lg:min-h-8"><input type="checkbox" className="size-5 shrink-0" checked={v.activa} onChange={(e) => setV({ ...v, activa: e.target.checked })} />Activa</label>
            <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Motivo <span className="text-destructive">*</span></span>
              <Textarea rows={2} maxLength={300} value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} placeholder="Ingrese el motivo del cambio" /></label>
            <p className="border-l-[3px] border-info bg-info-bg text-info-ink rounded-md px-2.5 py-2 font-semibold">Los códigos oficiales y su descripción no se alteran desde este formulario. Los cambios no reescriben reportes anteriores.</p>
            <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setSel(null)}>Cancelar</Button><Button onClick={guardar} disabled={!v.motivo.trim()}><Save className="size-4" />Guardar cambios</Button></div>
            </>)}
            {panel === 'historial' && (
              <ul className="space-y-1.5 border-l-2 border-border pl-3">
                {(hist.data ?? []).map((h: any, i: number) => <li key={i} className="text-[12px]"><strong>{h.accion}</strong><span className="text-muted-foreground block">{fmtDateTime(h.cuando)} · {h.actor}{h.motivo ? ` · ${h.motivo}` : ''}</span></li>)}
                {!(hist.data ?? []).length && <li className="text-muted-foreground">Sin cambios registrados.</li>}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Rendimientos({ d }: { d: any }) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const { service } = useSession()
  const [f, setF] = React.useState({ q: '', metodo: '', crew: '' })
  const [ed, setEd] = React.useState<any | null>(null)
  const [histDe, setHistDe] = React.useState<any | null>(null)
  const r = useQuery({ queryKey: ['rend-jornada', service.id], queryFn: async () => {
    const { data, error } = await sb.from('rendimientos_jornada').select('*').eq('service_id', service.id).is('deleted_at', null)
    if (error) throw error
    return (data ?? []) as any[]
  } })
  const hist = useQuery({ queryKey: ['rend-hist', histDe?.id], enabled: !!histDe?.id, queryFn: async () => ((await sb.rpc('registro_historial' as any, { p_tabla: 'rendimientos_jornada', p_id: histDe.id } as any)).data ?? []) as any[] })
  // CP-15: «sin dato» no es cero; coma o punto decimal; 2 decimales como máximo
  const leerCantidad = (t: any): { n: number | null; error: string | null } => {
    const x = String(t ?? '').trim().replace(',', '.')
    if (!x) return { n: null, error: 'Ingresa el rendimiento (sin dato no se guarda)' }
    if (!/^-?\d+(\.\d+)?$/.test(x)) return { n: null, error: 'Escribe un número (coma o punto decimal)' }
    const n = Number(x)
    if (n <= 0) return { n, error: 'Debe ser mayor que cero' }
    if (!/^\d+(\.\d{1,2})?$/.test(x)) return { n, error: 'Máximo 2 decimales' }
    return { n, error: null }
  }
  const act = (id: string) => d.acts.find((a: any) => a.id === id)
  // Lo configurado y, para cada actividad sin rendimiento general, una fila «Por configurar»
  // Lista del buscador: nombres y códigos de las actividades activas
  const sugerencias = React.useMemo(() => {
    const activas = (d.acts as any[]).filter((a) => a.is_active)
    return sugerir(activas.map((a) => a.name), activas.map((a) => a.code))
  }, [d.acts])
  const filas = [...(r.data ?? []), ...d.acts.filter((a: any) => a.is_active && !(r.data ?? []).some((x) => x.activity_id === a.id && !x.crew_id))
    .map((a: any) => ({ id: '', activity_id: a.id, crew_id: null, metodo: a.metodo ?? 'Manual', unit_id: a.unit_id, cantidad: null }))]
    .filter((x) => (!f.metodo || x.metodo === f.metodo) && (!f.crew || (f.crew === 'todas' ? !x.crew_id : x.crew_id === f.crew))
      && (!f.q || `${act(x.activity_id)?.code} ${act(x.activity_id)?.name}`.toLowerCase().includes(f.q.toLowerCase())))
  const guardar = async () => {
    const c = leerCantidad(ed.cantidad)
    if (c.error) return toast.error(c.error)
    const { error } = await sb.rpc('rendimiento_guardar' as any, {
      p_id: ed.id || null, p_service: service.id, p_activity: ed.activity_id, p_crew: ed.crew_id || null, p_metodo: ed.metodo,
      p_equipo: ed.equipo ?? null, p_cantidad: c.n, p_desde: ed.vigente_desde || null, p_hasta: ed.vigente_hasta || null,
      p_motivo: ed.motivo ?? '', p_version: ed.id ? ed.version ?? null : null,
    } as any)
    // CP-13: si otro lo cambió, se avisa y el borrador se conserva para reintentar tras recargar
    if (error) { qc.invalidateQueries({ queryKey: ['rend-jornada'] }); return toast.error(mensajeAmigable(error)) }
    toast.success('Rendimiento guardado', { description: 'Queda en el historial con tu usuario, la fecha y el motivo.' }); setEd(null); qc.invalidateQueries({ queryKey: ['rend-jornada'] })
  }
  const eliminar = async (x: any) => {
    if (!x.id) return
    const motivo = window.prompt('Motivo para eliminar este rendimiento (queda en la auditoría):')
    if (!motivo?.trim()) return
    const { error } = await sb.rpc('rendimiento_eliminar' as any, { p_id: x.id, p_motivo: motivo } as any)
    if (error) return toast.error(mensajeAmigable(error))
    qc.invalidateQueries({ queryKey: ['rend-jornada'] })
  }
  return (
    <div className={cn('grid gap-4', (ed || histDe) && 'xl:grid-cols-[1fr_380px]')}>
      <Card className="min-w-0"><CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-56 flex-1"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar por actividad o código..." className="pl-8" sugerencias={sugerencias} /></div>
          <Elegir etiqueta="Método:" valor={f.metodo} cambiar={(x) => setF({ ...f, metodo: x })} todos="Todos" opciones={METODOS.map((m) => [m, m])} />
          <Elegir etiqueta="Cuadrilla:" valor={f.crew} cambiar={(x) => setF({ ...f, crew: x })} todos="Todas" opciones={[['todas', 'General (todas)'], ...d.crews.map((c: any) => [c.id, c.name] as [string, string])]} />
          <Button onClick={() => {
            // CP-06: no precarga una actividad cualquiera; solo la que deja la búsqueda, si es una
            const unica = f.q ? d.acts.filter((a: any) => `${a.code} ${a.name}`.toLowerCase().includes(f.q.toLowerCase())) : []
            const a = unica.length === 1 ? unica[0] : null
            setEd({ id: '', activity_id: a?.id ?? '', crew_id: f.crew && f.crew !== 'todas' ? f.crew : '', metodo: 'Manual', unit_id: a?.unit_id ?? '', cantidad: '', motivo: '' })
          }}><Plus className="size-4" />Nuevo rendimiento</Button>
        </div>
        <div className="max-h-[calc(var(--vh)_*_60)] overflow-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-subtle text-text-secondary sticky top-0 text-left text-xs"><tr>{['Código', 'Actividad', 'Método - Equipo', 'Rendimiento', 'Unidad', 'Cuadrilla', 'Acciones'].map((t) => <th key={t} className="h-10 px-3 text-left font-semibold">{t}</th>)}</tr></thead>
            <tbody>
              {r.isLoading && <tr><td colSpan={7} className="px-3 py-6"><SkeletonList rows={4} /></td></tr>}
              {r.isError && <tr><td colSpan={7} className="text-muted-foreground px-3 py-6 text-center">No se pudieron cargar los rendimientos. <button className="text-primary underline" onClick={() => r.refetch()}>Reintentar</button></td></tr>}
              {!r.isLoading && !r.isError && filas.length === 0 && <tr><td colSpan={7} className="text-muted-foreground px-3 py-6 text-center">Ningún rendimiento coincide con la búsqueda y los filtros.</td></tr>}
              {!r.isLoading && !r.isError && filas.slice(0, 300).map((x, i) => (
                <tr key={x.id || `p${i}`} className="border-t border-border">
                  <td className="px-3 py-1.5 font-mono text-[13px] font-medium whitespace-nowrap">{act(x.activity_id)?.code}</td><td className="px-3">{act(x.activity_id)?.name}</td><td className="px-3">{x.metodo}{x.equipo ? ` · ${x.equipo}` : ''}{(x.vigente_desde || x.vigente_hasta) && <span className="text-muted-foreground block text-[12px]">Vigencia {x.vigente_desde ? fmtDate(x.vigente_desde) : 'inicio'} – {x.vigente_hasta ? fmtDate(x.vigente_hasta) : 'sin fin'}</span>}</td>
                  <td className="px-3">{x.cantidad == null ? <span className="border-neutral-border bg-neutral-bg text-neutral-ink rounded-sm border px-1.5 py-0.5 text-xs font-medium">Por configurar</span> : fmtNumber(Number(x.cantidad), 2)}</td>
                  <td className="px-3">{d.units.find((u: any) => u.id === x.unit_id)?.symbol ?? '—'}/jornada</td>
                  <td className="px-3">{x.crew_id ? d.crews.find((c: any) => c.id === x.crew_id)?.name : 'Todas'}</td>
                  <td className="px-3"><span className="flex gap-1">
                    <Button size="icon-sm" variant="outline" aria-label="Editar" onClick={() => setEd({ ...x, crew_id: x.crew_id ?? '', cantidad: x.cantidad ?? '', motivo: '' })}><Pencil className="size-3.5" /></Button>
                    <Button size="icon-sm" variant="outline" aria-label="Duplicar por cuadrilla" onClick={() => setEd({ ...x, id: '', crew_id: d.crews[0]?.id ?? '', cantidad: x.cantidad ?? '', motivo: '' })}><Copy className="size-3.5" /></Button>
                    {x.id && <Button size="icon-sm" variant="outline" aria-label="Historial" onClick={() => setHistDe(x)}><Clock className="size-3.5" /></Button>}
                    {x.id && <Button size="icon-sm" variant="outline" aria-label="Eliminar" onClick={() => eliminar(x)}><Trash2 className="size-3.5" /></Button>}
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent></Card>
      {histDe && !ed && (
        <Card className="h-fit xl:col-start-2"><CardHeader className="flex-row items-center justify-between pb-2"><CardTitle className="text-sm">Historial · {act(histDe.activity_id)?.code}</CardTitle><Button size="sm" variant="ghost" onClick={() => setHistDe(null)}>Cerrar</Button></CardHeader>
          <CardContent className="space-y-2 text-[13px]">
            {hist.isLoading ? <SkeletonList rows={3} /> : !(hist.data ?? []).length ? <p className="text-muted-foreground">Sin cambios registrados.</p> : (hist.data ?? []).map((h: any, i: number) => (
              <div key={i} className="rounded-lg border border-border p-2">
                <p><strong>{h.accion === 'INSERT' ? 'Creado' : h.accion === 'UPDATE' ? (h.despues?.deleted_at ? 'Eliminado' : 'Modificado') : h.accion}</strong> · {fmtDateTime(h.cuando)} · {h.actor}</p>
                {h.antes && <p className="text-muted-foreground">Antes: {fmtNumber(Number(h.antes.cantidad), 2)} · {h.antes.metodo} · v{h.antes.version ?? 1}</p>}
                {h.despues && <p>Después: {fmtNumber(Number(h.despues.cantidad), 2)} · {h.despues.metodo} · v{h.despues.version ?? 1}</p>}
                <p className="text-muted-foreground">Motivo: {h.motivo ?? 'no registrado (cambio anterior a la regla de motivo)'}</p>
              </div>
            ))}
          </CardContent></Card>
      )}
      {ed && (
        <Card className="h-fit"><CardHeader className="pb-2"><CardTitle className="text-sm">{ed.id ? 'Editar rendimiento' : 'Nuevo rendimiento'}</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-[13px]">
            {ed.id ? <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Código</span><div className="relative"><Input value={act(ed.activity_id)?.code ?? ''} disabled readOnly className="h-9" /><Lock className="text-muted-foreground absolute top-2.5 right-2.5 size-4" /></div></label>
              : <Elegir etiqueta="Actividad *" valor={ed.activity_id} cambiar={(x) => setEd({ ...ed, activity_id: x, unit_id: act(x)?.unit_id })} todos="Elige la actividad" opciones={d.acts.map((a: any) => [a.id, `${a.code} · ${a.name}`])} />}
            <Elegir etiqueta="Método - Equipo *" valor={ed.metodo} cambiar={(x) => setEd({ ...ed, metodo: x || ed.metodo })} opciones={METODOS.map((m) => [m, m])} />
            {ed.metodo !== 'Manual' && <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Equipo *</span><Input value={ed.equipo ?? ''} maxLength={80} onChange={(e) => setEd({ ...ed, equipo: e.target.value })} placeholder="Ej.: retroexcavadora, rodillo" className="h-9" /></label>}
            <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Unidad (de la actividad)</span><div className="relative"><Input value={ed.activity_id ? (() => { const u = d.units.find((u: any) => u.id === act(ed.activity_id)?.unit_id); return u ? `${u.symbol} (${u.name})/jornada` : 'La actividad no tiene unidad' })() : 'Elige la actividad'} disabled readOnly className="h-9" /><Lock className="text-muted-foreground absolute top-2.5 right-2.5 size-4" /></div></label>
            <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Rendimiento por jornada *</span><Input inputMode="decimal" value={ed.cantidad} onChange={(e) => setEd({ ...ed, cantidad: e.target.value })} placeholder="Ej.: 120,5" className="h-9" />
              {String(ed.cantidad ?? '') !== '' && leerCantidad(ed.cantidad).error && <span className="text-destructive text-[12px]">{leerCantidad(ed.cantidad).error}</span>}</label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Vigente desde</span><Input type="date" value={ed.vigente_desde ?? ''} onChange={(e) => setEd({ ...ed, vigente_desde: e.target.value })} className="h-9" /></label>
              <label className="block"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Vigente hasta</span><Input type="date" value={ed.vigente_hasta ?? ''} onChange={(e) => setEd({ ...ed, vigente_hasta: e.target.value })} className="h-9" /></label>
            </div>
            <Elegir etiqueta="Cuadrilla *" valor={ed.crew_id} cambiar={(x) => setEd({ ...ed, crew_id: x })} todos="Todas (general)" opciones={d.crews.map((c: any) => [c.id, c.name])} />
            <p className="text-muted-foreground text-[12px]">Se aplica primero el rendimiento de la cuadrilla y, si no hay uno vigente, el general.</p>
            <Textarea rows={2} maxLength={250} value={ed.motivo ?? ''} onChange={(e) => setEd({ ...ed, motivo: e.target.value })} placeholder="Motivo del cambio (obligatorio)" />
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEd(null)}>Cancelar</Button><Button onClick={guardar} disabled={!ed.activity_id || !!leerCantidad(ed.cantidad).error || !String(ed.motivo ?? '').trim() || (ed.metodo !== 'Manual' && !String(ed.equipo ?? '').trim())}><Save className="size-4" />Guardar cambios</Button></div>
          </CardContent></Card>
      )}
    </div>
  )
}

function Unidades({ d }: { d: any }) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const { service } = useSession()
  const [v, setV] = React.useState({ code: '', symbol: '', name: '' })
  const [ed, setEd] = React.useState<any | null>(null)
  const refrescar = () => qc.invalidateQueries({ queryKey: ['cat-base'] })
  const crear = async () => {
    const { error } = await sb.from('units').insert({ service_id: service.id, code: v.code.trim().toUpperCase(), symbol: v.symbol.trim(), name: v.name.trim() } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Unidad creada'); setV({ code: '', symbol: '', name: '' }); refrescar()
  }
  const guardar = async () => {
    const { error } = await sb.from('units').update({ symbol: ed.symbol.trim(), name: ed.name.trim() } as any).eq('id', ed.id)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Unidad actualizada', { description: 'Los reportes anteriores conservan su unidad.' }); setEd(null); refrescar()
  }
  const eliminar = async (u: any) => {
    const usada = d.acts.some((a: any) => a.unit_id === u.id)
    if (usada) return toast.error('No se puede eliminar: hay actividades que usan esta unidad', { description: 'Cámbiales la unidad primero.' })
    if (!confirm(`¿Eliminar la unidad ${u.symbol}? Queda en la auditoría.`)) return
    const { error } = await sb.from('units').delete().eq('id', u.id)
    if (error) return toast.error(mensajeAmigable(error, 'No se pudo eliminar: la unidad está en uso'))
    toast.success('Unidad eliminada'); refrescar()
  }
  return (
    <Card><CardContent className="space-y-3 p-4 text-[13px]">
      <div className="flex flex-wrap items-end gap-2">
        <Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} placeholder="Código (p. ej. M2)" className="w-32" />
        <Input value={v.symbol} onChange={(e) => setV({ ...v, symbol: e.target.value })} placeholder="Símbolo (m²)" className="w-28" />
        <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Descripción" className="flex-1" />
        <Button size="sm" onClick={crear} disabled={!v.code || !v.symbol || !v.name}><Plus className="size-4" />Nueva unidad</Button>
      </div>
      <table className="w-full"><thead className="text-text-secondary text-xs"><tr><th className="py-1 text-left font-semibold">Unidad</th><th className="text-left font-semibold">Descripción</th><th className="text-left font-semibold">Alcance</th><th className="text-left font-semibold">Acciones</th></tr></thead>
        <tbody>{d.units.map((u: any) => ed?.id === u.id ? (
          <tr key={u.id} className="border-t border-border">
            <td className="py-1"><Input value={ed.symbol} onChange={(e) => setEd({ ...ed, symbol: e.target.value })} className="h-8 w-24" /></td>
            <td><Input value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} className="h-8" /></td><td className="text-muted-foreground">Este contrato</td>
            <td><span className="flex gap-1"><Button size="sm" onClick={guardar} disabled={!ed.symbol.trim() || !ed.name.trim()}><Save className="size-3.5" />Guardar</Button><Button size="sm" variant="outline" onClick={() => setEd(null)}>Cancelar</Button></span></td>
          </tr>
        ) : (
          <tr key={u.id} className="border-t border-border"><td className="py-1.5 font-semibold">{u.symbol}</td><td>{u.name}</td><td className="text-muted-foreground">{u.service_id ? 'Este contrato' : 'Base del sistema (solo lectura)'}</td>
            <td>{u.service_id ? <span className="flex gap-1"><Button size="icon-sm" variant="outline" aria-label="Editar unidad" onClick={() => setEd({ id: u.id, symbol: u.symbol, name: u.name })}><Pencil className="size-3.5" /></Button>
              <Button size="icon-sm" variant="outline" aria-label="Eliminar unidad" onClick={() => eliminar(u)}><Trash2 className="size-3.5" /></Button></span> : <Lock className="text-muted-foreground size-3.5" />}</td></tr>
        ))}</tbody></table>
    </CardContent></Card>
  )
}

function Materiales({ d }: { d: any }) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const { service } = useSession()
  const [actId, setActId] = React.useState('')
  const [nuevo, setNuevo] = React.useState<{ activity_id: string; supply_id: string; cantidad: string } | null>(null)
  const [ed, setEd] = React.useState<{ id: string; cantidad: string } | null>(null)
  const [motivoEd, setMotivoEd] = React.useState('')
  const [histDe, setHistDe] = React.useState<string | null>(null)
  const hist = useQuery({ queryKey: ['rend-mat-hist', histDe], enabled: !!histDe, queryFn: async () => ((await sb.rpc('registro_historial' as any, { p_tabla: 'rendimientos', p_id: histDe } as any)).data ?? []) as any[] })
  const r = useQuery({ queryKey: ['rend-mat', service.id], queryFn: async () => ((await sb.from('rendimientos').select('*, supplies(name, presentacion, units(symbol))').eq('service_id', service.id)).data ?? []) as any[] })
  const sup = useQuery({ queryKey: ['cat-supplies', service.id], queryFn: async () => ((await sb.from('supplies').select('id, code, name, presentacion, presentacion_nombre, units(symbol)').eq('service_id', service.id).is('deleted_at', null).order('name')).data ?? []) as any[] })
  const [pres, setPres] = React.useState<any | null>(null)
  const filas = (r.data ?? []).filter((x) => !actId || x.activity_id === actId)
  const act = (id: string) => d.acts.find((a: any) => a.id === id)
  const refrescar = () => { qc.invalidateQueries({ queryKey: ['rend-mat'] }); qc.invalidateQueries({ queryKey: ['cat-supplies'] }) }
  // ADM-03: un material ya asociado a la actividad no vuelve a ofrecerse; su cantidad se cambia con «Editar»
  const yaAsociados = (actividad: string) => new Set((r.data ?? []).filter((x) => x.activity_id === actividad).map((x) => x.supply_id))
  const libres = (actividad: string) => (sup.data ?? []).filter((m: any) => !yaAsociados(actividad).has(m.id))
  const guardarNuevo = async () => {
    if (!nuevo) return
    const { error } = await sb.from('rendimientos').insert({ service_id: service.id, activity_id: nuevo.activity_id, supply_id: nuevo.supply_id, cantidad: Number(nuevo.cantidad) } as any)
    if (error) return toast.error(mensajeAmigable(error, 'No se pudo asociar: ese material ya está en la actividad'))
    toast.success('Material asociado a la actividad'); setNuevo(null); refrescar()
  }
  const guardarEd = async () => {
    if (!ed) return
    // Con motivo: el cambio del coeficiente queda versionado en la bitácora
    const { error } = await sb.rpc('rendimiento_material_guardar' as any, { p_id: ed.id, p_cantidad: Number(ed.cantidad), p_motivo: motivoEd } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Consumo referencial actualizado', { description: 'Los requerimientos ya guardados no cambian.' }); setEd(null); setMotivoEd(''); refrescar()
  }
  const quitar = async (x: any) => {
    if (!confirm(`¿Quitar ${x.supplies?.name} de «${act(x.activity_id)?.name}»? Queda en la auditoría.`)) return
    const { error } = await sb.from('rendimientos').delete().eq('id', x.id)
    if (error) return toast.error(mensajeAmigable(error))
    refrescar()
  }
  const guardarPres = async () => {
    const { error } = await sb.from('supplies').update({ presentacion: pres.presentacion === '' ? null : Number(pres.presentacion), presentacion_nombre: pres.presentacion_nombre || null } as any).eq('id', pres.id)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Presentación guardada', { description: 'El pedido práctico se redondea a su múltiplo.' }); setPres(null); refrescar()
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_360px]">
      <Card className="min-w-0"><CardContent className="space-y-3 p-4 text-[13px]">
        <div className="flex flex-wrap items-end gap-2">
          <Elegir etiqueta="Actividad" valor={actId} cambiar={setActId} todos="Todas" opciones={d.acts.filter((a: any) => (r.data ?? []).some((x) => x.activity_id === a.id)).map((a: any) => [a.id, `${a.code} · ${a.name}`])} />
          <Button size="sm" onClick={() => { const a = actId || d.acts[0]?.id; setNuevo({ activity_id: a, supply_id: libres(a)[0]?.id ?? '', cantidad: '' }) }}><Plus className="size-4" />Asociar material</Button>
        </div>
        {nuevo && (
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-2">
            <Elegir etiqueta="Actividad" valor={nuevo.activity_id} cambiar={(x) => setNuevo({ ...nuevo, activity_id: x, supply_id: libres(x)[0]?.id ?? '' })} opciones={d.acts.map((a: any) => [a.id, `${a.code} · ${a.name}`])} />
            <Elegir etiqueta="Material" valor={nuevo.supply_id} cambiar={(x) => setNuevo({ ...nuevo, supply_id: x })} opciones={libres(nuevo.activity_id).map((m: any) => [m.id, m.name])} />
            <label><span className="text-text-secondary mb-1 block text-[13px] font-medium">Consumo por unidad</span><Input type="number" step="0.0001" min={0} value={nuevo.cantidad} onChange={(e) => setNuevo({ ...nuevo, cantidad: e.target.value })} className="h-9 w-32" /></label>
            <Button size="sm" onClick={guardarNuevo} disabled={!(Number(nuevo.cantidad) > 0) || !nuevo.supply_id || !nuevo.activity_id}><Save className="size-3.5" />Guardar</Button>
            <Button size="sm" variant="outline" onClick={() => setNuevo(null)}>Cancelar</Button>
            {yaAsociados(nuevo.activity_id).size > 0 && (
              <p className="text-muted-foreground w-full text-[12px]">Ya asociados a esta actividad (no se repiten; para cambiar su consumo usa «Editar» con motivo): {(r.data ?? []).filter((x) => x.activity_id === nuevo.activity_id).map((x) => `${x.supplies?.name} (${fmtNumber(Number(x.cantidad), 4)} ${x.supplies?.units?.symbol ?? ''})`).join(', ')}.</p>
            )}
            {!libres(nuevo.activity_id).length && <p className="text-warning w-full text-[12px]">Todos los materiales del catálogo ya están asociados a esta actividad.</p>}
          </div>
        )}
        <table className="w-full"><thead className="text-text-secondary text-xs"><tr><th className="py-1 text-left font-semibold">Material</th><th className="text-left font-semibold">Asociado a la actividad</th><th className="text-left font-semibold">Consumo referencial</th><th className="text-left font-semibold">Acciones</th></tr></thead>
          <tbody>{filas.slice(0, 300).map((x) => <tr key={x.id} className="border-t border-border"><td className="py-1.5">{x.supplies?.name}</td><td>{act(x.activity_id)?.name}</td>
            <td>{ed?.id === x.id ? <Input type="number" step="0.0001" min={0} value={ed!.cantidad} onChange={(e) => setEd({ id: ed!.id, cantidad: e.target.value })} className="h-8 w-28" />
              : <>{fmtNumber(Number(x.cantidad), 4)} {x.supplies?.units?.symbol ?? ''} / {d.units.find((u: any) => u.id === act(x.activity_id)?.unit_id)?.symbol ?? 'und'}</>}</td>
            <td>{ed?.id === x.id ? <span className="flex flex-wrap gap-1"><Input value={motivoEd} onChange={(e) => setMotivoEd(e.target.value)} placeholder="Motivo del cambio *" className="h-8 w-44" /><Button size="sm" onClick={guardarEd} disabled={!(Number(ed!.cantidad) > 0) || !motivoEd.trim()}>Guardar</Button><Button size="sm" variant="outline" onClick={() => setEd(null)}>Cancelar</Button></span>
              : <span className="flex gap-1"><Button size="icon-sm" variant="outline" aria-label="Editar consumo" onClick={() => setEd({ id: x.id, cantidad: String(x.cantidad) })}><Pencil className="size-3.5" /></Button>
                <Button size="icon-sm" variant="outline" aria-label="Historial del consumo" onClick={() => setHistDe(histDe === x.id ? null : x.id)}><Clock className="size-3.5" /></Button>
                <Button size="icon-sm" variant="outline" aria-label="Quitar material" onClick={() => quitar(x)}><Trash2 className="size-3.5" /></Button></span>}
              {histDe === x.id && <ul className="text-muted-foreground mt-1 space-y-0.5 text-[12px]">{(hist.data ?? []).map((h: any, i: number) => <li key={i}>{fmtDateTime(h.cuando)} · {h.actor} · {h.accion}{h.motivo ? ` · ${h.motivo}` : ''}</li>)}{!(hist.data ?? []).length && <li>Sin cambios registrados.</li>}</ul>}</td></tr>)}</tbody></table>
        <p className="text-muted-foreground text-[12px]">El consumo referencial lo usa el requerimiento de insumos de Programación (pre-cantidad = metrado × consumo). Cambiarlo no altera requerimientos ya guardados.</p>
      </CardContent></Card>
      <Card className="h-fit"><CardHeader className="pb-2"><CardTitle className="text-sm">Presentación de despacho</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          <p className="text-muted-foreground">El pedido práctico se redondea al múltiplo de la presentación (p. ej. 55 gal por cilindro de emulsión).</p>
          <div className="max-h-[calc(var(--vh)_*_50)] space-y-1 overflow-y-auto">
            {(sup.data ?? []).map((m: any) => pres?.id === m.id ? (
              <div key={m.id} className="space-y-1 rounded-md border border-border p-2">
                <p className="font-semibold">{m.name}</p>
                <div className="flex gap-1"><Input type="number" min={0} step="0.001" value={pres.presentacion} onChange={(e) => setPres({ ...pres, presentacion: e.target.value })} placeholder={`Cantidad (${m.units?.symbol ?? ''})`} className="h-8" />
                  <Input value={pres.presentacion_nombre} onChange={(e) => setPres({ ...pres, presentacion_nombre: e.target.value })} placeholder="cilindro, bolsa…" className="h-8" /></div>
                <div className="flex gap-1"><Button size="sm" onClick={guardarPres}>Guardar</Button><Button size="sm" variant="outline" onClick={() => setPres(null)}>Cancelar</Button></div>
              </div>
            ) : (
              <button key={m.id} onClick={() => setPres({ id: m.id, presentacion: m.presentacion ?? '', presentacion_nombre: m.presentacion_nombre ?? '' })} className="hover:bg-surface-subtle flex w-full justify-between rounded px-1.5 py-1 text-left">
                <span className="truncate">{m.name}</span><span className="text-muted-foreground whitespace-nowrap">{m.presentacion ? `${fmtNumber(Number(m.presentacion), 0)} ${m.units?.symbol ?? ''}${m.presentacion_nombre ? ` · ${m.presentacion_nombre}` : ''}` : 'Por unidad'}</span>
              </button>
            ))}
          </div>
        </CardContent></Card>
    </div>
  )
}

function Evidencias() {
  const sb = React.useMemo(() => createClient(), [])
  const { service } = useSession()
  const q = useQuery({ queryKey: ['reglas-ev', service.id], queryFn: async () => ((await sb.from('services').select('settings').eq('id', service.id).maybeSingle()).data as any)?.settings?.evidencias ?? null })
  const POR_DEFECTO: Record<string, string> = { fecha_hora: 'obligatoria', gps: 'opcional', sello: 'opcional', ats: 'minimo_1', charla: 'minimo_1', checklist: 'minimo_1' }
  const [v, setV] = React.useState<Record<string, string>>(POR_DEFECTO)
  const [motivo, setMotivo] = React.useState('')
  React.useEffect(() => { if (q.data) setV({ ...POR_DEFECTO, ...q.data }) }, [q.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const guardar = async () => {
    const { error } = await sb.rpc('reglas_evidencia_guardar' as any, { p_service: service.id, p_reglas: v, p_motivo: motivo } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Reglas de evidencia guardadas'); setMotivo('')
  }
  return (
    <div className="space-y-4">
    <p className="text-[13px] font-semibold">Reglas globales del contrato</p>
    <Card className="max-w-xl"><CardContent className="space-y-2.5 p-4 text-[13px]">
      {[['fecha_hora', 'Fecha y hora'], ['gps', 'GPS'], ['sello', 'Sello'], ['ats', 'ATS'], ['charla', 'Charla'], ['checklist', 'Checklist']].map(([k, t]) => (
        <div key={k} className="flex items-center justify-between gap-3"><span className="font-semibold">{t}</span>
          <Elegir etiqueta="" valor={v[k]} cambiar={(x) => setV({ ...v, [k]: x || v[k] })} opciones={[['obligatoria', 'Obligatoria'], ['opcional', 'Opcional'], ['minimo_1', 'Mínimo 1']]} /></div>
      ))}
      <Textarea rows={2} maxLength={250} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo del cambio (obligatorio)" />
      <div className="flex justify-end"><Button onClick={guardar} disabled={!motivo.trim()}><Save className="size-4" />Guardar reglas</Button></div>
    </CardContent></Card>
    {/* CP-07: por módulo, general o específica de una cuadrilla */}
    <p className="text-[13px] font-semibold">Reglas por módulo</p>
    <ReglasEvidenciaPorModulo />
    </div>
  )
}
