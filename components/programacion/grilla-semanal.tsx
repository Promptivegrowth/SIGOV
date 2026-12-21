'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { History, Plus, FileDown, FileSpreadsheet, ArrowRight, Info, Link2, Rows3, Link as LinkIcon, CircleDot, CalendarRange, MousePointerClick } from 'lucide-react'
import { EmptyState } from '@/components/shared/misc'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { ObservacionesPorProgramar } from '@/components/observaciones/observaciones-por-programar'
import { tablaPdf, tablaXlsx, num, L, type Celda, type Tabla, type Valor } from '@/lib/formato-mrpci'
import { cn, fmtDate, fmtDateTime, fmtProgresiva, addDays, toISODate } from '@/lib/utils'
import { useSession } from '@/lib/hooks/use-session'
import { cabeceraContrato, ROTULO_NO_OPERATIVO, type CabeceraContrato } from '@/lib/contrato'

/**
 * «Grilla semanal editable» (MRPCI_01 y el modelo de programación semanal).
 *
 * Una fila por partida —no una por día—: N°, código, ST, PCI, origen,
 * código y descripción de partida, unidad e ítem; por cada día de lunes a
 * sábado Lado · Metrado · Progresiva De/A, y el Total (metrado sumado de
 * esa misma partida y unidad; De la menor, A la mayor). Nunca se suman
 * unidades distintas: cada fila es una partida con su unidad. Las
 * progresivas de cada día conservan sus tramos; el rango total no
 * representa continuidad.
 */
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export interface LineaSemana {
  clave: string; n: number; codigo: string; st: string; pci: string; origen: string; codPartida: string; descripcion: string
  und: string; item: string; crew: string; dias: ({ id: string; lado: string; metrado: number; de: number | null; a: number | null; row: any } | null)[]
  total: number; de: number | null; a: number | null; ids: string[]
}

export function agruparSemana(rows: any[], monday: Date): { lineas: LineaSemana[]; domingo: number } {
  const lunes = toISODate(monday)
  const dia = (f: string) => Math.round((new Date(f + 'T12:00:00Z').getTime() - new Date(lunes + 'T12:00:00Z').getTime()) / 86400000)
  const orden = [...rows].filter((r) => r.status !== 'cancelado').sort((a, b) =>
    (a.origen === 'PCI' ? 0 : 1) - (b.origen === 'PCI' ? 0 : 1) || String(a.pci_item_pci_code ?? '').localeCompare(String(b.pci_item_pci_code ?? ''))
    || a.scheduled_on.localeCompare(b.scheduled_on) || String(a.activity_code).localeCompare(String(b.activity_code)))
  const lineas: LineaSemana[] = []
  let domingo = 0
  for (const r of orden) {
    const d = dia(r.scheduled_on)
    if (d < 0 || d > 5) { domingo++; continue }
    const clave = [r.activity_id, r.pci_item_id ?? 'mr', r.crew_id ?? '', r.section_id ?? '', r.origen ?? 'MR'].join('|')
    let l = lineas.find((x) => x.clave === clave && !x.dias[d])
    if (!l) {
      l = {
        clave, n: 0, codigo: r.activity_code ?? '', st: r.section_code ?? '', pci: r.pci_item_pci_code ? String(r.pci_item_pci_code).replace(/^PCI-\d{4}-0*/, '') : '—',
        origen: r.origen ?? 'MR', codPartida: r.activity_numero != null ? String(r.activity_numero) : '—', descripcion: r.activity_name ?? '',
        und: r.unit_symbol ?? '', item: r.pci_item_number != null ? String(r.pci_item_number) : '—', crew: r.crew_name ?? '',
        dias: [null, null, null, null, null, null], total: 0, de: null, a: null, ids: [],
      }
      lineas.push(l)
    }
    l.dias[d] = { id: r.id, lado: r.lado ?? '', metrado: Number(r.target_qty ?? 0), de: r.prog_start_m, a: r.prog_end_m, row: r }
    l.total += Number(r.target_qty ?? 0)
    if (r.prog_start_m != null) l.de = l.de == null ? r.prog_start_m : Math.min(l.de, r.prog_start_m)
    const fin = r.prog_end_m ?? r.prog_start_m
    if (fin != null) l.a = l.a == null ? fin : Math.max(l.a, fin)
    l.ids.push(r.id)
  }
  lineas.forEach((l, i) => { l.n = i + 1 })
  return { lineas, domingo }
}

