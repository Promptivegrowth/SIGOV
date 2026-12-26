'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Map as MLMap } from 'maplibre-gl'
import {
  MessageSquareWarning, Download, Search, X, CalendarPlus, CircleCheck, Undo2, FileSpreadsheet, ImageDown, Trash2, ClipboardCheck, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { EmptyState } from '@/components/shared/misc'
import { ImageViewer } from '@/components/shared/image-viewer'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input, Textarea } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, SheetContent } from '@/components/ui/dialog'
import { SkeletonTable } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/forms/form-dialog'
import { DialogoMotivo } from '@/components/shared/dialogo-motivo'
import { ProgramarObservacion } from '@/components/observaciones/programar-observacion'
import { RegistrarObservacion } from '@/components/observaciones/registrar-observacion'
import { codigoDeLado, etiquetaDeLado } from '@/lib/lados'
import { descargarExcel, descargarPdf, type ReportMeta } from '@/lib/reports'
import { cn, fmtDate, fmtNumber, fmtMetrado, toISODate } from '@/lib/utils'
import type { MapCanvasHandle } from '@/components/mapa/map-canvas'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

const MapCanvas = dynamic(() => import('@/components/mapa/map-canvas').then((m) => m.MapCanvas), { ssr: false })

/**
 * Observaciones de campo (videos de Elvis del 14/10 y 26/10).
 *
 * Lo que el jefe de cuadrilla o el supervisor registran en la vía y no está
 * en el inventario —un desmonte, basura, una señal caída— con su tipo de
 * actividad, progresiva o intervalo, metrado y fotos. Aquí se ven en el mapa
 * y en la lista (por kilómetro), se filtran por tipo de actividad, el
 * supervisor las jala a la programación y se exportan a Excel y PDF con la
 * foto de referencia, y el mapa como imagen.
 */

const ESTADOS = {
  pendiente: { label: 'Pendiente', color: '#D92D20', variant: 'danger' },
  programada: { label: 'Programada', color: '#C98A00', variant: 'warning' },
  atendida: { label: 'Atendida', color: '#0B8637', variant: 'success' },
} as const
type Estado = keyof typeof ESTADOS

/** Las de antes del 26/10 no tienen tipo de actividad. */
const SIN_TIPO = 'Sin tipo de actividad'
const categoriaDe = (o: any): string => o.activity_category ?? SIN_TIPO
const tramoDe = (o: any) => (o.section_numero ? `Tramo ${o.section_numero}` : (o.section_code ?? '-'))
const kmDe = (o: any) => (o.progresiva_txt ? o.progresiva_txt + (o.progresiva_fin_txt && o.progresiva_fin_m !== o.progresiva_m ? ' → ' + o.progresiva_fin_txt : '') : null)
// Ronda 6 (OBS-01): el metrado tal como se guardó (0,50 m² no es «1 m²»)
const metradoDe = (o: any) => (o.metrado != null ? `${fmtMetrado(o.metrado)}${o.unit_symbol ? ' ' + o.unit_symbol : ''}` : null)

