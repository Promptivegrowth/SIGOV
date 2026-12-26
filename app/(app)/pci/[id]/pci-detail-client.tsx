'use client'

import { usePlazosPci, etiquetaPlazo } from '@/lib/hooks/use-plazos-pci'
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import { Trash2 as IconoEliminar } from 'lucide-react'
import { DialogoMotivo } from '@/components/shared/dialogo-motivo'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowLeft, TriangleAlert, Zap, Search, CircleCheck,
  Download, Users, RotateCcw, ChevronDown, Send, Image as ImageIcon, ArrowUpDown, Gauge, UserCheck, Handshake, Plus, FileText, MoreHorizontal, ClipboardCheck,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/primitives'
import { SkeletonTable } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/select'
import { EmptyState, SemaforoBadge, Progresiva } from '@/components/shared/misc'
import { SuspensionDialog } from '@/components/pci/suspension-dialog'
import { PciItemSheet } from '@/components/pci/pci-item-sheet'
import { FormDialog } from '@/components/forms/form-dialog'
import { FotosReferencialesLote } from '@/components/pci/fotos-referenciales-lote'
import { PlazosDelPci } from '@/components/pci/configurar-plazos'
import { AnadirItemPci } from '@/components/pci/anadir-item'
import { CuadrillasDelPci } from '@/components/pci/cuadrillas-del-pci'
import { ResumenPci, FasesFoto } from '@/components/pci/resumen-pci'
import { descargarPdf, descargarExcel, type ReportMeta } from '@/lib/reports'
import { PCI_PRIORITY, SEMAFORO, estadoPci, publicadoPci, type Semaforo } from '@/lib/constants'
import { etiquetaDeLado } from '@/lib/lados'
import { cn, fmtDate, fmtNumber, truncate, toISODate } from '@/lib/utils'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

/**
 * Los estados por los que se filtra un PCI, como se ven en el mapa y la app:
 * «Por validar» espera a SERVICON, «Validado SERVICON» espera la conformidad
 * de COVINCA y «Conforme COVINCA» ya la tiene (OBS 8). «Por revisar» es lo
 * que espera a COVINCA, haya o no validado SERVICON.
 */
const ESTADOS_FILTRO = [
  { clave: 'pendiente', label: 'Por atender', color: 'var(--text-tertiary)' },
  { clave: 'en_atencion', label: 'En ejecución', color: 'var(--primary)' },
  { clave: 'por_validar', label: 'Por validar SERVICON', color: 'var(--chart-1)' },
  { clave: 'validado_servicon', label: 'Validado · sin publicar', color: 'var(--info)' },
  { clave: 'publicado', label: 'Publicado · decisión COVINCA', color: 'var(--heading)' },
  // Rediseño UX (22/12): el naranja «observado» de la paleta (--observado)
  { clave: 'observado', label: 'Observado', color: 'var(--observado)' },
  { clave: 'validado', label: 'Conforme COVINCA', color: 'var(--success)' },
  { clave: 'por_revisar', label: 'Por revisar (COVINCA)', color: 'var(--chart-1)' },
] as const

function coincideEstado(r: any, clave: string): boolean {
  const e = estadoPci(r).clave
  if (clave === 'por_validar') return e === 'levantado' || e === 'subsanado'
  // Ronda 6 (PCI-03): validado sin publicar y publicado (pendiente de decisión) por separado
  if (clave === 'validado_servicon') return e === 'validado_servicon' && !publicadoPci(r)
  if (clave === 'publicado') return e === 'validado_servicon' && publicadoPci(r)
  if (clave === 'por_revisar') return ['levantado', 'subsanado', 'validado_servicon'].includes(e)
  return e === clave
}