export function tablaSemana(lineas: LineaSemana[], monday: Date, meta: string, semana: string, datos?: string[][], contrato?: CabeceraContrato): Tabla {
  const cab: Celda[][] = [
    [...['N°', 'CODIGO', 'ST', 'PCI', 'Origen de Partida', 'Código de Partida', 'Descripción de Partida', 'UND (Unidad de trabajo)', 'ITEM'].map((t) => ({ t, rs: 3 })),
      ...DIAS.map((d, i) => ({ t: `${d} ${String(addDays(monday, i).getDate()).padStart(2, '0')}`, cs: 4 })), { t: 'Total', cs: 3 }],
    [...DIAS.flatMap(() => [{ t: 'Lado', rs: 2 }, { t: 'Metrado', rs: 2, fondo: 'DCE6F1' }, { t: 'Progresiva', cs: 2 }]), { t: 'Metrado', rs: 2 }, { t: 'Progresiva', cs: 2 }],
    [...DIAS.flatMap(() => [{ t: 'De' }, { t: 'A' }]), { t: 'De' }, { t: 'A' }],
  ]
  // Columnas (base 0) de cada día: Lado 9+4i, Metrado 10+4i, De 11+4i, A 12+4i; Total 33–35
  const colMetrado = DIAS.map((_, i) => 10 + i * 4)
  const prog = (m: number | null) => (m != null ? fmtProgresiva(m) : '')
  const filas: Valor[][] = lineas.map((l) => {
    const conDato = l.dias.map((d, i) => (d ? i : -1)).filter((i) => i >= 0)
    // Un solo día: el total De/A es el de ese día (como la muestra: =L11, =M11); varios: la menor y la mayor
    const totalDe: Valor = conDato.length === 1 && l.dias[conDato[0]]!.de != null ? { v: prog(l.de), f: `${L(11 + conDato[0] * 4)}{r}` } : prog(l.de)
    const totalA: Valor = conDato.length === 1 && l.dias[conDato[0]]!.a != null ? { v: prog(l.a), f: `${L(12 + conDato[0] * 4)}{r}` } : prog(l.a)
    return [
      String(l.n).padStart(2, '0'), l.codigo, l.st, l.pci, l.origen, l.codPartida, l.descripcion, l.und, l.item,
      ...l.dias.flatMap((d): Valor[] => d ? [d.lado, { v: d.metrado, fmt: '0.00' }, prog(d.de), prog(d.a)] : ['', null, '', '']),
      // Total de metrado: suma de los seis días de la misma partida y unidad
      { v: l.total, f: `SUM(${colMetrado.map((c) => L(c) + '{r}').join(',')})`, fmt: '0.00', negrita: true }, totalDe, totalA,
    ]
  })
  const vacia = (n: string): Valor[] => [n, ...Array(35).fill('')]
  const bandas = [filas.length, filas.length + 6]
  filas.push(vacia('PARTIDAS SUBCONTRATADAS'), ...[1, 2, 3, 4, 5].map((n) => vacia(String(n))), vacia('OBSERVACIONES'), vacia(''))
  const resaltadas: Record<number, string> = {}
  colMetrado.forEach((c) => { resaltadas[c] = 'DCE6F1' })
  return {
    // Ronda 7 (R7-MR-01): un contrato de prueba lo dice en el título, en cada página y al imprimir
    titulo: `PROGRAMACIÓN SEMANAL · SEMANA ${semana}${contrato?.noOperativo ? ` · ${ROTULO_NO_OPERATIVO}` : ''}`, meta, datos, cabecera: cab, filas, bandas, resaltadas, fijas: 9,
    marca: contrato?.marca || undefined,
    anchos: [14, 40, 26, 16, 22, 22, 80, 22, 18, ...DIAS.flatMap(() => [16, 24, 27, 27]), 26, 27, 27],
    pie: [
      'Totales por metrado y unidad. Las progresivas de cada día conservan sus tramos; el rango total no representa continuidad.',
      ...(contrato?.noOperativo ? [`${contrato.marca}: no es una programación operativa ni se envía a COVINCA.`] : []),
    ],
  }
}

