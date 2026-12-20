'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import { MenuFila } from '@/components/shared/menu-fila'
import { useQuery } from '@tanstack/react-query'
import { Search, Layers, Image as ImageIcon, AlertCircle, Eye, Download, Info, FileSpreadsheet } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { Chip, Rotulo, AtajosFecha, ArbolZip } from '@/components/paquetes/descarga-ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate, fmtDateTime, fmtNumber, fmtProgresiva } from '@/lib/utils'
import { fotosOficiales, aJpegReal, capturaDesconocida, capturaManifiesto } from '@/lib/fotos-oficiales'
import { reportePdf, nombreCliente, type ReportMeta, type FotoInforme } from '@/lib/reports'
import { codigoDeLado } from '@/lib/lados'
import { useRecordado } from '@/lib/hooks/use-volver'

/** Ronda 6 (REP-06): las tres etapas del ítem por separado, sin depender del historial. */
function etapas(i: any) {
  const pub = Number(i.publicacion_version ?? 0)
  return {
    validacion: i.validado_servicon_at ? `Validado ${fmtDate(i.validado_servicon_at)}`
      : ['pendiente', 'en_atencion'].includes(i.status) ? 'Sin atender' : i.status === 'observado' ? 'Observado' : 'Por validar',
    publicacion: pub > 0 ? `Publicado v${pub}${i.publicacion_pendiente ? ' · cambios por publicar' : ''}` : 'Sin publicar',
    decision: pub <= 0 ? 'No aplica (sin publicar)' : i.covinca_estado === 'conforme' ? 'Conforme' : i.covinca_estado === 'observado' ? 'Observado' : 'Pendiente de decisión',
  }
}
import { toast } from 'sonner'
import { carpetaPci, carpetaPlazo } from '@/lib/covinca'
import { mensajeAmigable } from '@/lib/errores'

/**
 * «Exportar expediente» (maquetas V04/V08; guía 9.9 y decisión n.º 3).
 *
 * Exactamente lo seleccionado: PCI_<n>/<n>_DIAS/ITEM_<n>/ con las fotos
 * oficiales ITEM_<n>(1).jpg, (2), (3) y las Después adicionales (3)_A y
 * (3)_B, en JPEG real; manifiesto con los faltantes (no se rellenan fotos);
 * Excel con la foto anclada a su fila; PDF y panel fotográfico; mapa solo
 * si hay coordenadas. Los filtros se aplican al paquete y al reporte. Al
 * Visor solo le llega lo publicado (lo recorta la base).
 */
type Fila = {
  id: string; pci_id: string; pci_code: string; item_number: number; term_days: number; due_date: string
  activity_name: string | null; prog_start_m: number | null; prog_end_m: number | null; crew_name: string | null
  status: string; fotos: any[]; observado: boolean
}
const corto = (c: string) => String(c).replace(/^PCI-\d{4}-0*/, '')