export function PciDetailClient({ pciId }: { pciId: string }) {
  const { service, can, profile, role } = useSession()
  const params = useSearchParams()
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])

  const [q, setQ] = React.useState('')
  const [semFilter, setSemFilter] = React.useState<string>('todos')
  // El aviso abre el PCI ya filtrado: «PCI 70 tiene 8 ítems observados» (CASO 41)
  const [statusFilter, setStatusFilter] = React.useState<string>(() => {
    const e = params.get('estado')
    if (e === 'por_validar') return role === 'visor' ? 'por_revisar' : 'por_validar'
    return e && ESTADOS_FILTRO.some((x) => x.clave === e) ? e : 'todos'
  })
  const [reasignar, setReasignar] = React.useState<{ crewId: string; motivo: string } | null>(null)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [suspOpen, setSuspOpen] = React.useState(params.get('suspension') === '1')
  const [sheetItem, setSheetItem] = React.useState<any>(null)
  const [exporting, setExporting] = React.useState<string | null>(null)
  // Por km para que la cuadrilla avance en orden por la vía (Elvis, 21/10)
  const [orden, setOrden] = React.useState<'item' | 'km_asc' | 'km_desc' | 'vence'>('item')
  const [lote, setLote] = React.useState(false)
  // Pedido de Elvis (30/11): eliminar ítems o el PCI cargados por error (sin avance)
  const [eliminar, setEliminar] = React.useState<'items' | 'pci' | null>(null)
  // Ronda 6 (PCI-05): alta manual de un ítem (borrador o publicado), solo para quien gestiona
  const [anadir, setAnadir] = React.useState(false)
  const router = useRouter()
  const pathname = usePathname()
  // Rediseño UX (22/12): pestañas Resumen | Ítems | Plazos y cuadrillas. Un aviso
  // que abre el PCI filtrado o en un ítem va directo a «Ítems», como antes.
  type Vista = 'resumen' | 'items' | 'plazos'
  const [vista, setVistaLocal] = React.useState<Vista>(() => {
    const v = params.get('vista')
    if (v === 'resumen' || v === 'items' || v === 'plazos') return v
    return params.get('estado') || params.get('item') ? 'items' : 'resumen'
  })
  const setVista = (v: Vista) => {
    setVistaLocal(v)
    const n = new URLSearchParams(params.toString())
    n.set('vista', v)
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const eliminarItems = async (motivo: string) => {
    const { data, error } = await sb.rpc('pci_items_eliminar' as any, { p_items: [...selected], p_motivo: motivo } as any)
    if (error) { toast.error(mensajeAmigable(error)); return false }
    const r = data as any
    if (r.eliminados) toast.success(`${r.eliminados} ítems eliminados`, { description: 'Quedan en la auditoría con el motivo.' })
    if (r.no_eliminados?.length) toast.warning(`No se eliminaron ${r.no_eliminados.length} ítems con avance`, { description: r.no_eliminados.slice(0, 8).join(', ') + (r.no_eliminados.length > 8 ? '…' : ''), duration: 12000 })
    setSelected(new Set())
    qc.invalidateQueries({ queryKey: ['pci-items', pciId] })
  }
  const eliminarPci = async (motivo: string) => {
    const { data, error } = await sb.rpc('pci_eliminar' as any, { p_pci: pciId, p_motivo: motivo } as any)
    if (error) { toast.error(mensajeAmigable(error), { duration: 12000 }); return false }
    toast.success('PCI eliminado', { description: `${(data as any)?.items ?? 0} ítems dados de baja. Queda en la auditoría con el motivo.` })
    qc.invalidateQueries({ queryKey: ['pcis'] })
    router.push('/pci')
  }

  const scrollRef = React.useRef<HTMLDivElement>(null)

  const pci = useQuery({
    queryKey: ['pci', pciId],
    queryFn: async () => {
      const { data, error } = await sb.from('pcis').select('*').eq('id', pciId).single()
      if (error) throw error
      return data
    },
  })

  const items = useQuery({
    queryKey: ['pci-items', pciId],
    queryFn: async () => {
      // Un PCI puede traer más de 1 000 ítems: se pagina para no perder
      // ninguno. Por número de ítem (único en el PCI) y no por desplazamiento:
      // con «offset» cada página volvía a calcular las anteriores (CP-20)
      const filas: any[] = []
      let desde = -1
      for (let vuelta = 0; vuelta < 50; vuelta++) {
        const { data, error } = await sb.from('v_pci_items')
          .select('*')
          .eq('pci_id', pciId)
          .gt('item_number', desde)
          .order('item_number')
          .limit(1000)
        if (error) throw error
        const lote = data ?? []
        filas.push(...lote)
        if (lote.length < 1000) break
        desde = Number((lote[lote.length - 1] as any).item_number)
      }
      return filas
    },
  })

  // Sugerencias del buscador: descripciones, tramos y números de ítem del PCI
  const sugerenciasItems = React.useMemo(() => sugerir(
    (items.data ?? []).flatMap((r: any) => [r.description, r.section_name]),
    (items.data ?? []).map((r: any) => r.item_number != null && String(r.item_number)),
  ), [items.data])

  const filtered = React.useMemo(() => {
    let rows = items.data ?? []
    if (semFilter !== 'todos') rows = rows.filter((r: any) => r.semaforo === semFilter)
    if (statusFilter !== 'todos') rows = rows.filter((r: any) => coincideEstado(r, statusFilter))
    if (q) {
      const s = q.toLowerCase()
      rows = rows.filter(
        (r: any) =>
          r.description?.toLowerCase().includes(s) ||
          String(r.item_number).includes(s) ||
          r.section_name?.toLowerCase().includes(s)
      )
    }
    const km = (r: any, sinDato: number) => (r.prog_start_m == null ? sinDato : Number(r.prog_start_m))
    const porItem = (a: any, b: any) => (a.item_number ?? 0) - (b.item_number ?? 0)
    if (orden === 'km_asc') rows = [...rows].sort((a, b) => km(a, Infinity) - km(b, Infinity) || porItem(a, b))
    else if (orden === 'km_desc') rows = [...rows].sort((a, b) => km(b, -Infinity) - km(a, -Infinity) || porItem(a, b))
    else if (orden === 'vence') rows = [...rows].sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')) || porItem(a, b))
    return rows
  }, [items.data, semFilter, statusFilter, q, orden])

  const conReferencia = React.useMemo(() => (items.data ?? []).filter((r: any) => r.foto_referencia_path).length, [items.data])
  const cuadrillasDelPci = React.useMemo(
    () => [...new Set((items.data ?? []).map((r: any) => r.crew_name).filter(Boolean))] as string[],
    [items.data])
  const esObservado = React.useCallback((r: any) => coincideEstado(r, 'observado'), [])

  // Virtualización: un PCI puede traer cientos de ítems
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 84,
    overscan: 12,
  })

  // El aviso de un ítem abre su ficha (?item=)
  const itemPedido = params.get('item')
  React.useEffect(() => {
    if (!itemPedido || !items.data) return
    const it = items.data.find((r: any) => r.id === itemPedido)
    if (it) setSheetItem(it)
  }, [itemPedido, items.data])

  // Cuántos hay en cada estado real (OBS 8: «Por validar» y «Conforme» aparte)
  const porEstado = React.useMemo(() => {
    const acc: Record<string, number> = {}
    for (const r of items.data ?? []) for (const e of ESTADOS_FILTRO) if (coincideEstado(r, e.clave)) acc[e.clave] = (acc[e.clave] ?? 0) + 1
    return acc
  }, [items.data])

  const counts = React.useMemo(() => {
    const acc: Record<string, number> = {}
    for (const r of items.data ?? []) acc[r.semaforo!] = (acc[r.semaforo!] ?? 0) + 1
    return acc
  }, [items.data])

  // Cuántos ítems tiene cada plazo, para la tabla de vencimientos
  const porPlazo = React.useMemo(() => {
    const acc: Record<number, number> = {}
    for (const r of items.data ?? []) if (r.term_days != null) acc[r.term_days] = (acc[r.term_days] ?? 0) + 1
    return acc
  }, [items.data])

  const p = pci.data
  const prio = p ? PCI_PRIORITY[p.priority as keyof typeof PCI_PRIORITY] : null
  const total = items.data?.length ?? 0
  const done = counts.ok ?? 0

  const toggleAll = () => {
    if (selected.size === filtered.length) setSelected(new Set())
    else setSelected(new Set(filtered.map((r: any) => r.id)))
  }

  // Asignar pasa por la base: queda quién, cuándo, de qué cuadrilla a cuál y
  // el motivo, y a la cuadrilla nueva le llega un aviso por PCI (CASO 6, 36)
  const bulkAssign = async (crewId: string, motivo?: string) => {
    const ids = [...selected]
    const yaTenian = (items.data ?? []).some((r: any) => selected.has(r.id) && r.assigned_crew_id && r.assigned_crew_id !== crewId)
    if (yaTenian && !motivo) { setReasignar({ crewId, motivo: '' }); return }
    const { data, error } = await sb.rpc('reasignar_cuadrilla', { p_tipo: 'pci', p_ids: ids, p_crew: crewId, p_motivo: motivo })
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(`${(data as any)?.cambiados ?? ids.length} ítems asignados`)
    setSelected(new Set())
    setReasignar(null)
    qc.invalidateQueries({ queryKey: ['pci-items', pciId] })
  }

  // El plazo se elige de la lista cerrada del contrato (OBS-08)
  const { plazos } = usePlazosPci()
  const bulkPlazo = async (plazo: string) => {
    const ids = [...selected]
    const { data, error } = await sb.rpc('pci_fijar_plazo' as any, { p_items: ids, p_plazo: Number(plazo) } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(`Plazo de ${etiquetaPlazo(Number(plazo))} fijado`, { description: `${(data as any)?.items ?? ids.length} ítems; su vencimiento se recalculó` })
    setSelected(new Set())
    qc.invalidateQueries({ queryKey: ['pci-items', pciId] })
  }

  // OBS-07: el PCI es borrador hasta que se publica; recién ahí lo ven las
  // cuadrillas y a cada jefe le llega el aviso. Volver a publicar tras
  // reasignar avisa solo a los jefes que faltaban.
  const [publicando, setPublicando] = React.useState(false)
  const publicar = async () => {
    setPublicando(true)
    const { data, error } = await sb.rpc('publicar_pci', { p_pci_id: pciId })
    setPublicando(false)
    if (error) return toast.error(mensajeAmigable(error))
    const r = data as { avisados: number; sin_cuadrilla: number }
    const yaEstaba = !!pci.data?.published_at
    toast.success(yaEstaba ? 'Aviso enviado a los jefes que faltaban' : 'PCI publicado a las cuadrillas', {
      description: [
        r.avisados === 0 ? 'Ningún jefe nuevo por avisar' : `${r.avisados} jefe${r.avisados === 1 ? '' : 's'} de cuadrilla avisado${r.avisados === 1 ? '' : 's'}`,
        r.sin_cuadrilla > 0 && `${r.sin_cuadrilla} ítem${r.sin_cuadrilla === 1 ? '' : 's'} sin cuadrilla: nadie los verá hasta asignarlos`,
      ].filter(Boolean).join(' · '),
      duration: 8000,
    })
    qc.invalidateQueries({ queryKey: ['pci', pciId] })
    qc.invalidateQueries({ queryKey: ['pcis'] })
  }

  const exportar = async (format: 'pdf' | 'excel') => {
    setExporting(format)
    try {
      const rows = filtered.map((i: any) => ({
        item: i.item_number,
        descripcion: truncate(i.description, 120),
        tramo: i.section_name ?? '-',
        // Ronda 6 (PCI-04): inicio y fin como columnas distintas, km+mmm
        inicio: i.prog_start_txt ?? '-',
        fin: i.prog_end_txt ?? '-',
        lado: i.side ? etiquetaDeLado(i.side) : '-',
        longitud: i.longitud_km != null ? Number(i.longitud_km).toFixed(3) : '-',
        plazo: i.term_days + ' d',
        vence: fmtDate(i.due_date),
        semaforo: SEMAFORO[i.semaforo as Semaforo]?.label ?? i.semaforo,
        estado: estadoPci(i).label,
        cuadrilla: i.crew_name ?? '-',
        // Como la columna ENCARGADO del control del PCI: quién lo ejecutó
        encargado: i.ejecutado_por ?? i.encargado ?? '-',
        fotos: i.evidence_count,
      }))
      const cols = [
        { header: 'Ítem', key: 'item', align: 'right' as const, width: 8 },
        { header: 'Descripción', key: 'descripcion', width: 62 },
        { header: 'Tramo', key: 'tramo', width: 24 },
        { header: 'Inicio', key: 'inicio', width: 11 },
        { header: 'Fin', key: 'fin', width: 11 },
        { header: 'Lado', key: 'lado', width: 12 },
        { header: 'Longitud (km)', key: 'longitud', align: 'right' as const, width: 11 },
        { header: 'Plazo', key: 'plazo', align: 'right' as const, width: 10 },
        { header: 'Vence', key: 'vence', width: 13 },
        { header: 'Semáforo', key: 'semaforo', width: 14 },
        { header: 'Estado', key: 'estado', width: 14 },
        { header: 'Cuadrilla', key: 'cuadrilla', width: 20 },
        { header: 'Encargado', key: 'encargado', width: 18 },
        { header: 'Fotos', key: 'fotos', align: 'center' as const, width: 8 },
      ]
      const meta: ReportMeta = {
        titulo: 'PCI ' + (p?.code ?? ''),
        subtitulo: p?.title,
        servicio: service.name,
        cliente: service.client_name,
        contrato: service.contract_code,
        periodo: 'Notificado el ' + fmtDate(p?.notified_on) + ' - plazo base ' + (p?.default_days ?? 0) + ' días',
        generadoPor: profile.full_name,
        // Lo que se filtró y cuántos ítems salen (OBS 9)
        filtros: [
          statusFilter !== 'todos' && 'Estado: ' + (ESTADOS_FILTRO.find((x) => x.clave === statusFilter)?.label ?? statusFilter),
          semFilter !== 'todos' && 'Plazo: ' + (SEMAFORO[semFilter as Semaforo]?.label ?? semFilter),
          q && `Búsqueda: «${q}»`,
        ].filter(Boolean).join(' · ') || undefined,
        registros: rows.length,
        cuadrilla: [...new Set(filtered.map((i: any) => i.crew_name).filter(Boolean))].join(', ') || null,
      }
      const stamp = toISODate(new Date())
      if (format === 'pdf') {
        await descargarPdf('SIGOV_' + (p?.code ?? 'PCI') + '_' + stamp, meta, cols, rows, {
          landscape: true,
          kpis: [
            { label: 'Items', value: fmtNumber(filtered.length) },
            { label: 'Por validar', value: fmtNumber((porEstado.por_validar ?? 0) + (porEstado.validado_servicon ?? 0) + (porEstado.publicado ?? 0)) },
            { label: 'Conformes COVINCA', value: fmtNumber(porEstado.validado ?? 0) },
            { label: 'Observados', value: fmtNumber(porEstado.observado ?? 0) },
            { label: 'Vencidos', value: fmtNumber(counts.vencido ?? 0) },
            { label: 'Criticos', value: fmtNumber(counts.rojo ?? 0) },
          ],
        })
      } else {
        await descargarExcel('SIGOV_' + (p?.code ?? 'PCI') + '_' + stamp, meta, [
          { name: 'Ítems PCI', columns: cols, rows },
        ])
      }
      toast.success('Reporte generado')
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo generar el reporte'))
    } finally {
      setExporting(null)
    }
  }

  const crews = useQuery({
    queryKey: ['crews', service.id],
    queryFn: async () => {
      const { data } = await sb
        .from('crews')
        .select('id, code, name, color')
        .eq('service_id', service.id)
        .is('deleted_at', null)
      return data ?? []
    },
  })

  return (
    <>
      <PageHeader
        mono={!!p}
        title={p ? `PCI · ${p.code}` : 'PCI'}
        description={p?.title && p.title !== p.code ? p.title : undefined}
        actions={
          <>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/pci">
                <ArrowLeft className="size-4" />
                Volver
              </Link>
            </Button>
            {/* La lámina de seguimiento que COVINCA arma para cada PCI (Elvis, 26/10) */}
            <Button variant="outline" asChild>
              <Link href={`/pci/${pciId}/estado`}>
                <Gauge className="size-4" />
                Estado situacional
              </Link>
            </Button>
            {/* Lleva a la bandeja de revisión de este PCI: aquí no se valida nada */}
            {['supervisor', 'residente', 'admin'].includes(role) && (porEstado.por_validar ?? 0) > 0 && (
              <Button asChild>
                <Link href={`/revision-reportes?tab=${role === 'supervisor' ? 'por_validar' : 'todos'}&pci=${pciId}`}>
                  <ClipboardCheck className="size-4" />
                  {role === 'supervisor' ? 'Validar' : 'Revisar'} {fmtNumber(porEstado.por_validar ?? 0)} {(porEstado.por_validar ?? 0) === 1 ? 'ítem' : 'ítems'}
                </Link>
              </Button>
            )}
            {can.manage && p && (
              <Button
                variant={p.published_at ? 'outline' : 'default'}
                loading={publicando}
                onClick={publicar}
                title={p.published_at ? 'Avisa a los jefes de cuadrilla que recibieron ítems después de publicar' : undefined}
              >
                <Send className="size-4" />
                {p.published_at ? 'Avisar a nuevas cuadrillas' : 'Publicar a las cuadrillas'}
              </Button>
            )}
            {can.manage && ['alta', 'critica'].includes(p?.priority ?? '') && (
              <Button
                variant="outline"
                onClick={() => setSuspOpen(true)}
              >
                <Zap className="size-4" />
                {p?.suspension_applied_at ? 'Ver reprogramación' : 'Reprogramar semana'}
              </Button>
            )}
            {/* Rediseño UX (22/12): las acciones de uso ocasional, en un solo
                menú. Son las mismas, con las mismas condiciones por rol. */}
            {(can.manage || role === 'visor' || (p && ['admin', 'residente', 'supervisor'].includes(role))) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">
                    <MoreHorizontal className="size-4" />
                    Más acciones
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {['supervisor', 'admin'].includes(role) && p && (
                    <DropdownMenuItem asChild>
                      <Link href={`/asignacion-pci?pci=${pciId}`}><UserCheck className="size-4" />Asignar PCI completo</Link>
                    </DropdownMenuItem>
                  )}
                  {['supervisor', 'admin'].includes(role) && p?.published_at && (
                    <DropdownMenuItem asChild>
                      <Link href={`/apoyo-temporal?pci=${pciId}`}><Handshake className="size-4" />Apoyo temporal</Link>
                    </DropdownMenuItem>
                  )}
                  {/* Ronda 6 (PCI-05): las dos rutas de alta, solo si el rol puede ejecutarlas */}
                  {can.manage && p && (
                    <>
                      <DropdownMenuItem onSelect={() => setAnadir(true)} data-anadir-item>
                        <Plus className="size-4" />
                        Añadir ítem
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/importar?kind=pci"><FileText className="size-4" />Importar Excel</Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  {(can.manage || role === 'visor') && (
                    <DropdownMenuItem onSelect={() => setLote(true)} title="Cargar las fotos del panel fotográfico de COVINCA, una por ítem">
                      <ImageIcon className="size-4" />
                      Fotos referenciales
                    </DropdownMenuItem>
                  )}
                  {['admin', 'residente', 'supervisor'].includes(role) && p && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => setEliminar('pci')}>
                        <IconoEliminar className="size-4" />
                        Eliminar PCI
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {/* PDF y Excel: los ítems con los filtros de «Ítems», como antes */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" loading={!!exporting}>
                  <Download className="size-4" />
                  Exportar
                  <ChevronDown className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => exportar('pdf')}>
                  <FileText className="size-4" />
                  PDF de los ítems
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportar('excel')}>
                  <Download className="size-4" />
                  Excel de los ítems
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      >
        {p && (
          <div className="flex flex-wrap items-center gap-2">
            {p.published_at ? (
              <Badge variant="success">
                <span className="bg-success size-1.5 rounded-full" />
                Publicado el {fmtDate(p.published_at)}
              </Badge>
            ) : (
              <Badge variant="warning" title="Las cuadrillas no lo ven hasta que se publique">
                Borrador · sin publicar
              </Badge>
            )}
            <Badge variant="neutral">
              {['alta', 'critica'].includes(p.priority) && <span aria-hidden className="bg-destructive size-1.5 rounded-full" />}
              Prioridad {prio!.label}
            </Badge>
            {cuadrillasDelPci.length > 0 && (
              <Badge variant="outline" title={cuadrillasDelPci.join(', ')}>
                <Users className="size-3" />
                {cuadrillasDelPci.length === 1 ? cuadrillasDelPci[0] : `${cuadrillasDelPci.length} cuadrillas`}
              </Badge>
            )}
            <Badge variant="outline">
              Notificado el {fmtDate(p.notified_on)}
            </Badge>
            {p.suspension_applied_at && (
              <Badge variant="danger">
                
                Programación reordenada el {fmtDate(p.suspension_applied_at)}
              </Badge>
            )}
          </div>
        )}
        <div role="tablist" aria-label="Secciones del PCI" className="-mb-px mt-4 flex gap-1 overflow-x-auto">
          {([
            ['resumen', 'Resumen', null],
            ['items', 'Ítems', total],
            ['plazos', 'Plazos y cuadrillas', null],
          ] as const).map(([v, t, n]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={vista === v}
              onClick={() => setVista(v)}
              className={cn(
                'relative flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-sm whitespace-nowrap transition-colors lg:min-h-10',
                vista === v
                  ? 'text-primary font-semibold after:bg-primary after:absolute after:inset-x-0 after:bottom-0 after:h-0.5'
                  : 'text-text-secondary hover:text-foreground font-medium',
              )}
            >
              {t}
              {n != null && (
                <span className={cn('rounded-sm px-1.5 text-xs leading-4 font-medium tabular-nums', vista === v ? 'bg-info-bg text-primary' : 'bg-neutral-bg text-neutral-ink')}>{fmtNumber(n)}</span>
              )}
            </button>
          ))}
        </div>
      </PageHeader>

      <PageBody className="space-y-4">
        {vista === 'resumen' && (
          !p || items.isLoading ? (
            <SkeletonTable rows={6} cols={4} />
          ) : (
            <ResumenPci
              pci={p}
              items={items.data ?? []}
              done={done}
              estados={ESTADOS_FILTRO.filter((e) => e.clave !== 'por_revisar')}
              porEstado={porEstado}
              esObservado={esObservado}
              alFiltrarEstado={(clave) => { setStatusFilter(clave); setSemFilter('todos'); setVista('items') }}
              alAbrirItem={setSheetItem}
              alOrdenarPorVencimiento={() => { setOrden('vence'); setVista('items') }}
              mostrarProgramacion={role !== 'visor'}
            />
          )
        )}

        {vista === 'plazos' && (
          <>
            {p && (
              <PlazosDelPci
                pciId={p.id}
                editable={['admin', 'supervisor', 'residente'].includes(role)}
                alGuardar={() => {
                  qc.invalidateQueries({ queryKey: ['pci', pciId] })
                  qc.invalidateQueries({ queryKey: ['pci-items', pciId] })
                }}
              />
            )}
            {p?.published_at ? (
              <CuadrillasDelPci pciId={pciId} items={items.data ?? []} />
            ) : p && (
              <p className="text-muted-foreground rounded-lg border border-dashed border-border px-4 py-3 text-[13px]">
                La visibilidad por cuadrilla se configura cuando el PCI esté publicado.
              </p>
            )}
          </>
        )}

        {vista === 'items' && (<>
        {/* Estado del ítem: barra segmentada con su cifra (desliza en el celular) */}
        <div role="group" aria-label="Filtrar por estado" className="bg-surface-subtle border-border flex gap-0.5 overflow-x-auto rounded-md border p-0.5">
          {[{ clave: 'todos', label: 'Todos', color: '' }, ...ESTADOS_FILTRO.filter((e) => e.clave !== 'por_revisar')].map((e) => {
            const activo = statusFilter === e.clave
            const n = e.clave === 'todos' ? total : porEstado[e.clave] ?? 0
            return (
              <button
                key={e.clave}
                type="button"
                aria-pressed={activo}
                onClick={() => setStatusFilter(activo && e.clave !== 'todos' ? 'todos' : e.clave)}
                className={cn(
                  'flex min-h-11 shrink-0 items-center gap-2 rounded-sm border px-3 text-[13px] font-medium whitespace-nowrap transition-colors sm:min-h-8',
                  activo ? 'bg-card border-border-strong text-foreground' : 'text-text-secondary hover:text-foreground border-transparent'
                )}
              >
                {e.color && <span aria-hidden className="size-1.5 rounded-full" style={{ background: e.color }} />}
                {e.label}
                <span className={cn('text-xs font-semibold tabular-nums', activo ? 'text-foreground' : 'text-muted-foreground')}>{fmtNumber(n)}</span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative max-w-sm flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
            <Input
              placeholder="Buscar ítem, descripción o tramo…"
              sugerencias={sugerenciasItems}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-9"
            />
          </div>
          {/* El semáforo es del plazo; el estado va en la barra de arriba */}
          <Select value={semFilter} onValueChange={setSemFilter}>
            <SelectTrigger className="w-48" aria-label="Plazo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Plazo: todos ({fmtNumber(total)})</SelectItem>
              {(['verde', 'ambar', 'rojo', 'vencido'] as Semaforo[]).map((k) => (
                <SelectItem key={k} value={k}>
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: `var(--sem-${k})` }} />
                    {SEMAFORO[k].label} ({fmtNumber(counts[k] ?? 0)})
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los estados</SelectItem>
              {ESTADOS_FILTRO.map((e) => (
                <SelectItem key={e.clave} value={e.clave}>{e.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={orden} onValueChange={(v) => setOrden(v as typeof orden)}>
            <SelectTrigger className="w-60" aria-label="Ordenar">
              <ArrowUpDown className="text-muted-foreground size-3.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="item">Por n.º de ítem</SelectItem>
              <SelectItem value="km_asc">Por km, de menor a mayor</SelectItem>
              <SelectItem value="km_desc">Por km, de mayor a menor</SelectItem>
              <SelectItem value="vence">Por vencimiento</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-muted-foreground ml-auto text-xs tabular-nums">
            {fmtNumber(filtered.length)} {filtered.length === 1 ? 'ítem' : 'ítems'} · {fmtNumber(conReferencia)} con foto referencial
          </span>
        </div>

        {/* Acciones masivas */}
        {selected.size > 0 && can.manage && (
          <div className="bg-info-bg border-info-border flex flex-wrap items-center gap-3 rounded-md border px-4 py-2">
            <span className="text-[13px] font-semibold">{selected.size} seleccionados</span>
            <Select onValueChange={(v) => void bulkAssign(v)}>
              <SelectTrigger size="sm" className="w-52">
                <SelectValue placeholder="Asignar a cuadrilla…" />
              </SelectTrigger>
              <SelectContent>
                {(crews.data ?? []).map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select onValueChange={bulkPlazo}>
              <SelectTrigger size="sm" className="w-44">
                <SelectValue placeholder="Fijar plazo…" />
              </SelectTrigger>
              <SelectContent>
                {plazos.map((d) => <SelectItem key={d} value={String(d)}>{etiquetaPlazo(d)}</SelectItem>)}
              </SelectContent>
            </Select>
            {['admin', 'residente', 'supervisor'].includes(role) && (
              <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setEliminar('items')}>
                <IconoEliminar className="size-3.5" />Eliminar ítems
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Limpiar
            </Button>
          </div>
        )}
        </>)}
        <DialogoMotivo
          abierto={eliminar === 'items'}
          titulo={`Eliminar ${selected.size} ítem${selected.size === 1 ? '' : 's'}`}
          descripcion={<><p>Solo se eliminan los ítems <b>sin avance</b>: sin fotos, sin registros de campo, sin revisiones y sin publicar a COVINCA. Los que tengan avance se mantienen y se te indica cuáles.</p></>}
          alConfirmar={eliminarItems}
          alCerrar={() => setEliminar(null)}
        />
        <DialogoMotivo
          abierto={eliminar === 'pci'}
          titulo={`Eliminar ${p?.code ?? 'el PCI'}`}
          descripcion={<><p>Se da de baja el PCI con todos sus ítems. Solo es posible si <b>ningún ítem tiene avance</b> (fotos, registros, revisiones o publicación); si alguno lo tiene, se te indica cuál.</p><p>Úsalo para una importación equivocada.</p></>}
          accion="Eliminar PCI"
          alConfirmar={eliminarPci}
          alCerrar={() => setEliminar(null)}
        />

        {/* Tabla virtualizada */}
        {vista !== 'items' ? null : items.isLoading ? (
          <SkeletonTable rows={10} cols={6} />
        ) : !filtered.length ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState icon={TriangleAlert} title="Sin ítems que coincidan" description="Ajusta los filtros para ver más resultados." />
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="bg-surface-subtle text-text-secondary flex h-10 items-center gap-3 border-b border-border px-4 text-xs leading-4 font-semibold">
              {can.manage && (
                <Checkbox
                  checked={selected.size > 0 && selected.size === filtered.length}
                  onCheckedChange={toggleAll}
                  aria-label="Seleccionar todos"
                />
              )}
              <span className="w-10">#</span>
              <span className="flex-1">Descripción</span>
              <span className="hidden w-40 lg:block">Ubicación</span>
              <span className="hidden w-28 md:block">Vence</span>
              <span className="w-28">Semáforo</span>
              <span className="hidden w-24 xl:block">Cuadrilla</span>
              <span className="hidden w-[92px] text-center sm:block" title="Antes · Durante · Después">Fotos A·D·DP</span>
            </div>

            <div ref={scrollRef} className="max-h-[calc(var(--vh)_*_62)] overflow-auto">
              <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map((v) => {
                  const r: any = filtered[v.index]
                  const isSel = selected.has(r.id)
                  return (
                    <div
                      key={r.id}
                      // Alto medido: en el celular la descripción ocupa varias líneas y se encimaba (ronda 5)
                      data-index={v.index}
                      ref={virtualizer.measureElement}
                      className={cn(
                        'absolute inset-x-0 top-0 flex min-h-[62px] cursor-pointer items-center gap-3 border-b border-border px-4 py-2.5 text-[13px] transition-colors',
                        isSel ? 'bg-info-bg' : 'hover:bg-surface-subtle'
                      )}
                      style={{ transform: `translateY(${v.start}px)` }}
                    >
                      {can.manage && (
                        <span className="relative z-10">
                          <Checkbox
                            checked={isSel}
                            onCheckedChange={() => {
                              const next = new Set(selected)
                              isSel ? next.delete(r.id) : next.add(r.id)
                              setSelected(next)
                            }}
                            aria-label={'Seleccionar item ' + r.item_number}
                          />
                        </span>
                      )}
                      <span className="text-muted-foreground flex w-10 items-center gap-1 font-mono text-[13px] tabular-nums">
                        {r.item_number}
                        {r.foto_referencia_path && <ImageIcon className="text-primary size-3" aria-label="Con foto referencial" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{truncate(r.description, 110)}</span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {r.activity_name ?? 'Sin actividad asignada'}
                        </span>
                        {/* Rediseño UX (22/12): el estado del ítem a la vista; en el celular, también sus fotos */}
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          {(() => {
                            const est = estadoPci(r)
                            return <Badge variant={est.variant}>{est.label}</Badge>
                          })()}
                          {(r.requires_evidence || r.evidence_count > 0) && (
                            <span className="sm:hidden">
                              <FasesFoto antes={Number(r.fotos_antes ?? 0)} durante={Number(r.fotos_durante ?? 0)} despues={Number(r.fotos_despues ?? 0)} />
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="hidden w-40 lg:block">
                        <span className="block truncate text-xs">{r.section_name ?? '—'}</span>
                        <Progresiva from={r.prog_start_m} className="text-xs text-muted-foreground" />
                      </span>
                      <span className="hidden w-28 md:block">
                        <span className="block text-xs tabular-nums">{fmtDate(r.due_date)}</span>
                        <span className="text-muted-foreground block text-xs">
                          plazo {r.term_days}d
                        </span>
                      </span>
                      <span className="w-28">
                        <SemaforoBadge value={r.semaforo} days={r.days_left} />
                      </span>
                      <span className="hidden w-24 truncate text-xs xl:block">
                        {r.crew_name ?? <span className="text-muted-foreground">—</span>}
                      </span>
                      <button
                        onClick={() => setSheetItem(r)}
                        className="absolute inset-0 z-0"
                        aria-label={'Abrir item ' + r.item_number}
                      />
                      <span className="relative z-10 hidden w-[92px] text-center sm:block">
                        {r.requires_evidence || r.evidence_count > 0 ? (
                          <FasesFoto antes={Number(r.fotos_antes ?? 0)} durante={Number(r.fotos_durante ?? 0)} despues={Number(r.fotos_despues ?? 0)} />
                        ) : (
                          <CircleCheck className="text-muted-foreground/40 mx-auto size-3.5" aria-label="No requiere fotos" />
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </Card>
        )}
      </PageBody>

      <FotosReferencialesLote open={lote} onOpenChange={setLote} items={(items.data ?? []) as any} />

      {/* Reasignar ítems que ya tenían cuadrilla: el motivo queda en el historial */}
      <FormDialog
        open={!!reasignar}
        onOpenChange={(v) => !v && setReasignar(null)}
        title="Motivo de la reasignación"
        description="Algunos ítems ya tenían cuadrilla. Queda registrado quién, cuándo, de qué cuadrilla a cuál y por qué."
        fields={[{ name: 'motivo', label: 'Motivo', type: 'textarea', required: true, span: 2 }]}
        size="sm"
        submitLabel="Reasignar"
        onSubmit={async (v) => { if (reasignar) await bulkAssign(reasignar.crewId, String(v.motivo).trim()) }}
      />

      {p && can.manage && (
        <AnadirItemPci
          open={anadir}
          onOpenChange={setAnadir}
          pci={{ id: p.id, code: p.code, published_at: p.published_at, default_days: p.default_days }}
          siguiente={Math.max(0, ...((items.data ?? []) as any[]).map((i) => Number(i.item_number) || 0)) + 1}
          plazos={plazos}
          crews={(crews.data ?? []) as any[]}
        />
      )}

      <PciItemSheet
        item={sheetItem}
        onClose={() => setSheetItem(null)}
        crews={crews.data ?? []}
      />

      {p && (
        <SuspensionDialog
          open={suspOpen}
          onOpenChange={setSuspOpen}
          pci={p}
          onApplied={() => {
            qc.invalidateQueries({ queryKey: ['pci', pciId] })
            qc.invalidateQueries({ queryKey: ['plan-items'] })
          }}
        />
      )}
    </>
  )
}