/**
 * Bloque de datos del modelo COVINCA: proyecto, cliente, sub tramo, residente, supervisor e inspector.
 * Ronda 7 (R7-MR-01): proyecto y cliente salen del contrato activo, no de «COVINCA 2026 / COVINCA S.A.» fijos.
 */
export function datosSemana(o: { plan: any; cuadrilla?: string; subtramos: string[]; fecha: Date; semana: string; contrato: CabeceraContrato }): string[][] {
  const st = [...new Set(o.subtramos.filter(Boolean))].join(', ') || 'TODOS'
  return [
    [`PROYECTO: ${o.contrato.proyecto}`, `CLIENTE: ${o.contrato.cliente}`, `SUB TRAMO - CUADRILLA: ${(o.cuadrilla || 'TODAS').toUpperCase()}`, `FECHA: ${fmtDate(o.plan?.emitido_on ?? o.fecha)}`],
    ['COMPONENTE:', `SUB TRAMO: ${st}`, 'RESIDENTE / SUPERVISOR / INSPECTOR', `SEMANA ${o.plan?.semana_contrato ?? o.semana}`],
    [`RESIDENTE: ${o.plan?.residente || '—'}`, `SUPERVISOR: ${o.plan?.supervisor || '—'}`, `INSPECTOR: ${o.plan?.inspector || '—'}`],
  ]
}