export function ExpedienteClient() {
  const { service, profile, role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  // Ronda 6 (REP-04): PCI, plazo y filtros se recuerdan en la pestaña: abrir un
  // ítem y volver deja el expediente como estaba (no salta al PCI inicial)
  const k = `expediente:${service.id}`
  const [pci, setPci] = useRecordado(`${k}:pci`, '')
  const [plazo, setPlazo] = useRecordado(`${k}:plazo`, '')
  const [crew, setCrew] = useRecordado(`${k}:crew`, '')
  const [estado, setEstado] = useRecordado(`${k}:estado`, '')
  const [q, setQ] = useRecordado(`${k}:q`, '')
  // Desde / Hasta (V04/V08): por fecha de vencimiento del ítem
  const [desde, setDesde] = useRecordado(`${k}:desde`, '')
  const [hasta, setHasta] = useRecordado(`${k}:hasta`, '')
  // SUP-03: se guardan las exclusiones del usuario; buscar o filtrar no reactiva lo que desmarcó
  const [excl, setExcl] = React.useState<Set<string>>(new Set())
  const alternar = (id: string, incluir: boolean) => setExcl((x) => { const n = new Set(x); if (incluir) n.delete(id); else n.add(id); return n })
  const [formatos, setFormatos] = React.useState({ excel: true, pdf: true, panel: true, jpg: true, mapa: false })
  const [historial, setHistorial] = React.useState(true)
  const [previa, setPrevia] = React.useState(false)
  const [estadoPaquete, setEstadoPaquete] = React.useState<'' | 'En preparación' | 'Listo' | 'Error'>('')

  const pcis = useQuery({
    queryKey: ['exp-pcis', service.id],
    queryFn: async () => ((await sb.from('pcis').select('id, code').eq('service_id', service.id).is('deleted_at', null).order('code', { ascending: false })).data ?? []) as any[],
  })
  // El PCI recordado manda; el primero de la lista solo si no hay uno recordado (o ya no existe)
  React.useEffect(() => {
    if (!pcis.data?.length) return
    let rec = ''
    try { rec = JSON.parse(sessionStorage.getItem(`sigov:${k}:pci`) ?? '""') } catch { /* nada */ }
    if (rec && pcis.data.some((x) => x.id === rec)) { if (pci !== rec) setPci(rec); return }
    if (!pci || !pcis.data.some((x) => x.id === pci)) setPci(pcis.data[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pcis.data])

  const items = useQuery({
    queryKey: ['exp-items', pci],
    enabled: !!pci,
    queryFn: async () => {
      const { data: its } = await sb.from('v_pci_items')
        .select('id, pci_id, pci_code, item_number, term_days, due_date, activity_name, prog_start_m, prog_end_m, side, crew_name, status, assigned_crew_id, validado_servicon_at, publicacion_version, publicacion_pendiente, covinca_estado')
        .eq('pci_id', pci).order('item_number')
      const { data: ev } = await sb.from('v_evidences')
        .select('id, pci_item_id, phase, storage_path, master_path, thumb_path, taken_at, created_at, lat, lng, origen_captura, fecha_original')
        .eq('pci_id', pci).or('autorizacion_pendiente.is.null,autorizacion_pendiente.eq.false')
      const { data: obs } = await sb.from('revision_observaciones').select('pci_item_id, estado').eq('pci_id', pci).neq('estado', 'cerrada')
      const abiertas = new Set((obs ?? []).map((o: any) => o.pci_item_id))
      const porItem = new Map<string, any[]>()
      for (const e of (ev ?? []) as any[]) porItem.set(e.pci_item_id, [...(porItem.get(e.pci_item_id) ?? []), e])
      return ((its ?? []) as any[]).map((i) => ({ ...i, fotos: porItem.get(i.id) ?? [], observado: abiertas.has(i.id) || i.status === 'observado' })) as Fila[]
    },
  })
  const plazos = [...new Set((items.data ?? []).map((i) => i.term_days))].sort((a, b) => a - b)
  const cuadrillas = [...new Set((items.data ?? []).map((i) => i.crew_name).filter(Boolean))] as string[]

  const visibles = (items.data ?? []).filter((i) => {
    if (plazo && String(i.term_days) !== plazo) return false
    if (desde && String(i.due_date) < desde) return false
    if (hasta && String(i.due_date) > hasta) return false
    if (crew && i.crew_name !== crew) return false
    if (q && !String(i.item_number).includes(q.trim())) return false
    const { faltan } = fotosOficiales(i.item_number, i.fotos)
    if (estado === 'completo' && faltan.length) return false
    if (estado === 'incompleto' && !faltan.length) return false
    if (estado === 'observado' && !i.observado) return false
    // Los ítems sin fotos también van: salen como incompletos en el manifiesto de faltantes
    return true
  })
  React.useEffect(() => { setExcl(new Set()) }, [pci]) // otro PCI: selección nueva
  const sel = new Set(visibles.filter((i) => !excl.has(i.id)).map((i) => i.id))
  const elegidos = visibles.filter((i) => sel.has(i.id))
  const totalFotos = elegidos.reduce((s, i) => s + i.fotos.length, 0)
  const conFaltantes = elegidos.filter((i) => fotosOficiales(i.item_number, i.fotos).faltan.length > 0).length
  const soloObservados = elegidos.filter((i) => i.observado).length
  const observados = elegidos.filter((i) => i.observado || fotosOficiales(i.item_number, i.fotos).faltan.length > 0).length
  const conCoordenadas = elegidos.some((i) => i.fotos.some((f) => f.lat != null && f.lng != null))
  // Una sola convención en todo SIGOV: la de la estructura documental que aprobó COVINCA
  // (PCI_50/7_DIAS/ITEM_53), igual que la Entrega COVINCA. Cambio aprobado el 19/12/2026.
  const carpeta = (i: Fila) => `${carpetaPci(i.pci_code)}/${carpetaPlazo(i.term_days)}/ITEM_${i.item_number}`

  const archivos = () => {
    const lista: string[] = []
    for (const i of elegidos) {
      if (formatos.jpg) for (const o of fotosOficiales(i.item_number, i.fotos).oficiales) lista.push(`${carpeta(i)}/${o.nombre}`)
    }
    const base = `PCI_${corto(elegidos[0]?.pci_code ?? '')}`
    if (elegidos.length) lista.push(`${base}/MANIFIESTO.csv`)
    if (formatos.excel) lista.push(`${base}/SEGUIMIENTO_${base}.xlsx`)
    if (formatos.pdf) lista.push(`${base}/REPORTE_${base}.pdf`)
    if (formatos.panel) lista.push(`${base}/PANEL_FOTOGRAFICO_${base}.pdf`)
    if (formatos.mapa && conCoordenadas) lista.push(`${base}/MAPA_${base}.geojson`)
    if (historial) lista.push(`${base}/HISTORIAL_REVISIONES.csv`)
    return lista
  }

  const meta = (): ReportMeta => ({
    titulo: `Expediente PCI ${corto(elegidos[0]?.pci_code ?? '')}`, servicio: service.name,
    cliente: nombreCliente((service as any).client_name), periodo: `Al ${fmtDate(new Date())}`, generadoPor: profile.full_name,
    filtros: [plazo && `Plazo ${plazo} días`, crew && `Cuadrilla ${crew}`, estado && `Estado ${estado}`].filter(Boolean).join(' · ') || undefined,
    registros: elegidos.length,
  })

  const generar = async () => {
    if (!elegidos.length) { toast.info('Selecciona al menos un ítem'); return }
    setEstadoPaquete('En preparación')
    try {
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const base = `PCI_${corto(elegidos[0].pci_code)}`
      const manifiesto = ['carpeta,archivo,fase,captura,origen,estado']
      const urlsDespues: (string | null)[] = []
      for (const i of elegidos) {
        const { oficiales, faltan } = fotosOficiales(i.item_number, i.fotos)
        for (const o of oficiales) {
          if (formatos.jpg) {
            const { data } = await sb.storage.from('evidencias').download(o.foto.master_path ?? o.foto.storage_path)
            if (data) zip.file(`${carpeta(i)}/${o.nombre}`, await aJpegReal(data))
          }
          manifiesto.push(`${carpeta(i)},${o.nombre},${o.fase},${capturaManifiesto(o.foto)},${o.foto.origen_captura ?? 'camara_sigov'},incluida`)
        }
        for (const f of faltan) manifiesto.push(`${carpeta(i)},,${f},,,FALTA`)
        const despues = oficiales.find((o) => o.fase === 3)
        if (despues) {
          const { data: s } = await sb.storage.from('evidencias').createSignedUrl(despues.foto.thumb_path ?? despues.foto.storage_path, 3600)
          urlsDespues.push(s?.signedUrl ?? null)
        } else urlsDespues.push(null)
      }
      // BOM + CRLF: Excel en Windows abre el CSV con tildes legibles.
      zip.file(`${base}/MANIFIESTO.csv`, String.fromCharCode(0xfeff) + manifiesto.join('\r\n'))
      const filas = elegidos.map((i) => {
        const { faltan } = fotosOficiales(i.item_number, i.fotos)
        return { pci: corto(i.pci_code), item: i.item_number, plazo: `${i.term_days} días`, vence: fmtDate(i.due_date), actividad: i.activity_name ?? '',
          progresiva: `${fmtProgresiva(i.prog_start_m)}${i.prog_end_m && i.prog_end_m !== i.prog_start_m ? ` – ${fmtProgresiva(i.prog_end_m)}` : ''}`,
          cuadrilla: i.crew_name ?? '', evidencia: faltan.length ? `Falta ${faltan.join(', ')}` : 'Completo', fotos: i.fotos.length, foto: '',
          // Ronda 6 (REP-06): validación interna, publicación y decisión del cliente, cada una en su columna
          lado: codigoDeLado((i as any).side) || '—', ...etapas(i) }
      })
      const cols = [
        { header: 'PCI', key: 'pci', width: 8 }, { header: 'Ítem', key: 'item', width: 8 }, { header: 'Plazo', key: 'plazo', width: 10 },
        { header: 'Vence', key: 'vence', width: 12 }, { header: 'Actividad', key: 'actividad', width: 34 }, { header: 'Progresiva', key: 'progresiva', width: 20 },
        { header: 'Lado', key: 'lado', width: 7 }, { header: 'Cuadrilla', key: 'cuadrilla', width: 16 }, { header: 'Evidencia', key: 'evidencia', width: 22 }, { header: 'Fotos', key: 'fotos', width: 8 },
        // Al Visor (COVINCA) la validación interna de SERVICON no le corresponde: ve publicación y decisión
        ...(role === 'visor' ? [] : [{ header: 'Validación SERVICON', key: 'validacion', width: 20 }]),
        { header: 'Publicación a COVINCA', key: 'publicacion', width: 20 }, { header: 'Decisión COVINCA', key: 'decision', width: 20 },
      ]
      if (formatos.excel) {
        const ExcelJS = (await import('exceljs')).default ?? (await import('exceljs'))
        const wb = new (ExcelJS as any).Workbook()
        const ws = wb.addWorksheet('Expediente', { views: [{ state: 'frozen', ySplit: 1 }] })
        ws.columns = [...cols, { header: 'Foto Después', key: 'foto', width: 22 }]
        ws.getRow(1).font = { bold: true }
        filas.forEach((f) => ws.addRow(f))
        ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length + 1 } }
        for (let k = 0; k < urlsDespues.length; k++) {
          const u = urlsDespues[k]
          if (!u) continue
          const blob = await fetch(u).then((r) => r.blob()).catch(() => null)
          if (!blob) continue
          const jpg = await aJpegReal(blob)
          const b64 = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(jpg) })
          ws.getRow(k + 2).height = 70
          const id = wb.addImage({ base64: b64, extension: 'jpeg' })
          // Anclada a su celda: se oculta y se mueve con la fila al filtrar u ordenar
          ws.addImage(id, { tl: { col: cols.length + 0.05, row: k + 1 + 0.05 }, br: { col: cols.length + 0.95, row: k + 1 + 0.95 }, editAs: 'twoCell' })
        }
        zip.file(`${base}/SEGUIMIENTO_${base}.xlsx`, await wb.xlsx.writeBuffer())
      }
      if (formatos.pdf) {
        const doc = await reportePdf(meta(), cols.map((c) => ({ header: c.header, key: c.key })), filas, { cover: false, landscape: true,
          intro: 'Atendido no equivale a expediente completo ni a conformidad del cliente. Los faltantes constan en el manifiesto.' })
        zip.file(`${base}/REPORTE_${base}.pdf`, doc.output('arraybuffer'))
      }
      if (formatos.panel) {
        // Ronda 6 (REP-02): cada foto con su fase en una franja (dos Después: «Después 1 de 2»)
        // y el ítem completo al pie: PCI, ítem, plazo, actividad, progresiva, lado y cuadrilla
        const fotosPanel: FotoInforme[] = []
        for (const i of elegidos) {
          const { oficiales } = fotosOficiales(i.item_number, i.fotos)
          const despues = oficiales.filter((o) => o.fase === 3)
          const prog = `${fmtProgresiva(i.prog_start_m)}${i.prog_end_m && i.prog_end_m !== i.prog_start_m ? ` – ${fmtProgresiva(i.prog_end_m)}` : ''}`
          for (const o of oficiales) {
            const fase = o.fase === 1 ? 'Antes' : o.fase === 2 ? 'Durante' : despues.length > 1 ? `Después ${despues.indexOf(o) + 1} de ${despues.length}` : 'Después'
            const { data: s } = await sb.storage.from('evidencias').createSignedUrl(o.foto.storage_path, 3600)
            if (s?.signedUrl) fotosPanel.push({ url: s.signedUrl, titulo: `${fase} · ${o.nombre}`,
              fase: { texto: fase.toUpperCase(), tono: o.fase === 1 ? 'antes' : o.fase === 2 ? 'durante' : 'despues' },
              pie: `${i.pci_code} · Ítem ${i.item_number} · plazo ${i.term_days} días · ${i.activity_name ?? ''} · ${prog} · ${codigoDeLado((i as any).side) || 'sin lado'} · ${i.crew_name ?? 'sin cuadrilla'} · captura ${capturaDesconocida(o.foto) ? 'desconocida (galería sin fecha original)' : fmtDateTime(o.foto.taken_at)}` })
          }
        }
        const doc = await reportePdf({ ...meta(), titulo: `Panel fotográfico · ${base}` }, [{ header: 'Ítem', key: 'item' }, { header: 'Evidencia', key: 'evidencia' }],
          filas.map((f) => ({ item: f.item, evidencia: f.evidencia })), { cover: false, fotos: fotosPanel })
        zip.file(`${base}/PANEL_FOTOGRAFICO_${base}.pdf`, doc.output('arraybuffer'))
      }
      if (formatos.mapa && conCoordenadas) {
        const features = elegidos.flatMap((i) => i.fotos.filter((f) => f.lat != null).map((f) => ({
          type: 'Feature', geometry: { type: 'Point', coordinates: [f.lng, f.lat] },
          properties: { pci: corto(i.pci_code), item: i.item_number, fase: f.phase, captura: f.taken_at } })))
        zip.file(`${base}/MAPA_${base}.geojson`, JSON.stringify({ type: 'FeatureCollection', features }))
      }
      if (historial) {
        const lineas = ['item,fecha,usuario,origen,evento,version']
        for (const i of elegidos) {
          const { data } = await sb.rpc('pci_item_historial', { p_item: i.id })
          for (const h of (data ?? []) as any[]) lineas.push(`${i.item_number},${h.cuando},"${h.quien ?? ''}",${h.entidad ?? ''},"${String(h.detalle).replace(/"/g, "'")}",${h.version ?? ''}`)
        }
        zip.file(`${base}/HISTORIAL_REVISIONES.csv`, String.fromCharCode(0xfeff) + lineas.join('\r\n'))
      }
      const blob = await zip.generateAsync({ type: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `EXPEDIENTE_${base}${plazo ? `_${carpetaPlazo(Number(plazo))}` : ''}.zip`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      setEstadoPaquete('Listo')
    } catch (e) {
      setEstadoPaquete('Error')
      toast.error(mensajeAmigable(e, 'No se pudo generar el paquete; reintenta'))
    }
  }

  const casilla = (k: keyof typeof formatos, t: string, deshabilitado?: string) => (
    <label className={cn('flex min-h-9 items-center gap-2 rounded-lg border px-2.5 text-[13px] max-lg:min-h-11',
      formatos[k] && !deshabilitado ? 'border-primary/50 bg-primary/[0.04]' : 'border-border', deshabilitado && 'text-muted-foreground')}>
      <input type="checkbox" className="size-4" checked={formatos[k] && !deshabilitado} disabled={!!deshabilitado} onChange={(e) => setFormatos((x) => ({ ...x, [k]: e.target.checked }))} />
      {t}{deshabilitado && <span className="text-[12px]">({deshabilitado})</span>}
    </label>
  )

  // Solo presentación: el nombre y las rutas son los mismos que escribe `generar`
  const nombreZip = elegidos[0] ? `EXPEDIENTE_${carpetaPci(elegidos[0].pci_code)}${plazo ? `_${carpetaPlazo(Number(plazo))}` : ''}.zip` : 'EXPEDIENTE.zip'
  const rutasZip = archivos()

  return (
    <>
      <PageHeader title="Expediente de un PCI"
        description={`${pcis.data?.find((p) => p.id === pci)?.code ?? 'PCI'}${plazo ? ` / Plazo ${plazo} días` : ''} · carpetas PCI › plazo › ítem con fotos (1) Antes, (2) Durante y (3) Después`} />
      <PageBody className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Card>
            <CardContent className="space-y-5 p-4 sm:p-5">
              <div>
                <Rotulo>PCI</Rotulo>
                <Select value={pci} onValueChange={(v) => v && setPci(v)}><SelectTrigger aria-label="PCI"><SelectValue placeholder="PCI" /></SelectTrigger>
                  <SelectContent>{(pcis.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.code}</SelectItem>)}</SelectContent></Select>
              </div>
              {plazos.length > 0 && (
                <div>
                  <Rotulo>Plazo</Rotulo>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Plazo">
                    <Chip activo={!plazo} onClick={() => setPlazo('')}>Todos</Chip>
                    {plazos.map((p) => <Chip key={p} activo={plazo === String(p)} onClick={() => setPlazo(String(p))}>{p} {p === 1 ? 'día' : 'días'}</Chip>)}
                  </div>
                </div>
              )}
              <div>
                <Rotulo>Vencimiento del ítem</Rotulo>
                <AtajosFecha desde={desde} hasta={hasta} alElegir={(d, h) => { setDesde(d); setHasta(h) }} className="mb-2" />
                <div className="grid grid-cols-2 gap-2 text-[12px]">
                  <label><span className="text-muted-foreground mb-1 block">Desde</span><Input type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} /></label>
                  <label><span className="text-muted-foreground mb-1 block">Hasta</span><Input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} /></label>
                </div>
                {(desde || hasta) && (
                  <button type="button" onClick={() => { setDesde(''); setHasta('') }} className="text-primary mt-1 min-h-8 text-[12.5px] font-medium hover:underline max-lg:min-h-11">Quitar fechas</button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Select value={crew || '__t'} onValueChange={(v) => v && setCrew(v === '__t' ? '' : v)}><SelectTrigger aria-label="Cuadrilla"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__t">Cuadrilla: Todas</SelectItem>{cuadrillas.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
                <Select value={estado || '__t'} onValueChange={(v) => v && setEstado(v === '__t' ? '' : v)}><SelectTrigger aria-label="Estado"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__t">Estado: Todos</SelectItem><SelectItem value="completo">Completo</SelectItem>
                    <SelectItem value="incompleto">Con faltantes</SelectItem><SelectItem value="observado">Observado</SelectItem></SelectContent></Select>
              </div>
              <div className="relative"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ítem..." className="pl-8" /></div>
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <strong>Ítems ({fmtNumber(elegidos.length)} de {fmtNumber(visibles.length)})</strong>
                  <label className="flex min-h-9 items-center gap-1.5 max-lg:min-h-11"><input type="checkbox" className="size-4" checked={visibles.length > 0 && elegidos.length === visibles.length}
                    onChange={(e) => setExcl((x) => { const n = new Set(x); visibles.forEach((i) => (e.target.checked ? n.delete(i.id) : n.add(i.id))); return n })} />Seleccionar todos los del filtro</label>
                </div>
                {items.isLoading ? <SkeletonList rows={5} /> : visibles.length === 0 ? <p className="text-muted-foreground text-[13px]">{items.isError ? 'No se pudo cargar la lista de ítems; vuelve a intentarlo.' : 'Ningún ítem cumple este filtro (no es un error de carga).'}</p> : (
                  <div className="max-h-[calc(var(--vh)_*_50)] divide-y divide-border overflow-y-auto rounded-lg border border-border">
                    {visibles.map((i) => {
                      const { faltan } = fotosOficiales(i.item_number, i.fotos)
                      return (
                        <label key={i.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
                          <input type="checkbox" className="size-4" checked={sel.has(i.id)} onChange={(e) => alternar(i.id, e.target.checked)} />
                          <strong className="w-14">Ítem {i.item_number}</strong>
                          <span className="text-muted-foreground text-[12px]">{i.term_days} {i.term_days === 1 ? 'día' : 'días'}</span>
                          <span className={cn('rounded-md px-2 py-0.5 text-[12px] font-semibold', faltan.length ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300' : 'bg-success/12 text-success')}>
                            {faltan.length ? `Falta ${faltan.join(', ')}` : 'Completo'}</span>
                          {i.observado && <span className="bg-observado/12 text-observado rounded-md px-2 py-0.5 text-[12px] font-semibold">Observado</span>}
                          <span className="text-muted-foreground ml-auto flex items-center gap-1 text-[12px]"><ImageIcon className="size-3.5" />{i.fotos.length} fotos</span>
                          <Link href={`/pci/${i.pci_id}/item/${i.id}`} onClick={(e) => e.stopPropagation()} aria-label={`Ver ítem ${i.item_number}`}
                            className="hover:bg-secondary inline-flex size-9 items-center justify-center rounded-md max-lg:size-11"><Eye className="text-muted-foreground size-4" /></Link>
                          <span onClick={(e) => e.preventDefault()}><MenuFila opciones={[
                            { t: 'Ver ítem', href: `/pci/${i.pci_id}/item/${i.id}` },
                            { t: 'Ver evidencia', href: `/pci/${i.pci_id}/item/${i.id}?tab=evidencia` },
                            { t: 'Ver documentos', href: `/pci/${i.pci_id}/item/${i.id}?tab=documentos` },
                            { t: 'Historial del ítem', href: `/pci/${i.pci_id}/item/${i.id}?tab=historial` },
                            { t: sel.has(i.id) ? 'Quitar de la selección' : 'Agregar a la selección', onClick: () => alternar(i.id, !sel.has(i.id)) },
                          ]} /></span>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="xl:sticky xl:top-4 xl:self-start">
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[15px] font-semibold">Vista previa del ZIP</p>
                <span className="bg-card text-muted-foreground rounded-full border border-border px-2.5 py-1 text-[12px]">PCI › plazo › ítem</span>
              </div>
              {elegidos.length ? (
                <ArbolZip nombreZip={nombreZip} rutas={rutasZip} conteos porCarpeta={5} />
              ) : <p className="text-muted-foreground text-[13px]">Selecciona ítems para ver cómo queda.</p>}

              <div>
                <Rotulo>Qué incluir</Rotulo>
                <div className="grid grid-cols-2 gap-2">
                  {casilla('jpg', 'Fotos JPG')}{casilla('panel', 'Panel fotográfico')}{casilla('pdf', 'PDF')}{casilla('excel', 'Excel')}
                  {casilla('mapa', 'Mapa', conCoordenadas ? undefined : 'Sin coordenadas')}
                </div>
                <label className="mt-2 flex min-h-9 items-center gap-2 text-[13px] max-lg:min-h-11"><input type="checkbox" className="size-4" checked={historial} onChange={(e) => setHistorial(e.target.checked)} />Incluir historial de revisiones</label>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2">
                {[[elegidos.length, 'Ítems', Layers, 'text-primary'], [totalFotos, 'Fotos', ImageIcon, 'text-success'],
                  [conFaltantes, 'Con fases faltantes', AlertCircle, 'text-violet-600'], [soloObservados, 'Observados', AlertCircle, 'text-observado']].map(([v, t, I, c]: any) => (
                  <div key={t} className="bg-secondary/40 flex items-center gap-2 rounded-lg px-3 py-2"><I className={cn('size-4 shrink-0', c)} />
                    <span className="text-[12.5px]"><strong className="text-[15px] tabular-nums">{fmtNumber(v)}</strong> <span className="text-muted-foreground">{t}</span></span></div>
                ))}
              </div>
              {observados > 0 && (
                <p className="flex items-start gap-1.5 rounded-md bg-violet-500/[0.08] px-2.5 py-2 text-[12.5px] font-semibold text-violet-700 dark:text-violet-300">
                  <Info className="mt-0.5 size-3.5 shrink-0" />Se incluyen {observados} ítems observados o incompletos; los faltantes constan en el manifiesto (no son observaciones).</p>
              )}
              <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
                <Button variant="outline" onClick={() => setPrevia(true)} disabled={!elegidos.length}><Eye className="size-4" />Detalle</Button>
                <SiPuede modulo="reportes" accion="exportar"><Button variant="success" size="lg" className="w-full" onClick={generar} loading={estadoPaquete === 'En preparación'} disabled={!elegidos.length}><Download className="size-5" />Descargar ZIP</Button></SiPuede>
              </div>
              {estadoPaquete && <p className={cn('text-[12.5px] font-medium', estadoPaquete === 'Error' ? 'text-destructive' : estadoPaquete === 'Listo' ? 'text-success' : 'text-info')}>
                Estado: {estadoPaquete}{estadoPaquete === 'Error' ? ' · puedes reintentar sin duplicar' : ''}</p>}
              <p className="text-muted-foreground text-[12px]">Los filtros se aplican al paquete y al reporte. {role === 'visor' ? 'Solo información publicada.' : ''} Para varios PCI y meses a la vez, usa <Link href="/paquetes" className="text-primary font-medium hover:underline">Descargar evidencias</Link>.</p>
            </CardContent>
          </Card>
        </div>
      </PageBody>
      <Dialog open={previa} onOpenChange={setPrevia}>
        <DialogContent className="max-h-[calc(var(--vh)_*_80)] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Vista previa del paquete</DialogTitle>
            <DialogDescription>{elegidos.length} ítems · {archivos().length} archivos</DialogDescription>
          </DialogHeader>
          <div>
            <p className="mb-1 text-[12.5px] font-semibold">Ítems incluidos ({elegidos.length})</p>
            <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border text-[12px]">
              {elegidos.map((i) => {
                const { faltan } = fotosOficiales(i.item_number, i.fotos)
                return (
                  <p key={i.id} className="flex items-center gap-2 px-2 py-1">
                    <strong className="w-14">Ítem {i.item_number}</strong>
                    <span className={faltan.length ? 'text-violet-700 dark:text-violet-300' : 'text-success'}>{faltan.length ? `Falta ${faltan.join(', ')} (va en el manifiesto)` : 'Completo'}</span>
                    {i.observado && <span className="text-destructive">· Observado</span>}
                    <span className="text-muted-foreground ml-auto">{i.fotos.length} fotos</span>
                  </p>
                )
              })}
            </div>
          </div>
          <p className="text-[12.5px] font-semibold">Archivos que se generarán</p>
          <div className="font-mono text-[12px]">{archivos().map((a) => <p key={a} className="flex items-center gap-1.5">{a.endsWith('.xlsx') ? <FileSpreadsheet className="size-3" /> : null}{a}</p>)}</div>
        </DialogContent>
      </Dialog>
    </>
  )
}
