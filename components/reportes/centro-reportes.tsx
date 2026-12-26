'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Search, Eye, FileSpreadsheet, FileText, Image as ImageIcon, MapPin, Pencil, MoreVertical, Target, Filter, User, CalendarDays,
  Building2, Info, Download, Loader2, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Activity,
  PackageOpen, Layers, X, CircleSlash, SlidersHorizontal, ChevronDown,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { Kpi } from '@/components/gestion/gestion-nav'
import { StatStrip } from '@/components/shared/stat-card'
import { Badge } from '@/components/ui/badge'
import { cn, fmtDate, fmtDateTime, fmtNumber, toISODate, addDays } from '@/lib/utils'
import { pdfBlob, excelBlob, guardarArchivo, nombreCliente, type ReportMeta } from '@/lib/reports'
import { fotosOficiales, capturaDesconocida } from '@/lib/fotos-oficiales'
import { panelJpg, type FilaPanel } from '@/lib/panel-jpg'
import { usuarioDeCorreo } from '@/lib/usuario'
import { mensajeAmigable } from '@/lib/errores'
import { toast } from 'sonner'
import { FAMILIAS, rotuloEntrada, type Familia, type Columna } from './familias'

/**
 * Centro de reportes (ADMIN_Reportes_WEB_V2 / MOVIL_V2; guía, función 15).
 *
 * Familia → fechas y filtros → vista previa → Excel / PDF / Panel JPG /
 * Mapa. Todo sale de la misma consulta filtrada que se ve en la tabla (o de
 * lo seleccionado, si se marcan filas). Cada exportación queda en el
 * Historial con sus filtros originales y su archivo; al descargarla, el
 * servidor vuelve a comprobar el permiso.
 *
 * Rediseño UX (22/12), solo presentación: en el celular las familias se
 * deslizan en una fila, las salidas van en una rejilla (Vista previa y
 * Excel primero), los filtros se pliegan tras «Filtros», la tabla se
 * vuelve tarjetas por debajo de lg y el Alcance se pliega. Misma consulta,
 * mismos filtros (en la URL), misma selección y mismas exportaciones.
 */
type Formato = 'excel' | 'pdf' | 'jpg' | 'mapa'
const FORMATO: Record<Formato, { t: string; i: any; c: string; ext: string }> = {
  excel: { t: 'Excel', i: FileSpreadsheet, c: 'text-success bg-success/10', ext: 'xlsx' },
  pdf: { t: 'PDF', i: FileText, c: 'text-destructive bg-destructive/10', ext: 'pdf' },
  jpg: { t: 'Panel JPG', i: ImageIcon, c: 'text-info bg-info/10', ext: 'jpg' },
  mapa: { t: 'Mapa', i: MapPin, c: 'text-info bg-info/10', ext: 'geojson' },
}
const POR_PAGINA = [10, 25, 50, 100]