export function GrillaSemanal({ rows, monday, semana, plan, cuadrilla, canEdit, onEdit, onAgregar, onInsumos, meta }: {
  rows: any[]; monday: Date; semana: string; plan: any; cuadrilla: string; canEdit: boolean
  onEdit: (row: any) => void; onAgregar: () => void; onInsumos: () => void; meta: string
}) {
  const sb = React.useMemo(() => createClient(), [])
  const { service } = useSession()
  const contrato = React.useMemo(() => cabeceraContrato(service), [service])
  const { lineas, domingo } = React.useMemo(() => agruparSemana(rows, monday), [rows, monday])
  const [sel, setSel] = React.useState<string>('')
  const [historial, setHistorial] = React.useState(false)
  const ids = React.useMemo(() => rows.map((r) => r.id), [rows])
  const vinculos = useQuery({
    queryKey: ['grilla-obs', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const out: any[] = []
      for (let i = 0; i < ids.length; i += 150) {
        const { data } = await sb.from('v_observaciones_campo').select('id, codigo, plan_item_id').in('plan_item_id', ids.slice(i, i + 150))
        out.push(...(data ?? []))
      }
      return out
    },
  })
  const obsDe = (l: LineaSemana) => (vinculos.data ?? []).filter((o) => l.ids.includes(o.plan_item_id))
  const vinculadas = lineas.filter((l) => obsDe(l).length > 0).length
  const linea = lineas.find((l) => l.clave + l.n === sel) ?? null
  const hist = useQuery({
    queryKey: ['semana-historial', plan?.id],
    enabled: historial && !!plan?.id,
    queryFn: async () => ((await sb.rpc('semana_historial' as any, { p_plan: plan.id } as any)).data ?? []) as any[],
  })
  const estado = !plan ? 'Sin semana' : plan.status === 'publicado' ? (plan.cambios_sin_publicar ? 'Publicada con cambios' : `Publicada v${plan.version_publicada}`) : plan.status === 'borrador' ? 'Borrador' : plan.status
  // R7-SUP-01: a quién se publicó, según el alcance de quien mira (la tabla solo
  // deja ver sus cuadrillas; la base informa cuántas partidas tienen las demás)
  const alcance = useQuery({
    queryKey: ['semana-alcance', service.id, toISODate(monday)],
    queryFn: async () => {
      const { data, error } = await sb.rpc('semana_alcance' as any, { p_service_id: service.id, p_desde: toISODate(monday), p_hasta: toISODate(addDays(monday, 6)) } as any)
      if (error) throw error
      return data as { acotado: boolean; cuadrillas: number; total_contrato: number; cuadrillas_contrato: number; mias: number; otras: number; sin_cuadrilla: number }
    },
  })
  const al = alcance.data
  const publicada = plan?.status === 'publicado'
  const sinCuadrillas = !!al?.acotado && al.cuadrillas === 0
  const nadaMio = !!al?.acotado && al.mias === 0 && al.sin_cuadrilla === 0
  const otrasTxt = al && al.otras > 0 ? `${al.otras} actividad${al.otras === 1 ? '' : 'es'} de otras cuadrillas` : ''
  const detalleEstado = !publicada
    ? (sinCuadrillas ? 'Sin cuadrillas asignadas · semana sin publicar a ninguna cuadrilla' : 'Sin publicar a ninguna cuadrilla: aún no la ven')
    : sinCuadrillas ? `Sin cuadrillas asignadas a tu cargo${otrasTxt ? ` · publicada para otras (${otrasTxt})` : ''}`
    : nadaMio ? `Sin programación asignada a tus cuadrillas${otrasTxt ? ` · publicada para otras (${otrasTxt})` : ''}`
    : plan.cambios_sin_publicar ? 'Hay cambios sin publicar a cuadrilla' : al?.acotado ? 'Publicado a tus cuadrillas' : 'Publicado a cuadrilla'
  const vacio = sinCuadrillas
    ? `No tienes cuadrillas asignadas en este contrato: no hay programación a tu cargo. ${al!.total_contrato > 0 ? `Total del contrato esta semana: ${al!.total_contrato} actividad${al!.total_contrato === 1 ? '' : 'es'} de ${al!.cuadrillas_contrato} cuadrilla${al!.cuadrillas_contrato === 1 ? '' : 's'} (${publicada ? 'publicada' : 'sin publicar'}).` : 'El contrato no tiene actividades programadas esta semana.'}`
    : nadaMio && lineas.length === 0 && rows.length === 0
      ? `Sin programación asignada a tus cuadrillas esta semana.${otrasTxt ? ` Hay ${otrasTxt} (${publicada ? 'publicada' : 'sin publicar'}).` : !plan ? ' Tampoco hay semana creada en el contrato.' : ''}`
      : !plan && al?.total_contrato === 0 ? 'Sin semana creada: no hay programación para ninguna cuadrilla.'
      : 'Sin actividades en la selección.'
  const nombre = `${contrato.noOperativo ? 'PRUEBA-NO-OPERATIVO_' : ''}Programacion_semana_${semana}${cuadrilla ? '_' + cuadrilla.replace(/\W+/g, '_') : ''}`
  const tabla = () => tablaSemana(lineas, monday, meta, semana, datosSemana({ plan, cuadrilla, subtramos: lineas.map((l) => l.st), fecha: monday, semana, contrato }), contrato)

  return (
    <div className="space-y-4">
      {/* Tres cifras con su riel de color; el estado se tiñe según esté publicada o no */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {([
          // Programación: «N actividades» cuenta cada día programado; aquí cada fila agrupa la misma partida de lunes a sábado
          ['Filas de actividad', String(lineas.length), `Una fila por partida (agrupa ${rows.filter((r) => r.status !== 'cancelado').length - domingo} actividades de lun. a sáb.)${domingo ? ` · ${domingo} del domingo fuera del formato` : ''}`, Rows3, 'var(--primary)'],
          ['Vinculadas', String(vinculadas), 'Desde el banco de observaciones', LinkIcon, 'var(--info)'],
          ['Estado', estado, detalleEstado, CircleDot, publicada ? 'var(--success)' : 'var(--warning)'],
        ] as const).map(([e, v, d, Icono, tono]) => (
          <div key={e} className="bg-card relative min-w-0 overflow-hidden rounded-xl border border-border/80 px-3 py-3 shadow-[0_1px_2px_rgb(1_50_102/0.05)] sm:px-5 sm:py-4 dark:shadow-none">
            <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-r-full" style={{ background: tono }} />
            <div className="flex items-start justify-between gap-2">
              <p className="text-muted-foreground truncate text-[12.5px] font-medium">{e}</p>
              <span className="hidden size-8 shrink-0 place-items-center rounded-lg sm:grid" style={{ background: `color-mix(in oklch, ${tono} 14%, transparent)`, color: tono }}>
                <Icono className="size-4" />
              </span>
            </div>
            <p className="font-marca mt-1 truncate text-[20px] leading-tight font-bold sm:text-[26px]">{v}</p>
            <p className="text-muted-foreground mt-1 hidden text-[12px] leading-snug sm:block">{d}</p>
          </div>
        ))}
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border/70">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-[linear-gradient(135deg,#013266,#014B97)] text-white shadow-sm"><CalendarRange className="size-4.5" /></span>
            <div>
              <CardTitle>Grilla semanal editable</CardTitle>
              <CardDescription className="text-[12.5px]">Semana {semana} · lunes a sábado</CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <SiPuede modulo="programacion" accion="exportar"><Button size="sm" variant="outline" onClick={() => tablaPdf(nombre, [tabla()])} disabled={!lineas.length}><FileDown className="size-4" />PDF</Button></SiPuede>
            <SiPuede modulo="programacion" accion="exportar"><Button size="sm" variant="outline" onClick={() => tablaXlsx(nombre, [{ ...tabla(), hoja: 'Programación semanal' }])} disabled={!lineas.length}><FileSpreadsheet className="size-4" />Excel</Button></SiPuede>
            <Button size="sm" variant="outline" onClick={() => setHistorial(true)} disabled={!plan}><History className="size-4" />Historial</Button>
            {canEdit && <ObservacionesPorProgramar lunes={toISODate(monday)} />}
            {canEdit && <Button size="sm" onClick={onAgregar}><Plus className="size-4" />Agregar actividad</Button>}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {contrato.noOperativo && (
            <p role="note" className="bg-destructive px-3 py-1.5 text-center text-[12px] font-bold tracking-wide text-white">
              {ROTULO_NO_OPERATIVO} · documento de prueba, sin validez operativa (también en PDF, Excel e impresión)
            </p>
          )}
          {lineas.length === 0 ? (
            /* Sin filas: un estado vacío claro, no una cabecera de 36 columnas con el aviso perdido a la derecha */
            <EmptyState
              icon={CalendarRange}
              title={!plan ? 'Aún no hay semana creada' : 'Sin actividades en esta selección'}
              description={vacio}
              action={canEdit ? <Button onClick={onAgregar}><Plus className="size-4" />Agregar actividad</Button> : undefined}
              className="py-14"
            />
          ) : (
          <>
          {/* Cabecera del formato: la misma información del modelo, con la marca */}
          <div className="bg-[linear-gradient(90deg,#011F42,#013266_60%,#014B97)] px-4 py-2.5 text-white">
            <p className="font-marca text-[14px] font-bold tracking-wide">PROGRAMACIÓN SEMANAL · SEMANA {semana}</p>
            <p className="mt-0.5 text-[12px] text-white/75">{meta}</p>
          </div>
          {/* Formato COVINCA: columnas fijas; en el celular se desliza a lo ancho */}
          <p className="text-muted-foreground flex items-center gap-1.5 px-4 pt-2 text-[12px] lg:hidden"><MousePointerClick className="size-3.5" />Desliza la tabla a los lados para ver de lunes a sábado.</p>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-max min-w-full border-collapse text-[12.5px] [&_td]:py-2">
              <thead className="text-white [&_th]:border [&_th]:border-white/15 [&_th]:font-semibold">
                <tr className="bg-[#013266]">
                  {['N°', 'CODIGO', 'ST', 'PCI', 'Origen de Partida', 'Código de Partida', 'Descripción de Partida', 'UND (Unidad de trabajo)', 'ITEM'].map((t) => (
                    <th key={t} rowSpan={3} className={cn('px-2 py-1.5', t.startsWith('Descripción') && 'min-w-52')}>{t}</th>
                  ))}
                  {DIAS.map((d, i) => (
                    <th key={d} colSpan={4} className={cn('px-1 py-1.5 font-marca text-[13px]', i % 2 ? 'bg-[#0A4482]' : 'bg-[#014B97]')}>
                      {d} {String(addDays(monday, i).getDate()).padStart(2, '0')}
                    </th>
                  ))}
                  <th colSpan={3} className="bg-[#0B8637] px-1 py-1.5 font-marca text-[13px]">Total</th>
                </tr>
                <tr className="bg-[#0A3D78] text-[12px]">
                  {DIAS.map((d) => (
                    <React.Fragment key={d}>
                      <th rowSpan={2} className="px-1">Lado</th>
                      <th rowSpan={2} className="bg-white/15 px-1.5">Metrado</th>
                      <th colSpan={2} className="px-1">Progresiva</th>
                    </React.Fragment>
                  ))}
                  <th rowSpan={2} className="bg-[#0A7232] px-1.5">Metrado</th>
                  <th colSpan={2} className="bg-[#0A7232] px-1">Progresiva</th>
                </tr>
                <tr className="bg-[#0A3D78] text-[12px]">
                  {[...DIAS, 'T'].map((d) => (
                    <React.Fragment key={d}><th className={cn('px-1', d === 'T' && 'bg-[#0A7232]')}>De</th><th className={cn('px-1', d === 'T' && 'bg-[#0A7232]')}>A</th></React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="[&_td]:border [&_td]:border-border/70">
                {lineas.map((l, idx) => {
                  const activa = sel === l.clave + l.n
                  return (
                    <tr key={l.clave + l.n} onClick={() => setSel(activa ? '' : l.clave + l.n)}
                      aria-selected={activa}
                      className={cn('cursor-pointer text-center transition-colors',
                        activa ? 'bg-primary/10 shadow-[inset_3px_0_0_var(--primary)]' : idx % 2 ? 'bg-muted/40 hover:bg-primary/[0.05]' : 'hover:bg-primary/[0.05]')}>
                      <td className="text-muted-foreground px-1.5 font-medium tabular-nums">{String(l.n).padStart(2, '0')}</td>
                      <td className="px-1.5 font-mono text-[12px] whitespace-nowrap">{l.codigo}</td>
                      <td className="px-1">{l.st}</td>
                      <td className={cn('px-1', l.pci !== '—' && 'text-success font-semibold')}>{l.pci}</td>
                      <td className="px-1">{l.origen}</td>
                      <td className="px-1">{l.codPartida}</td>
                      <td className="px-2 text-left font-medium">{l.descripcion}{obsDe(l).length > 0 && <Link2 className="text-info ml-1 inline size-3" />}</td>
                      <td className="px-1">{l.und}</td>
                      <td className="px-1">{l.item}</td>
                      {l.dias.map((d, i) => (
                        <React.Fragment key={i}>
                          <td className="px-1">{d?.lado}</td>
                          <td className="bg-primary/[0.06] px-1.5 font-semibold tabular-nums">
                            {d ? (canEdit ? <button className="text-primary rounded px-1 underline decoration-dotted underline-offset-2 hover:bg-primary/10" onClick={(e) => { e.stopPropagation(); onEdit(d.row) }}>{num(d.metrado)}</button> : num(d.metrado)) : ''}
                          </td>
                          <td className="px-1 whitespace-nowrap tabular-nums">{d?.de != null ? fmtProgresiva(d.de) : ''}</td>
                          <td className="px-1 whitespace-nowrap tabular-nums">{d?.a != null ? fmtProgresiva(d.a) : ''}</td>
                        </React.Fragment>
                      ))}
                      <td className="bg-success/[0.08] px-1.5 font-bold tabular-nums">{num(l.total)}</td>
                      <td className="bg-success/[0.08] px-1 whitespace-nowrap tabular-nums">{l.de != null ? fmtProgresiva(l.de) : ''}</td>
                      <td className="bg-success/[0.08] px-1 whitespace-nowrap tabular-nums">{l.a != null ? fmtProgresiva(l.a) : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
          )}
          <p className="text-muted-foreground border-t border-border/70 px-4 py-2.5 text-[12px]">
            Totales por metrado y unidad. Las progresivas de cada día conservan sus tramos; el rango total no representa continuidad.
            {domingo > 0 && ` ${domingo} ${domingo === 1 ? 'actividad programada en domingo no entra' : 'actividades programadas en domingo no entran'} en la grilla de lunes a sábado.`}
            {canEdit && ' Pulsa un metrado para editar esa actividad del día.'}
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-[14px]">Detalle de actividad seleccionada</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-[12.5px]">
            {!linea ? <p className="text-muted-foreground">Elige una fila de la grilla.</p> : (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ['OBSERVACIONES', obsDe(linea).map((o) => o.codigo).join(' y ') || '—'],
                    ['METRADO PREVISTO', `${num(linea.total)} ${linea.und}`],
                    ['DÍAS', DIAS.filter((_, i) => linea.dias[i]).join(' y ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) || '—'],
                    ['CUADRILLA', linea.crew || '—'],
                  ].map(([e, v]) => (
                    <div key={e}><p className="text-muted-foreground text-[12px] font-semibold tracking-wide">{e}</p>
                      <p className="bg-secondary/60 mt-0.5 rounded-md px-2 py-1.5 font-medium">{v}</p></div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {linea.dias.map((d, i) => d && (
                    <Button key={i} size="sm" variant="outline" onClick={() => onEdit(d.row)}>{DIAS[i]} · {num(d.metrado)} {linea.und}</Button>
                  ))}
                  {obsDe(linea).map((o) => <Link key={o.id} href={`/observaciones?id=${o.id}`} className="text-primary self-center text-[12px] underline">{o.codigo}</Link>)}
                </div>
                <p className="text-primary text-[12px]">Abrir registro y evidencia originales desde el vínculo de cada fila.</p>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-[14px]">Paso siguiente</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-[12.5px]">
            <p>Los insumos se calculan desde esta misma revisión de la semana.</p>
            <Button onClick={onInsumos}>Ir a Insumos<ArrowRight className="size-4" /></Button>
          </CardContent>
        </Card>
      </div>
      <p className="bg-info/[0.07] border-info/20 text-info flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[12.5px]"><Info className="size-4 shrink-0" />
        Para PDF y Excel se conserva la cabecera del modelo, sus grupos por día y el orden de las columnas.</p>

      <Dialog open={historial} onOpenChange={setHistorial}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Historial de la semana {semana}</DialogTitle>
            <DialogDescription>Borradores guardados y versiones publicadas, con lo que cambió entre una y otra.</DialogDescription></DialogHeader>
          <ul className="max-h-[calc(var(--vh)_*_60)] space-y-2 overflow-y-auto">
            {(hist.data ?? []).length === 0 && <p className="text-muted-foreground text-[13px]">Aún no hay versiones guardadas.</p>}
            {(hist.data ?? []).map((h: any, k: number) => (
              <li key={k} className="rounded-lg border border-border px-3 py-2 text-[12.5px]">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant={h.tipo === 'publicada' ? 'success' : 'outline'}>{h.tipo === 'publicada' ? `Publicada v${h.version}` : `Borrador sobre v${h.version}`}</Badge>
                  <span>{h.filas} actividades</span>
                  <span className="text-muted-foreground">· {h.quien ?? '—'} · {fmtDateTime(h.cuando)}</span>
                </p>
                <p className="text-muted-foreground mt-0.5">+{h.agregadas} agregadas · −{h.retiradas} retiradas · {h.cambiadas} cambiadas{h.motivo ? ` · ${h.motivo}` : ''}</p>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export const metaSemana = (o: { semana: string; cuadrilla?: string; subtramo?: string; fecha: Date; contrato: CabeceraContrato }) =>
  `PROYECTO: ${o.contrato.proyecto} · CLIENTE: ${o.contrato.cliente} · SUBTRAMO: ${o.subtramo || 'TODOS'} · CUADRILLA: ${(o.cuadrilla || 'TODAS').toUpperCase()} · FECHA: ${fmtDate(o.fecha)}`
