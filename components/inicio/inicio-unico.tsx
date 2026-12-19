'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import {
  Layers, CheckCircle2, Clock, Target, RefreshCw, FileSpreadsheet, FileText, Search, MessageSquareWarning,
  CalendarClock, Info, Wrench, Eye, ArrowRight, CalendarDays, Ruler, Gauge, Database,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonKpi, SkeletonChart } from '@/components/ui/skeleton'
import { cn, fmtDate, fmtNumber, fmtProgresiva, toISODate, addDays, fmtMetrado } from '@/lib/utils'
import { descargarExcel, descargarPdf, nombreCliente, type ReportMeta } from '@/lib/reports'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import { PCI_ITEM_STATUS } from '@/lib/constants'
import { ResumenInicio } from './resumen-inicio'

/**
 * Inicio único PCI / MR (guía de roles 3.1; modelo compartido de dashboard).
 *
 * Una sola pantalla para Administrador, Supervisor, Residente y Visor COVINCA:
 * cambia el alcance (lo recorta la base según quien pregunta) y el título,
 * no el cálculo. PCI se mide por ítems únicos; MR por actividad y unidad,
 * sin sumar unidades distintas. Los filtros viven en la dirección para que
 * al volver de un ítem sigan como estaban, y el Excel/PDF usan la misma
 * consulta que la pantalla.
 */

type Rol = 'admin' | 'supervisor' | 'residente' | 'visor'

const VERDE = 'var(--success)'
const NARANJA = 'oklch(0.72 0.17 55)'

const pct = (v: number | null | undefined) => (v == null ? '—' : `${fmtNumber(Number(v), Number(v) % 1 === 0 ? 0 : 1)} %`)
// R7-ADM-01: el estado elegido se nombra en pantalla y en las exportaciones
const ESTADO_FILTRO: Record<string, string> = {
  atendido: 'Atendidos', sin_atencion: 'Sin atención', observado: 'Observados', vencido: 'Vencidos', evidencia_incompleta: 'Evidencia incompleta',
}
/** El universo de referencia: el PCI elegido o, sin PCI, los PCI publicados del alcance */
const nombreUniverso = (d: any, pci: string) => {
  const p = ((d?.pcis ?? []) as any[]).find((x) => x.id === pci)
  return p ? `del ${p.code}` : 'de los PCI publicados'
}
/** Parámetros de la dirección que son filtros de «Detalle» */
const CLAVES_FILTRO = ['tab', 'pci', 'corte', 'pdesde', 'estado', 'crew', 'sector', 'q', 'desde', 'hasta', 'sup', 'act', 'unit'] as const
const fraccion = (a: any, b: any) => `${fmtNumber(Number(a ?? 0))}/${fmtNumber(Number(b ?? 0))}`
const nombreFase = (f: string) => ({ antes: 'Antes', durante: 'Durante', despues: 'Después' } as Record<string, string>)[f] ?? f

