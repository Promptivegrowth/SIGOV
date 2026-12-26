'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Wrench, CheckCircle2, XCircle, Search, Plus, Download, Eye, UserPlus, History, X, Save, Layers, Settings2, Network, Box, Clock,
  AlertTriangle, CalendarDays, Info, User, Users, Activity, ExternalLink,
  SlidersHorizontal, ChevronDown,
} from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Kpi } from '@/components/gestion/gestion-nav'
import { StatStrip } from '@/components/shared/stat-card'
import { cn, fmtDate, fmtDateTime, fmtNumber, toISODate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { descargarExcel } from '@/lib/reports'
import { mensajeAmigable } from '@/lib/errores'

/** Dirección sobria (22/12): el tinte del estado → la variante del Badge */
const tonoBadge = (c?: string): 'default' | 'success' | 'warning' | 'danger' | 'info' | 'observado' =>
  !c ? 'default' : c.includes('success') ? 'success' : c.includes('warning') ? 'warning' : c.includes('danger') || c.includes('destructive') ? 'danger'
    : c.includes('observado') ? 'observado' : c.includes('info') || c.includes('primary') ? 'info' : 'default'

/**
 * Recursos operativos › Equipos (ADMIN_SUB_Recursos_Equipos_WEB / MOVIL):
 * equipos menores con serie, modelo, responsable, estado y mantenimiento;
 * ficha con el uso acumulado (las horas se suman entre asignaciones; la
 * cantidad física no: sigue siendo 1), edición, asignación sin solapes e
 * historial. Uso interno, solo gestión operativa: sin control SOAT.
 */
const ESTADO: Record<string, [string, string]> = {
  operativo: ['Operativo', 'bg-success-bg text-success-ink'], no_operativo: ['No operativo', 'bg-danger-bg text-danger-ink'], mantenimiento: ['En mantenimiento', 'bg-warning-bg text-warning-ink'],
}
const MANT: Record<string, [string, string]> = {
  vigente: ['Vigente', 'text-success-ink'], proximo: ['Próx. mantenimiento', 'text-warning-ink'], vencido: ['Vencido', 'text-destructive'], sin_fecha: ['Sin fecha', 'text-muted-foreground'],
}

export function EquiposOperativos() {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [f, setF] = React.useState({ q: '', crew: '', responsable: '', estado: '', mant: '' })
  const [abierto, setAbierto] = React.useState<string | null>(null)
  const [nuevo, setNuevo] = React.useState(false)
  const [porPagina, setPorPagina] = React.useState(10)
  const [pagina, setPagina] = React.useState(0)
  const d = useQuery({
    queryKey: ['equipos', service.id],
    queryFn: async () => {
      const [e, c, m] = await Promise.all([
        sb.from('v_equipos' as any).select('*').eq('service_id', service.id).order('codigo'),
        sb.from('crews').select('id, code, name').eq('service_id', service.id).is('deleted_at', null).order('code'),
        sb.from('service_members').select('profile_id, role, profiles(full_name, email)').eq('service_id', service.id),
      ])
      return { e: (e.data ?? []) as any[], c: (c.data ?? []) as any[], m: (m.data ?? []) as any[] }
    },
  })
  const todos = d.data?.e ?? []
  // Lista desplegable del buscador: código, nombre, serie y modelo de los equipos
  const sugerencias = React.useMemo(() => {
    const es = d.data?.e ?? []
    return sugerir(es.map((x) => x.codigo), es.map((x) => x.nombre), es.map((x) => x.serie), es.map((x) => x.modelo))
  }, [d.data])
  const filas = todos.filter((x) => (!f.crew || x.crew_id === f.crew) && (!f.responsable || x.responsable_id === f.responsable) && (!f.estado || x.estado === f.estado)
    && (!f.mant || x.mantenimiento_estado === f.mant)
    && (!f.q || `${x.codigo} ${x.nombre} ${x.serie ?? ''} ${x.modelo ?? ''}`.toLowerCase().includes(f.q.toLowerCase())))
  const paginas = Math.max(1, Math.ceil(filas.length / porPagina))
  const visibles = filas.slice(pagina * porPagina, (pagina + 1) * porPagina)
  React.useEffect(() => setPagina(0), [f, porPagina])
  const nFiltros = [f.crew, f.responsable, f.estado, f.mant].filter(Boolean).length
  const elegido = todos.find((x) => x.id === abierto) ?? null
  const refrescar = () => qc.invalidateQueries({ queryKey: ['equipos', service.id] })
  // Rediseño UX (22/12): filtros plegables y ficha traída a la vista en el celular (solo presentación)
  const [verFiltros, setVerFiltros] = React.useState(false)
  const panelRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if ((abierto || nuevo) && window.innerWidth < 1280) setTimeout(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }, [abierto, nuevo])
  const personas = (d.data?.m ?? []).filter((m) => m.role !== 'visor').map((m) => [m.profile_id, m.profiles?.full_name ?? m.profile_id] as [string, string])

  const exportar = () => descargarExcel(`Equipos_${toISODate(new Date())}`, { titulo: 'Equipos operativos', subtitulo: 'Uso interno SERVICON', servicio: service.name, periodo: `Al ${fmtDate(new Date())}`, generadoPor: profile.full_name },
    [{ name: 'Equipos', columns: [
      { header: 'Código', key: 'codigo', width: 12 }, { header: 'Equipo', key: 'nombre', width: 20 }, { header: 'Tipo', key: 'tipo', width: 10 }, { header: 'Serie', key: 'serie', width: 14 },
      { header: 'Modelo', key: 'modelo', width: 22 }, { header: 'Cuadrilla', key: 'crew_name', width: 18 }, { header: 'Responsable', key: 'responsable_nombre', width: 20 },
      { header: 'Estado', key: 'est', width: 16 }, { header: 'Mantenimiento', key: 'mant', width: 14 }, { header: 'Cantidad física', key: 'cantidad_fisica', width: 10 }, { header: 'Uso (h)', key: 'uso_horas', width: 10 },
    ], rows: filas.map((x) => ({ ...x, est: ESTADO[x.estado]?.[0], mant: x.mantenimiento_on ? fmtDate(x.mantenimiento_on) : '—' })) }])

  return (
    <div className="space-y-4">
      <StatStrip movil={2}>
        <Kpi icono={Wrench} valor={fmtNumber(todos.length)} etiqueta="Equipos (total)" tono="azul" />
        <Kpi icono={CheckCircle2} valor={fmtNumber(todos.filter((x) => x.estado === 'operativo').length)} etiqueta="Operativos" tono="verde" />
        <Kpi icono={XCircle} valor={fmtNumber(todos.filter((x) => x.estado === 'no_operativo').length)} etiqueta="No operativos" tono="rojo" />
        <Kpi icono={Settings2} valor={fmtNumber(todos.filter((x) => x.estado === 'mantenimiento').length)} etiqueta="En mantenimiento" tono="ambar" />
      </StatStrip>
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <div className="relative col-span-2 min-w-0 sm:min-w-64 sm:flex-1"><Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar equipo (ej. EQ-DEMO01, hidrolavadora, serie...)" sugerencias={sugerencias} className="pl-9" /></div>
        <Button onClick={() => { setNuevo(true); setAbierto(null) }}><Plus className="size-4" />Registrar equipo</Button>
        <Button variant="outline" onClick={exportar} disabled={!filas.length}><Download className="size-4" />Exportar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <button type="button" aria-expanded={verFiltros} onClick={() => setVerFiltros((v) => !v)}
          className="bg-card flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 font-semibold max-lg:min-h-11 lg:pointer-events-none">
          <SlidersHorizontal className="size-4 lg:hidden" />Filtros ({nFiltros})<ChevronDown className={cn('size-4 transition-transform lg:hidden', verFiltros && 'rotate-180')} />
        </button>
        <div className={cn('contents', !verFiltros && 'max-lg:hidden')}>
        <Sel i={Users} t="Cuadrilla" v={f.crew} set={(v) => setF({ ...f, crew: v })} ops={(d.data?.c ?? []).map((c) => [c.id, `${c.code} · ${c.name}`])} todos="Todas" />
        <Sel i={User} t="Responsable" v={f.responsable} set={(v) => setF({ ...f, responsable: v })} ops={personas} />
        <Sel i={Activity} t="Estado" v={f.estado} set={(v) => setF({ ...f, estado: v })} ops={Object.entries(ESTADO).map(([k, [t]]) => [k, t])} />
        <Sel i={CalendarDays} t="Mantenimiento" v={f.mant} set={(v) => setF({ ...f, mant: v })} ops={Object.entries(MANT).map(([k, [t]]) => [k, t])} />
        </div>
      </div>
      {/* El panel (ficha o alta) solo ocupa su columna cuando hay algo que mostrar */}
      <div className={cn('grid grid-cols-1 gap-4', (nuevo || abierto) && 'xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]')}>
        <Card className="min-w-0"><CardContent className="p-0">
          {!nuevo && !abierto && filas.length > 0 && <p className="text-muted-foreground hidden border-b border-border px-4 py-2 text-[12px] xl:block">Elige «Ver ficha» para ver el uso acumulado, editar o asignar un equipo.</p>}
          {d.isLoading ? <p className="text-muted-foreground p-6 text-[13px]">Cargando…</p> : filas.length === 0 ? (
            <p className="text-muted-foreground p-8 text-center text-[13px]">{todos.length ? 'Sin equipos con estos filtros.' : 'Aún no hay equipos registrados. Registra el primero (hidrolavadora, desbrozadora, compactadora…).'}</p>
          ) : (
            <>
            {/* Celular y tableta: una tarjeta por equipo con sus acciones a la vista */}
            <ul className="divide-y divide-border lg:hidden">
              {visibles.map((x) => (
                <li key={x.id} className={cn('space-y-2 px-4 py-3 text-[13px]', abierto?.startsWith(x.id) && 'bg-surface-subtle')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate"><strong>{x.codigo}</strong> <span className="text-muted-foreground">· {x.nombre}</span></p>
                      <p className="text-muted-foreground truncate text-[12px]">{[x.tipo, x.modelo, x.serie && `Serie ${x.serie}`].filter(Boolean).join(' · ')}</p>
                      <p className="text-muted-foreground truncate text-[12px]"><User className="mr-1 inline size-3" />{x.responsable_usuario ?? x.responsable_nombre ?? 'Sin responsable'}</p>
                    </div>
                    <Badge variant={tonoBadge(ESTADO[x.estado]?.[1])} className="shrink-0">{ESTADO[x.estado]?.[0]}</Badge>
                  </div>
                  <p className={cn('text-[12px]', MANT[x.mantenimiento_estado]?.[1])}><CalendarDays className="mr-1 inline size-3.5" />Mantenimiento: {MANT[x.mantenimiento_estado]?.[0]}{x.mantenimiento_on ? ` (${fmtDate(x.mantenimiento_on)})` : ''}</p>
                  <div className="grid grid-cols-3 gap-2">
                    <Button size="sm" variant="outline" className="px-2" onClick={() => { setAbierto(x.id); setNuevo(false) }}><Eye className="size-3.5" />Ficha</Button>
                    <Button size="sm" variant="outline" className="px-2" onClick={() => { setAbierto(x.id + '|asignacion'); setNuevo(false) }}><UserPlus className="size-3.5" />Asignar</Button>
                    <Button size="sm" variant="outline" className="px-2" onClick={() => { setAbierto(x.id + '|historial'); setNuevo(false) }}><History className="size-3.5" />Historial</Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto lg:block"><table className="w-full text-[13px]">
              <thead className="bg-surface-subtle text-text-secondary text-xs text-left"><tr>
                <th className="h-10 px-3 font-semibold">Equipo</th><th className="h-10 px-3 font-semibold">Tipo</th>
                <th className={cn('h-10 px-3 font-semibold', abierto && 'max-2xl:hidden')}>Serie</th><th className={cn('h-10 px-3 font-semibold', abierto && 'max-2xl:hidden')}>Modelo</th>
                <th className="h-10 px-3 font-semibold">Responsable</th><th className="h-10 px-3 font-semibold">Estado</th><th className={cn('h-10 px-3 font-semibold', abierto && 'max-2xl:hidden')}>Mantenimiento</th>
                <th className="bg-surface-subtle sticky right-0 z-10 h-10 px-3 font-semibold shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">Acciones</th>
              </tr></thead>
              <tbody className="divide-y divide-border">
                {visibles.map((x) => (
                  <tr key={x.id} className={cn('group hover:bg-surface-subtle', abierto === x.id && 'bg-surface-subtle')}>
                    <td className="min-w-36 px-3 py-2"><p className="font-semibold whitespace-nowrap">{x.codigo}</p><p className="text-muted-foreground">{x.nombre}</p></td>
                    <td className="px-3 py-2"><Badge>{x.tipo}</Badge></td>
                    <td className={cn('px-3 py-2', abierto && 'max-2xl:hidden')}>{x.serie ?? '—'}</td><td className={cn('px-3 py-2', abierto && 'max-2xl:hidden')}>{x.modelo ?? '—'}</td>
                    <td className="px-3 py-2"><User className="mr-1 inline size-3.5" />{x.responsable_usuario ?? x.responsable_nombre ?? '—'}</td>
                    <td className="px-3 py-2"><Badge variant={tonoBadge(ESTADO[x.estado]?.[1])}>{ESTADO[x.estado]?.[0]}</Badge></td>
                    <td className={cn('px-3 py-2 whitespace-nowrap', MANT[x.mantenimiento_estado]?.[1], abierto && 'max-2xl:hidden')}><CalendarDays className="mr-1 inline size-3.5" />{MANT[x.mantenimiento_estado]?.[0]}{x.mantenimiento_on ? ` (${fmtDate(x.mantenimiento_on)})` : ''}</td>
                    {/* Acciones fijas a la derecha; con la ficha abierta, solo íconos por debajo de 2xl */}
                    <td className={cn('sticky right-0 z-[1] px-3 py-2 shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)] group-hover:bg-surface-subtle', abierto === x.id ? 'bg-surface-subtle' : 'bg-card')}><div className="flex gap-1">
                      <Button size="sm" variant="outline" aria-label="Ver ficha" title="Ver ficha" onClick={() => { setAbierto(x.id); setNuevo(false) }}><Eye className="size-3.5" /><span className={cn(abierto && 'hidden 2xl:inline')}>Ver ficha</span></Button>
                      <Button size="sm" variant="outline" aria-label="Asignar" title="Asignar" onClick={() => { setAbierto(x.id + '|asignacion'); setNuevo(false) }}><UserPlus className="size-3.5" /><span className={cn(abierto && 'hidden 2xl:inline')}>Asignar</span></Button>
                      <Button size="sm" variant="outline" aria-label="Historial" title="Historial" onClick={() => { setAbierto(x.id + '|historial'); setNuevo(false) }}><History className="size-3.5" /><span className={cn(abierto && 'hidden 2xl:inline')}>Historial</span></Button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            </>
          )}
          {filas.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-[13px]">
              <span>Mostrando {visibles.length} de {filas.length} equipos</span>
              <span className="flex flex-wrap items-center gap-2">Filas por página: <select value={porPagina} onChange={(e) => setPorPagina(Number(e.target.value))} className="bg-card rounded-md border border-border px-2 py-0.5 max-lg:min-h-11">{[10, 25, 50].map((n) => <option key={n}>{n}</option>)}</select>
                <span className="flex items-center">
                <button type="button" aria-label="Primera página" disabled={pagina === 0} onClick={() => setPagina(0)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">«</button><button type="button" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">‹</button>
                <span className="bg-primary text-primary-foreground rounded-md px-2">{pagina + 1}</span>
                <button type="button" aria-label="Página siguiente" disabled={pagina >= paginas - 1} onClick={() => setPagina(pagina + 1)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">›</button><button type="button" aria-label="Última página" disabled={pagina >= paginas - 1} onClick={() => setPagina(paginas - 1)} className="grid place-items-center px-1 disabled:opacity-40 max-lg:size-11">»</button></span></span>
            </div>
          )}
        </CardContent></Card>
        <div ref={panelRef} className={cn('scroll-mt-24', !nuevo && !abierto && 'xl:hidden')}>
        {nuevo ? <NuevoEquipo cuadrillas={d.data?.c ?? []} personas={personas} cerrar={() => setNuevo(false)} alGuardar={(id) => { setNuevo(false); refrescar(); setAbierto(id) }} />
          : elegido || abierto ? <FichaEquipo key={abierto} e={elegido ?? todos.find((x) => abierto?.startsWith(x.id))} pestana={(abierto?.split('|')[1] as any) ?? 'detalle'}
              cuadrillas={d.data?.c ?? []} personas={personas} cerrar={() => setAbierto(null)} alGuardar={refrescar} />
          : <Card className="h-fit max-xl:hidden"><CardContent className="text-muted-foreground p-8 text-center text-[13px]">Elige «Ver ficha» para ver el uso acumulado, editar o asignar un equipo.</CardContent></Card>}
        </div>
      </div>
      <p className="text-muted-foreground text-[12px]"><Info className="mr-1 inline size-3.5" />Uso interno. Solo para gestión operativa (sin control SOAT). Los extintores, botiquines y demás equipos de seguridad se gestionan en <Link href="/vencimientos" className="text-primary underline"><ExternalLink className="mr-0.5 inline size-3" />SSOMA › Vencimientos</Link>.</p>
    </div>
  )
}

function Sel({ i: I, t, v, set, ops, todos = 'Todos' }: { i: any; t: string; v: string; set: (v: string) => void; ops: [string, string][]; todos?: string }) {
  return <label className="bg-card flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 max-lg:min-h-11 max-lg:w-full"><I className="text-muted-foreground size-4 shrink-0" /><span className="font-semibold">{t}:</span>
    <select value={v} onChange={(e) => set(e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none lg:max-w-36 lg:flex-none"><option value="">{todos}</option>{ops.map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></label>
}

function NuevoEquipo({ cuadrillas, personas, cerrar, alGuardar }: { cuadrillas: any[]; personas: [string, string][]; cerrar: () => void; alGuardar: (id: string) => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [x, setX] = React.useState({ codigo: '', nombre: '', tipo: 'Equipo', serie: '', modelo: '', mantenimiento_on: '', crew_id: '', responsable_id: '', estado: 'operativo' })
  const [g, setG] = React.useState(false)
  const guardar = async () => {
    setG(true)
    const { data, error } = await sb.rpc('equipo_guardar' as any, { p_service: service.id, p_id: null, p_datos: x, p_motivo: 'Alta de equipo' } as any)
    setG(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Equipo registrado'); alGuardar((data as any).id)
  }
  return (
    <Card className="h-fit"><CardContent className="space-y-2.5 p-4 text-[13px]">
      <p className="flex items-center justify-between text-sm font-semibold">Registrar equipo<button onClick={cerrar} aria-label="Cerrar" className="hover:bg-secondary rounded-md p-1"><X className="size-4" /></button></p>
      <div className="grid grid-cols-2 gap-2">
        <L t="Código *"><Input value={x.codigo} onChange={(e) => setX({ ...x, codigo: e.target.value })} placeholder="EQ-01" className="h-9" /></L>
        <L t="Nombre *"><Input value={x.nombre} onChange={(e) => setX({ ...x, nombre: e.target.value })} placeholder="Hidrolavadora" className="h-9" /></L>
        <L t="Serie *"><Input value={x.serie} onChange={(e) => setX({ ...x, serie: e.target.value })} className="h-9" /></L>
        <L t="Modelo *"><Input value={x.modelo} onChange={(e) => setX({ ...x, modelo: e.target.value })} className="h-9" /></L>
        <L t="Mantenimiento *"><Input type="date" value={x.mantenimiento_on} onChange={(e) => setX({ ...x, mantenimiento_on: e.target.value })} className="h-9" /></L>
        <L t="Estado"><select value={x.estado} onChange={(e) => setX({ ...x, estado: e.target.value })} className="bg-card h-9 w-full rounded-md border border-border px-2">{Object.entries(ESTADO).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></L>
        <L t="Cuadrilla"><select value={x.crew_id} onChange={(e) => setX({ ...x, crew_id: e.target.value })} className="bg-card h-9 w-full rounded-md border border-border px-2"><option value="">Sin asignar</option>{cuadrillas.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></L>
        <L t="Responsable"><select value={x.responsable_id} onChange={(e) => setX({ ...x, responsable_id: e.target.value })} className="bg-card h-9 w-full rounded-md border border-border px-2"><option value="">—</option>{personas.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></L>
      </div>
      <p className="bg-info-bg text-info-ink rounded-md p-2 border-l-[3px] border-l-primary"><Info className="mr-1 inline size-3.5" />Uso interno. Solo para gestión operativa (sin control SOAT).</p>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={cerrar}>Cancelar</Button>
        <Button onClick={guardar} loading={g} disabled={!x.codigo.trim() || !x.nombre.trim() || !x.serie.trim() || !x.modelo.trim() || !x.mantenimiento_on}><Save className="size-4" />Guardar</Button></div>
    </CardContent></Card>
  )
}

function FichaEquipo({ e, pestana, cuadrillas, personas, cerrar, alGuardar }: { e: any; pestana: 'detalle' | 'asignacion' | 'historial'; cuadrillas: any[]; personas: [string, string][]; cerrar: () => void; alGuardar: () => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [tab, setTab] = React.useState(pestana)
  const [ed, setEd] = React.useState({ serie: e?.serie ?? '', modelo: e?.modelo ?? '', mantenimiento_on: e?.mantenimiento_on ?? '', estado: e?.estado ?? 'operativo' })
  const [as, setAs] = React.useState({ crew: e?.crew_id ?? '', responsable: e?.responsable_id ?? '', desde: toISODate(new Date()), hasta: '', horas: '', motivo: '' })
  const [g, setG] = React.useState(false)
  // El equipo recién creado llega después: el formulario toma sus datos al llegar
  React.useEffect(() => {
    if (!e) return
    setEd({ serie: e.serie ?? '', modelo: e.modelo ?? '', mantenimiento_on: e.mantenimiento_on ?? '', estado: e.estado ?? 'operativo' })
    setAs((x) => ({ ...x, crew: e.crew_id ?? '', responsable: e.responsable_id ?? '' }))
  }, [e?.id, e?.serie, e?.modelo, e?.mantenimiento_on, e?.estado])
  const extra = useQuery({
    queryKey: ['equipo-extra', e?.id],
    enabled: !!e,
    queryFn: async () => {
      const [a, h] = await Promise.all([
        sb.from('equipo_asignaciones' as any).select('*, crews(code, name), profiles:responsable_id(full_name)').eq('equipo_id', e.id).order('desde', { ascending: false }),
        sb.from('audit_log').select('id, created_at, actor_email, action, motivo, table_name, after_data').in('table_name', ['equipos', 'equipo_asignaciones']).or(`record_id.eq.${e.id},after_data->>equipo_id.eq.${e.id}`).order('created_at', { ascending: false }).limit(30),
      ])
      return { a: (a.data ?? []) as any[], h: (h.data ?? []) as any[] }
    },
  })
  if (!e) return null
  const horas: number[] = (e.horas_por_asignacion ?? []).map(Number)
  const guardar = async () => {
    setG(true)
    const { error } = await sb.rpc('equipo_guardar' as any, { p_service: service.id, p_id: e.id, p_datos: ed, p_motivo: 'Edición de datos del equipo' } as any)
    setG(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Equipo actualizado'); alGuardar()
  }
  const asignar = async () => {
    setG(true)
    const { error } = await sb.rpc('equipo_asignar' as any, { p_equipo: e.id, p_crew: as.crew || null, p_responsable: as.responsable || null, p_desde: as.desde, p_hasta: as.hasta || null, p_horas: Number(as.horas || 0), p_motivo: as.motivo } as any)
    setG(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Asignación registrada', { description: 'Las horas se suman al uso; la cantidad física del equipo no cambia.' })
    setAs({ ...as, horas: '', motivo: '' }); alGuardar(); extra.refetch()
  }
  return (
    <Card className="h-fit"><CardContent className="space-y-3 p-4 text-[13px]">
      <div className="flex items-start gap-2">
        <span className="text-muted-foreground grid shrink-0 place-items-center"><Wrench className="size-4" /></span>
        <div className="flex-1"><p className="text-sm font-semibold">{e.codigo}</p><p className="text-muted-foreground">{e.nombre}</p></div>
        <Badge variant={tonoBadge(ESTADO[e.estado]?.[1])}>{ESTADO[e.estado]?.[0]}</Badge>
        <button onClick={cerrar} aria-label="Cerrar" className="hover:bg-secondary rounded-md p-1"><X className="size-4" /></button>
      </div>
      <div className="bg-surface-subtle flex gap-0.5 rounded-md border border-border p-0.5">
        {([['detalle', 'Detalle'], ['asignacion', 'Asignación'], ['historial', 'Historial']] as const).map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('flex-1 rounded-sm border py-1 font-medium', tab === k ? 'bg-card text-foreground border-border-strong' : 'text-text-secondary hover:text-foreground border-transparent')}>{t}</button>
        ))}
      </div>
      {tab === 'detalle' && (<>
        <p className="font-semibold">Información del equipo</p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <D i={Layers} t="Código" v={e.codigo} /><D i={Settings2} t="Tipo" v={e.tipo} />
          <D i={Network} t="Cuadrilla" v={e.crew_code ?? 'Sin asignar'} /><D i={User} t="Responsable" v={e.responsable_nombre ?? '—'} />
          <D i={Box} t="Cantidad física" v="1" /><D i={Clock} t="Uso" v={horas.length ? `${horas.map((h) => `${fmtNumber(h, h % 1 ? 1 : 0)} h`).join(' + ')} = ${fmtNumber(e.uso_horas, Number(e.uso_horas) % 1 ? 1 : 0)} h` : '0 h'} />
        </div>
        {e.asignaciones > 1 && <p className="bg-danger-bg text-danger-ink flex items-center gap-1.5 rounded-md p-2 border-l-[3px] border-l-danger"><AlertTriangle className="size-4" />Cantidad física no suma {e.asignaciones}: es 1 equipo con {e.asignaciones} asignaciones.</p>}
        <p className="font-semibold">Datos del equipo (editar)</p>
        <div className="grid grid-cols-3 gap-2">
          <L t="Serie *"><Input value={ed.serie} onChange={(x) => setEd({ ...ed, serie: x.target.value })} className="h-9" /></L>
          <L t="Modelo *"><Input value={ed.modelo} onChange={(x) => setEd({ ...ed, modelo: x.target.value })} className="h-9" /></L>
          <L t="Mantenimiento *"><Input type="date" value={ed.mantenimiento_on} onChange={(x) => setEd({ ...ed, mantenimiento_on: x.target.value })} className="h-9" /></L>
        </div>
        <L t="Estado"><select value={ed.estado} onChange={(x) => setEd({ ...ed, estado: x.target.value })} className="bg-card h-9 w-full rounded-md border border-border px-2">{Object.entries(ESTADO).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></L>
        <p className="bg-info-bg text-info-ink rounded-md p-2 border-l-[3px] border-l-primary"><Info className="mr-1 inline size-3.5" />Uso interno. Solo para gestión operativa (sin control SOAT).</p>
        <div className="flex gap-2"><Button onClick={guardar} loading={g} disabled={!ed.serie.trim() || !ed.modelo.trim() || !ed.mantenimiento_on}><Save className="size-4" />Guardar</Button>
          <Button variant="outline" onClick={() => setEd({ serie: e.serie ?? '', modelo: e.modelo ?? '', mantenimiento_on: e.mantenimiento_on ?? '', estado: e.estado })}><X className="size-4" />Cancelar</Button></div>
      </>)}
      {tab === 'asignacion' && (<>
        <div className="grid grid-cols-2 gap-2">
          <L t="Cuadrilla"><select value={as.crew} onChange={(x) => setAs({ ...as, crew: x.target.value })} className="bg-card h-9 w-full rounded-md border border-border px-2"><option value="">—</option>{cuadrillas.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></L>
          <L t="Responsable"><select value={as.responsable} onChange={(x) => setAs({ ...as, responsable: x.target.value })} className="bg-card h-9 w-full rounded-md border border-border px-2"><option value="">—</option>{personas.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></L>
          <L t="Desde *"><Input type="date" value={as.desde} onChange={(x) => setAs({ ...as, desde: x.target.value })} className="h-9" /></L>
          <L t="Hasta"><Input type="date" value={as.hasta} onChange={(x) => setAs({ ...as, hasta: x.target.value })} className="h-9" /></L>
          <L t="Horas de uso"><Input type="number" step="0.5" value={as.horas} onChange={(x) => setAs({ ...as, horas: x.target.value })} className="h-9" /></L>
          <L t="Motivo *"><Input value={as.motivo} onChange={(x) => setAs({ ...as, motivo: x.target.value })} className="h-9" /></L>
        </div>
        <Button onClick={asignar} loading={g} disabled={!as.desde || !as.motivo.trim()}><UserPlus className="size-4" />Asignar</Button>
        <p className="text-muted-foreground">Una asignación que se cruza en fechas con otra cuadrilla no se guarda. Las horas se suman al uso; la cantidad física sigue siendo 1.</p>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {(extra.data?.a ?? []).map((a) => <li key={a.id} className="p-2"><strong>{a.crews?.code ?? '—'}</strong> · {fmtDate(a.desde)}{a.hasta ? ` – ${fmtDate(a.hasta)}` : ' – vigente'} · {fmtNumber(a.horas, 1)} h · {a.profiles?.full_name ?? ''}<p className="text-muted-foreground">{a.motivo}</p></li>)}
          {!(extra.data?.a ?? []).length && <li className="text-muted-foreground p-2">Sin asignaciones todavía.</li>}
        </ul>
      </>)}
      {tab === 'historial' && (
        <ul className="space-y-1.5 border-l-2 border-border pl-3">
          {(extra.data?.h ?? []).map((h) => <li key={h.id}><span className="text-muted-foreground">{fmtDateTime(h.created_at)}</span> · <strong>{h.table_name === 'equipos' ? (h.action === 'INSERT' ? 'Alta del equipo' : 'Edición del equipo') : 'Asignación'}</strong> · {(h.actor_email ?? 'Sistema').split('@')[0]}{h.motivo ? ` · ${h.motivo}` : ''}</li>)}
          {!(extra.data?.h ?? []).length && <li className="text-muted-foreground">Sin eventos.</li>}
        </ul>
      )}
    </CardContent></Card>
  )
}

function L({ t, children }: { t: string; children: React.ReactNode }) { return <label className="block space-y-1"><span className="font-semibold">{t}</span>{children}</label> }
function D({ i: I, t, v }: { i: any; t: string; v: React.ReactNode }) { return <p className="flex items-start gap-1.5"><I className="text-muted-foreground mt-0.5 size-4" /><span><span className="text-muted-foreground block text-[12px]">{t}</span><strong>{v}</strong></span></p> }
