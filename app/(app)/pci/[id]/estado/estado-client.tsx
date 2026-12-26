'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft, ArrowUpDown, CalendarClock, FileDown, Gauge, ImageDown, ListChecks,
} from 'lucide-react'
import { createClient, fetchAll } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { LoadError } from '@/components/shared/misc'
import { StatStrip } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  calcularEstado, diaMes, fechaPeru, pciCorto, SITUACION,
  type EstadoSituacional, type FilaEstado, type ItemEstado, type Sector, type Situacion,
} from '@/lib/estado-situacional'
import { cn, fmtDate, fmtNumber, truncate } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { toast } from 'sonner'
import { Kpi as KpiUx, Pestanas, Plegable, Etiqueta, BarraAvance } from '@/components/pci/ux-pci'

const plazoTexto = (d: number | null) => (d == null ? 'Sin plazo' : d === 1 ? '1 día' : `${d} días`)

/**
 * El estado situacional de un PCI, como la lámina que COVINCA arma para
 * cada PCI (Elvis, 26/10: «mantener un modelo de lo que se va a exportar»):
 * cifras, avance por plazo y por sector, la observación operativa y el
 * detalle, a la fecha de corte que se elija. Se descarga en PNG o PDF.
 */
export function EstadoSituacionalClient({ pciId }: { pciId: string }) {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const hoy = React.useMemo(() => fechaPeru(Date.now()), [])
  const [corte, setCorte] = React.useState(hoy)
  const [exportando, setExportando] = React.useState<'png' | 'pdf' | null>(null)
  const lamina = React.useRef<HTMLDivElement>(null)
  // Solo pantalla: qué se ve (en el celular, un resumen corto primero)
  const [vista, setVista] = React.useState<'resumen' | 'lamina' | 'items'>('resumen')

  // Las mismas consultas que el detalle del PCI: comparten la caché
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
    queryFn: async () =>
      await fetchAll((from, to) =>
        sb.from('v_pci_items').select('*').eq('pci_id', pciId).order('item_number').order('id').range(from, to)
      ),
  })
  const sectores = useQuery({
    queryKey: ['service-sectors', service.id],
    queryFn: async () => {
      const { data, error } = await sb
        .from('service_sectors')
        .select('code, section_id, prog_start_m, prog_end_m, orden')
        .eq('service_id', service.id)
      if (error) throw error
      return (data ?? []).map((s) => ({ ...s, prog_start_m: Number(s.prog_start_m), prog_end_m: Number(s.prog_end_m) })) as Sector[]
    },
    staleTime: 10 * 60_000,
  })

  const estado = React.useMemo<EstadoSituacional | null>(() => {
    if (!items.data || !sectores.data) return null
    return calcularEstado(items.data as unknown as ItemEstado[], sectores.data, corte)
  }, [items.data, sectores.data, corte])

  const p = pci.data
  const titulo = pciCorto(p?.code)
  const archivo = `SIGOV_${(p?.code ?? 'PCI').replace(/\s+/g, '_')}_estado_${corte}`

  // ─── Descargas ───────────────────────────────────────────────────────
  const capturar = async () => {
    const nodo = lamina.current
    if (!nodo) throw new Error('La lámina aún no está lista')
    const { toPng } = await import('html-to-image')
    const fondo = getComputedStyle(document.body).backgroundColor
    // Dos veces la resolución de pantalla: se lee bien impresa en A4
    const opciones = { pixelRatio: 2, backgroundColor: fondo, cacheBust: true }
    // La primera pasada carga las fuentes e imágenes; la segunda sale completa
    await toPng(nodo, opciones).catch(() => null)
    return { url: await toPng(nodo, opciones), ancho: nodo.offsetWidth, alto: nodo.offsetHeight }
  }

  const descargarPng = async () => {
    setExportando('png')
    try {
      const { url } = await capturar()
      const a = document.createElement('a')
      a.href = url
      a.download = archivo + '.png'
      a.click()
      toast.success('Imagen descargada')
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo generar la imagen'))
    } finally {
      setExportando(null)
    }
  }

  const descargarPdf = async () => {
    if (!estado) return
    setExportando('pdf')
    try {
      const { url, ancho, alto } = await capturar()
      const [{ jsPDF }, autoTable] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable').then((m) => m.default),
      ])
      // La lámina en la primera hoja, entera; el detalle, en tabla a continuación
      const vertical = alto > ancho
      const doc = new jsPDF({ orientation: vertical ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' })
      const W = doc.internal.pageSize.getWidth()
      const H = doc.internal.pageSize.getHeight()
      const m = 8
      const escala = Math.min((W - 2 * m) / ancho, (H - 2 * m) / alto)
      const w = ancho * escala
      const h = alto * escala
      doc.addImage(url, 'PNG', (W - w) / 2, m, w, h)

      doc.addPage('a4', 'landscape')
      doc.setFontSize(13)
      doc.setTextColor(7, 45, 112)
      doc.text(`${titulo} · Detalle de ítems al ${fmtDate(corte)}`, 10, 13)
      autoTable(doc, {
        startY: 18,
        head: [['N.º', 'Sector', 'Inicio', 'Fin', 'Actividad', 'Descripción', 'Plazo', 'Vence', 'Situación']],
        body: estado.filas
          .slice()
          .sort((a, b) => (a.item_number ?? 0) - (b.item_number ?? 0))
          .map((f) => [
            f.item_number ?? '',
            f.sector,
            f.prog_start_txt ?? '—',
            f.prog_end_txt ?? '—',
            f.activity_name ?? '—',
            truncate(f.description, 90),
            plazoTexto(f.term_days),
            fmtDate(f.due_date),
            SITUACION[f.situacion].label,
          ]),
        styles: { fontSize: 7.5, cellPadding: 1.6 },
        headStyles: { fillColor: [7, 45, 112], textColor: 255 },
        alternateRowStyles: { fillColor: [244, 246, 250] },
        columnStyles: { 0: { halign: 'right', cellWidth: 11 }, 1: { cellWidth: 14 }, 2: { cellWidth: 20 }, 3: { cellWidth: 20 }, 6: { cellWidth: 16 }, 7: { cellWidth: 20 }, 8: { cellWidth: 30 } },
        didParseCell: (d: any) => {
          if (d.section === 'body' && d.column.index === 7) {
            const s = estado.filas.find((f) => SITUACION[f.situacion].label === d.cell.raw)?.situacion
            const color: Record<Situacion, [number, number, number]> = {
              atendido: [11, 134, 55], en_plazo: [176, 110, 0], vence_hoy: [198, 119, 0], vencido: [200, 30, 30],
            }
            if (s) {
              d.cell.styles.textColor = color[s]
              d.cell.styles.fontStyle = 'bold'
            }
          }
        },
        didDrawPage: () => {
          doc.setFontSize(7)
          doc.setTextColor(120)
          doc.text(`SIGOV · ${service.name} · generado por ${profile.full_name}`, 10, doc.internal.pageSize.getHeight() - 6)
        },
      })
      doc.save(archivo + '.pdf')
      toast.success('PDF descargado')
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo generar el PDF'))
    } finally {
      setExportando(null)
    }
  }

  const error = pci.error || items.error || sectores.error

  // Solo pantalla: la lámina se pinta SIEMPRE (con su mismo ancho), porque es
  // el nodo que se descarga en PNG/PDF; cuando no toca verla queda plegada
  // en alto cero, sin cambiar su contenido ni su ancho.
  const laminaClase = vista === 'items'
    ? 'h-0 overflow-hidden'
    : vista === 'resumen' ? 'max-lg:h-0 max-lg:overflow-hidden' : undefined
  const laminaOculta = vista === 'items'

  return (
    <>
      <PageHeader
        title={`${titulo} · Estado situacional`}
        description={p?.title ?? undefined}
        icon={Gauge}
        actions={
          <>
            <Button variant="ghost" size="sm" asChild className="max-sm:min-h-11">
              <Link href={`/pci/${pciId}`}>
                <ArrowLeft className="size-4" />
                Volver al PCI
              </Link>
            </Button>
            <label className="border-border bg-card flex h-9 items-center gap-2 rounded-md border px-2.5 text-[13px] max-sm:h-11 max-sm:flex-1">
              <CalendarClock className="text-muted-foreground size-4" />
              <span className="text-muted-foreground">Corte</span>
              <Input
                type="date"
                value={corte}
                max={hoy}
                onChange={(e) => e.target.value && setCorte(e.target.value)}
                className="h-7 w-[8.6rem] border-0 bg-transparent px-1 shadow-none focus-visible:ring-0 max-sm:min-w-0 max-sm:flex-1"
                aria-label="Fecha de corte"
              />
            </label>
            <Button variant="outline" loading={exportando === 'png'} disabled={!estado} onClick={descargarPng} className="max-sm:min-h-11">
              <ImageDown className="size-4" />
              PNG
            </Button>
            <Button variant="outline" loading={exportando === 'pdf'} disabled={!estado} onClick={descargarPdf} className="max-sm:min-h-11">
              <FileDown className="size-4" />
              PDF
            </Button>
          </>
        }
        tabs={<>
        {/* Celular: resumen corto, lámina e ítems. Escritorio: la lámina ya es el resumen */}
        <Pestanas
          etiqueta="Secciones del estado situacional"
          valor={vista}
          cambiar={setVista}
          className="border-b-0 lg:hidden"
          opciones={[
            { v: 'resumen', t: 'Resumen' },
            { v: 'lamina', t: 'Lámina' },
            { v: 'items', t: 'Ítems', n: estado ? estado.filas.length : null },
          ]}
        />
        <Pestanas
          etiqueta="Secciones del estado situacional"
          valor={vista === 'items' ? 'items' : 'lamina'}
          cambiar={setVista}
          className="hidden border-b-0 lg:flex"
          opciones={[
            { v: 'lamina', t: 'Lámina' },
            { v: 'items', t: 'Detalle de ítems', n: estado ? estado.filas.length : null },
          ]}
        />
        </>}
      />

      <PageBody className="space-y-5">
        {error ? (
          <LoadError message={mensajeAmigable(error)} onRetry={() => { pci.refetch(); items.refetch(); sectores.refetch() }} />
        ) : !estado || !p ? (
          <Esqueleto />
        ) : (
          <>
            {vista === 'resumen' && (
              <ResumenEnPantalla estado={estado} corte={corte} alVerLamina={() => setVista('lamina')} alVerItems={() => setVista('items')} />
            )}
            <div className={laminaClase} aria-hidden={laminaOculta || undefined} inert={laminaOculta || undefined}>
              <Lamina ref={lamina} estado={estado} titulo={titulo} pci={p} corte={corte} />
            </div>
            {vista === 'items' && <Detalle filas={estado.filas} />}
          </>
        )}
      </PageBody>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
// La lámina: lo que se descarga
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Dirección sobria (docs/DESIGN.md): cabecera en un panel blanco con filete,
 * cifras en una franja con divisores de 1 px, paneles sin ícono en cuadro y
 * sin entradas escalonadas, count-up ni brillo. El color solo cuando es dato.
 */
const Lamina = React.forwardRef<HTMLDivElement, { estado: EstadoSituacional; titulo: string; pci: any; corte: string }>(
  function Lamina({ estado: e, titulo, pci, corte }, ref) {
    return (
      <div ref={ref} className="bg-background space-y-4 rounded-lg p-1">
        {/* Cabecera, como la lámina de COVINCA */}
        <div className="bg-card border-border rounded-lg border px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-text-secondary text-[13px] leading-4 font-medium">Seguimiento de PCI</p>
              <h2 className="text-heading mt-1 text-xl leading-7 font-semibold tracking-[-0.01em] sm:text-2xl sm:leading-8">
                Estado situacional del {titulo}
              </h2>
              {pci.title && <p className="text-text-secondary mt-1 max-w-3xl text-[13px] leading-5">{pci.title}</p>}
            </div>
            <div className="flex flex-col items-start gap-1.5 sm:items-end">
              <Badge variant="neutral" className="text-[13px]">Corte: {fmtDate(corte)}</Badge>
              <span className="text-muted-foreground text-xs">
                Notificado el {fmtDate(pci.notified_on)}
                {pci.registered_on && <> · registrado el {fmtDate(pci.registered_on)}</>}
              </span>
            </div>
          </div>
        </div>

        {/* Cifras: una franja con divisores */}
        <div className="border-border bg-card overflow-hidden rounded-lg border">
          <div className="bg-border grid grid-cols-2 gap-px sm:grid-cols-3 xl:grid-cols-6 [&>*]:bg-card">
            <KpiUx etiqueta="Total de ítems" tono="gris" valor={fmtNumber(e.total)} />
            <KpiUx etiqueta="Atendidos" tono="gris" valor={fmtNumber(e.atendidos)} />
            <KpiUx etiqueta="Pendientes" tono="gris" valor={fmtNumber(e.pendientes)} />
            <KpiUx etiqueta="Avance" tono="gris" valor={`${fmtNumber(e.avance, 1)}%`} barra={e.avance} />
            <KpiUx etiqueta="Sectores que intervienen" tono="gris" valor={fmtNumber(e.sectores.length)}
              pie={e.sectores.join(" · ")} />
            <KpiUx etiqueta="Vencidos sin atender" tono={e.vencidos > 0 ? 'rojo' : 'gris'} valor={fmtNumber(e.vencidos)}
              pie={e.vencidos > 0 ? undefined : 'Sin vencidos'} />
          </div>
        </div>

        {/* La franja de vencimientos */}
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral" className="h-7 px-2 text-[13px]">
            <span aria-hidden className="bg-warning size-1.5 rounded-full" />
            Pendientes en plazo <b className="font-semibold tabular-nums">{fmtNumber(e.enPlazo)}</b>
          </Badge>
          <Badge variant={e.venceHoy > 0 ? 'warning' : 'neutral'} className="h-7 px-2 text-[13px]">
            Vencen hoy <b className="font-semibold tabular-nums">{fmtNumber(e.venceHoy)}</b>
          </Badge>
          {e.proximos.slice(0, 4).map((x) => (
            <Badge key={x.fecha} variant="neutral" className="h-7 px-2 text-[13px]">
              Vencen el {diaMes(x.fecha)} <b className="font-semibold tabular-nums">{fmtNumber(x.pendientes)}</b>
            </Badge>
          ))}
          {e.vencidos > 0 && (
            <Badge variant="danger" className="h-7 px-2 text-[13px]">
              Vencidos <b className="font-semibold tabular-nums">{fmtNumber(e.vencidos)}</b>
            </Badge>
          )}
        </div>

        {/* Barras por plazo y anillo */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel titulo="Avance por plazo" className="lg:col-span-2" nota="Atendidos y pendientes de cada plazo, con su fecha de vencimiento">
            <BarrasPorPlazo plazos={e.plazos} corte={corte} />
          </Panel>
          <Panel titulo="Situación de los ítems">
            <Dona estado={e} />
          </Panel>
        </div>

        {/* Tabla por plazo y observación operativa */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel titulo="Plazos y vencimientos" flush>
            <TablaPlazos plazos={e.plazos} corte={corte} />
          </Panel>
          <Panel titulo="Observación operativa" nota="Se escribe sola con los datos del corte">
            <ul className="space-y-2">
              {e.observaciones.map((o, i) => (
                <li key={corte + i} className="flex gap-2.5 text-[13px] leading-5">
                  <span aria-hidden className="bg-muted-foreground mt-2 size-1 shrink-0 rounded-full" />
                  <span>{o}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        {/* Resumen por sector */}
        <Panel titulo="Resumen por sector">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {e.porSector.map((s) => (
              <div key={s.sector} className="border-border rounded-md border p-3">
                <div className="flex items-baseline justify-between gap-2">
                  {/* Sin sector que lo contenga queda el código del tramo (AQP-01) */}
                  <span className="text-sm font-semibold">{/^[A-Z]{2,}-/.test(s.sector) ? 'Tramo' : 'Sector'} {s.sector}</span>
                  <span className="text-muted-foreground text-xs tabular-nums">{fmtNumber(s.total)} ítems</span>
                </div>
                <div className="mt-2">
                  <Barra valor={s.avance} color={s.vencidos ? 'var(--destructive)' : 'var(--success)'} />
                </div>
                <div className="mt-1.5 flex justify-between gap-2 text-xs">
                  <span className="text-text-secondary tabular-nums">{fmtNumber(s.atendidos)} atendidos</span>
                  <span className="text-muted-foreground tabular-nums">
                    {fmtNumber(s.pendientes)} pend.{s.vencidos > 0 && <b className="text-destructive font-semibold"> · {s.vencidos} venc.</b>}
                  </span>
                  <span className="font-semibold tabular-nums">{s.avance.toFixed(0)}%</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <p className="text-muted-foreground px-1 text-xs">
          Fuente: SIGOV · registro fotográfico de las cuadrillas, corte {fmtDate(corte)}. Atendido: ítem con sus fotos de
          antes, durante y después (levantado, subsanado o validado) hasta el día de corte.
        </p>
      </div>
    )
  }
)

// ─── Piezas ──────────────────────────────────────────────────────────────

function Panel({
  titulo, nota, className, flush, children,
}: { titulo: string; nota?: string; className?: string; flush?: boolean; children: React.ReactNode }) {
  return (
    <section className={cn('bg-card border-border min-w-0 overflow-hidden rounded-lg border', !flush && 'p-4 sm:p-5', className)}>
      <header className={cn('mb-3', flush && 'mb-0 px-4 pt-4 pb-3 sm:px-5')}>
        <h3 className="text-sm leading-5 font-semibold">{titulo}</h3>
        {nota && <p className="text-muted-foreground text-xs leading-4">{nota}</p>}
      </header>
      {children}
    </section>
  )
}

/** Barra fina de avance, radio 2, sin animación de llenado. */
function Barra({ valor, color }: { valor: number; color: string }) {
  return (
    <div className="bg-muted h-1.5 w-full overflow-hidden rounded-[2px]">
      <div className="h-full" style={{ background: color, width: `${Math.max(0, Math.min(100, valor))}%` }} />
    </div>
  )
}

function BarrasPorPlazo({ plazos, corte }: { plazos: EstadoSituacional['plazos']; corte: string }) {
  const maximo = Math.max(1, ...plazos.map((p) => p.total))
  if (!plazos.length) return <p className="text-muted-foreground text-[13px]">Sin ítems.</p>
  return (
    <div className="space-y-3">
      {plazos.map((g) => {
        const largo = (g.total / maximo) * 100
        const vencido = g.vencidos > 0
        const terminado = g.pendientes === 0
        return (
          <div key={g.clave} className="grid grid-cols-[minmax(0,8.5rem)_1fr_auto] items-center gap-3 sm:grid-cols-[11rem_1fr_auto]">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold">Plazo {plazoTexto(g.plazo)}</p>
              <p className={cn('text-xs', vencido ? 'text-destructive font-medium' : 'text-muted-foreground')}>
                {g.vence ? (g.vence < corte ? 'venció' : g.vence === corte ? 'vence hoy' : 'vence') + ' el ' + diaMes(g.vence) : 'sin vencimiento'}
              </p>
            </div>
            <div className="bg-muted h-6 overflow-hidden rounded-sm">
              <div className="sigov-crece flex h-full" style={{ width: `${largo}%` }}>
                {g.atendidos > 0 && (
                  <div
                    className="bg-success flex h-full items-center justify-center text-xs font-medium text-white tabular-nums"
                    style={{ width: `${(g.atendidos / g.total) * 100}%` }}
                    title={`${g.atendidos} atendidos`}
                  >
                    {g.atendidos / g.total > 0.08 && fmtNumber(g.atendidos)}
                  </div>
                )}
                {g.pendientes > 0 && (
                  <div
                    className={cn('flex h-full items-center justify-center text-xs font-medium tabular-nums', vencido ? 'bg-destructive text-white' : 'bg-warning text-foreground')}
                    style={{ width: `${(g.pendientes / g.total) * 100}%` }}
                    title={`${g.pendientes} pendientes`}
                  >
                    {g.pendientes / g.total > 0.08 && fmtNumber(g.pendientes)}
                  </div>
                )}
              </div>
            </div>
            <div className="w-16 text-right">
              <p className="text-[13px] font-semibold tabular-nums">{fmtNumber(g.total)}</p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {terminado ? 'completo' : `${g.avance.toFixed(0)}%`}
              </p>
            </div>
          </div>
        )
      })}
      <div className="text-muted-foreground flex flex-wrap gap-4 pt-1 text-xs">
        <Leyenda color="var(--success)">Atendidos</Leyenda>
        <Leyenda color="var(--warning)">Pendientes en plazo</Leyenda>
        <Leyenda color="var(--destructive)">Pendientes vencidos</Leyenda>
      </div>
    </div>
  )
}

function Leyenda({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2 rounded-[2px]" style={{ background: color }} />
      {children}
    </span>
  )
}

/** El anillo: atendidos, en plazo y vencidos (estático). */
function Dona({ estado: e }: { estado: EstadoSituacional }) {
  const tam = 180
  const grosor = 18
  const r = (tam - grosor) / 2
  const C = 2 * Math.PI * r
  const partes = [
    { clave: 'atendido', n: e.atendidos, color: 'var(--success)', label: 'Atendidos' },
    { clave: 'en_plazo', n: e.enPlazo, color: 'var(--warning)', label: 'Pendientes en plazo' },
    { clave: 'vencido', n: e.vencidos, color: 'var(--destructive)', label: 'Vencidos' },
  ]
  const conDato = partes.filter((x) => x.n).length
  let acumulado = 0
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative" style={{ width: tam, height: tam }}>
        <svg className="sigov-barrido" width={tam} height={tam} viewBox={`0 0 ${tam} ${tam}`} role="img" aria-label={`Avance ${e.avance.toFixed(1)} por ciento`}>
          <circle cx={tam / 2} cy={tam / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={grosor} />
          <g transform={`rotate(-90 ${tam / 2} ${tam / 2})`}>
            {partes.map((p) => {
              const largo = e.total ? (p.n / e.total) * C : 0
              const desde = acumulado
              acumulado += largo
              if (!largo) return null
              return (
                <circle
                  key={p.clave}
                  cx={tam / 2}
                  cy={tam / 2}
                  r={r}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={grosor}
                  strokeDashoffset={-desde}
                  strokeDasharray={`${Math.max(0, largo - (conDato > 1 ? 2 : 0))} ${C}`}
                />
              )
            })}
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[28px] leading-8 font-semibold tabular-nums">{fmtNumber(e.avance, 1)}%</span>
          <span className="text-muted-foreground text-xs">de avance</span>
        </div>
      </div>
      <div className="w-full space-y-1.5">
        {partes.map((p) => (
          <div key={p.clave} className="flex items-center justify-between text-[13px]">
            <Leyenda color={p.color}>{p.label}</Leyenda>
            <span className="font-semibold tabular-nums">
              {fmtNumber(p.n)} <span className="text-muted-foreground font-normal">· {e.total ? ((p.n / e.total) * 100).toFixed(1) : '0.0'}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function TablaPlazos({ plazos, corte }: { plazos: EstadoSituacional['plazos']; corte: string }) {
  return (
    <Table className="min-w-[30rem] text-[13px]">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Plazo</TableHead>
          <TableHead>Vencimiento</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="text-right">Atendidos</TableHead>
          <TableHead className="text-right">Pendientes</TableHead>
          <TableHead className="w-32">Avance</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {plazos.map((g) => (
          <TableRow key={g.clave}>
            <TableCell className="font-medium">{plazoTexto(g.plazo)}</TableCell>
            <TableCell className={cn('tabular-nums', g.vencidos > 0 && 'text-destructive font-medium')}>
              {fmtDate(g.vence)}
              {g.vence === corte && <Badge variant="warning" className="ml-1.5">Hoy</Badge>}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">{fmtNumber(g.total)}</TableCell>
            <TableCell className="text-right tabular-nums">{fmtNumber(g.atendidos)}</TableCell>
            <TableCell className={cn('text-right tabular-nums', g.vencidos ? 'text-destructive font-semibold' : g.pendientes ? '' : 'text-muted-foreground')}>
              {fmtNumber(g.pendientes)}
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <Barra valor={g.avance} color={g.vencidos ? 'var(--destructive)' : 'var(--success)'} />
                <span className="w-9 text-right text-xs tabular-nums">{g.avance.toFixed(0)}%</span>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
// El detalle, en pantalla (en el PDF va como tabla aparte)
// ═══════════════════════════════════════════════════════════════════════════


function Detalle({ filas }: { filas: FilaEstado[] }) {
  const [filtro, setFiltro] = React.useState<Situacion | 'todos'>('todos')
  const [orden, setOrden] = React.useState<'item' | 'km_asc' | 'km_desc' | 'vence'>('km_asc')

  const cuantos = React.useMemo(() => {
    const acc: Record<string, number> = {}
    for (const f of filas) acc[f.situacion] = (acc[f.situacion] ?? 0) + 1
    return acc
  }, [filas])

  const visibles = React.useMemo(() => {
    let r = filtro === 'todos' ? filas : filas.filter((f) => f.situacion === filtro)
    const km = (f: FilaEstado, sinDato: number) => (f.prog_start_m == null ? sinDato : Number(f.prog_start_m))
    const porItem = (a: FilaEstado, b: FilaEstado) => (a.item_number ?? 0) - (b.item_number ?? 0)
    r = [...r]
    if (orden === 'km_asc') r.sort((a, b) => km(a, Infinity) - km(b, Infinity) || porItem(a, b))
    else if (orden === 'km_desc') r.sort((a, b) => km(b, -Infinity) - km(a, -Infinity) || porItem(a, b))
    else if (orden === 'vence') r.sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')) || porItem(a, b))
    else r.sort(porItem)
    return r
  }, [filas, filtro, orden])

  return (
    <section className="bg-card overflow-hidden rounded-lg border border-border" aria-labelledby="detalle-items">
      <div className="space-y-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="detalle-items" className="sigov-titulo text-base leading-6 font-semibold">
            Detalle de ítems <span className="text-muted-foreground text-sm font-normal tabular-nums">{fmtNumber(visibles.length)}</span>
          </h2>
          <Select value={orden} onValueChange={(v) => setOrden(v as typeof orden)}>
            <SelectTrigger size="sm" className="w-full max-sm:h-11 sm:w-56" aria-label="Ordenar">
              <ArrowUpDown className="text-muted-foreground size-3.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="km_asc">Por km, de menor a mayor</SelectItem>
              <SelectItem value="km_desc">Por km, de mayor a menor</SelectItem>
              <SelectItem value="item">Por n.º de ítem</SelectItem>
              <SelectItem value="vence">Por vencimiento</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filtrar por situación">
          {(['todos', 'atendido', 'en_plazo', 'vence_hoy', 'vencido'] as const).map((k) => {
            const n = k === 'todos' ? filas.length : cuantos[k] ?? 0
            if (k !== 'todos' && !n) return null
            return (
              <button
                key={k}
                type="button"
                aria-pressed={filtro === k}
                onClick={() => setFiltro(k)}
                className={cn(
                  'flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium whitespace-nowrap transition-colors sm:min-h-8',
                  filtro === k ? 'border-primary bg-info-bg text-primary' : 'border-border-strong bg-card text-text-secondary hover:bg-surface-subtle'
                )}
              >
                {k !== 'todos' && <span aria-hidden className="size-1.5 rounded-full" style={{ background: SITUACION[k].color }} />}
                {k === 'todos' ? 'Todos' : SITUACION[k].label}
                <span className="font-semibold tabular-nums">{n}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Celular y tableta: una tarjeta por ítem */}
      <ul className="divide-y divide-border lg:hidden">
        {visibles.map((f) => (
          <li key={f.id} className="px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[13px] font-semibold">
                Ítem <span className="tabular-nums">{f.item_number}</span>
                <span className="text-muted-foreground font-normal"> · {/^[A-Z]{2,}-/.test(f.sector) ? 'Tramo' : 'Sector'} {f.sector}</span>
              </span>
              <SituacionChip s={f.situacion} />
            </div>
            <p className="mt-0.5 text-sm leading-5 font-medium">{f.activity_name ?? 'Sin actividad asignada'}</p>
            {f.description && <p className="text-muted-foreground line-clamp-2 text-[13px] leading-5">{f.description}</p>}
            <p className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
              <span>{f.prog_start_txt ?? '—'} → {f.prog_end_txt ?? '—'}</span>
              <span>Plazo {plazoTexto(f.term_days)}</span>
              <span>Vence {fmtDate(f.due_date)}</span>
            </p>
          </li>
        ))}
      </ul>

      {/* Escritorio: tabla */}
      <div className="hidden max-h-[calc(var(--vh)_*_60)] overflow-auto lg:block">
        <table className="w-full min-w-[52rem] text-[13px]">
          <thead className="sticky top-0 z-10 text-left">
            <tr className="border-border border-b">
              <TableHead className="text-right">N.º</TableHead>
              <TableHead>Sector</TableHead>
              <TableHead>Inicio</TableHead>
              <TableHead>Fin</TableHead>
              <TableHead>Actividad / descripción</TableHead>
              <TableHead>Plazo</TableHead>
              <TableHead>Vence</TableHead>
              <TableHead>Situación</TableHead>
            </tr>
          </thead>
          <TableBody>
            {visibles.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="text-muted-foreground text-right tabular-nums">{f.item_number}</TableCell>
                <TableCell className="font-medium">{f.sector}</TableCell>
                <TableCell className="font-mono tabular-nums">{f.prog_start_txt ?? '—'}</TableCell>
                <TableCell className="font-mono tabular-nums">{f.prog_end_txt ?? '—'}</TableCell>
                <TableCell className="max-w-[28rem]">
                  <span className="block truncate font-medium">{f.activity_name ?? 'Sin actividad asignada'}</span>
                  <span className="text-muted-foreground block truncate text-xs">{truncate(f.description, 120)}</span>
                </TableCell>
                <TableCell>{plazoTexto(f.term_days)}</TableCell>
                <TableCell className="tabular-nums">{fmtDate(f.due_date)}</TableCell>
                <TableCell><SituacionChip s={f.situacion} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </table>
      </div>
    </section>
  )
}

const SITUACION_BADGE: Record<Situacion, 'success' | 'warning' | 'vencido' | 'neutral'> = {
  atendido: 'success', en_plazo: 'neutral', vence_hoy: 'warning', vencido: 'vencido',
}

/** La situación como `Badge`: punto de 6 px en el color del dato; «Vencido» relleno. */
function SituacionChip({ s }: { s: Situacion }) {
  const v = SITUACION_BADGE[s]
  return (
    <Badge variant={v}>
      {v !== 'vencido' && <span aria-hidden className="size-1.5 rounded-full" style={{ background: SITUACION[s].color }} />}
      {SITUACION[s].label}
    </Badge>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
// Resumen corto para el celular (solo pantalla; la lámina no cambia)
// ═══════════════════════════════════════════════════════════════════════════

function ResumenEnPantalla({
  estado: e, corte, alVerLamina, alVerItems,
}: { estado: EstadoSituacional; corte: string; alVerLamina: () => void; alVerItems: () => void }) {
  const etiquetaSector = (s: string) => `${/^[A-Z]{2,}-/.test(s) ? 'Tramo' : 'Sector'} ${s}`
  return (
    <div className="space-y-4 lg:hidden">
      {/* Avance */}
      <section className="bg-card rounded-lg border border-border p-4" aria-label="Avance al corte">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-text-secondary text-[13px] font-medium">Avance al {fmtDate(corte)}</span>
          <span className="text-[28px] leading-8 font-semibold tabular-nums">{fmtNumber(e.avance, 1)} %</span>
        </div>
        <div className="sigov-revela bg-muted mt-3 flex h-1.5 overflow-hidden rounded-[2px]" role="img" aria-label={`${e.atendidos} atendidos, ${e.enPlazo} en plazo, ${e.vencidos} vencidos`}>
          {e.total > 0 && (
            <>
              <span className="bg-success h-full" style={{ width: `${(100 * e.atendidos) / e.total}%` }} />
              <span className="bg-warning h-full" style={{ width: `${(100 * e.enPlazo) / e.total}%` }} />
              <span className="h-full" style={{ width: `${(100 * e.venceHoy) / e.total}%`, background: 'var(--chart-2)' }} />
              <span className="bg-destructive h-full" style={{ width: `${(100 * e.vencidos) / e.total}%` }} />
            </>
          )}
        </div>
        <p className="text-muted-foreground mt-2 text-[13px]">
          {fmtNumber(e.atendidos)} de {fmtNumber(e.total)} {e.total === 1 ? 'ítem atendido' : 'ítems atendidos'} · {fmtNumber(e.sectores.length)} {e.sectores.length === 1 ? 'sector' : 'sectores'}
        </p>
      </section>

      {/* Cifras */}
      <StatStrip aria-label="Cifras" movil={2}>
        <KpiUx etiqueta="Total de ítems" tono="gris" valor={fmtNumber(e.total)} />
        <KpiUx etiqueta="Atendidos" tono="gris" valor={fmtNumber(e.atendidos)} />
        <KpiUx etiqueta="Pendientes" tono="gris" valor={fmtNumber(e.pendientes)} />
        <KpiUx etiqueta="Vencidos sin atender" tono={e.vencidos > 0 ? 'rojo' : 'gris'}
          valor={fmtNumber(e.vencidos)} pie={e.vencidos > 0 ? undefined : 'Sin vencidos'} />
      </StatStrip>

      {/* Próximos vencimientos */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5" aria-label="Vencimientos">
        <Etiqueta tono="gris">En plazo {fmtNumber(e.enPlazo)}</Etiqueta>
        {e.venceHoy > 0 && <Etiqueta tono="ambar">Vencen hoy {fmtNumber(e.venceHoy)}</Etiqueta>}
        {e.proximos.slice(0, 4).map((x) => (
          <Etiqueta key={x.fecha} tono="gris">Vencen el {diaMes(x.fecha)} · {fmtNumber(x.pendientes)}</Etiqueta>
        ))}
        {e.vencidos > 0 && <Etiqueta tono="rojo">Vencidos {fmtNumber(e.vencidos)}</Etiqueta>}
      </div>

      {/* Por plazo */}
      <section className="bg-card rounded-lg border border-border px-4 py-1" aria-labelledby="estado-plazos">
        <h2 id="estado-plazos" className="sigov-titulo pt-3 text-base font-semibold">Avance por plazo</h2>
        {!e.plazos.length ? (
          <p className="text-muted-foreground py-6 text-center text-[13px]">Sin ítems.</p>
        ) : (
          <ul className="divide-y divide-border">
            {e.plazos.map((g) => {
              const vencido = g.vencidos > 0
              return (
                <li key={g.clave} className="py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">Plazo {plazoTexto(g.plazo)}</p>
                      <p className={cn('text-xs', vencido ? 'text-destructive font-semibold' : 'text-muted-foreground')}>
                        {g.vence ? (g.vence < corte ? 'Venció' : g.vence === corte ? 'Vence hoy' : 'Vence') + ' el ' + diaMes(g.vence) : 'Sin vencimiento'}
                      </p>
                    </div>
                    {g.pendientes === 0
                      ? <Etiqueta tono="verde">Completo</Etiqueta>
                      : <Etiqueta tono={vencido ? 'rojo' : 'gris'}>{fmtNumber(g.pendientes)} {g.pendientes === 1 ? 'pendiente' : 'pendientes'}</Etiqueta>}
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <BarraAvance valor={g.avance} className="flex-1" />
                    <span className="w-20 shrink-0 text-right text-[13px] font-semibold tabular-nums">{fmtNumber(g.atendidos)} / {fmtNumber(g.total)}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Por sector y observación: plegados */}
      <Plegable titulo="Resumen por sector" resumen={`${fmtNumber(e.porSector.length)} ${e.porSector.length === 1 ? 'sector' : 'sectores'}${e.porSector.some((s) => s.vencidos) ? ' · con vencidos' : ''}`}>
        <ul className="divide-y divide-border">
          {e.porSector.map((s) => (
            <li key={s.sector} className="py-2.5">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="font-semibold">{etiquetaSector(s.sector)}</span>
                <span className="text-muted-foreground tabular-nums">
                  {fmtNumber(s.atendidos)} / {fmtNumber(s.total)}{s.vencidos > 0 && <b className="text-destructive"> · {fmtNumber(s.vencidos)} venc.</b>}
                </span>
              </div>
              <BarraAvance valor={s.avance} className="mt-1.5" tono={s.vencidos ? 'rojo' : 'verde'} />
            </li>
          ))}
        </ul>
      </Plegable>

      <Plegable titulo="Observación operativa" resumen="Se escribe sola con los datos del corte">
        <ul className="space-y-2">
          {e.observaciones.map((o, i) => (
            <li key={corte + i} className="flex gap-2.5 text-[13px] leading-snug">
              <span aria-hidden className="bg-muted-foreground mt-2 size-1 shrink-0 rounded-full" />
              <span>{o}</span>
            </li>
          ))}
        </ul>
      </Plegable>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={alVerLamina} className="min-h-11">
          <Gauge className="size-4" />
          Ver la lámina
        </Button>
        <Button variant="outline" onClick={alVerItems} className="min-h-11">
          <ListChecks className="size-4" />
          Ver los ítems
        </Button>
      </div>
      <p className="text-muted-foreground px-1 text-xs leading-snug">
        La lámina es la que se descarga en PNG y PDF, igual que siempre.
      </p>
    </div>
  )
}

function Esqueleto() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-28 w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-lg" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-lg lg:col-span-2" />
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  )
}