export function InicioUnico({
  rol, titulo, subtitulo, pestanaInicial = 'pci',
}: { rol: Rol; titulo: string; subtitulo?: string; pestanaInicial?: 'pci' | 'mr' }) {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const hoy = toISODate(new Date())

  // ── Filtros en la dirección: se conservan al ir y volver ──────────────
  const f = {
    tab: (sp.get('tab') as 'pci' | 'mr') ?? pestanaInicial,
    pci: sp.get('pci') ?? '',
    corte: sp.get('corte') ?? hoy,
    pdesde: sp.get('pdesde') ?? '',
    estado: sp.get('estado') ?? '',
    crew: sp.get('crew') ?? '',
    sector: sp.get('sector') ?? '',
    q: sp.get('q') ?? '',
    desde: sp.get('desde') ?? toISODate(addDays(new Date(), -6)),
    hasta: sp.get('hasta') ?? hoy,
    sup: sp.get('sup') ?? '',
    act: sp.get('act') ?? '',
    unit: sp.get('unit') ?? '',
  }
  const fijar = (cambios: Partial<typeof f>) => {
    const n = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(cambios)) {
      if (v) n.set(k, String(v)); else n.delete(k)
    }
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  // Rediseño UX (22/12): pestañas Resumen | Detalle. «Detalle» es la pantalla de
  // siempre (filtros, tablas y exportación); «Resumen» reordena las mismas cifras.
  // Un enlace que ya trae filtros abre «Detalle», como antes. El Visor no cambia.
  const conResumen = rol !== 'visor'
  const vistaUrl = sp.get('vista')
  const vista: 'resumen' | 'detalle' = !conResumen
    ? 'detalle'
    : vistaUrl === 'resumen' || vistaUrl === 'detalle'
      ? vistaUrl
      : CLAVES_FILTRO.some((k) => sp.has(k)) ? 'detalle' : 'resumen'
  const enResumen = vista === 'resumen'
  // El Resumen se arma con la consulta PCI del Inicio; «Detalle» respeta la pestaña elegida
  const tab: 'pci' | 'mr' = enResumen ? 'pci' : f.tab
  const fechaHoy = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
  const [busqueda, setBusqueda] = React.useState(f.q)
  // La espera de la búsqueda lee la dirección vigente al vencer (no la de cuando se
  // escribió): así «Quitar filtros» del Resumen no se revierte con filtros viejos.
  const vigente = React.useRef({ q: f.q, fijar })
  React.useEffect(() => { vigente.current = { q: f.q, fijar } })
  React.useEffect(() => {
    const t = setTimeout(() => { if (busqueda !== vigente.current.q) vigente.current.fijar({ q: busqueda }) }, 400)
    return () => clearTimeout(t)
  }, [busqueda])

  // ── Catálogos de los filtros (el alcance lo pone la base) ─────────────
  const cuadrillas = useQuery({
    queryKey: ['inicio-cuadrillas', service.id, rol],
    queryFn: async () => {
      let c = sb.from('crews').select('id, code, name, supervisor_id').eq('service_id', service.id).is('deleted_at', null).order('code')
      if (rol === 'supervisor') c = c.eq('supervisor_id', profile.id)
      const { data } = await c
      return data ?? []
    },
  })
  const supervisores = useQuery({
    queryKey: ['inicio-supervisores', service.id],
    enabled: rol === 'admin' || rol === 'residente',
    queryFn: async () => {
      const { data } = await sb.from('service_members').select('profile_id, profiles(full_name)').eq('service_id', service.id).eq('role', 'supervisor')
      return (data ?? []).map((m: any) => ({ id: m.profile_id as string, nombre: m.profiles?.full_name as string }))
    },
  })
  const actividades = useQuery({
    queryKey: ['inicio-actividades', service.id],
    enabled: tab === 'mr',
    queryFn: async () => {
      const { data } = await sb.from('activities_catalog').select('id, code, name, unit_id, units(symbol)')
        .eq('service_id', service.id).eq('is_active', true).is('deleted_at', null).order('name')
      return data ?? []
    },
  })

  // ── Datos ─────────────────────────────────────────────────────────────
  const pci = useQuery({
    queryKey: ['inicio-pci', service.id, f.pci, f.corte, f.crew, f.sector, f.q, f.pdesde, f.estado],
    enabled: tab === 'pci',
    queryFn: async () => {
      const { data, error } = await sb.rpc('inicio_pci', {
        p_service: service.id, p_pci: f.pci || null, p_corte: f.corte, p_crew: f.crew || null,
        p_sector: f.sector || null, p_busqueda: f.q || null, p_desde: f.pdesde || null, p_estado: f.estado || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  const unidadDeActividad = (actividades.data ?? []).find((a: any) => a.id === f.act) as any
  const mr = useQuery({
    queryKey: ['inicio-mr', service.id, f.desde, f.hasta, f.crew, f.sup, f.act, f.unit],
    enabled: tab === 'mr',
    queryFn: async () => {
      const { data, error } = await sb.rpc('inicio_mr', {
        p_service: service.id, p_desde: f.desde, p_hasta: f.hasta, p_crew: f.crew || null,
        p_supervisor: f.sup || null, p_activity: f.act || null, p_unit: f.unit || unidadDeActividad?.unit_id || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  const actual = tab === 'pci' ? pci : mr
  const ultimaSync = (actual.data as any)?.ultima_sincronizacion as string | undefined

  // ── Los ítems detrás de una cifra ─────────────────────────────────────
  const [buscarMr, setBuscarMr] = React.useState('')
  const [cifra, setCifra] = React.useState<{ cifra: string; plazo?: number; titulo: string } | null>(null)
  const detalle = useQuery({
    queryKey: ['inicio-pci-items', service.id, f.pci, f.corte, f.crew, f.sector, cifra?.cifra, cifra?.plazo, f.pdesde, f.estado, f.q],
    enabled: !!cifra,
    queryFn: async () => {
      const { data, error } = await sb.rpc('inicio_pci_items', {
        p_service: service.id, p_pci: f.pci || null, p_corte: f.corte, p_crew: f.crew || null, p_sector: f.sector || null,
        p_cifra: cifra!.cifra, p_plazo: cifra!.plazo ?? null, p_desde: f.pdesde || null, p_estado: f.estado || null,
        p_busqueda: f.q || null,
      } as any)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })

  // ── Exportar la misma consulta ────────────────────────────────────────
  const nombreCuadrilla = (cuadrillas.data ?? []).find((c: any) => c.id === f.crew)?.name
  const meta = (tituloRep: string): ReportMeta => ({
    titulo: tituloRep,
    servicio: service.name,
    cliente: nombreCliente((service as any).client_name),
    contrato: (service as any).contract_code,
    periodo: tab === 'pci' ? `Corte al ${fmtDate(f.corte)}` : `Del ${fmtDate(f.desde)} al ${fmtDate(f.hasta)}`,
    generadoPor: profile.full_name,
    cuadrilla: nombreCuadrilla ?? (rol === 'supervisor' ? 'Mis cuadrillas' : 'Todas'),
    filtros: [
      // Ronda 6 (VIS-05): un PCI fuera del alcance del usuario no se nombra en vacío
      f.pci && (() => {
        const p = ((pci.data?.pcis ?? []) as any[]).find((x) => x.id === f.pci)
        return `PCI ${p?.code ?? 'no disponible para tu perfil'}${p?.borrador ? ' (borrador, no publicado)' : ''}`
      })(),
      // R7-ADM-01: el estado y la fecha inicial también acotan lo exportado
      tab === 'pci' && f.estado && `Estado: ${ESTADO_FILTRO[f.estado] ?? f.estado}`,
      tab === 'pci' && f.pdesde && `PCI notificados desde ${fmtDate(f.pdesde)}`,
      f.sector && `Sector ${f.sector}`, f.q && `Búsqueda «${f.q}»`,
      f.act && `Actividad ${unidadDeActividad?.name ?? ''}`,
    ].filter(Boolean).join(' · ') || undefined,
  })
  const exportar = async (formato: 'excel' | 'pdf') => {
    try {
      if (tab === 'pci') {
        const d = pci.data
        if (!d) return
        const filas = (d.por_plazo as any[]).map((p) => ({
          plazo: `${p.plazo} ${p.plazo === 1 ? 'día' : 'días'}`, vencimiento: fmtDate(p.vencimiento),
          total: p.total, atendidos: p.atendidos, pendientes: p.pendientes, avance: pct(p.avance),
        }))
        // R7-ADM-01: con filtro, el TOTAL es de la selección y el universo va en su propia fila
        const u = d.universo ?? { total: d.total, atendidos: d.atendidos, avance: d.avance }
        const nomU = nombreUniverso(d, f.pci)
        filas.push({ plazo: d.filtrado ? 'TOTAL DE LA SELECCIÓN' : 'TOTAL', vencimiento: '', total: d.total, atendidos: d.atendidos, pendientes: d.sin_atencion, avance: d.borrador ? 'No aplica' : pct(d.avance) })
        if (d.filtrado) filas.push({ plazo: `UNIVERSO ${nomU.replace(/^del? /, '').toUpperCase()}`, vencimiento: '', total: u.total, atendidos: u.atendidos, pendientes: Number(u.total) - Number(u.atendidos), avance: pct(u.avance) })
        const cols = [
          { header: 'Plazo', key: 'plazo', width: 14 }, { header: 'Vencimiento', key: 'vencimiento', width: 14 },
          { header: rol === 'visor' ? 'Universo' : 'Total', key: 'total', width: 10 },
          { header: rol === 'visor' ? 'Publicados' : 'Atendidos', key: 'atendidos', width: 12 },
          { header: rol === 'visor' ? 'Sin publicar' : 'Pendientes', key: 'pendientes', width: 12 }, { header: 'Avance', key: 'avance', width: 10 },
        ]
        const nombre = `SIGOV_INICIO_PCI_${f.corte}`
        // Ronda 6 (VIS-06): las filas del cuadro son plazos, no registros; cada cifra va rotulada
        const visorRep = rol === 'visor'
        const n = (x: any) => fmtNumber(Number(x ?? 0))
        const cifrasBase = visorRep
          ? `Universo del PCI: ${n(d.total)} ítems (cifra agregada) · Publicados al corte: ${n(d.atendidos)} · Sin publicar: ${n(d.sin_atencion)} · Vencidos al corte: ${n(d.vencidos)}`
          : d.borrador
            ? `PCI EN BORRADOR, no publicado a las cuadrillas: ${n(d.total)} ítems en preparación, ${n(d.vencidos)} con plazo ya vencido; no son pendientes de atención ni cuentan en el avance operativo`
            : `Total: ${n(d.total)} ítems · Atendidos: ${n(d.atendidos)} · Sin atención: ${n(d.sin_atencion)} · Vencidos al corte: ${n(d.vencidos)}`
        // R7-ADM-01 / R7-RES-01: el universo exportado se dice siempre
        const cifras = d.filtrado
          ? `Selección filtrada: ${cifrasBase} · Avance de la selección: ${fraccion(d.atendidos, d.total)} (${pct(d.avance)}) · Universo ${nomU}: ${fraccion(u.atendidos, u.total)} ${visorRep ? 'publicados' : 'atendidos'} (${pct(u.avance)})`
          : `${cifrasBase}${!d.borrador && !f.pci ? ' · Universo: PCI publicados' : ''}${d.borradores?.items ? ` · Aparte, no incluidos: ${n(d.borradores.items)} ítems en ${n(d.borradores.pcis)} PCI en borrador` : ''}`
        const metaPci = { ...meta('Inicio · Avance PCI'), registrosTexto: cifras }
        if (formato === 'excel') {
          const { data: items } = await sb.rpc('inicio_pci_items', { p_service: service.id, p_pci: f.pci || null, p_corte: f.corte, p_crew: f.crew || null, p_sector: f.sector || null, p_cifra: 'total', p_plazo: null, p_desde: f.pdesde || null, p_estado: f.estado || null, p_busqueda: f.q || null } as any)
          // Ronda 6 (VIS-05): rótulos legibles, no códigos internos («levantado», «por_revisar»)
          const REV_COVINCA: Record<string, string> = { sin_revisar: 'Sin publicar', por_revisar: 'Por revisar', conforme: 'Conforme', observado: 'Observado' }
          const estadoTxt = (s: string) => visorRep && ['levantado', 'subsanado'].includes(s)
            ? 'Atendido · publicado'
            : (PCI_ITEM_STATUS as Record<string, { label: string }>)[s]?.label ?? s
          const filasItems = ((items ?? []) as any[]).map((i) => ({
            ...i, pci: i.pci_borrador ? `${i.pci} (borrador)` : i.pci,
            vencimiento: fmtDate(i.vencimiento), estado: estadoTxt(i.estado), covinca: REV_COVINCA[i.covinca] ?? i.covinca,
          }))
          await descargarExcel(nombre, metaPci, [
            { name: 'Detalle por plazo', columns: cols, rows: filas, alcance: `${cifras} · ${fmtNumber(filas.length - (d.filtrado ? 2 : 1))} plazos + fila TOTAL${d.filtrado ? ' de la selección + fila del universo' : ''}` },
            {
              name: 'Ítems', rows: filasItems,
              alcance: visorRep
                ? `${fmtNumber(filasItems.length)} ítem${filasItems.length === 1 ? '' : 's'} publicado${filasItems.length === 1 ? '' : 's'} (los no publicados no se exportan)`
                : `${fmtNumber(filasItems.length)} ítem${filasItems.length === 1 ? '' : 's'}`,
              columns: [
                { header: 'PCI', key: 'pci', width: 16 }, { header: 'Ítem', key: 'item', width: 8 }, { header: 'Plazo (días)', key: 'plazo', width: 11 },
                { header: 'Vencimiento', key: 'vencimiento', width: 13 }, { header: 'Estado', key: 'estado', width: 14 },
                { header: 'Revisión COVINCA', key: 'covinca', width: 16 }, { header: 'Cuadrilla', key: 'crew', width: 18 },
                { header: 'Descripción', key: 'description', width: 60 },
              ],
            },
          ])
        } else {
          // En el PDF las columnas toman el ancho de la página (antes se partían fechas y títulos)
          const colsPdf = cols.map(({ width: _w, ...c }) => ({ ...c, align: ['total', 'atendidos', 'pendientes', 'avance'].includes(c.key) ? 'right' as const : undefined }))
          await descargarPdf(nombre, metaPci, colsPdf, filas, {
            cover: false,
            kpis: visorRep
              ? [
                  { label: d.filtrado ? 'Universo de la selección' : 'Universo del PCI', value: n(d.total) }, { label: 'Publicados al corte', value: n(d.atendidos) },
                  { label: 'Vencidos al corte', value: n(d.vencidos) },
                  { label: d.filtrado ? 'Avance publicado de la selección' : 'Avance publicado', value: Number(d.atendidos) > 0 ? `${pct(d.avance)} (${fraccion(d.atendidos, d.total)})` : 'Sin ítems publicados' },
                  ...(d.filtrado ? [{ label: `Avance publicado ${nomU}`, value: `${pct(u.avance)} (${fraccion(u.atendidos, u.total)})` }] : []),
                ]
              : d.borrador
                ? [
                    { label: 'Ítems en borrador', value: n(d.total) }, { label: 'Con plazo vencido (borrador)', value: n(d.vencidos) },
                    { label: 'Avance', value: 'No aplica: PCI en borrador' },
                  ]
                : [
                    { label: d.filtrado ? 'Total de la selección' : 'Total', value: n(d.total) }, { label: 'Atendidos', value: n(d.atendidos) },
                    { label: 'Vencidos al corte', value: n(d.vencidos) },
                    { label: d.filtrado ? 'Avance de la selección' : 'Avance', value: `${pct(d.avance)} (${fraccion(d.atendidos, d.total)})` },
                    ...(d.filtrado ? [{ label: `Avance total ${nomU}`, value: `${pct(u.avance)} (${fraccion(u.atendidos, u.total)})` }] : []),
                  ],
            intro: visorRep
              ? 'El universo del PCI es una cifra agregada; solo los ítems publicados por SERVICON se detallan. Publicado no equivale a conformidad del cliente.'
              : 'Atendido no equivale a expediente completo ni a conformidad del cliente.',
          })
        }
      } else {
        const d = mr.data
        if (!d) return
        const homogeneo = d.homogeneo
        const filas = homogeneo
          ? (d.detalle as any[]).map((x) => ({ fecha: fmtDate(x.fecha), cuadrilla: x.cuadrilla, sector: x.sector ?? '—',
              progresiva: `${fmtProgresiva(x.prog_inicio)} – ${fmtProgresiva(x.prog_fin)}`, programado: x.programado,
              ejecutado: x.ejecutado, saldo: x.saldo }))
          : (d.por_actividad as any[]).map((x) => ({ actividad: x.actividad, unidad: x.unidad, programado: x.programado,
              ejecutado: x.ejecutado, saldo: x.saldo, avance: pct(x.avance) }))
        const cols = homogeneo
          ? [{ header: 'Fecha', key: 'fecha', width: 12 }, { header: 'Cuadrilla', key: 'cuadrilla', width: 16 }, { header: 'Sector', key: 'sector', width: 9 },
             { header: 'Progresiva', key: 'progresiva', width: 22 }, { header: `Programado (${d.unidad ?? ''})`, key: 'programado', width: 14 },
             { header: `Ejecutado (${d.unidad ?? ''})`, key: 'ejecutado', width: 14 }, { header: `Saldo (${d.unidad ?? ''})`, key: 'saldo', width: 12 }]
          : [{ header: 'Actividad', key: 'actividad', width: 40 }, { header: 'Unidad', key: 'unidad', width: 9 },
             { header: 'Programado', key: 'programado', width: 13 }, { header: 'Ejecutado', key: 'ejecutado', width: 13 },
             { header: 'Saldo', key: 'saldo', width: 12 }, { header: 'Avance', key: 'avance', width: 10 }]
        const nombre = `SIGOV_INICIO_MR_${f.desde}_${f.hasta}`
        if (formato === 'excel') await descargarExcel(nombre, meta('Inicio · Programación MR'), [{ name: 'MR', columns: cols, rows: filas }])
        else await descargarPdf(nombre, meta('Inicio · Programación MR'), cols, filas, {
          cover: false, landscape: true, intro: 'No se suman metros, m², m³ ni unidades entre actividades.',
        })
      }
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo exportar'))
    }
  }

  // Los filtros de «Detalle» que también acotan el Resumen (se dicen y se pueden quitar)
  const filtrosActivos = [
    f.pci && `PCI ${((pci.data?.pcis ?? []) as any[]).find((x) => x.id === f.pci)?.code ?? 'elegido'}`,
    f.crew && `Cuadrilla ${(cuadrillas.data ?? []).find((c: any) => c.id === f.crew)?.code ?? ''}`.trim(),
    f.sector && `Sector ${f.sector}`,
    f.estado && `Estado: ${ESTADO_FILTRO[f.estado] ?? f.estado}`,
    f.pdesde && `Notificados desde ${fmtDate(f.pdesde)}`,
    f.corte !== hoy && `Corte al ${fmtDate(f.corte)}`,
    f.q && `Búsqueda «${f.q}»`,
  ].filter(Boolean).join(' · ')
  const irAVista = (v: 'resumen' | 'detalle') => {
    const n = new URLSearchParams(sp.toString())
    n.set('vista', v)
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const quitarFiltros = () => {
    setBusqueda('')
    fijar({ pci: '', crew: '', sector: '', estado: '', pdesde: '', corte: '', q: '' })
  }
  const tituloPagina = enResumen
    ? (rol === 'supervisor' ? titulo : 'Inicio · Resumen del contrato')
    : rol === 'residente' ? (f.tab === 'pci' ? 'Inicio · Avance PCI' : 'Inicio · Avance de programación MR') : titulo

  return (
    <>
      <PageHeader
        title={tituloPagina}
        description={subtitulo ?? `${service.name} · ${nombreCliente((service as any).client_name)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => actual.refetch()} loading={actual.isFetching}>
              <RefreshCw className="size-3.5" />Actualizar
            </Button>
            <SiPuede modulo="reportes" accion="exportar"><Button size="sm" variant="outline" onClick={() => exportar('excel')} disabled={!actual.data}>
              <FileSpreadsheet className="size-3.5" />Excel
            </Button></SiPuede>
            <SiPuede modulo="reportes" accion="exportar"><Button size="sm" variant="outline" onClick={() => exportar('pdf')} disabled={!actual.data}>
              <FileText className="size-3.5" />PDF
            </Button></SiPuede>
          </div>
        }
      >
        {conResumen && (
          <div className="-mb-4 flex items-end justify-between gap-3 lg:-mb-6">
            <div role="tablist" aria-label="Vista del Inicio" className="flex gap-1">
              {([['resumen', 'Resumen'], ['detalle', 'Detalle']] as const).map(([v, t]) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={vista === v}
                  onClick={() => irAVista(v)}
                  className={cn(
                    'relative min-h-11 px-3 text-[14px] font-semibold transition-colors',
                    vista === v
                      ? 'text-primary after:bg-primary after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
            <span className="text-muted-foreground hidden pb-3 text-[12.5px] first-letter:uppercase sm:block" suppressHydrationWarning>
              {fechaHoy}
            </span>
          </div>
        )}
      </PageHeader>
      <PageBody className="space-y-4">
        {enResumen ? (
          <ResumenInicio
            rol={rol} datos={pci.data} cargando={pci.isLoading} error={pci.error} ultimaSync={ultimaSync}
            filtrosActivos={filtrosActivos} alQuitarFiltros={quitarFiltros} alVerDetalle={() => irAVista('detalle')}
          />
        ) : (
          <>
            {/* Pestañas PCI | MR y búsqueda */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-secondary inline-flex rounded-lg p-1">
                {([['pci', 'PCI', Layers], ['mr', 'MR', Wrench]] as const).map(([k, t, Icono]) => (
                  <button
                    key={k}
                    onClick={() => fijar({ tab: k })}
                    className={cn('flex min-h-10 items-center gap-1.5 rounded-md px-4 py-1.5 text-[13px] font-semibold transition-colors',
                      f.tab === k ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                  >
                    <Icono className="size-3.5" />{t}
                  </button>
                ))}
              </div>
              {f.tab === 'pci' ? (
                <div className="relative min-w-60 flex-1">
                  <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                  <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar PCI, ítem o actividad" className="pl-8" />
                </div>
              ) : (
                <div className="relative min-w-60 flex-1">
                  <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                  <Input value={buscarMr} onChange={(e) => setBuscarMr(e.target.value)} placeholder="Buscar actividad o progresiva" className="pl-8" />
                </div>
              )}
            </div>

            {f.tab === 'pci' ? (
              <PestanaPci
                rol={rol} f={f} fijar={fijar} datos={pci.data} cargando={pci.isLoading} error={pci.error}
                cuadrillas={cuadrillas.data ?? []} abrir={setCifra} ultimaSync={ultimaSync}
                contrato={(service as any).contract_code ? `${(service as any).contract_code} · ${service.name}` : service.name}
              />
            ) : (
              <PestanaMr
                rol={rol} f={f} fijar={fijar} datos={mr.data} cargando={mr.isLoading} error={mr.error}
                cuadrillas={cuadrillas.data ?? []} supervisores={supervisores.data ?? []} actividades={actividades.data ?? []} buscar={buscarMr}
                contrato={(service as any).contract_code ? `${(service as any).contract_code} · ${service.name}` : service.name}
              />
            )}
          </>
        )}

        <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 rounded-lg bg-info/[0.07] px-3.5 py-2.5 text-[12px]">
          <span className="flex items-center gap-2">
            <Info className="text-info size-3.5 shrink-0" />
            {tab === 'pci'
              ? 'Atendido no equivale a expediente completo ni a conformidad del cliente.'
              : 'La vista MR usa programado, ejecutado y saldo por actividad/unidad. No se suman metros, m², m³ ni unidades entre actividades; el avance físico no equivale a conformidad documental.'}
          </span>
          <span className="flex items-center gap-1.5">
            <RefreshCw className="size-3" />Última sincronización: <strong>{ultimaSync ? new Date(ultimaSync).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : 'sin registro'}</strong>
          </span>
        </div>
      </PageBody>

      <Dialog open={!!cifra} onOpenChange={(v) => !v && setCifra(null)}>
        <DialogContent className="max-h-[calc(var(--vh)_*_85)] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{cifra?.titulo}</DialogTitle>
            <DialogDescription>
              Los ítems que componen la cifra, con el mismo corte y filtros. {detalle.data ? `${fmtNumber(detalle.data.length)} ítems.` : ''}
            </DialogDescription>
          </DialogHeader>
          {detalle.isLoading && <p className="text-muted-foreground text-[13px]">Cargando…</p>}
          {detalle.isError && (
            <p className="text-destructive flex flex-wrap items-center gap-2 text-[13px]">No se pudo cargar el listado: {mensajeAmigable(detalle.error)}
              <Button size="sm" variant="outline" onClick={() => detalle.refetch()}>Reintentar</Button></p>
          )}
          {detalle.data?.length === 0 && <p className="text-muted-foreground text-[13px]">Sin ítems para esta cifra con el corte y los filtros actuales.</p>}
          <div className="divide-y divide-border">
            {(detalle.data ?? []).slice(0, 300).map((i: any) => (
              <Link key={i.item_id} href={`/pci/${i.pci_id}/item/${i.item_id}`}
                className="hover:bg-secondary/60 flex items-center gap-3 px-2 py-2 text-[13px]">
                <span className="w-28 shrink-0 font-medium">{i.pci} · {i.item}</span>
                <span className="text-muted-foreground min-w-0 flex-1 truncate">{i.description}</span>
                <span className="text-muted-foreground w-24 shrink-0 text-right text-[12px]">{i.plazo} d · {fmtDate(i.vencimiento)}</span>
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              </Link>
            ))}
          </div>
          {(detalle.data?.length ?? 0) > 300 && (
            <p className="text-muted-foreground text-[12px]">Se muestran 300; exporta a Excel para ver todos.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function Filtro({ etiqueta, children, className }: { etiqueta: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('flex min-w-36 flex-1 flex-col gap-1', className)}>
      <span className="text-muted-foreground text-[11px] font-medium">{etiqueta}</span>
      {children}
    </label>
  )
}

function SelectSimple({ valor, alCambiar, opciones, todos }: {
  valor: string; alCambiar: (v: string) => void; opciones: { v: string; t: string }[]; todos: string
}) {
  return (
    <Select value={valor || '__todos'} onValueChange={(v) => alCambiar(v === '__todos' ? '' : v)}>
      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="__todos">{todos}</SelectItem>
        {opciones.map((o) => <SelectItem key={o.v} value={o.v}>{o.t}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

function Errores({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <div className="border-destructive/30 bg-destructive/[0.06] rounded-lg border px-4 py-3 text-[13px]">
      No se pudo cargar el Inicio: {mensajeAmigable(error)}. Usa Actualizar para reintentar.
    </div>
  )
}

/** Barras horizontales apiladas: cada una al 100 % de su total. */
function Apiladas({ filas }: { filas: { etiqueta: string; a: number; b: number; total: number; texto?: string }[] }) {
  if (!filas.length) return <p className="text-muted-foreground py-6 text-center text-[13px]">Sin registros.</p>
  return (
    <div className="space-y-2.5">
      {filas.map((x) => (
        <div key={x.etiqueta} className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-[12.5px] font-medium">{x.etiqueta}</span>
          <div className="bg-secondary flex h-6 flex-1 overflow-hidden rounded-md">
            {x.a > 0 && (
              <div className="flex items-center justify-center text-[11px] font-bold text-white" style={{ width: `${(100 * x.a) / Math.max(x.total, 1)}%`, background: VERDE }}>
                {x.a}
              </div>
            )}
            {x.b > 0 && (
              <div className="flex items-center justify-center text-[11px] font-bold text-white" style={{ width: `${(100 * x.b) / Math.max(x.total, 1)}%`, background: NARANJA }}>
                {x.b}
              </div>
            )}
          </div>
          <span className="w-16 shrink-0 text-right text-[12.5px] font-semibold tabular-nums">{x.texto ?? x.total}</span>
        </div>
      ))}
    </div>
  )
}

/** Anillo de dos colores: verde lo atendido/ejecutado, naranja lo pendiente. */
function Dona({ a, b, centro, etiquetaA, etiquetaB }: { a: number; b: number; centro: string; etiquetaA: string; etiquetaB: string }) {
  const total = a + b
  const r = 48
  const c = 2 * Math.PI * r
  const largoA = total > 0 ? (a / total) * c : 0
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <div className="relative size-32">
        <svg viewBox="0 0 120 120" className="size-32 -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke={total > 0 ? NARANJA : 'var(--secondary)'} strokeWidth="14" />
          {largoA > 0 && <circle cx="60" cy="60" r={r} fill="none" stroke={VERDE} strokeWidth="14" strokeDasharray={`${largoA} ${c}`} />}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[18px] font-bold tabular-nums">{centro}</span>
      </div>
      <div className="space-y-1.5 text-[12.5px]">
        <p className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: VERDE }} /><strong style={{ color: VERDE }}>{etiquetaA}</strong></p>
        <p className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: NARANJA }} /><strong style={{ color: NARANJA }}>{etiquetaB}</strong></p>
      </div>
    </div>
  )
}

function Leyenda({ a, b }: { a: string; b: string }) {
  return (
    <p className="text-muted-foreground mt-3 flex items-center gap-4 text-[11.5px]">
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: VERDE }} />{a}</span>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: NARANJA }} />{b}</span>
    </p>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function PestanaPci({ rol, f, fijar, datos: d, cargando, error, cuadrillas, abrir, contrato, ultimaSync }: {
  rol: Rol; f: any; fijar: (c: any) => void; datos: any; cargando: boolean; error: unknown
  cuadrillas: any[]; abrir: (c: { cifra: string; plazo?: number; titulo: string }) => void; contrato: string; ultimaSync?: string | null
}) {
  // «Sincronización al día»: el último envío del equipo de quien consulta tiene menos de 30 min
  const alDia = !!ultimaSync && Date.now() - new Date(ultimaSync).getTime() < 30 * 60_000
  const plazos = (d?.por_plazo ?? []) as any[]
  const ev = d?.evidencia ?? {}
  // R7-RES-01: un borrador no es atención pendiente; R7-ADM-01: selección ≠ universo
  const borrador = !!d?.borrador
  const filtrado = !!d?.filtrado
  const u = d?.universo ?? null
  const nomU = nombreUniverso(d, f.pci)
  const verbo = rol === 'visor' ? 'publicados' : 'atendidos'
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <Filtro etiqueta="Fecha inicial">
            <Input type="date" value={f.pdesde} max={f.corte} onChange={(e) => fijar({ pdesde: e.target.value })} className="h-9" />
          </Filtro>
          <Filtro etiqueta="Fecha final (corte)">
            <Input type="date" value={f.corte} min={f.pdesde || undefined} max={toISODate(new Date())} onChange={(e) => fijar({ corte: e.target.value })} className="h-9" />
          </Filtro>
          <Filtro etiqueta="Cuadrilla">
            <SelectSimple valor={f.crew} alCambiar={(v) => fijar({ crew: v })} todos={rol === 'supervisor' ? 'Todas las asignadas' : 'Todas'}
              opciones={cuadrillas.map((c) => ({ v: c.id, t: `${c.code} · ${c.name}` }))} />
          </Filtro>
          <Filtro etiqueta="Sector">
            <SelectSimple valor={f.sector} alCambiar={(v) => fijar({ sector: v })} todos="Todos"
              opciones={((d?.sectores ?? []) as string[]).sort().map((s) => ({ v: s, t: `Sector ${s}` }))} />
          </Filtro>
          <Filtro etiqueta="PCI">
            <SelectSimple valor={f.pci} alCambiar={(v) => fijar({ pci: v })} todos="Todos los PCI"
              opciones={((d?.pcis ?? []) as any[]).map((p) => ({ v: p.id, t: p.borrador ? `${p.code} · borrador` : p.code }))} />
          </Filtro>
          <Filtro etiqueta="Estado">
            <SelectSimple valor={f.estado} alCambiar={(v) => fijar({ estado: v })} todos="Todos"
              opciones={[{ v: 'atendido', t: 'Atendidos' }, { v: 'sin_atencion', t: 'Sin atención' }, { v: 'observado', t: 'Observados' },
                { v: 'vencido', t: 'Vencidos' }, { v: 'evidencia_incompleta', t: 'Evidencia incompleta' }]} />
          </Filtro>
          {rol === 'visor' && (
            <Filtro etiqueta="Contrato autorizado"><p className="flex h-9 items-center rounded-md border border-border px-3 text-[13px]">{contrato}</p></Filtro>
          )}
        </CardContent>
      </Card>
      <Errores error={error} />

      {cargando ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <SkeletonKpi key={i} />)}</div>
      ) : d && (
        <>
          {borrador && (
            <div className="border-warning/40 bg-warning/8 rounded-xl border px-4 py-3" role="note" data-pci-borrador>
              <p className="text-[13.5px] font-semibold">PCI en borrador · no publicado a las cuadrillas</p>
              <p className="text-muted-foreground text-[12.5px]">
                Sus {fmtNumber(Number(d.total))} ítems están en preparación: no son pendientes de atención de ninguna cuadrilla y no cuentan en el avance
                ni en los vencidos del contrato. Al publicarlo entrará al total una sola vez.
              </p>
            </div>
          )}
          {filtrado && u && !borrador && (
            <div className="bg-card flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border border-border px-4 py-2.5 text-[13px]" data-universo>
              <span>Avance de la selección: <strong className="tabular-nums">{fraccion(d.atendidos, d.total)}</strong> {verbo} ({pct(d.avance)})</span>
              <span>Avance total {nomU}: <strong className="tabular-nums">{fraccion(u.atendidos, u.total)}</strong> {verbo} ({pct(u.avance)})</span>
              <span className="text-muted-foreground text-[12px]">La selección muestra {fmtNumber(Number(d.total))} de {fmtNumber(Number(u.total))} ítems{f.estado ? ` · Estado: ${ESTADO_FILTRO[f.estado] ?? f.estado}` : ''}</span>
            </div>
          )}
          {!f.pci && rol !== 'visor' && Number(d.borradores?.items ?? 0) > 0 && (
            <p className="text-muted-foreground text-[12.5px]" data-borradores-aparte>
              Aparte, sin contar en estas cifras: {fmtNumber(Number(d.borradores.items))} ítem{Number(d.borradores.items) === 1 ? '' : 's'} en {fmtNumber(Number(d.borradores.pcis))} PCI en borrador
              {Number(d.borradores.vencidos) > 0 ? ` (${fmtNumber(Number(d.borradores.vencidos))} con plazo ya vencido)` : ''}. No son pendientes de las cuadrillas hasta que se publiquen.
            </p>
          )}
          {rol === 'visor' ? (
            // Ronda 6 (VIS-05/06): el universo es una cifra agregada (no abre filas);
            // publicados, sin publicar y vencidos van rotulados por separado.
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-kpis-visor>
              <StatCard index={0} label={filtrado ? 'Universo de la selección' : 'Universo del PCI'} value={Number(d.total)} icon={Layers} tone="primary"
                hint={filtrado && u ? `de ${fmtNumber(Number(u.total))} ítems ${nomU}` : 'cifra agregada, sin detalle'} />
              <button onClick={() => abrir({ cifra: 'atendidos', titulo: 'Publicados al corte' })} className="text-left" disabled={Number(d.atendidos) === 0}>
                <StatCard index={1} label="Publicados al corte" value={Number(d.atendidos)} icon={CheckCircle2} tone="success" href={Number(d.atendidos) > 0 ? '#' : undefined}
                  hint={Number(d.atendidos) === 0 ? 'Sin ítems publicados' : 'abre el detalle'} />
              </button>
              <StatCard index={2} label="Sin publicar" value={Number(d.sin_atencion)} icon={Clock} tone="warning" hint="SERVICON aún no los publica" />
              <StatCard index={3} label="Vencidos al corte" value={Number(d.vencidos)} icon={CalendarClock} tone={Number(d.vencidos) > 0 ? 'danger' : 'success'} hint="sin publicar y con plazo vencido" />
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <button onClick={() => abrir({ cifra: 'total', titulo: 'Total de ítems' })} className="text-left">
              <StatCard index={0} label={borrador ? 'Ítems en borrador' : filtrado ? 'Total de la selección' : 'Total'} value={Number(d.total)} icon={Layers} tone="primary" href="#"
                hint={borrador ? 'PCI sin publicar' : filtrado && u ? `de ${fmtNumber(Number(u.total))} ítems ${nomU}` : f.pci ? undefined : 'PCI publicados'} />
            </button>
            <button onClick={() => abrir({ cifra: 'atendidos', titulo: 'Atendidos al corte' })} className="text-left">
              <StatCard index={1} label="Atendidos" value={Number(d.atendidos)} icon={CheckCircle2} tone="success" href="#" />
            </button>
            <button onClick={() => abrir({ cifra: 'sin_atencion', titulo: 'Sin atención registrada' })} className="text-left">
              <StatCard index={2} label={borrador ? 'Sin publicar a cuadrilla' : 'Sin atención'} value={Number(d.sin_atencion)} icon={Clock} tone="warning" href="#"
                hint={borrador ? 'no es atención pendiente' : undefined} />
            </button>
            {/* R7-ADM-01: con filtro es el avance de la selección; el del PCI va aparte, con numerador y denominador */}
            <StatCard index={3} label={borrador ? 'Avance' : filtrado ? 'Avance de la selección' : f.pci ? 'Avance del PCI' : 'Avance'}
              value={borrador ? 'No aplica' : d.avance == null ? 'Sin registros' : `${fmtNumber(Number(d.avance), 1)} %`} icon={Target} tone="info"
              hint={borrador ? 'PCI en borrador' : `${fraccion(d.atendidos, d.total)} atendidos${filtrado && u ? ` · total ${nomU}: ${fraccion(u.atendidos, u.total)}` : ''}`} />
          </div>
          )}

          {/* Franja de indicadores */}
          <div className="bg-card flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border px-4 py-2.5 text-[13px]">
            <span className="flex items-center gap-1.5"><MessageSquareWarning className="text-info size-4" />Observaciones abiertas: <strong>{fmtNumber(ev.observaciones_abiertas ?? 0)}</strong></span>
            <span className="flex items-center gap-1.5"><CalendarClock className="size-4" style={{ color: NARANJA }} />Plazos por completar: <strong>{fmtNumber(d.plazos_por_completar)}</strong></span>
            <span className="flex items-center gap-1.5"><Clock className="text-destructive size-4" />{borrador ? 'Con plazo vencido (borrador, sin publicar)' : 'Pendientes vencidos al corte'}: <strong>{fmtNumber(d.vencidos)}</strong></span>
            {rol !== 'visor' && (
              <span className="flex items-center gap-1.5">Por validar SERVICON: <strong>{fmtNumber(ev.por_validar ?? 0)}</strong></span>
            )}
            {(rol === 'residente' || rol === 'admin') && (
              <span className="flex items-center gap-1.5">Validados por publicar: <strong>{fmtNumber(ev.por_publicar ?? 0)}</strong></span>
            )}
            {rol === 'supervisor' && (
              <span className={cn('ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold', alDia ? 'bg-success/12 text-success' : 'bg-warning/15 text-warning')}>
                <RefreshCw className="size-3.5" />{alDia ? 'Sincronización al día' : 'Sincronización pendiente'}
              </span>
            )}
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Distribución por plazo</CardTitle>
                <CardDescription>{rol === 'visor' ? 'Publicados y sin publicar dentro de cada plazo (universo del PCI).' : 'Atendidos y pendientes dentro de cada plazo.'}</CardDescription>
              </CardHeader>
              <CardContent>
                <Apiladas filas={plazos.map((p) => ({ etiqueta: `${p.plazo} ${p.plazo === 1 ? 'día' : 'días'}`, a: p.atendidos, b: p.pendientes, total: p.total }))} />
                <Leyenda a={rol === 'visor' ? 'Publicados' : 'Atendidos'} b={rol === 'visor' ? 'Sin publicar' : 'Pendientes'} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{borrador ? 'Borrador · sin avance operativo' : filtrado ? (rol === 'visor' ? 'Avance publicado de la selección' : 'Avance de la selección') : rol === 'visor' ? 'Avance publicado' : 'Avance global'}</CardTitle>
                {filtrado && u && !borrador && <CardDescription>Total {nomU}: {fraccion(u.atendidos, u.total)} {verbo} ({pct(u.avance)})</CardDescription>}
              </CardHeader>
              <CardContent>
                {Number(d.total) === 0 ? <p className="text-muted-foreground py-6 text-center text-[13px]">Sin registros.</p>
                  : borrador ? (
                    <p className="text-muted-foreground py-6 text-center text-[13px]">
                      <strong className="text-foreground block text-[15px]">No aplica</strong>
                      {fmtNumber(Number(d.total))} ítems en borrador, sin publicar a las cuadrillas
                    </p>
                  ) : rol === 'visor' && Number(d.atendidos) === 0 ? (
                    // Ronda 6 (VIS-06): sin publicaciones no se dibuja proporción
                    <p className="text-muted-foreground py-6 text-center text-[13px]" data-sin-publicados>
                      <strong className="text-foreground block text-[15px]">Sin ítems publicados</strong>
                      0 publicados de {fmtNumber(d.total)} ítems del universo
                    </p>
                  ) : (
                  <Dona a={Number(d.atendidos)} b={Number(d.sin_atencion)} centro={pct(d.avance)}
                    etiquetaA={`${fmtNumber(d.atendidos)} ${rol === 'visor' ? 'publicados' : 'atendidos'}`}
                    etiquetaB={`${fmtNumber(d.sin_atencion)} ${rol === 'visor' ? 'sin publicar' : 'pendientes'}`} />
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader><CardTitle>Detalle situacional por plazo</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-[13px] tabular-nums">
                  <thead className="text-muted-foreground text-[11.5px]">
                    <tr className="border-b border-border">
                      <th className="py-2 text-left font-medium">Plazo</th><th className="text-left font-medium">Vencimiento</th>
                      <th className="text-right font-medium">{rol === 'visor' ? 'Universo' : 'Total'}</th>
                      <th className="text-right font-medium">{rol === 'visor' ? 'Publicados' : 'Atendidos'}</th>
                      <th className="text-right font-medium">{rol === 'visor' ? 'Sin publicar' : 'Pendientes'}</th><th className="text-right font-medium">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plazos.map((p) => (
                      <tr key={p.plazo} onClick={() => abrir({ cifra: 'total', plazo: p.plazo, titulo: `Plazo ${p.plazo} ${p.plazo === 1 ? 'día' : 'días'}${rol === 'visor' ? ' · solo publicados' : ''}` })}
                        className="even:bg-secondary/40 hover:bg-primary/[0.06] cursor-pointer border-b border-border/60">
                        <td className="py-2">{p.plazo} {p.plazo === 1 ? 'día' : 'días'}</td>
                        <td>{fmtDate(p.vencimiento)}</td>
                        <td className="text-right">{fmtNumber(p.total)}</td>
                        <td className="text-right" style={{ color: VERDE }}>{fmtNumber(p.atendidos)}</td>
                        <td className="text-right" style={{ color: NARANJA }}>{fmtNumber(p.pendientes)}</td>
                        <td className="text-right">{pct(p.avance)}</td>
                      </tr>
                    ))}
                    {plazos.length > 0 && (
                      <tr className="bg-primary/[0.07] font-bold">
                        <td className="py-2">TOTAL</td><td />
                        <td className="text-right">{fmtNumber(d.total)}</td>
                        <td className="text-right" style={{ color: VERDE }}>{fmtNumber(d.atendidos)}</td>
                        <td className="text-right" style={{ color: NARANJA }}>{fmtNumber(d.sin_atencion)}</td>
                        <td className="text-right">{pct(d.avance)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {plazos.length === 0 && <p className="text-muted-foreground py-6 text-center text-[13px]">Sin registros.</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Evidencia y observaciones</CardTitle>
                <CardDescription>Separadas del avance reportado.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  ['Evidencia completa', ev.completa, 'success'],
                  ['Evidencia incompleta', ev.incompleta, 'warning'],
                  ['Observaciones abiertas', ev.observaciones_abiertas, 'warning'],
                  [rol === 'visor' ? 'Aceptados COVINCA' : 'Conforme COVINCA', ev.conformes_covinca, 'info'],
                  ...(rol === 'visor' ? [['Por revisar (publicados)', ev.por_revisar_covinca, 'info']] : []),
                ].map(([t, v, tono]) => (
                  <div key={String(t)} className="flex items-center justify-between text-[13px]">
                    <span>{t}</span><Badge variant={tono as any}>{fmtNumber(Number(v ?? 0))}</Badge>
                  </div>
                ))}
                <Link href={rol === 'visor' ? '/revision' : rol === 'supervisor' ? '/revision-reportes' : '/revision-reportes?tab=todos'}
                  className="text-primary flex items-center gap-1 text-[12.5px] font-semibold">Ver detalle <ArrowRight className="size-3.5" /></Link>
                <div className="border-t border-border pt-2">
                  {rol === 'visor' ? (
                    <p className="text-muted-foreground text-[12px]">Los últimos registros publicados se listan abajo.</p>
                  ) : (
                    <>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <p className="text-[12px] font-semibold">Atendidos con evidencia incompleta</p>
                        <Link href={rol === 'supervisor' ? '/revision-reportes' : '/revision-reportes?tab=todos'} className="text-primary text-[12px] underline">
                          {rol === 'supervisor' ? 'Revisión de reportes' : 'Revisión del contrato'}
                        </Link>
                      </div>
                      {(d.incompletos as any[]).length === 0 && <p className="text-muted-foreground text-[12.5px]">Ninguno.</p>}
                      {(d.incompletos as any[]).map((x) => (
                        <div key={x.item_id} className="flex items-center justify-between gap-2 py-0.5 text-[12.5px]">
                          <span className="truncate">{x.pci} · Ítem {x.item} · Falta {(x.faltan as string[]).map(nombreFase).join(', ')}</span>
                          <Link href={`/revision-reportes?tab=${rol === 'supervisor' ? 'por_validar' : 'todos'}&item=${x.item_id}`}><Button size="sm" variant="outline"><Eye className="size-3.5" />Revisar</Button></Link>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
          {rol === 'visor' && (
            <Card>
              <CardHeader><CardTitle>Últimos registros publicados</CardTitle><CardDescription>Lo publicado por SERVICON; abre el ítem para revisarlo.</CardDescription></CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="text-muted-foreground text-[11.5px]"><tr className="border-b border-border">
                    <th className="py-2 text-left font-medium">PCI</th><th className="text-left font-medium">Ítem</th><th className="text-left font-medium">Descripción</th>
                    <th className="text-left font-medium">Publicado</th><th className="text-left font-medium">Estado</th><th />
                  </tr></thead>
                  <tbody>
                    {(d.ultimos_publicados as any[]).length === 0 && <tr><td colSpan={6} className="text-muted-foreground py-4 text-center">Sin publicaciones.</td></tr>}
                    {(d.ultimos_publicados as any[]).map((x) => (
                      <tr key={x.item_id} className="even:bg-secondary/40 border-b border-border/60">
                        <td className="py-1.5">{x.pci}</td><td>{x.item}</td><td className="max-w-md truncate" title={x.descripcion}>{x.descripcion ?? '—'}</td>
                        <td className="whitespace-nowrap">{x.publicado_at ? fmtDate(x.publicado_at) : '—'}</td>
                        <td><Badge variant={x.estado === 'Conforme' ? 'success' : x.estado === 'Por revisar' ? 'info' : 'warning'}>{x.estado}</Badge></td>
                        <td className="text-right"><Link href={`/pci/${x.pci_id}/item/${x.item_id}`} className="text-primary text-[12.5px] font-semibold whitespace-nowrap">Ver ítem ›</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
const ESTADO_PLAN: Record<string, [string, string]> = {
  programado: ['Programado', 'bg-info/10 text-info'], en_curso: ['En ejecución', 'bg-info/10 text-info'], por_validar: ['Por validar', 'bg-warning/15 text-warning'],
  ejecutado: ['Ejecutado', 'bg-success/12 text-success'], suspendido: ['Suspendido', 'bg-destructive/10 text-destructive'],
}

function PestanaMr({ rol, f, fijar, datos: d, cargando, error, cuadrillas, supervisores, actividades, contrato, buscar = '' }: {
  rol: Rol; f: any; fijar: (c: any) => void; datos: any; cargando: boolean; error: unknown
  cuadrillas: any[]; supervisores: { id: string; nombre: string }[]; actividades: any[]; contrato: string; buscar?: string
}) {
  // Búsqueda de actividad o progresiva: acota las tablas, no los totales del período
  const b = buscar.trim().toLowerCase()
  const coincide = (...t: any[]) => !b || t.filter((x) => x != null).join(' ').toLowerCase().includes(b)
  const u = d?.unidad ? ` ${d.unidad}` : ''
  const homogeneo = !!d?.homogeneo
  const programado = Number(d?.programado ?? 0)
  const ejecutado = Number(d?.ejecutado ?? 0)
  const avance = programado > 0 ? (100 * ejecutado) / programado : null
  const rendimiento = d?.jornadas > 0 ? ejecutado / Number(d.jornadas) : null
  const maxDia = Math.max(1, ...((d?.por_dia ?? []) as any[]).flatMap((x) => [Number(x.programado), Number(x.ejecutado)]))
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <Filtro etiqueta="Fecha inicial"><Input type="date" value={f.desde} max={f.hasta} onChange={(e) => fijar({ desde: e.target.value })} className="h-9" /></Filtro>
          <Filtro etiqueta="Fecha final"><Input type="date" value={f.hasta} min={f.desde} onChange={(e) => fijar({ hasta: e.target.value })} className="h-9" /></Filtro>
          <Filtro etiqueta="Cuadrilla">
            <SelectSimple valor={f.crew} alCambiar={(v) => fijar({ crew: v })} todos={rol === 'supervisor' ? 'Todas las asignadas' : 'Todas'}
              opciones={cuadrillas.map((c) => ({ v: c.id, t: `${c.code} · ${c.name}` }))} />
          </Filtro>
          {(rol === 'admin' || rol === 'residente') && (
            <Filtro etiqueta="Supervisor">
              <SelectSimple valor={f.sup} alCambiar={(v) => fijar({ sup: v })} todos="Todos" opciones={supervisores.map((s) => ({ v: s.id, t: s.nombre }))} />
            </Filtro>
          )}
          <Filtro etiqueta="Actividad" className="min-w-56">
            <SelectSimple valor={f.act} alCambiar={(v) => fijar({ act: v, unit: '' })} todos="Todas (conteo por actividad)"
              opciones={actividades.map((a: any) => ({ v: a.id, t: `${a.name}${a.units?.symbol ? ` (${a.units.symbol})` : ''}` }))} />
          </Filtro>
          <Filtro etiqueta="Unidad">
            <SelectSimple valor={f.unit} alCambiar={(v) => fijar({ unit: v })} todos="Según la actividad"
              opciones={[...new Map(actividades.filter((a: any) => a.unit_id && (!f.act || a.id === f.act)).map((a: any) => [a.unit_id, a.units?.symbol ?? '—'])).entries()].map(([v, t]) => ({ v, t }))} />
          </Filtro>
          {rol === 'visor' && (
            <Filtro etiqueta="Contrato autorizado"><p className="flex h-9 items-center rounded-md border border-border px-3 text-[13px]">{contrato}</p></Filtro>
          )}
        </CardContent>
      </Card>
      <Errores error={error} />

      {cargando ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <SkeletonKpi key={i} />)}</div>
      ) : d && (homogeneo ? (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard index={0} label="Programado" value={`${fmtNumber(programado, 2)}${u}`} icon={CalendarDays} tone="primary" />
            <StatCard index={1} label="Ejecutado reportado" value={`${fmtNumber(ejecutado, 2)}${u}`} icon={CheckCircle2} tone="success" hint="partes enviados y validados (sin borradores)" />
            <StatCard index={2} label="Saldo" value={`${fmtNumber(Math.max(programado - ejecutado, 0), 2)}${u}`} icon={Clock} tone="warning" />
            {/* Ronda 6 (MR-03): es el avance del metrado (ejecutado/programado), no el de partidas culminadas */}
            <StatCard index={3} label="Avance físico (metrado)" value={avance == null ? 'Sin registros' : `${fmtNumber(avance, 1)} %`} icon={Target} tone="info" hint="ejecutado ÷ programado, en una sola unidad" />
          </div>
          <p className="bg-info/[0.07] text-info flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] font-semibold"><Info className="size-3.5" />Filtro homogéneo: una actividad y unidad ({d.unidad ?? '—'}).</p>
          <div className="bg-card flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border px-4 py-2.5 text-[13px]">
            <span className="flex items-center gap-1.5"><Gauge className="size-4" />Rendimiento real: <strong>{rendimiento == null ? 'Sin jornadas' : `${fmtNumber(rendimiento, 1)}${u}/jornada`}</strong></span>
            <span className="flex items-center gap-1.5"><Target className="size-4" />Referencia: <strong>{d.referencia == null ? 'Sin rendimiento configurado' : `${fmtNumber(Number(d.referencia), 1)}${u}/jornada`}</strong></span>
            <span className="flex items-center gap-1.5"><Ruler className="size-4" />Unidad homogénea: <strong>{d.unidad ?? '—'}</strong></span>
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Programado vs. ejecutado por día</CardTitle>
                <CardDescription>Unidad: {d.unidad ?? '—'}.</CardDescription>
              </CardHeader>
              <CardContent>
                {(d.por_dia as any[]).length === 0 && <p className="text-muted-foreground py-10 text-center text-[12.5px]">El detalle por día se muestra para rangos de hasta 62 días. Acorta las fechas para verlo.</p>}
                <div className="flex h-44 items-end gap-3 overflow-x-auto pb-1">
                  {(d.por_dia as any[]).map((x) => (
                    <div key={x.fecha} className="flex min-w-14 flex-1 flex-col items-center gap-1">
                      <div className="flex h-36 items-end gap-1">
                        {([['programado', 'bg-primary', undefined], ['ejecutado', '', VERDE]] as const).map(([k, cls, color]) => (
                          <div key={k} className="flex h-full w-7 flex-col items-center justify-end">
                            {Number(x[k]) > 0 && <span className="mb-0.5 text-[8.5px] leading-none tabular-nums">{fmtMetrado(Number(x[k]))}</span>}
                            <div className={cn('w-4 rounded-t', cls)} style={{ height: `${(88 * Number(x[k])) / maxDia}%`, background: color }} title={`${k === 'programado' ? 'Programado' : 'Ejecutado'} ${x[k]}`} />
                          </div>
                        ))}
                      </div>
                      <span className="text-muted-foreground text-[10.5px]">{fmtDate(x.fecha).slice(0, 5)}</span>
                    </div>
                  ))}
                </div>
                <p className="text-muted-foreground mt-2 flex items-center gap-4 text-[11.5px]">
                  <span className="flex items-center gap-1.5"><span className="bg-primary size-2.5 rounded-sm" />Programado</span>
                  <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: VERDE }} />Ejecutado</span>
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-border p-2 text-center text-[12px]">
                  <p className="text-muted-foreground col-span-3 text-left text-[11.5px] font-semibold">Totales del período</p>
                  <p><span className="text-muted-foreground block">Programado</span><strong>{fmtNumber(programado, 2)}{u}</strong></p>
                  <p><span className="text-muted-foreground block">Ejecutado</span><strong style={{ color: VERDE }}>{fmtNumber(ejecutado, 2)}{u}</strong></p>
                  <p><span className="text-muted-foreground block">Saldo</span><strong style={{ color: NARANJA }}>{fmtNumber(Math.max(programado - ejecutado, 0), 2)}{u}</strong></p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Avance</CardTitle></CardHeader>
              <CardContent>
                <Dona a={ejecutado} b={Math.max(programado - ejecutado, 0)} centro={avance == null ? '—' : `${fmtNumber(avance, 0)} %`}
                  etiquetaA={`${fmtMetrado(ejecutado)}${u} ejecutados`} etiquetaB={`${fmtMetrado(Math.max(programado - ejecutado, 0))}${u} saldo`} />
                <div className="mt-4 space-y-1.5 border-t border-border pt-3 text-[13px]">
                  <p className="font-semibold">Evidencia</p>
                  <p className="flex justify-between"><span>{fmtNumber(d.partes_publicados)} reportes publicados</span><Badge variant="success">{fmtNumber(d.partes_publicados)}</Badge></p>
                  <p className="flex justify-between"><span>{fmtNumber(d.observaciones_abiertas)} {Number(d.observaciones_abiertas) === 1 ? 'observación abierta' : 'observaciones abiertas'}</span><Badge variant="warning">{fmtNumber(d.observaciones_abiertas)}</Badge></p>
                  <Link href={rol === 'visor' ? '/revision' : '/observaciones'} className="text-primary flex items-center gap-1 pt-1 text-[12.5px] font-semibold">Ver observaciones <ArrowRight className="size-3.5" /></Link>
                </div>
              </CardContent>
            </Card>
          </div>
          {(d.por_cuadrilla as any[]).length > 0 && (
            <Card>
              <CardHeader><CardTitle>Avance por cuadrilla</CardTitle></CardHeader>
              <CardContent>
                <Apiladas filas={(d.por_cuadrilla as any[]).map((c) => ({
                  etiqueta: c.cuadrilla, a: Number(c.ejecutado), b: Number(c.saldo), total: Number(c.programado),
                  texto: `${fmtMetrado(Number(c.ejecutado))} / ${fmtMetrado(Number(c.programado))}${u}`,
                }))} />
                <Leyenda a="Ejecutado" b="Saldo" />
              </CardContent>
            </Card>
          )}
          {rol !== 'visor' && (d.por_cuadrilla as any[]).length > 0 && (
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <Card>
                <CardHeader><CardTitle>Detalle de programación por cuadrilla</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-[13px] tabular-nums [&_th]:whitespace-nowrap">
                    <thead className="bg-primary text-primary-foreground text-[11.5px]"><tr>
                      <th className="px-2 py-2 text-left font-medium">Cuadrilla</th><th className="px-2 text-right font-medium">Programado ({d.unidad ?? '—'})</th>
                      <th className="px-2 text-right font-medium">Ejecutado ({d.unidad ?? '—'})</th><th className="px-2 text-right font-medium">Saldo ({d.unidad ?? '—'})</th><th className="px-2 text-right font-medium">Avance</th>
                    </tr></thead>
                    <tbody>
                      {(d.por_cuadrilla as any[]).map((c) => (
                        <tr key={c.crew_id} className="even:bg-secondary/40 border-b border-border/60">
                          <td className="px-2 py-1.5">{c.cuadrilla}</td><td className="px-2 text-right">{fmtNumber(Number(c.programado), 2)}</td>
                          <td className="px-2 text-right" style={{ color: VERDE }}>{fmtNumber(Number(c.ejecutado), 2)}</td>
                          <td className="px-2 text-right" style={{ color: NARANJA }}>{fmtNumber(Number(c.saldo), 2)}</td><td className="px-2 text-right">{pct(c.avance)}</td>
                        </tr>
                      ))}
                      <tr className="bg-primary/[0.07] font-bold">
                        <td className="px-2 py-1.5">Total</td><td className="px-2 text-right">{fmtNumber(programado, 2)}</td>
                        <td className="px-2 text-right" style={{ color: VERDE }}>{fmtNumber(ejecutado, 2)}</td>
                        <td className="px-2 text-right" style={{ color: NARANJA }}>{fmtNumber(Math.max(programado - ejecutado, 0), 2)}</td>
                        <td className="px-2 text-right">{avance == null ? '—' : `${fmtNumber(avance, 0)} %`}</td>
                      </tr>
                    </tbody>
                  </table>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Control de ejecución</CardTitle></CardHeader>
                <CardContent className="space-y-2.5 text-[13px]">
                  <p className="flex items-center gap-2"><Layers className="text-muted-foreground size-4" /><strong>Actividad:</strong> {actividades.find((a: any) => a.id === f.act)?.name ?? ((d.por_actividad ?? []) as any[]).find((x) => x.activity_id === f.act)?.actividad ?? '—'}</p>
                  <p className="flex items-center gap-2"><Ruler className="text-muted-foreground size-4" /><strong>Unidad:</strong> {d.unidad ?? '—'}</p>
                  <p className="flex items-center gap-2"><FileText className="text-muted-foreground size-4" /><strong>Observaciones:</strong> {fmtNumber(d.observaciones_abiertas)} abiertas
                    <Link href="/observaciones" className="border-primary/40 text-primary ml-auto flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-semibold"><Eye className="size-3.5" />Ver detalle</Link></p>
                  <p className="flex items-center gap-2"><Database className="text-muted-foreground size-4" /><strong>Fuentes:</strong> Programación y reporte digital</p>
                  <p className="text-muted-foreground flex items-center gap-2"><Gauge className="size-4" />Rendimiento comparado por actividad y unidad.</p>
                </CardContent>
              </Card>
            </div>
          )}
          <Card>
            <CardHeader><CardTitle>Detalle de programación</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-[13px] tabular-nums [&_td]:px-1.5 [&_th]:px-1.5 [&_th]:whitespace-nowrap">
                <thead className="text-muted-foreground text-[11.5px]">
                  <tr className="border-b border-border">
                    <th className="py-2 text-left font-medium">Fecha</th><th className="text-left font-medium">Cuadrilla</th>
                    <th className="text-left font-medium">Sector</th><th className="text-left font-medium">Progresiva</th>
                    <th className="text-right font-medium">Programado</th><th className="text-right font-medium">Ejecutado</th>
                    <th className="text-right font-medium">Saldo</th>
                    <th className="pl-3 text-left font-medium">Estado</th><th className="text-left font-medium">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {(d.detalle as any[]).filter((x) => coincide(x.cuadrilla, x.sector, fmtProgresiva(x.prog_inicio), fmtProgresiva(x.prog_fin), x.prog_inicio)).map((x) => (
                    <tr key={x.plan_item_id} className="even:bg-secondary/40 border-b border-border/60">
                      <td className="py-2">{fmtDate(x.fecha)}</td><td>{x.cuadrilla}</td><td>{x.sector ?? '—'}</td>
                      <td>{fmtProgresiva(x.prog_inicio)} – {fmtProgresiva(x.prog_fin)}</td>
                      <td className="text-right">{fmtNumber(Number(x.programado), 2)}{u}</td>
                      <td className="text-right" style={{ color: VERDE }}>{fmtNumber(Number(x.ejecutado), 2)}{u}</td>
                      <td className="text-right" style={{ color: NARANJA }}>{fmtNumber(Number(x.saldo), 2)}{u}</td>
                      <td className="pl-3"><span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap', ESTADO_PLAN[x.estado]?.[1] ?? 'bg-secondary text-muted-foreground')}>● {ESTADO_PLAN[x.estado]?.[0] ?? x.estado}</span></td>
                      <td><Link href={`/programacion?fecha=${x.fecha}`} className="text-primary flex items-center gap-1 text-[12.5px] font-semibold whitespace-nowrap">Ver detalle <ArrowRight className="size-3.5" /></Link></td>
                    </tr>
                  ))}
                  {(d.detalle as any[]).length > 0 && (
                    <tr className="bg-primary/[0.07] font-bold">
                      <td className="py-2">TOTAL</td><td /><td /><td />
                      <td className="text-right">{fmtNumber(programado, 2)}{u}</td>
                      <td className="text-right" style={{ color: VERDE }}>{fmtNumber(ejecutado, 2)}{u}</td>
                      <td className="text-right" style={{ color: NARANJA }}>{fmtNumber(Math.max(programado - ejecutado, 0), 2)}{u}</td>
                      <td /><td />
                    </tr>
                  )}
                </tbody>
              </table>
              {(d.detalle as any[]).length === 0 && <p className="text-muted-foreground py-6 text-center text-[13px]">Sin programación de esta actividad en el período.</p>}
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard index={0} label="Actividades" value={Number(d.actividades)} icon={Layers} tone="primary" />
            <StatCard index={1} label="Culminadas" value={Number(d.culminadas)} icon={CheckCircle2} tone="success" />
            <StatCard index={2} label="Pendientes" value={Number(d.actividades) - Number(d.culminadas)} icon={Clock} tone="warning" />
            <StatCard index={3} label="Cumplimiento por partidas" hint="culminadas ÷ actividades; no mide metrado" value={Number(d.actividades) > 0 ? `${fmtNumber((100 * Number(d.culminadas)) / Number(d.actividades), 1)} %` : 'Sin registros'} icon={Target} tone="info" />
          </div>
          <div className="text-muted-foreground flex items-center gap-2 rounded-lg bg-info/[0.07] px-3.5 py-2.5 text-[12.5px]">
            <Database className="text-info size-4 shrink-0" />
            Selección heterogénea: se cuentan actividades y se detalla cada una con su unidad. Elige una actividad para ver programado, ejecutado y saldo.
          </div>
          <Card>
            <CardHeader><CardTitle>Detalle de actividades</CardTitle></CardHeader>
            <CardContent>
              {/* Ronda 7 (MR-03, Residente en vertical): en pantallas angostas cada actividad es una
                  ficha con sus cuatro cifras rotuladas; las cabeceras ya no quedan pegadas */}
              <ul className="space-y-2 sm:hidden">
                {(d.por_actividad as any[]).filter((x) => coincide(x.actividad, x.codigo, x.unidad)).map((x) => (
                  <li key={`${x.activity_id}-${x.unidad}`}>
                    <button type="button" onClick={() => fijar({ act: x.activity_id })}
                      className="hover:bg-primary/[0.06] w-full rounded-lg border border-border px-3 py-2.5 text-left">
                      <span className="block text-[13.5px] font-medium leading-snug">{x.actividad}</span>
                      <span className="text-muted-foreground block text-[12px]">Unidad: {x.unidad ?? '—'}</span>
                      <span className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px] tabular-nums">
                        <span><span className="text-muted-foreground block text-[11px]">Programado</span>{fmtNumber(Number(x.programado), 2)} {x.unidad ?? ''}</span>
                        <span><span className="text-muted-foreground block text-[11px]">Ejecutado</span><span style={{ color: VERDE }}>{fmtNumber(Number(x.ejecutado), 2)} {x.unidad ?? ''}</span></span>
                        <span><span className="text-muted-foreground block text-[11px]">Saldo</span><span style={{ color: NARANJA }}>{fmtNumber(Number(x.saldo), 2)} {x.unidad ?? ''}</span></span>
                        <span><span className="text-muted-foreground block text-[11px]">Avance</span>{pct(x.avance)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[600px] text-[13px] tabular-nums">
                <thead className="text-muted-foreground text-[11.5px]">
                  <tr className="border-b border-border">
                    <th className="py-2 pr-3 text-left font-medium">Actividad</th><th className="px-2 text-left font-medium">Unidad</th>
                    <th className="px-2 text-right font-medium">Programado</th><th className="px-2 text-right font-medium">Ejecutado</th>
                    <th className="px-2 text-right font-medium">Saldo</th><th className="pl-2 text-right font-medium">Avance</th>
                  </tr>
                </thead>
                <tbody>
                  {(d.por_actividad as any[]).filter((x) => coincide(x.actividad, x.codigo, x.unidad)).map((x) => (
                    <tr key={`${x.activity_id}-${x.unidad}`} onClick={() => fijar({ act: x.activity_id })}
                      className="even:bg-secondary/40 hover:bg-primary/[0.06] cursor-pointer border-b border-border/60">
                      <td className="py-2 pr-3">{x.actividad}</td><td className="px-2">{x.unidad ?? '—'}</td>
                      <td className="px-2 text-right">{fmtNumber(Number(x.programado), 2)}</td>
                      <td className="px-2 text-right" style={{ color: VERDE }}>{fmtNumber(Number(x.ejecutado), 2)}</td>
                      <td className="px-2 text-right" style={{ color: NARANJA }}>{fmtNumber(Number(x.saldo), 2)}</td>
                      <td className="pl-2 text-right whitespace-nowrap">{pct(x.avance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {(d.por_actividad as any[]).length === 0 && <p className="text-muted-foreground py-6 text-center text-[13px]">Sin programación MR en el período.</p>}
            </CardContent>
          </Card>
          {(d.no_programadas as any[]).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Ejecutado no programado</CardTitle>
                <CardDescription>Se informa aparte: no entra en el denominador del avance.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-[13px]">
                {(d.no_programadas as any[]).map((x, i) => (
                  <p key={i} className="flex justify-between"><span>{x.actividad}</span><strong className="tabular-nums">{fmtNumber(Number(x.ejecutado), 2)} {x.unidad ?? ''}</strong></p>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      ))}
    </div>
  )
}