export function CentroReportes() {
  const { service, profile, role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()

  // ── Filtros en la URL: volver atrás conserva la consulta ──────────────
  const hoy = toISODate(new Date())
  const f = {
    fam: sp.get('f') ?? '',
    desde: sp.get('desde') ?? '',
    hasta: sp.get('hasta') ?? hoy,
    estado: sp.get('estado') ?? '',
    q: sp.get('q') ?? '',
  }
  // Ronda 6 (REP-04): la última consulta de la pestaña se recuerda. Entrar desde el
  // menú (sin nada en la URL) la recupera: familia, fechas, estado y selectores
  const claveConsulta = `sigov:reportes:${service.id}`
  const restaurada = React.useRef(false)
  React.useEffect(() => {
    if (restaurada.current) return
    restaurada.current = true
    if (sp.toString()) return
    try {
      const previa = sessionStorage.getItem(claveConsulta)
      if (previa) router.replace(`${pathname}?${previa}`, { scroll: false })
    } catch { /* sin sesión */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Ronda 7 (R7-REP-01): además, cada familia recuerda su propia consulta en el contrato. Pasar por
  // Inicio o alternar Diario ↔ Niveles vuelve a la misma consulta (rango, cuadrilla y estado).
  const claveFamilia = (k: string) => `${claveConsulta}:f:${k}`
  React.useEffect(() => {
    if (!sp.toString()) return
    try {
      sessionStorage.setItem(claveConsulta, sp.toString())
      const k = sp.get('f')
      if (k) sessionStorage.setItem(claveFamilia(k), sp.toString())
    } catch { /* sin sesión */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, claveConsulta])
  // Ronda 7 (REP-01 C03): mientras la URL no refleja el último filtro pedido, la consulta «se está
  // aplicando»: la vista previa muestra «Cargando» y las exportaciones esperan.
  const [pedida, setPedida] = React.useState<string | null>(null)
  const aplicando = pedida != null && pedida !== sp.toString()
  const poner = (cambios: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(cambios)) (v ? n.set(k, v) : n.delete(k))
    setPedida(n.toString())
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const irAFamilia = (k: string) => {
    let previa: string | null = null
    try { previa = sessionStorage.getItem(claveFamilia(k)) } catch { /* sin sesión */ }
    const n = previa ?? new URLSearchParams({ f: k }).toString()
    setPedida(n)
    router.replace(`${pathname}?${n}`, { scroll: false })
  }

  const permitidas = useQuery({
    queryKey: ['familias-permitidas', service.id],
    queryFn: async () => {
      const { data, error } = await sb.rpc('familias_permitidas' as any, { p_service: service.id })
      if (error) throw error
      return (data ?? []) as string[]
    },
  })
  const familias = FAMILIAS.filter((x) => permitidas.data?.includes(x.key))
  const fam: Familia | undefined = familias.find((x) => x.key === f.fam) ?? familias[0]
  if (!f.desde) f.desde = fam?.desdeDefecto?.() ?? toISODate(addDays(new Date(), -30))
  const sel = (k: string) => sp.get(`s_${k}`) ?? ''

  const datos = useQuery({
    queryKey: ['centro-reportes', service.id, fam?.key, f.desde, f.hasta],
    enabled: !!fam,
    queryFn: async () => ({ filas: await fam!.cargar({ sb, serviceId: service.id, desde: f.desde, hasta: f.hasta, visor: role === 'visor' }), corte: new Date().toISOString() }),
  })
  const todas = datos.data?.filas ?? []

  const filtradas = React.useMemo(() => {
    if (!fam) return []
    const t = f.q.trim().toLowerCase()
    const est = fam.estados?.find((e) => e[0] === f.estado)
    return todas.filter((r) =>
      fam.selectores.every((s) => !sel(s.k) || s.valor(r) === sel(s.k))
      && (!est || est[2](r))
      && (!t || fam.texto(r).toLowerCase().includes(t)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todas, fam, sp])

  // ── Orden, selección y páginas ────────────────────────────────────────
  const [orden, setOrden] = React.useState<{ k: string; asc: boolean } | null>(null)
  const [seleccion, setSeleccion] = React.useState<Set<number>>(new Set())
  const [porPagina, setPorPagina] = React.useState(10)
  const [pagina, setPagina] = React.useState(0)
  const [verFiltros, setVerFiltros] = React.useState(false)
  const [verAlcance, setVerAlcance] = React.useState(false)
  React.useEffect(() => { setSeleccion(new Set()); setOrden(null) }, [fam?.key, f.desde, f.hasta])
  // Ronda 7 (R7-REP-02): la selección es de la consulta visible; al cambiar un filtro se descarta
  // (antes quedaba «Selección: 1 registros» con un filtro sin filas)
  const firmaFiltros = `${f.estado}|${f.q}|${(fam?.selectores ?? []).map((s) => sel(s.k)).join('|')}`
  React.useEffect(() => { setSeleccion(new Set()) }, [firmaFiltros])
  // La página se recuerda por consulta: al volver de una ficha se ve la misma página
  const clavePagina = `sigov:reportes-pag:${service.id}:${fam?.key}:${sp.toString()}:${porPagina}`
  React.useEffect(() => {
    let p = 0
    try { p = Number(sessionStorage.getItem(clavePagina) ?? 0) || 0 } catch { /* sin sesión */ }
    setPagina(p * porPagina < filtradas.length ? p : 0)
  }, [clavePagina, filtradas.length, porPagina])
  React.useEffect(() => { if (filtradas.length) try { sessionStorage.setItem(clavePagina, String(pagina)) } catch { /* sin sesión */ } }, [pagina]) // eslint-disable-line react-hooks/exhaustive-deps

  const ordenadas = React.useMemo(() => {
    if (!orden || !fam) return filtradas
    const col = fam.columnas.find((c) => c.k === orden.k)
    if (!col) return filtradas
    return [...filtradas].sort((a, b) => {
      const x = col.v(a)
      const y = col.v(b)
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true })
      return orden.asc ? r : -r
    })
  }, [filtradas, orden, fam])
  const indice = React.useMemo(() => new Map(todas.map((r, i) => [r, i])), [todas])
  const paginas = Math.max(1, Math.ceil(ordenadas.length / porPagina))
  const visibles = ordenadas.slice(pagina * porPagina, pagina * porPagina + porPagina)
  const elegidas = seleccion.size ? ordenadas.filter((r) => seleccion.has(indice.get(r)!)) : ordenadas
  const todasMarcadas = ordenadas.length > 0 && ordenadas.every((r) => seleccion.has(indice.get(r)!))

  // ── Alcance ───────────────────────────────────────────────────────────
  const etiquetaSel = (s: Familia['selectores'][number], v: string) => (s.nombre ? s.nombre(v) : v)
  const aplicados: string[] = fam?.sinFechas ? ['Registro maestro vigente'] : [`Fechas: ${fmtDate(f.desde)} – ${fmtDate(f.hasta)}`]
  for (const s of fam?.selectores ?? []) aplicados.push(`${s.t}: ${sel(s.k) ? etiquetaSel(s, sel(s.k)) : 'Todos'}`)
  aplicados.push(`Estado: ${fam?.estados?.find((e) => e[0] === f.estado)?.[1] ?? 'Todos'}`)
  if (f.q) aplicados.push(`Búsqueda: «${f.q}»`)
  if (seleccion.size && elegidas.length) aplicados.push(`Selección: ${elegidas.length} de ${ordenadas.length} registros`)
  const nFiltros = (fam?.selectores ?? []).filter((s) => sel(s.k)).length + (f.estado ? 1 : 0) + (f.q ? 1 : 0) + 2
  const corte = datos.data?.corte ?? new Date().toISOString()
  const usuario = usuarioDeCorreo(profile.email) || profile.full_name
  const cliente = nombreCliente((service as any).client_name)

  // ── Historial de exportaciones ────────────────────────────────────────
  const historial = useQuery({
    queryKey: ['exportaciones', service.id],
    queryFn: async () => ((await sb.from('exportaciones' as any).select('*').eq('service_id', service.id)
      .order('created_at', { ascending: false }).limit(12)).data ?? []) as any[],
    refetchInterval: (q) => ((q.state.data as any[] | undefined)?.some((e) => e.estado === 'en_proceso') ? 3000 : false),
  })
  // Retención (Configuración › Exportación): las copias temporales vencidas se eliminan;
  // los originales y la bitácora no se tocan
  React.useEffect(() => {
    const vencidas = async () => {
      const filas = (historial.data ?? []).filter((e) => e.estado === 'listo' && e.archivo)
      if (!filas.length) return
      const { data } = await sb.rpc('config_vigente' as any, { p_service: service.id, p_seccion: 'exportacion' } as any)
      const dias = Number((data as any)?.retencion_dias ?? 30)
      const limite = Date.now() - dias * 86_400_000
      const viejas = filas.filter((e) => new Date(e.created_at).getTime() < limite)
      if (!viejas.length) return
      await sb.storage.from('exportaciones').remove(viejas.map((e) => e.archivo))
      await sb.from('exportaciones' as any).update({ estado: 'expirado' }).in('id', viejas.map((e) => e.id))
      qc.invalidateQueries({ queryKey: ['exportaciones', service.id] })
    }
    vencidas().catch(() => { /* la limpieza no interrumpe la pantalla */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historial.data])
  const [progreso, setProgreso] = React.useState<{ id: string; texto: string } | null>(null)
  const cancelar = React.useRef<string | null>(null)

  // ── Generación ────────────────────────────────────────────────────────
  const meta = (): ReportMeta => ({
    titulo: fam!.titulo,
    servicio: service.name,
    cliente,
    contrato: (service as any).contract_code,
    periodo: `${fam!.sinFechas ? 'Vigente' : `Del ${fmtDate(f.desde)} al ${fmtDate(f.hasta)}`} · corte ${fmtDateTime(corte)}`,
    generadoPor: `${profile.full_name} (${usuario})`,
    filtros: aplicados.join(' · '),
    registros: elegidas.length,
  })
  const columnasExport = (fam?.columnas ?? []).filter((c) => c.k !== '_')
  const filasExport = (rs: any[]) => rs.map((r) => Object.fromEntries(columnasExport.map((c) => [c.k, c.v(r)])))
  const anchoPdf = (cols: Columna[]) => {
    const suma = cols.reduce((s, c) => s + (c.ancho ?? 12), 0)
    const k = Math.min(1.7, 268 / suma)
    return cols.map((c) => ({ header: c.t, key: c.k, align: c.alinear, width: (c.ancho ?? 12) * k }))
  }

  const fotosDe = async (rs: any[]): Promise<{ filas: FilaPanel[]; registros: number }> => {
    const def = fam!.fotos!
    const conFotos = rs.filter((r) => fam!.conFotos?.(r))
    // Ronda 6 (REP-02): en Reportes diarios el bloque es la actividad, no el parte:
    // dos actividades del mismo día salen en bloques separados, sin cruzar fotos
    type Bloque = { clave: string; numero: string; titulo: string; lineas: string[]; detalle?: string; origen: string }
    let bloques: Bloque[]
    let columna: 'pci_item_id' | 'work_entry_id'
    if (def.tipo === 'parte') {
      columna = 'work_entry_id'
      bloques = []
      const ids = conFotos.map(def.id)
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await sb.from('v_work_entries')
          .select('id, work_order_id, work_date, crew_name, sector_code, activity_code, activity_name, unit_symbol, quantity, prog_start_m, prog_end_m, side, evidence_count, created_at, pci_code, pci_item_number')
          .in('work_order_id', ids.slice(i, i + 150)).gt('evidence_count', 0).order('created_at')
        if (error) throw error
        for (const e of (data ?? []) as any[]) {
          const r = rotuloEntrada(e)
          bloques.push({ clave: e.id, numero: String(e.id).slice(0, 6), titulo: r.titulo, lineas: r.lineas, origen: e.work_order_id })
        }
      }
    } else {
      columna = def.tipo === 'pci' ? 'pci_item_id' : 'work_entry_id'
      bloques = conFotos.map((r) => ({ clave: def.id(r), numero: def.tipo === 'pci' ? String(r.item) : def.id(r).slice(0, 6),
        titulo: def.titulo(r), lineas: def.lineas?.(r) ?? [], detalle: def.detalle(r), origen: def.id(r) }))
    }
    const porId = new Map<string, any[]>()
    const claves = bloques.map((b) => b.clave)
    for (let i = 0; i < claves.length; i += 150) {
      let q: any = sb.from('v_evidences').select('id, phase, storage_path, taken_at, created_at, pci_item_id, work_entry_id, origen_captura, fecha_original').in(columna, claves.slice(i, i + 150))
      if (def.tipo === 'pci') q = q.eq('autorizacion_pendiente', false)
      const { data, error } = await q
      if (error) throw error
      for (const e of (data ?? []) as any[]) porId.set(e[columna], [...(porId.get(e[columna]) ?? []), e])
    }
    const salida: FilaPanel[] = []
    const origenes = new Set<string>()
    for (const b of bloques) {
      const fotos = porId.get(b.clave) ?? []
      if (!fotos.length) continue
      origenes.add(b.origen)
      // Todas las oficiales: Antes, Durante y hasta tres Después (3), (3)_A, (3)_B;
      // la lámina las rotula «Después 1 de 2»… sin crear otra fase
      const { oficiales } = fotosOficiales(b.numero, fotos)
      const firmadas = await sb.storage.from('evidencias').createSignedUrls(oficiales.map((o) => o.foto.storage_path), 3600)
      const url = new Map((firmadas.data ?? []).map((d: any) => [d.path, d.signedUrl]))
      salida.push({
        titulo: b.titulo, detalle: b.detalle, lineas: b.lineas,
        fotos: oficiales.map((o) => ({ fase: o.fase === 1 ? 'antes' : o.fase === 2 ? 'durante' : 'despues', url: url.get(o.foto.storage_path) ?? null,
          // Ronda 7 (R7-REP-04): la foto de galería sin fecha original no recibe la hora de carga como captura
          nombre: def.tipo === 'pci' ? o.nombre : undefined,
          captura: capturaDesconocida(o.foto) ? 'desconocida (galería sin fecha original)' : o.foto.taken_at ? fmtDateTime(o.foto.taken_at) : undefined })) as any,
      })
    }
    return { filas: salida, registros: origenes.size }
  }

  const puntosDe = async (rs: any[]) => {
    if (fam!.key === 'pci') {
      const ids = rs.filter((r) => r.con_coordenadas).map((r) => r.item_id)
      const feats: any[] = []
      for (let i = 0; i < ids.length; i += 150) {
        const { data } = await sb.from('v_evidences').select('pci_item_id, phase, lat, lng, taken_at').in('pci_item_id', ids.slice(i, i + 150)).not('lat', 'is', null)
        const deItem = new Map(rs.map((r) => [r.item_id, r]))
        for (const e of (data ?? []) as any[]) {
          const r = deItem.get(e.pci_item_id)
          feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lng, e.lat] },
            properties: { pci: r?.pci, item: r?.item, fase: e.phase, captura: e.taken_at, ejecucion: r?.ejecucion, conformidad: r?.conformidad } })
        }
      }
      return feats
    }
    return rs.map((r) => ({ r, p: fam!.punto?.(r) })).filter((x) => x.p).map(({ r, p }) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: p },
      properties: Object.fromEntries(columnasExport.map((c) => [c.t, c.v(r)])),
    }))
  }

  const exportar = async (formato: Formato) => {
    if (!fam) return
    const rs = elegidas
    if (!rs.length) { toast.info('Sin registros con estos filtros: no hay nada que exportar'); return }
    const stamp = `${hoy.replaceAll('-', '')}_${new Date().toTimeString().slice(0, 5).replace(':', '')}`
    const base = `SIGOV_${fam.key.toUpperCase()}_${stamp}`
    const { data: fila, error } = await sb.from('exportaciones' as any).insert({
      service_id: service.id, familia: fam.key, formato, nombre: base, registros: formato === 'jpg' ? null : rs.length,
      filtros: { desde: f.desde, hasta: f.hasta, estado: f.estado, q: f.q, seleccion: seleccion.size ? rs.length : 0, universo: ordenadas.length,
        selectores: Object.fromEntries((fam.selectores).map((s) => [s.k, sel(s.k)])) },
      filtros_texto: aplicados.join(' · '), corte,
    }).select('id').single()
    if (error || !fila) { toast.error(mensajeAmigable(error, 'No tienes permiso para exportar esta familia')); return }
    const id = (fila as any).id as string
    cancelar.current = null
    qc.invalidateQueries({ queryKey: ['exportaciones', service.id] })
    try {
      let blob: Blob
      let archivo = `${base}.${FORMATO[formato].ext}`
      let registros: number | null = rs.length
      setProgreso({ id, texto: 'Preparando…' })
      if (formato === 'excel') {
        blob = await excelBlob(meta(), [{ name: fam.label.slice(0, 28), columns: columnasExport.map((c) => ({ header: c.t, key: c.k, width: c.ancho ?? 12 })), rows: filasExport(rs) }])
      } else if (formato === 'pdf') {
        blob = await pdfBlob(meta(), anchoPdf(columnasExport), filasExport(rs), {
          landscape: true, cover: false, kpis: fam.kpis(rs).map((k) => ({ label: k.t, value: k.v })),
          intro: fam.key === 'pci' ? 'Atendido no equivale a evidencia completa ni a conformidad del cliente: cada columna se informa por separado.' : undefined,
        })
      } else if (formato === 'jpg') {
        setProgreso({ id, texto: 'Reuniendo fotos…' })
        const { filas: panel, registros: conFotos } = await fotosDe(rs)
        if (!panel.length) throw new Error('Sin evidencias en el filtro: no se genera un JPG vacío')
        if (cancelar.current === id) throw new Error('cancelado')
        setProgreso({ id, texto: `Componiendo ${panel.length} registros…` })
        const r = await panelJpg(base, `${fam.titulo} · Panel fotográfico`, [
          `${service.name} · ${cliente} · corte ${fmtDateTime(corte)} · ${usuario}`, aplicados.join(' · '),
        ], panel)
        blob = r.blob
        archivo = r.archivo
        // Ronda 7 (R7-REP-02): registros de origen que entraron al panel (partes o ítems), no bloques
        registros = conFotos
      } else {
        const feats = await puntosDe(rs)
        if (!feats.length) throw new Error('Sin coordenadas en lo filtrado: no se genera el mapa')
        blob = new Blob([JSON.stringify({ type: 'FeatureCollection', name: base, sigov: { familia: fam.key, corte, filtros: aplicados, usuario }, features: feats })],
          { type: 'application/geo+json' })
        registros = feats.length
      }
      if (cancelar.current === id) throw new Error('cancelado')
      setProgreso({ id, texto: 'Guardando en el historial…' })
      const ruta = `${profile.id}/${id}/${archivo}`
      const up = await sb.storage.from('exportaciones').upload(ruta, blob, { contentType: blob.type || 'application/octet-stream', upsert: false })
      if (up.error) throw up.error
      await sb.from('exportaciones' as any).update({ estado: 'listo', archivo: ruta, registros, terminado_at: new Date().toISOString() }).eq('id', id)
      guardarArchivo(blob, archivo)
      toast.success(`${FORMATO[formato].t} listo · ${registros ?? 0} registros`)
    } catch (e: any) {
      const cancelado = e?.message === 'cancelado'
      await sb.from('exportaciones' as any).update({ estado: cancelado ? 'cancelado' : 'error', error: cancelado ? null : String(e?.message ?? e).slice(0, 300), terminado_at: new Date().toISOString() }).eq('id', id)
      if (cancelado) toast.info('Exportación cancelada; los registros de origen no cambian')
      else toast.error(mensajeAmigable(e, 'No se pudo generar la exportación'))
    } finally {
      setProgreso(null)
      qc.invalidateQueries({ queryKey: ['exportaciones', service.id] })
    }
  }

  const descargar = async (e: any) => {
    const { data, error } = await sb.storage.from('exportaciones').download(e.archivo)
    if (error || !data) { toast.error('Ya no tienes permiso para descargar esta exportación o el archivo no está disponible'); return }
    guardarArchivo(data, e.archivo.split('/').pop())
  }

  // ── Vista previa: las mismas columnas y filas que el PDF/Excel ─────────
  // Ronda 6 (REP-01): antes era el PDF dentro de un iframe, que el WebView de
  // Android no dibuja (quedaba en blanco). Ahora es una tabla: se ve igual en
  // la app y en el navegador, con carga, sin datos y error diferenciados.
  type Previa = { estado: 'cargando' | 'lista' | 'vacia' | 'error'; filas: Record<string, string>[]; kpis: { t: string; v: string }[]; error?: string }
  // Ronda 7 (REP-01 C03): la vista previa ya no es una foto tomada al abrir: se arma con la
  // consulta vigente. Mientras la consulta se aplica o se carga muestra «Cargando», y filas,
  // cabecera y contadores cambian a la vez (no quedan filas de la consulta anterior).
  const [previaAbierta, setPreviaAbierta] = React.useState(false)
  const cargandoConsulta = aplicando || datos.isLoading || datos.isFetching
  const previa: Previa | null = React.useMemo(() => {
    if (!previaAbierta || !fam) return null
    if (cargandoConsulta) return { estado: 'cargando', filas: [], kpis: [] }
    if (datos.isError) return { estado: 'error', filas: [], kpis: [], error: mensajeAmigable(datos.error, 'No se pudo cargar el reporte') }
    if (!elegidas.length) return { estado: 'vacia', filas: [], kpis: [] }
    try {
      const filas = filasExport(elegidas.slice(0, 300)).map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v == null ? '' : String(v)])))
      return { estado: 'lista', filas, kpis: fam.kpis(elegidas).map((k) => ({ t: k.t, v: String(k.v) })) }
    } catch (e) {
      return { estado: 'error', filas: [], kpis: [], error: mensajeAmigable(e, 'No se pudo armar la vista previa') }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previaAbierta, fam, cargandoConsulta, datos.isError, elegidas])
  const abrirPrevia = () => { if (datos.isError) datos.refetch(); setPreviaAbierta(true) }
  const cerrarPrevia = () => setPreviaAbierta(false)

  const hayFotos = !!fam?.fotos && elegidas.some((r) => fam.conFotos?.(r))
  const hayPuntos = !!fam?.conCoordenadas && elegidas.some((r) => fam.conCoordenadas!(r))
  // Ronda 7 (REP-01 C03): no se exporta mientras la consulta se aplica o se carga
  const ocupado = !!progreso || cargandoConsulta

  if (permitidas.isLoading) return <PageBody><SkeletonList rows={8} /></PageBody>
  if (!fam) {
    return (
      <>
        <PageHeader title="Centro de reportes" description="Generación y descarga de informes filtrados" />
        <PageBody><p className="text-muted-foreground text-[13px]">Tu rol no tiene familias de reporte habilitadas en este contrato.</p></PageBody>
      </>
    )
  }
  const principales = familias.filter((x) => !x.extra)
  const extras = familias.filter((x) => x.extra)
  const columnasPantalla = fam.columnas.filter((c) => !c.soloExport)

  return (
    <>
      <PageHeader title="Centro de reportes" description="Generación y descarga de informes filtrados" />
      <PageBody className="space-y-4">
        {role !== 'ing_seguridad' && permitidas.data?.includes('pci') && (
          <Link href="/reportes/expediente" className="bg-card hover:bg-surface-subtle flex items-center gap-3 rounded-lg border border-border px-4 py-2.5 text-[13px] transition-colors">
            <PackageOpen className="text-muted-foreground size-4" />
            <span className="flex-1"><strong>Exportar expediente PCI</strong> <span className="text-muted-foreground">· carpetas PCI › plazo › ítem con fotos ITEM_n(1)(2)(3), manifiesto e historial</span></span>
            <ChevronRight className="text-muted-foreground size-4" />
          </Link>
        )}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-4">
            {/* Familias */}
            <div role="tablist" aria-label="Familia de reporte" className="no-scrollbar flex w-0 min-w-full items-center gap-4 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)] lg:w-auto lg:flex-wrap lg:overflow-visible">
              {principales.map((x) => (
                <button key={x.key} type="button" role="tab" aria-selected={x.key === fam.key} onClick={() => x.key !== fam.key && irAFamilia(x.key)}
                  className={cn('sigov-pestana flex min-h-11 shrink-0 items-center border-b-2 px-0.5 text-sm whitespace-nowrap transition-colors duration-150 lg:min-h-10',
                    x.key === fam.key ? 'border-primary text-primary font-semibold' : 'border-transparent text-text-secondary font-medium hover:text-foreground')}>
                  {x.label}
                </button>
              ))}
              {extras.length > 0 && (
                <Select value={fam.extra ? fam.key : '__'} onValueChange={(v) => v !== '__' && v !== fam.key && irAFamilia(v)}>
                  <SelectTrigger className={cn('h-9 w-auto min-w-36 shrink-0 border-0 bg-transparent text-sm max-lg:h-11', fam.extra ? 'text-primary font-semibold' : 'text-text-secondary font-medium')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__">Más familias</SelectItem>
                    {extras.map((x) => <SelectItem key={x.key} value={x.key}>{x.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* KPIs: de la misma consulta filtrada */}
            <StatStrip movil={2}>
              {fam.kpis(filtradas).map((k) => <Kpi key={k.t} icono={k.i} valor={datos.isLoading ? '…' : k.v} etiqueta={k.t} tono={k.tono} />)}
            </StatStrip>

            {/* Búsqueda y salidas */}
            <div className="grid grid-cols-6 items-center gap-2 sm:flex sm:flex-wrap">
              <div className="relative col-span-6 min-w-0 sm:min-w-60 sm:flex-1">
                <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input defaultValue={f.q} key={fam.key} placeholder={fam.buscar} className="h-10 pl-9"
                  onChange={(e) => { const v = e.target.value; setPedida('…'); window.clearTimeout((window as any).__qRep); (window as any).__qRep = window.setTimeout(() => poner({ q: v || null }), 300) }} />
              </div>
              <Button variant="outline" onClick={abrirPrevia} className="col-span-3"><Eye className="size-4" />Vista previa</Button>
              <Button variant="outline" onClick={() => exportar('excel')} disabled={ocupado} className="col-span-3"><FileSpreadsheet className="size-4" />Exportar Excel</Button>
              <Button variant="outline" onClick={() => exportar('pdf')} disabled={ocupado} className="col-span-2 px-2 sm:px-4"><FileText className="size-4" />PDF</Button>
              <Button variant="outline" onClick={() => exportar('jpg')} disabled={ocupado || !hayFotos}
                title={hayFotos ? 'Lámina JPG con las fotos oficiales' : 'Sin evidencias en lo filtrado'} className="col-span-2 px-2 sm:px-4"><ImageIcon className="size-4" />Panel JPG</Button>
              <Button variant="outline" onClick={() => exportar('mapa')} disabled={ocupado || !hayPuntos}
                title={hayPuntos ? 'GeoJSON con los puntos georreferenciados' : 'Sin coordenadas en lo filtrado'} className="col-span-2 px-2 sm:px-4"><MapPin className="size-4" />Mapa</Button>
            </div>

            {/* Filtros: en el celular, plegados tras un botón con el resumen a la vista */}
            <div className="flex items-center gap-2 lg:hidden">
              <Button variant="outline" className="shrink-0" aria-expanded={verFiltros} onClick={() => setVerFiltros((v) => !v)}>
                <SlidersHorizontal className="size-4" />Filtros
                {nFiltros > 2 && <span className="bg-primary text-primary-foreground rounded-sm px-1.5 text-[12px] font-semibold tabular-nums">{nFiltros - 2}</span>}
                <ChevronDown className={cn('size-4 transition-transform', verFiltros && 'rotate-180')} />
              </Button>
              <p className="text-muted-foreground min-w-0 flex-1 truncate text-[13px]">
                {fam.sinFechas ? 'Registro maestro vigente' : `${fmtDate(f.desde)} – ${fmtDate(f.hasta)}`}
                {f.estado && ` · ${fam.estados?.find((e) => e[0] === f.estado)?.[1] ?? ''}`}
              </p>
            </div>
            <div className={cn('grid grid-cols-2 gap-2 sm:flex sm:flex-wrap', !verFiltros && 'max-lg:hidden')}>
              {!fam.sinFechas && <>
                <Campo icono={CalendarDays} t="Fecha inicial"><input type="date" value={f.desde} max={f.hasta} onChange={(e) => e.target.value && poner({ desde: e.target.value })} className="bg-transparent text-[13px] outline-none" /></Campo>
                <Campo icono={CalendarDays} t="Fecha final"><input type="date" value={f.hasta} min={f.desde} onChange={(e) => e.target.value && poner({ hasta: e.target.value })} className="bg-transparent text-[13px] outline-none" /></Campo>
              </>}
              {fam.selectores.map((s) => {
                const opciones = [...new Set(todas.map(s.valor).filter(Boolean) as string[])]
                  .sort((a, b) => (s.orden === 'num' ? Number(a) - Number(b) : a.localeCompare(b, 'es', { numeric: true })))
                return (
                  <Campo key={s.k} icono={s.icono} t={s.t}>
                    <select value={sel(s.k)} onChange={(e) => poner({ [`s_${s.k}`]: e.target.value || null })} className="w-full bg-transparent text-[13px] outline-none sm:max-w-40">
                      <option value="">Todos</option>
                      {opciones.map((o) => <option key={o} value={o}>{etiquetaSel(s, o)}</option>)}
                    </select>
                  </Campo>
                )
              })}
              {fam.estados && (
                <Campo icono={Activity} t="Estado">
                  <select value={f.estado} onChange={(e) => poner({ estado: e.target.value || null })} className="w-full bg-transparent text-[13px] outline-none sm:max-w-44">
                    <option value="">Todos</option>
                    {fam.estados.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                  </select>
                </Campo>
              )}
              {(nFiltros > 2 || seleccion.size > 0) && (
                <Button variant="ghost" size="sm" className="col-span-2 self-center" onClick={() => { setSeleccion(new Set()); poner({ estado: null, q: null, ...Object.fromEntries(fam.selectores.map((s) => [`s_${s.k}`, null])) }) }}>
                  <X className="size-3.5" />Limpiar filtros
                </Button>
              )}
            </div>

            {/* Tabla */}
            <Card>
              <CardContent className="p-0">
                {datos.isLoading ? <div className="p-4"><SkeletonList rows={6} /></div> : datos.isError ? (
                  <p className="text-destructive p-6 text-[13px]">{mensajeAmigable(datos.error, 'No se pudo cargar el reporte')}</p>
                ) : ordenadas.length === 0 ? (
                  <div className="text-muted-foreground flex flex-col items-center gap-2 p-10 text-[13px]"><CircleSlash className="size-6" />Sin registros con estos filtros.</div>
                ) : (
                  <>
                  {/* Celular y tableta: una tarjeta por registro */}
                  <div className="lg:hidden">
                    <div className="flex items-center gap-2 border-b border-border px-3 py-1">
                      <label className="flex min-h-11 items-center gap-2 text-[13px] font-semibold">
                        <input type="checkbox" className="size-5" checked={todasMarcadas}
                          onChange={() => setSeleccion(todasMarcadas ? new Set() : new Set(ordenadas.map((r) => indice.get(r)!)))} />
                        Todo
                      </label>
                      {columnasPantalla.some((c) => c.orden) && (
                        <label className="text-muted-foreground ml-auto flex min-h-11 items-center gap-1.5 text-[13px]">
                          <ArrowUpDown className="size-3.5" />
                          <select aria-label="Ordenar por" value={orden ? `${orden.k}|${orden.asc ? 'a' : 'd'}` : ''}
                            onChange={(e) => { const [k, d] = e.target.value.split('|'); setOrden(k ? { k, asc: d === 'a' } : null) }}
                            className="text-foreground max-w-44 bg-transparent font-semibold outline-none">
                            <option value="">Orden original</option>
                            {columnasPantalla.filter((c) => c.orden).flatMap((c) => [
                              <option key={c.k + 'a'} value={`${c.k}|a`}>{c.t} ↑</option>,
                              <option key={c.k + 'd'} value={`${c.k}|d`}>{c.t} ↓</option>,
                            ])}
                          </select>
                        </label>
                      )}
                    </div>
                    <ul className="divide-y divide-border">
                      {visibles.map((r) => {
                        const i = indice.get(r)!
                        const [c1, c2, ...resto] = columnasPantalla
                        const celda = (c: Columna) => (c.ver ? c.ver(r) : c.v(r))
                        return (
                          <li key={i} className={cn('flex gap-3 px-3 py-3', seleccion.has(i) && 'bg-primary/5')}>
                            <label className="-my-2 -ml-1 grid size-11 shrink-0 place-items-center">
                              <input type="checkbox" className="size-5" aria-label="Seleccionar" checked={seleccion.has(i)}
                                onChange={() => { const n = new Set(seleccion); if (n.has(i)) n.delete(i); else n.add(i); setSeleccion(n) }} />
                            </label>
                            <div className="min-w-0 flex-1 text-[13px]">
                              <p className="flex flex-wrap items-baseline gap-x-2 leading-snug">
                                {c1 && <span className="font-semibold"><span className="text-muted-foreground mr-1 text-[12px] font-normal">{c1.t}</span>{celda(c1)}</span>}
                                {c2 && <span><span className="text-muted-foreground mr-1 text-[12px]">· {c2.t}</span>{celda(c2)}</span>}
                              </p>
                              {resto.length > 0 && (
                                <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
                                  {resto.map((c) => (
                                    <div key={c.k} className={cn('min-w-0', (c.ancho ?? 12) >= 24 && 'col-span-2')}>
                                      <dt className="text-muted-foreground text-[12px]">{c.t}</dt>
                                      <dd className="break-words">{celda(c)}</dd>
                                    </div>
                                  ))}
                                </dl>
                              )}
                              <AccionesTarjeta fam={fam} r={r} rol={role} />
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full text-[13px]">
                      <thead className="bg-surface-subtle text-text-secondary text-left text-xs">
                        <tr>
                          <th className="h-10 w-10 px-3">
                            <input type="checkbox" aria-label="Seleccionar todo" checked={todasMarcadas}
                              onChange={() => setSeleccion(todasMarcadas ? new Set() : new Set(ordenadas.map((r) => indice.get(r)!)))} />
                          </th>
                          {columnasPantalla.map((c) => (
                            <th key={c.k} className={cn('h-10 px-2.5 font-semibold whitespace-nowrap', c.alinear === 'right' && 'text-right', c.alinear === 'center' && 'text-center')}>
                              {c.orden ? (
                                <button className="inline-flex items-center gap-1" onClick={() => setOrden(orden?.k === c.k ? { k: c.k, asc: !orden.asc } : { k: c.k, asc: true })}>
                                  {c.t}<ArrowUpDown className={cn('size-3.5', orden?.k === c.k ? 'text-primary' : 'text-muted-foreground')} />
                                </button>
                              ) : c.t}
                            </th>
                          ))}
                          <th className="bg-surface-subtle sticky right-0 z-10 h-10 px-3 text-center font-semibold shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {visibles.map((r) => {
                          const i = indice.get(r)!
                          return (
                            <tr key={i} className={cn('group hover:bg-surface-subtle h-10 transition-colors duration-150', seleccion.has(i) && 'bg-primary/5')}>
                              <td className="px-3 py-2"><input type="checkbox" aria-label="Seleccionar" checked={seleccion.has(i)}
                                onChange={() => { const n = new Set(seleccion); n.has(i) ? n.delete(i) : n.add(i); setSeleccion(n) }} /></td>
                              {columnasPantalla.map((c) => (
                                <td key={c.k} className={cn('px-2.5 py-2', c.alinear === 'right' && 'text-right tabular-nums', c.alinear === 'center' && 'text-center')}>
                                  {c.ver ? c.ver(r) : c.v(r)}
                                </td>
                              ))}
                              {/* Acciones fijas a la derecha (26/12): siempre a la vista aunque la tabla se desplace */}
                              <td className="bg-card group-hover:bg-surface-subtle sticky right-0 z-[1] px-3 py-1.5 shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)] focus-within:z-30"><Acciones fam={fam} r={r} rol={role} /></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Paginación */}
            {ordenadas.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <span className="flex items-center gap-2">Mostrar
                  <select value={porPagina} onChange={(e) => setPorPagina(Number(e.target.value))} className="bg-card rounded-md border border-border px-2 py-1 max-lg:min-h-11">
                    {POR_PAGINA.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select> por página
                </span>
                <Paginas pagina={pagina} paginas={paginas} ir={setPagina} />
                <span className="text-text-secondary px-1 tabular-nums">{fmtNumber(visibles.length)} de {fmtNumber(ordenadas.length)}</span>
              </div>
            )}
          </div>

          {/* Columna derecha: alcance e historial */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  <button type="button" aria-expanded={verAlcance} onClick={() => setVerAlcance((v) => !v)}
                    className="flex w-full items-center gap-2 text-left max-xl:min-h-11 xl:pointer-events-none">
                    <Target className="text-muted-foreground size-4" />Alcance
                    <span className="text-muted-foreground ml-auto text-[13px] font-normal">{fmtNumber(elegidas.length)} {seleccion.size ? 'seleccionados' : 'filtrados'}</span>
                    <ChevronDown className={cn('text-muted-foreground size-4 transition-transform xl:hidden', verAlcance && 'rotate-180')} />
                  </button>
                </CardTitle>
              </CardHeader>
              <CardContent className={cn('space-y-3 text-[13px]', !verAlcance && 'max-xl:hidden')}>
                <div>
                  <p className="flex items-center gap-2 font-semibold"><Filter className="size-4" />Filtros aplicados
                    <Badge className="ml-auto">{nFiltros} filtros</Badge></p>
                  <ul className="text-muted-foreground mt-1 space-y-0.5 pl-6">{aplicados.map((a) => <li key={a}>{a}</li>)}</ul>
                </div>
                <Dato i={User} t="Usuario" v={usuario} />
                <Dato i={CalendarDays} t="Corte" v={fmtDateTime(corte)} />
                <Dato i={Building2} t="Cliente" v={cliente} />
                <Dato i={Layers} t="Registros" v={`${fmtNumber(elegidas.length)}${seleccion.size ? ' seleccionados' : ' filtrados'}`} />
                <p className="bg-info-bg text-info-ink flex gap-2 rounded-md border-l-[3px] border-l-info p-2.5"><Info className="mt-0.5 size-4 shrink-0" />La exportación respeta los filtros aplicados y los permisos del usuario.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Layers className="text-muted-foreground size-4" />Historial de exportaciones</CardTitle></CardHeader>
              <CardContent className="p-0">
                {(historial.data ?? []).length === 0 ? <p className="text-muted-foreground px-4 pb-4 text-[13px]">Aún no exportas nada desde aquí.</p> : (
                  <ul className="divide-y divide-border">
                    {(historial.data ?? []).map((e) => {
                      const F = FORMATO[e.formato as Formato] ?? FORMATO.pdf
                      const viejo = e.estado === 'en_proceso' && Date.now() - new Date(e.created_at).getTime() > 30 * 60_000
                      const familia = FAMILIAS.find((x) => x.key === e.familia)?.label ?? e.familia
                      return (
                        <li key={e.id} className="flex items-center gap-2.5 px-4 py-2.5 text-[12px]" title={e.filtros_texto ?? ''}>
                          <F.i aria-hidden className="text-muted-foreground size-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{new Date(e.created_at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })} · {F.t}</p>
                            {/* Ronda 7 (R7-REP-02): exportados, aparte del universo filtrado y de la selección */}
                            <p className="text-muted-foreground truncate">{familia} · {e.registros != null ? `${fmtNumber(e.registros)} exportados` : '—'}
                              {e.filtros?.universo != null && e.filtros.universo !== e.registros ? ` de ${fmtNumber(e.filtros.universo)} en el filtro` : ''}
                              {e.filtros?.seleccion ? ` · ${fmtNumber(e.filtros.seleccion)} seleccionados` : ''}{progreso?.id === e.id ? ` · ${progreso?.texto}` : ''}</p>
                          </div>
                          {e.estado === 'listo' ? (
                            <>
                              <Badge variant="success">Listo</Badge>
                              <button type="button" onClick={() => descargar(e)} className="text-primary flex items-center gap-1 font-medium hover:underline max-lg:min-h-11"><Download className="size-3.5" />Descargar</button>
                            </>
                          ) : e.estado === 'en_proceso' && !viejo ? (
                            <>
                              <Badge variant="info"><Loader2 className="animate-spin" />En proceso</Badge>
                              {progreso?.id === e.id && <button type="button" onClick={() => { cancelar.current = e.id }} className="text-muted-foreground hover:text-foreground grid place-items-center max-lg:size-11" title="Cancelar" aria-label="Cancelar"><X className="size-3.5" /></button>}
                            </>
                          ) : (
                            <Badge variant={e.estado === 'error' ? 'danger' : 'neutral'} title={e.error ?? ''}>
                              {e.estado === 'error' ? 'Error' : e.estado === 'cancelado' ? 'Cancelada' : e.estado === 'expirado' ? 'Expirada' : 'Interrumpida'}
                            </Badge>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </PageBody>

      <Dialog open={!!previa} onOpenChange={(o) => !o && cerrarPrevia()}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Vista previa · {fam.titulo}</DialogTitle>
            <DialogDescription>{previa?.estado === 'cargando' ? 'Cargando la consulta…' : `${fmtNumber(elegidas.length)} registros · corte ${fmtDateTime(corte)} · ${aplicados.join(' · ')}`}</DialogDescription>
          </DialogHeader>
          {previa?.estado === 'cargando' ? <div className="grid h-40 place-items-center" role="status"><span className="text-muted-foreground flex items-center gap-2 text-[13px]"><Loader2 className="text-primary size-5 animate-spin" />Armando la vista previa…</span></div>
            : previa?.estado === 'vacia' ? <div className="text-muted-foreground grid h-40 place-items-center text-center text-[13px]"><span><strong className="text-foreground block text-sm">0 registros</strong>Sin registros con estos filtros: no hay nada que previsualizar.</span></div>
            : previa?.estado === 'error' ? (
              <div role="alert" className="bg-danger-bg text-danger-ink space-y-2 rounded-md border-l-[3px] border-l-danger p-4 text-[13px]">
                <p className="font-semibold">No se pudo mostrar la vista previa.</p><p>{previa.error}</p>
                <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void abrirPrevia()}>Reintentar</Button>
                  <Button size="sm" variant="outline" onClick={() => { cerrarPrevia(); exportar('pdf') }}>Descargar el PDF</Button></div>
              </div>
            ) : previa?.estado === 'lista' && (
              <>
                {previa.kpis.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {previa.kpis.map((k) => <span key={k.t} className="bg-surface-subtle rounded-sm border border-border px-2 py-0.5 text-[12px]"><strong className="tabular-nums">{k.v}</strong> <span className="text-muted-foreground">{k.t}</span></span>)}
                  </div>
                )}
                <div className="max-h-[calc(var(--vh)_*_55)] overflow-auto rounded-lg border border-border" data-vista-previa>
                  <table className="w-full text-[12px]">
                    <thead className="bg-surface-subtle sticky top-0 z-[1]"><tr>
                      {columnasExport.map((c) => <th key={c.k} className={cn('text-text-secondary h-10 px-2.5 text-left text-xs font-semibold whitespace-nowrap', c.alinear === 'right' && 'text-right', c.alinear === 'center' && 'text-center')}>{c.t}</th>)}
                    </tr></thead>
                    <tbody className="divide-y divide-border">
                      {previa.filas.map((f, i) => (
                        <tr key={i}>{columnasExport.map((c) => (
                          <td key={c.k} className={cn('px-2.5 py-1.5 align-top', (c.ancho ?? 12) >= 28 ? 'min-w-[200px]' : 'whitespace-nowrap', c.alinear === 'right' && 'text-right tabular-nums', c.alinear === 'center' && 'text-center')}>{f[c.k] || '—'}</td>
                        ))}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-muted-foreground text-[12px]">{fmtNumber(Math.min(elegidas.length, 300))} de {fmtNumber(elegidas.length)} {elegidas.length === 1 ? 'registro' : 'registros'} · mismas columnas que el PDF y el Excel.{elegidas.length > 300 ? ' La exportación los incluye todos.' : ''}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" onClick={() => { cerrarPrevia(); exportar('excel') }}><FileSpreadsheet className="size-4" />Exportar Excel</Button>
                  <Button onClick={() => { cerrarPrevia(); exportar('pdf') }}><FileText className="size-4" />Exportar PDF</Button>
                </div>
              </>
            )}
        </DialogContent>
      </Dialog>
    </>
  )
}

function Campo({ icono: I, t, children }: { icono: any; t: string; children: React.ReactNode }) {
  return (
    <label className="bg-card flex min-w-0 items-center gap-2 rounded-lg border border-border px-3 py-1.5">
      <I className="text-muted-foreground size-4 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col"><span className="text-text-secondary text-[12px] font-medium">{t}</span>{children}</span>
    </label>
  )
}

function Dato({ i: I, t, v }: { i: any; t: string; v: React.ReactNode }) {
  return <p className="flex items-center gap-2 border-t border-border pt-2"><I className="text-muted-foreground size-4" /><span className="w-20 font-semibold">{t}</span><span className="min-w-0 flex-1 truncate">{v}</span></p>
}

function accionesDe(fam: Familia, r: any, rol: string) {
  const ver = fam.ver?.(r)
  // «Editar autorizado»: solo quien puede editar el registro de origen (el servidor lo vuelve a comprobar)
  const editar = ['admin', 'supervisor', 'residente'].includes(rol) ? fam.editar?.(r) : null
  const ev = fam.evidencias?.(r)
  return [ver && { href: ver, t: 'Ver registro', i: Eye }, editar && { href: editar, t: 'Editar autorizado', i: Pencil }, ev && { href: ev, t: 'Ver evidencias', i: ImageIcon }].filter(Boolean) as { href: string; t: string; i: any }[]
}

/** Las mismas acciones que la tabla, como botones a la vista en la tarjeta del celular */
function AccionesTarjeta({ fam, r, rol }: { fam: Familia; r: any; rol: string }) {
  const items = accionesDe(fam, r, rol)
  if (!items.length) return null
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {items.map((x) => (
        <Link key={x.t} href={x.href} className="bg-card hover:bg-surface-subtle text-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-semibold">
          <x.i className="size-4" />{x.t}
        </Link>
      ))}
    </div>
  )
}

function Acciones({ fam, r, rol }: { fam: Familia; r: any; rol: string }) {
  const [abierto, setAbierto] = React.useState(false)
  const items = accionesDe(fam, r, rol)
  return (
    <div className="relative flex items-center justify-center gap-1">
      {items.map((x, k) => (
        <Link key={x.t} href={x.href} title={x.t} aria-label={x.t} className={cn('hover:bg-surface-subtle text-text-secondary hover:text-foreground hidden size-8 place-items-center rounded-md', k === 0 ? 'md:grid' : '2xl:grid')}><x.i className="size-4" /></Link>
      ))}
      <button onClick={() => setAbierto(!abierto)} className="hover:bg-surface-subtle grid size-8 place-items-center rounded-md" aria-label="Más acciones"><MoreVertical className="size-4" /></button>
      {abierto && (
        <>
          <button className="fixed inset-0 z-10 cursor-default" onClick={() => setAbierto(false)} aria-label="Cerrar" />
          <div className="bg-popover absolute top-9 right-0 z-20 w-48 rounded-lg border border-border p-1 shadow-overlay">
            {items.map((x) => (
              <Link key={x.t} href={x.href} className="hover:bg-surface-subtle flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px]"><x.i className="size-4" />{x.t}</Link>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Paginas({ pagina, paginas, ir }: { pagina: number; paginas: number; ir: (p: number) => void }) {
  const nums: (number | '…')[] = []
  for (let p = 0; p < paginas; p++) {
    // En el celular caben menos botones (44 px): primera, última y vecinas de la actual
    if (p === 0 || p === paginas - 1 || Math.abs(p - pagina) <= 1 || (pagina < 2 && p < 3)) nums.push(p)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }
  const B = ({ p, children, off, extremo }: { p: number; children: React.ReactNode; off?: boolean; extremo?: boolean }) => (
    <button type="button" disabled={off} onClick={() => ir(p)} className={cn('hover:bg-surface-subtle grid size-8 place-items-center rounded-md disabled:opacity-40 max-lg:size-11', extremo && 'max-sm:hidden')}>{children}</button>
  )
  return (
    <div className="flex flex-wrap items-center gap-0.5">
      <B p={0} off={pagina === 0} extremo><ChevronsLeft className="size-4" /></B>
      <B p={pagina - 1} off={pagina === 0}><ChevronLeft className="size-4" /></B>
      {nums.map((p, k) => p === '…' ? <span key={`e${k}`} className="px-1">…</span> : (
        <button key={p} type="button" onClick={() => ir(p)} className={cn('grid size-8 place-items-center rounded-md tabular-nums max-lg:size-11', p === pagina ? 'bg-primary text-primary-foreground' : 'hover:bg-surface-subtle')}>{p + 1}</button>
      ))}
      <B p={pagina + 1} off={pagina >= paginas - 1}><ChevronRight className="size-4" /></B>
      <B p={paginas - 1} off={pagina >= paginas - 1} extremo><ChevronsRight className="size-4" /></B>
    </div>
  )
}