export function ObservacionesClient() {
  const { service, can, profile, role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const mapaRef = React.useRef<MapCanvasHandle>(null)
  const [mapa, setMapa] = React.useState<MLMap | null>(null)
  const [estado, setEstado] = React.useState<Estado | 'todas'>('pendiente')
  const [tramo, setTramo] = React.useState('todos')
  const [categoria, setCategoria] = React.useState('todas')
  // Filtros combinables (REV3-OBS-39)
  const [sector, setSector] = React.useState('todos')
  const [actividad, setActividad] = React.useState('todas')
  const [autor, setAutor] = React.useState('todos')
  const [desde, setDesde] = React.useState('')
  const [hasta, setHasta] = React.useState('')
  const [q, setQ] = React.useState('')
  const [abierta, setAbierta] = React.useState<any | null>(null)
  const [elegida, setElegida] = React.useState<string | null>(null)
  const [exportando, setExportando] = React.useState<string | null>(null)

  const datos = useQuery({
    queryKey: ['observaciones-campo', service.id],
    queryFn: async () => {
      const { data, error } = await sb.from('v_observaciones_campo').select('*')
        .eq('service_id', service.id).order('created_at', { ascending: false }).limit(2000)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })

  const todas = datos.data ?? []
  const tramos = React.useMemo(() => {
    const m = new Map<string, string>()
    for (const o of todas) if (o.section_id) m.set(o.section_id, tramoDe(o))
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [todas])

  const enEstado = React.useMemo(() => todas.filter((o) => estado === 'todas' || o.estado === estado), [todas, estado])
  // Por tipo de actividad: alcantarillas, muros, puentes, berma… (Elvis, 26/10)
  const categorias = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const o of enEstado) m.set(categoriaDe(o), (m.get(categoriaDe(o)) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => (a[0] === SIN_TIPO ? 1 : b[0] === SIN_TIPO ? -1 : a[0].localeCompare(b[0])))
  }, [enEstado])

  const opciones = React.useMemo(() => ({
    sectores: [...new Set(todas.map((o) => o.sector_code).filter(Boolean))].sort() as string[],
    actividades: [...new Map(todas.filter((o) => o.activity_code).map((o) => [o.activity_code, `${o.activity_code} · ${o.activity_name}`])).entries()].sort(),
    autores: [...new Set(todas.map((o) => o.created_by_name).filter(Boolean))].sort() as string[],
  }), [todas])

  // Sugerencias del buscador: actividades, tramos, km, cuadrillas y autores de las observaciones cargadas
  const sugerenciasObs = React.useMemo(() => sugerir((datos.data ?? []).flatMap((o: any) => [o.activity_name, o.activity_code, o.section_name, o.progresiva_txt, o.crew_name, o.created_by_name, o.sector_code])), [datos.data])

  const visibles = React.useMemo(() => {
    const t = q.trim().toLowerCase()
    return enEstado
      .filter((o) =>
        (tramo === 'todos' || o.section_id === tramo) &&
        (categoria === 'todas' || categoriaDe(o) === categoria) &&
        (sector === 'todos' || o.sector_code === sector) &&
        (actividad === 'todas' || o.activity_code === actividad) &&
        (autor === 'todos' || o.created_by_name === autor) &&
        (!desde || (o.observado_on ?? '') >= desde) &&
        (!hasta || (o.observado_on ?? '') <= hasta) &&
        (!t || [o.descripcion, o.section_name, o.progresiva_txt, o.crew_name, o.created_by_name, o.activity_name, o.activity_code, o.sector_code]
          .filter(Boolean).some((v: string) => v.toLowerCase().includes(t))))
      // Por tramo y kilómetro, como se recorre la vía
      .sort((a, b) => (a.section_code ?? '~').localeCompare(b.section_code ?? '~') || (a.progresiva_m ?? 1e12) - (b.progresiva_m ?? 1e12))
  }, [enEstado, tramo, categoria, sector, actividad, autor, desde, hasta, q])

  const cuantas = (e: Estado | 'todas') => todas.filter((o) => e === 'todas' || o.estado === e).length

  // ── El mapa ──────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!mapa) return
    const fc = {
      type: 'FeatureCollection',
      // Un marcador por punto aunque tenga varias actividades (REV3-OBS-34):
      // el color de la más atrasada y más grande cuantas más tenga
      features: [...visibles.filter((o) => o.lat != null && o.lng != null)
        .reduce((m, o) => m.set(o.punto_id ?? o.id, [...(m.get(o.punto_id ?? o.id) ?? []), o]), new Map<string, any[]>()).values()]
        .map((grupo) => {
          const o = grupo.find((x: any) => x.estado === 'pendiente') ?? grupo.find((x: any) => x.estado === 'programada') ?? grupo[0]
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [o.lng, o.lat] },
            properties: { id: o.id, n: grupo.length, ids: grupo.map((x: any) => x.id).join(','), color: ESTADOS[o.estado as Estado]?.color ?? '#5E6B7E' },
          }
        }),
    }
    if (!mapa.getSource('src-obs')) {
      mapa.addSource('src-obs', { type: 'geojson', data: fc as any })
      // El halo de la elegida en la lista
      mapa.addLayer({
        id: 'l-obs-sel', type: 'circle', source: 'src-obs', filter: ['==', ['get', 'id'], ''],
        paint: { 'circle-color': '#014B97', 'circle-opacity': 0.35, 'circle-radius': 22 },
      })
      mapa.addLayer({
        id: 'l-obs', type: 'circle', source: 'src-obs',
        paint: {
          'circle-color': ['get', 'color'],
          // «zoom» solo puede ir en un interpolate de primer nivel (MapLibre):
          // el extra por cantidad se suma en cada parada
          'circle-radius': ['interpolate', ['linear'], ['zoom'],
            7, ['+', 5, ['*', 2, ['-', ['get', 'n'], 1]]],
            12, ['+', 9, ['*', 2, ['-', ['get', 'n'], 1]]],
            16, ['+', 13, ['*', 2, ['-', ['get', 'n'], 1]]]],
          'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff',
        },
      })
      mapa.on('click', 'l-obs', (e) => {
        const id = e.features?.[0]?.properties?.id
        const o = (qc.getQueryData(['observaciones-campo', service.id]) as any[] | undefined)?.find((x) => x.id === id)
        if (o) { setElegida(o.id); setAbierta(o) }
      })
      mapa.on('mouseenter', 'l-obs', () => { mapa.getCanvas().style.cursor = 'pointer' })
      mapa.on('mouseleave', 'l-obs', () => { mapa.getCanvas().style.cursor = '' })
    } else {
      ;(mapa.getSource('src-obs') as any).setData(fc)
    }
    const pts = fc.features.map((f) => f.geometry.coordinates)
    if (pts.length) {
      const lngs = pts.map((c) => c[0]); const lats = pts.map((c) => c[1])
      mapaRef.current?.fitTo([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], 70)
    }
  }, [mapa, visibles, qc, service.id])

  React.useEffect(() => {
    if (mapa?.getLayer('l-obs-sel')) mapa.setFilter('l-obs-sel', ['in', elegida ?? '-', ['get', 'ids']])
  }, [mapa, elegida, visibles])

  // Tocar una de la lista lleva el mapa a ese punto (Elvis, 26/10)
  const elegir = (o: any) => {
    setElegida(o.id)
    if (o.lat != null && o.lng != null) mapaRef.current?.flyTo(o.lng, o.lat, 15)
    setAbierta(o)
  }

  // Ronda 6 (OBS-02): el enlace «OBS-000NN» de la grilla (?id=) abre esa ficha exacta,
  // en el estado que tenga (Programada, Atendida…), no el listado de Pendientes
  const params = useSearchParams()
  const idPedido = params.get('id')
  const yaAbierto = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (!idPedido || yaAbierto.current === idPedido || !datos.data) return
    const o = datos.data.find((x: any) => x.id === idPedido)
    if (!o) return
    yaAbierto.current = idPedido
    setEstado('todas')
    elegir(o)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idPedido, datos.data])

  const refrescar = () => qc.invalidateQueries({ queryKey: ['observaciones-campo'] })
  const [registrando, setRegistrando] = React.useState(false)
  const [quitarDeLista, setQuitarDeLista] = React.useState<any | null>(null)

  const cambiarEstado = async (o: any, nuevo: Estado, nota?: string) => {
    const { error } = await sb.from('observaciones_campo')
      .update({ estado: nuevo, ...(nota != null ? { nota_atencion: nota || null } : {}), version: o.version } as any).eq('id', o.id)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success(nuevo === 'atendida' ? 'Observación atendida' : nuevo === 'programada' ? 'Observación programada' : 'Observación pendiente otra vez')
    refrescar()
    setAbierta(null)
  }

  // ── Exportar (Elvis, 26/10) ─────────────────────────────────────────
  const filtroLegible = [
    estado === 'todas' ? 'Todas' : ESTADOS[estado].label + 's',
    categoria !== 'todas' && categoria,
    tramo !== 'todos' && tramos.find(([id]) => id === tramo)?.[1],
  ].filter(Boolean).join(' · ')

  const meta = (): ReportMeta => ({
    titulo: 'Observaciones de campo',
    subtitulo: filtroLegible,
    servicio: service.name,
    cliente: (service as any).client_name,
    contrato: (service as any).contract_code,
    periodo: `Al ${fmtDate(new Date())}`,
    generadoPor: profile.full_name ?? '',
    filtros: filtroLegible || undefined,
    registros: visibles.length,
    tramo: tramo !== 'todos' ? tramos.find(([id]) => id === tramo)?.[1] ?? null : null,
  })

  /** La primera foto de cada una, firmada: va en la última columna. */
  const fotosDeLaLista = async () => {
    const rutas = visibles.map((o) => (o.fotos ?? [])[0] ?? null)
    const conRuta = rutas.filter(Boolean) as string[]
    if (!conRuta.length) return rutas.map(() => null)
    const { data } = await sb.storage.from('evidencias').createSignedUrls(conRuta, 3600)
    const porRuta = new Map((data ?? []).map((f) => [f.path, f.signedUrl]))
    return rutas.map((r) => (r ? porRuta.get(r) ?? null : null))
  }

  const filas = () => visibles.map((o, i) => ({
    n: i + 1,
    codigo: o.codigo ?? '-',
    sector: o.sector_code ?? '-',
    tramo: tramoDe(o),
    prog_ini: o.progresiva_txt ?? '-',
    prog_fin: o.progresiva_fin_txt && o.progresiva_fin_m !== o.progresiva_m ? o.progresiva_fin_txt : '-',
    lado: o.side ? etiquetaDeLado(o.side) : '-',
    tipo: o.activity_category ?? '-',
    cod_act: o.activity_code ?? '-',
    actividad: o.activity_name ?? '-',
    actividad_cod: [o.activity_code, o.activity_name].filter(Boolean).join(' · ') || '-',
    observacion: o.descripcion,
    metrado: o.metrado != null ? Number(o.metrado) : '-',
    unidad: o.unit_symbol ?? '-',
    metrado_txt: metradoDe(o) ?? '-',
    estado: ESTADOS[o.estado as Estado]?.label ?? o.estado,
    fecha: fmtDate(o.observado_on),
    registro: [o.created_by_name, o.crew_name].filter(Boolean).join(' · '),
    // En el PDF: cuándo y quién lo registró (OBS 9)
    registro_pdf: [fmtDate(o.observado_on), o.created_by_name].filter(Boolean).join('\n'),
    foto: '',
  }))

  const exportarExcel = async () => {
    setExportando('excel')
    try {
      await descargarExcel('SIGOV_OBSERVACIONES_' + toISODate(new Date()), meta(), [{
        name: 'Observaciones',
        // El orden del consolidado (REV3-OBS-40); varias actividades de un
        // punto salen en filas propias, con la misma ubicación
        columns: [
          { header: 'ID', key: 'codigo', width: 11 },
          { header: 'Fecha de registro', key: 'fecha', width: 12 },
          { header: 'Tramo', key: 'tramo', width: 10 },
          { header: 'Sector', key: 'sector', width: 9 },
          { header: 'Tipo de actividad', key: 'tipo', width: 22 },
          { header: 'Código', key: 'cod_act', width: 13 },
          { header: 'Actividad', key: 'actividad', width: 34 },
          { header: 'Progresiva inicial', key: 'prog_ini', width: 15 },
          { header: 'Progresiva final', key: 'prog_fin', width: 15 },
          { header: 'Lado', key: 'lado', width: 12 },
          { header: 'Metrado', key: 'metrado', width: 10 },
          { header: 'Unidad', key: 'unidad', width: 8 },
          { header: 'Observación', key: 'observacion', width: 42 },
          { header: 'Estado', key: 'estado', width: 12 },
          { header: 'Registrado por', key: 'registro', width: 24 },
          { header: 'Fotografía de referencia', key: 'foto', width: 23 },
        ],
        rows: filas(),
        fotos: { key: 'foto', urls: await fotosDeLaLista() },
      }])
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo exportar'))
    } finally {
      setExportando(null)
    }
  }

  const exportarPdf = async () => {
    setExportando('pdf')
    try {
      await descargarPdf('SIGOV_OBSERVACIONES_' + toISODate(new Date()), meta(), [
        { header: 'ID', key: 'codigo', width: 17 },
        { header: 'Sector', key: 'sector', width: 13 },
        { header: 'Tramo', key: 'tramo', width: 15 },
        { header: 'Prog. inicial', key: 'prog_ini', width: 15 },
        { header: 'Prog. final', key: 'prog_fin', width: 15 },
        { header: 'Lado', key: 'lado', width: 12 },
        { header: 'Tipo de actividad', key: 'tipo', width: 22 },
        { header: 'Actividad', key: 'actividad_cod', width: 34 },
        { header: 'Registro / registrado por', key: 'registro_pdf', width: 26 },
        // La observación se lleva el ancho que sobra de la hoja horizontal
        { header: 'Observación', key: 'observacion' },
        { header: 'Metrado', key: 'metrado_txt', width: 15 },
        { header: 'Estado', key: 'estado', width: 18 },
        { header: 'Foto', key: 'foto', width: 34 },
      ], filas(), {
        landscape: true,
        fotosEnTabla: { key: 'foto', urls: await fotosDeLaLista() },
        kpis: [
          { label: 'En este reporte', value: fmtNumber(visibles.length) },
          { label: 'Pendientes', value: fmtNumber(cuantas('pendiente')) },
          { label: 'Programadas', value: fmtNumber(cuantas('programada')) },
          { label: 'Atendidas', value: fmtNumber(cuantas('atendida')) },
        ],
      })
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo exportar'))
    } finally {
      setExportando(null)
    }
  }

  /** El mapa con los puntos del filtro, como imagen (Elvis: «exportar mapa»). */
  const exportarMapa = (comoPdf = false) => {
    if (!mapa) return
    setExportando('mapa')
    // El lienzo del mapa solo se puede leer en el cuadro que se acaba de pintar
    mapa.once('render', () => {
      try {
        const lienzo = mapa.getCanvas()
        const banda = 56
        const c = document.createElement('canvas')
        c.width = lienzo.width
        c.height = lienzo.height + banda * 2
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#013266'
        ctx.fillRect(0, 0, c.width, banda)
        // El texto se recorta al ancho del mapa, que puede ser angosto
        const encajar = (t: string, max: number) => {
          let s = t
          while (s.length > 1 && ctx.measureText(s).width > max) s = s.slice(0, -2) + '…'
          return s
        }
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 20px system-ui, sans-serif'
        ctx.fillText(encajar('Observaciones de campo', c.width - 40), 20, 25)
        ctx.font = '13px system-ui, sans-serif'
        ctx.fillText(encajar(service.name, c.width - 40), 20, 45)
        ctx.drawImage(lienzo, 0, banda)
        // La leyenda, abajo
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, banda + lienzo.height, c.width, banda)
        ctx.font = '15px system-ui, sans-serif'
        let x = 20
        const y = banda + lienzo.height + 24
        for (const [k, v] of Object.entries(ESTADOS)) {
          const n = visibles.filter((o) => o.estado === k).length
          if (!n) continue
          ctx.fillStyle = v.color
          ctx.beginPath(); ctx.arc(x + 7, y - 5, 7, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = '#0F1B2D'
          const t = `${v.label}s: ${n}`
          ctx.fillText(t, x + 20, y)
          x += ctx.measureText(t).width + 44
        }
        // El filtro y la fecha, en la segunda línea de la leyenda
        ctx.fillStyle = '#5E6B7E'
        ctx.font = '13px system-ui, sans-serif'
        ctx.fillText(encajar(`${filtroLegible} · ${fmtDate(new Date())} · SIGOV`, c.width - 40), 20, y + 22)
        const png = c.toDataURL('image/png')
        if (comoPdf) {
          // En PDF para presentaciones: la misma imagen, con filtros, leyenda y fecha (REV3-REC-02)
          void import('jspdf').then(({ jsPDF }) => {
            const doc = new jsPDF({ orientation: c.width >= c.height ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
            const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight()
            const k = Math.min((W - 40) / c.width, (H - 40) / c.height)
            doc.addImage(png, 'PNG', (W - c.width * k) / 2, (H - c.height * k) / 2, c.width * k, c.height * k)
            doc.save(`SIGOV_MAPA_OBSERVACIONES_${toISODate(new Date())}.pdf`)
          })
        } else {
          const a = document.createElement('a')
          a.href = png
          a.download = `SIGOV_MAPA_OBSERVACIONES_${toISODate(new Date())}.png`
          a.click()
        }
      } catch (e) {
        toast.error(mensajeAmigable(e, 'No se pudo exportar el mapa'))
      } finally {
        setExportando(null)
      }
    })
    mapa.triggerRepaint()
  }

  return (
    <>
      <PageHeader
        icon={MessageSquareWarning}
        title="Observaciones de campo"
        description="Lo que la cuadrilla o el supervisor encuentran en la vía y no está en el inventario: con su tipo de actividad, progresiva, metrado y fotos, para programarlo."
        actions={
          <>
            {/* TR-08: el Supervisor y el Residente registran en campo como el Jefe */}
            {role !== 'visor' && <SiPuede modulo="observaciones" accion="crear"><Button onClick={() => setRegistrando(true)}><Plus className="size-4" /> Registrar observación</Button></SiPuede>}
            {['supervisor', 'residente', 'admin', 'jefe_cuadrilla'].includes(role) && (
              <Link href="/revision"><Button variant="outline"><MessageSquareWarning className="size-4" /> Observaciones de revisión</Button></Link>
            )}
            {['supervisor', 'residente', 'admin'].includes(role) && (
              <Link href="/revision-reportes"><Button variant="outline"><ClipboardCheck className="size-4" /> {role === 'supervisor' ? 'Revisión de reportes' : 'Revisión del contrato'}</Button></Link>
            )}
            {/* Exportaciones agrupadas: dos por fila en el celular */}
            <span className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <Button variant="outline" onClick={() => exportarMapa(false)} loading={exportando === 'mapa'} disabled={!mapa || !!exportando}>
              <ImageDown className="size-4" /> Mapa PNG
            </Button>
            <Button variant="outline" onClick={() => exportarMapa(true)} disabled={!mapa || !!exportando}>
              <ImageDown className="size-4" /> Mapa PDF
            </Button>
            <SiPuede modulo="observaciones" accion="exportar"><Button variant="outline" onClick={exportarExcel} loading={exportando === 'excel'} disabled={!visibles.length || !!exportando}>
              <FileSpreadsheet className="size-4" /> Excel
            </Button></SiPuede>
            <SiPuede modulo="observaciones" accion="exportar"><Button variant="outline" onClick={exportarPdf} loading={exportando === 'pdf'} disabled={!visibles.length || !!exportando}>
              <Download className="size-4" /> PDF
            </Button></SiPuede>
            </span>
          </>
        }
      />
      <RegistrarObservacion open={registrando} onClose={() => setRegistrando(false)} onDone={refrescar} />
      <PageBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Estado" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {(['pendiente', 'programada', 'atendida', 'todas'] as const).map((e) => (
            <button key={e} role="tab" aria-selected={estado === e} onClick={() => setEstado(e)}
              className={cn('flex min-h-11 items-center gap-2 rounded-md border px-3 text-[13px] font-medium transition-colors lg:min-h-8',
                estado === e ? 'border-primary bg-info-bg text-primary' : 'border-border-strong bg-card text-text-secondary hover:bg-surface-subtle')}>
              {e !== 'todas' && <span aria-hidden className="size-1.5 rounded-full" style={{ background: ESTADOS[e].color }} />}
              {e === 'todas' ? 'Todas' : ESTADOS[e].label + 's'}
              <span className="ml-auto font-semibold tabular-nums sm:ml-0">{cuantas(e)}</span>
            </button>
          ))}
          </div>
          <Select value={categoria} onValueChange={setCategoria}>
            <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas las actividades</SelectItem>
              {categorias.map(([c, n]) => <SelectItem key={c} value={c}>{c} · {n}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={tramo} onValueChange={setTramo}>
            <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los tramos</SelectItem>
              {tramos.map(([id, t]) => <SelectItem key={id} value={id}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={sector} onValueChange={setSector}>
            <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los sectores</SelectItem>
              {opciones.sectores.map((x) => <SelectItem key={x} value={x}>Sector {x}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={actividad} onValueChange={setActividad}>
            <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todos los códigos</SelectItem>
              {opciones.actividades.map(([k, t]) => <SelectItem key={k} value={k}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={autor} onValueChange={setAutor}>
            <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Registrado por: todos</SelectItem>
              {opciones.autores.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-36" aria-label="Desde" />
          <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-36" aria-label="Hasta" />
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-52 sm:max-w-xs sm:flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input placeholder="Buscar observación, actividad, km…" aria-label="Buscar observación" sugerencias={sugerenciasObs} value={q} onChange={(e) => setQ(e.target.value)} className="h-11 pl-9 lg:h-9" />
            {q && <button onClick={() => setQ('')} className="text-muted-foreground absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center lg:size-9" aria-label="Limpiar"><X className="size-4" /></button>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_480px]">
          <div className="relative h-[300px] overflow-hidden rounded-lg border border-border sm:h-[380px] xl:h-[calc(var(--vh)_*_100_-_17rem)] xl:min-h-[440px]">
            <MapCanvas ref={mapaRef} onReady={setMapa} className="absolute inset-0" initialZoom={6} showFullscreen />
          </div>
          <Card className="overflow-hidden">
            <CardContent className="p-0 xl:max-h-[calc(var(--vh)_*_100_-_17rem)] xl:overflow-y-auto">
              {datos.isLoading ? <SkeletonTable rows={6} cols={2} /> : !visibles.length ? (
                <EmptyState icon={MessageSquareWarning} title="Sin observaciones en este filtro"
                  description="Las registran el jefe de cuadrilla o el supervisor desde el celular." className="py-14" />
              ) : (
                <ul className="divide-y divide-border">
                  {visibles.map((o) => (
                    <li key={o.id} className="flex items-stretch">
                      <button onClick={() => elegir(o)}
                        className={cn('hover:bg-surface-subtle flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left', elegida === o.id && 'bg-info-bg')}>
                        <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: ESTADOS[o.estado as Estado]?.color }} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm leading-5 font-semibold">{o.descripcion}</span>
                          {(o.activity_name || o.activity_category) && (
                            <span className="text-text-secondary block truncate text-xs">{[o.activity_category, o.activity_name].filter(Boolean).join(' · ')}</span>
                          )}
                          <span className="text-muted-foreground block text-xs">
                            {[o.sector_code ? `Sector ${o.sector_code}` : tramoDe(o), kmDe(o) && `km ${kmDe(o)}`,
                              o.side && `lado ${codigoDeLado(o.side)}`, metradoDe(o), fmtDate(o.observado_on), o.created_by_name].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <Badge variant={ESTADOS[o.estado as Estado]?.variant}>{ESTADOS[o.estado as Estado]?.label}</Badge>
                      </button>
                      {/* Pedido de Elvis (30/11): quitar desde la lista, no solo al fondo de la ficha */}
                      {(can.manage || (o.created_by === profile.id && o.estado === 'pendiente')) && (
                        <button onClick={() => setQuitarDeLista(o)} aria-label="Quitar observación" title="Quitar observación (con motivo)"
                          className="text-muted-foreground hover:text-destructive hover:bg-danger-bg flex min-w-11 shrink-0 items-center justify-center px-3"><Trash2 className="size-4" /></button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </PageBody>

      <DialogoMotivo
        abierto={!!quitarDeLista}
        titulo="Quitar la observación"
        descripcion={<p>«{quitarDeLista?.descripcion}» se quita con sus fotos{quitarDeLista?.plan_item_id ? ' y su partida programada (si aún no empezó)' : ''}. Las demás actividades del mismo punto se mantienen.</p>}
        accion="Quitar"
        alConfirmar={async (motivo) => {
          const { error } = await sb.rpc('quitar_observacion_motivo' as any, { p_id: quitarDeLista.id, p_motivo: motivo } as any)
          if (error) { toast.error(mensajeAmigable(error)); return false }
          toast.success('Observación quitada', { description: 'Queda en la auditoría con el motivo.' })
          if (abierta?.id === quitarDeLista.id) setAbierta(null)
          refrescar()
        }}
        alCerrar={() => setQuitarDeLista(null)}
      />
      {abierta && (
        <Ficha
          o={abierta}
          delPunto={todas.filter((x) => (x.punto_id ?? x.id) === (abierta.punto_id ?? abierta.id) && x.id !== abierta.id)}
          alAbrirOtra={(x) => { setElegida(x.id); setAbierta(x) }}
          puedeGestionar={can.manage}
          puedeEditar={can.manage || (abierta.created_by === profile.id && abierta.estado === 'pendiente')}
          alCerrar={() => setAbierta(null)}
          alCambiar={cambiarEstado}
          alActualizar={async () => {
            await refrescar()
            const nueva = (qc.getQueryData(['observaciones-campo', service.id]) as any[] | undefined)?.find((x) => x.id === abierta.id)
            setAbierta(nueva ?? null)
          }}
        />
      )}
    </>
  )
}

function Ficha({ o, delPunto = [], alAbrirOtra, puedeGestionar, puedeEditar, alCerrar, alCambiar, alActualizar }: {
  o: any
  /** Las otras actividades del mismo punto (REV3-OBS-34). */
  delPunto?: any[]
  alAbrirOtra?: (o: any) => void
  puedeGestionar: boolean
  puedeEditar: boolean
  alCerrar: () => void
  alCambiar: (o: any, e: Estado, nota?: string) => void
  alActualizar: () => Promise<void>
}) {
  const sb = React.useMemo(() => createClient(), [])
  const [nota, setNota] = React.useState(o.nota_atencion ?? '')
  const [grande, setGrande] = React.useState<string | null>(null)
  const [programando, setProgramando] = React.useState(false)
  const [quitar, setQuitar] = React.useState<null | { tipo: 'obs' } | { tipo: 'foto'; llave: string }>(null)
  const urls = useQuery({
    queryKey: ['observacion-fotos', o.id, (o.fotos ?? []).join('|')],
    queryFn: async () => {
      const rutas = (o.fotos ?? []) as string[]
      if (!rutas.length) return []
      const { data } = await sb.storage.from('evidencias').createSignedUrls(rutas, 3600)
      return rutas.map((r, i) => ({ url: data?.[i]?.signedUrl ?? null, llave: (o.fotos_ids ?? [])[i] ?? null }))
    },
  })

  // Desde cuántos metros avisar: es un ajuste del contrato (0122)
  const { service } = useSession()
  const ajustes = useQuery({
    queryKey: ['ajustes', service.id],
    queryFn: async () => (await sb.rpc('ajustes_del_servicio', { p_service_id: service.id })).data as any,
    staleTime: 10 * 60_000,
  })
  const avisoGps = Number(ajustes.data?.ubicacion?.aviso_gps_m ?? 30)

  const quitarFoto = async (llave: string) => {
    const { error } = await sb.rpc('dar_de_baja_evidencia', { p_client_id: llave })
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success('Foto quitada')
    await alActualizar()
  }
  const [motivoObs, setMotivoObs] = React.useState(false)
  const quitarObservacion = async (motivo: string) => {
    const { error } = await sb.rpc('quitar_observacion_motivo' as any, { p_id: o.id, p_motivo: motivo } as any)
    if (error) { toast.error(mensajeAmigable(error)); return false }
    toast.success('Observación quitada', { description: 'Queda en la auditoría con el motivo.' })
    await alActualizar()
    alCerrar()
  }

  const dato = (t: string, v: React.ReactNode, ancho?: boolean) => (
    <div className={cn(ancho && 'col-span-2')}><dt className="text-muted-foreground text-xs">{t}</dt><dd>{v || '—'}</dd></div>
  )

  return (
    <Dialog open onOpenChange={(v) => !v && alCerrar()}>
      <SheetContent side="right" className="w-full max-w-lg gap-0 overflow-y-auto p-0">
        <div className="space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Badge variant={ESTADOS[o.estado as Estado]?.variant}>{ESTADOS[o.estado as Estado]?.label}</Badge>
            {o.codigo && <span className="text-muted-foreground font-mono text-xs">{o.codigo}</span>}
          </div>
          <h2 className="text-base leading-6 font-semibold">{o.descripcion}</h2>
          {o.gps_distancia_m > avisoGps && (
            <p className="text-destructive text-[13px] font-medium">
              La ubicación GPS quedó a {o.gps_distancia_m >= 1000 ? `${(o.gps_distancia_m / 1000).toFixed(1)} km` : `${Math.round(o.gps_distancia_m)} m`} de
              la progresiva registrada. Verifique el dato.
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3 text-[13px]">
            {dato('Tipo de actividad', o.activity_category)}
            {dato('Actividad', [o.activity_code, o.activity_name].filter(Boolean).join(' · '))}
            {dato('Tramo', `${o.section_numero ? `Tramo ${o.section_numero} · ` : ''}${o.section_name ?? ''}`)}
            {dato('Sector', o.sector_code)}
            {dato('Progresiva inicial', o.progresiva_txt)}
            {dato('Progresiva final', o.progresiva_fin_txt && o.progresiva_fin_m !== o.progresiva_m ? o.progresiva_fin_txt : null)}
            {dato('Lado', o.side ? etiquetaDeLado(o.side) : null)}
            {dato('Metrado', metradoDe(o))}
            {dato('Fecha', fmtDate(o.observado_on))}
            {dato('Registró', [o.created_by_name, o.crew_name].filter(Boolean).join(' · '))}
            {o.programada_on && dato('Programada para', fmtDate(o.programada_on))}
            {o.atendida_at && dato('Atendida', fmtDate(o.atendida_at))}
          </dl>
          {delPunto.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-1 text-xs">También en este punto</p>
              <ul className="space-y-1">
                {delPunto.map((x) => (
                  <li key={x.id}>
                    <button onClick={() => alAbrirOtra?.(x)} className="text-primary flex items-center gap-2 text-left text-[13px] hover:underline">
                      <span className="size-2 rounded-full" style={{ background: ESTADOS[x.estado as Estado]?.color }} />
                      {[x.activity_code, x.activity_name, metradoDe(x)].filter(Boolean).join(' · ') || x.descripcion}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="text-muted-foreground mb-2 text-xs">Fotos ({(o.fotos ?? []).length})</p>
            <div className="flex flex-wrap gap-2">
              {(urls.data ?? []).map((f, i) => (
                <div key={f.llave ?? i} className="relative">
                  <button onClick={() => f.url && setGrande(f.url)} className="bg-secondary relative block size-28 overflow-hidden rounded-lg border border-border">
                    {f.url && <Image src={f.url} alt="" fill sizes="112px" className="object-cover" unoptimized />}
                  </button>
                  {/* La que salió mal se quita; la observación lleva al menos una */}
                  {puedeEditar && f.llave && (o.fotos ?? []).length > 1 && (
                    <button onClick={() => setQuitar({ tipo: 'foto', llave: f.llave! })} aria-label="Quitar foto"
                      className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          {puedeGestionar && (
            <div className="space-y-2 border-t border-border pt-4">
              {o.estado === 'pendiente' && (
                <Button className="w-full" onClick={() => setProgramando(true)}>
                  <CalendarPlus className="size-4" />Programar (jalar a la programación)
                </Button>
              )}
              <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} placeholder="Nota: qué se hizo…" />
              <div className="flex flex-wrap gap-2">
                {o.estado !== 'atendida' && <Button variant="outline" onClick={() => alCambiar(o, 'atendida', nota)}><CircleCheck className="size-4" />Atendida</Button>}
                {o.estado === 'atendida' && <Button variant="ghost" onClick={() => alCambiar(o, 'pendiente', nota)}><Undo2 className="size-4" />Volver a pendiente</Button>}
              </div>
            </div>
          )}
          {puedeEditar && (
            <div className="border-t border-border pt-4">
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setMotivoObs(true)}>
                <Trash2 className="size-4" />Quitar observación
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
      {grande && (
        <Dialog open onOpenChange={(v) => !v && setGrande(null)}>
          <SheetContent side="right" className="w-full max-w-4xl p-2">
            <ImageViewer src={grande} alt="Foto de la observación" descargar="SIGOV_observacion.webp" className="h-[calc(var(--vh)_*_90)]" />
          </SheetContent>
        </Dialog>
      )}
      {programando && <ProgramarObservacion o={o} onClose={() => setProgramando(false)} onDone={() => { void alActualizar() }} />}
      <ConfirmDialog
        open={!!quitar}
        onOpenChange={() => setQuitar(null)}
        title={quitar?.tipo === 'foto' ? '¿Quitar esta foto?' : '¿Quitar la observación?'}
        description={quitar?.tipo === 'foto'
          ? 'Se quita de la observación; las demás fotos se quedan.'
          : `«${o.descripcion}» se quita con sus fotos${o.plan_item_id ? ' y su partida programada (si aún no empezó)' : ''}. Úsalo si se registró por error.`}
        confirmLabel="Sí, quitar"
        onConfirm={async () => {
          if (quitar?.tipo === 'foto') await quitarFoto(quitar.llave)
        }}
      />
      <DialogoMotivo
        abierto={motivoObs}
        titulo="Quitar la observación"
        descripcion={<p>«{o.descripcion}» se quita con sus fotos{o.plan_item_id ? ' y su partida programada (si aún no empezó)' : ''}. Úsalo si se registró por error.</p>}
        accion="Quitar"
        alConfirmar={quitarObservacion}
        alCerrar={() => setMotivoObs(false)}
      />
    </Dialog>
  )
}
