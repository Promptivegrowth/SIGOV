'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Home, Image as ImageIcon, MessageSquare, MessageSquareWarning, History, FileText, CheckCircle2, AlertCircle, Download,
  ExternalLink, ArrowLeftRight, ArrowLeft, Info, Upload, RotateCcw, Send, Calendar, Clock, MapPin, User, Ruler, Flag, ZoomIn, Maximize2,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { ImageViewer } from '@/components/shared/image-viewer'
import { cn, fmtDate, fmtDateTime, fmtProgresiva, fmtNumber } from '@/lib/utils'
import { etiquetaDeLado } from '@/lib/lados'
import { fotosOficiales, aJpegReal, capturaDesconocida, capturaManifiesto } from '@/lib/fotos-oficiales'
import { descargarPdf, descargarExcel, nombreCliente, type ReportMeta } from '@/lib/reports'
import { toast } from 'sonner'
import { carpetaPci, carpetaPlazo } from '@/lib/covinca'
import { mensajeAmigable } from '@/lib/errores'
import { DocumentosItem } from './documentos-item'
import { useVolver } from '@/lib/hooks/use-volver'
import { SegmentedControl } from '@/components/ui/primitives'

/**
 * «Revisión del ítem» (maquetas V02/V06, V11/V12, V13/V14; guía 3.6 y 9.3–9.7).
 *
 * El único detalle de un ítem PCI, para todos los roles: datos oficiales en
 * lectura, pestañas Evidencia · Observaciones · Historial · Documentos y el
 * panel de decisión que corresponde a quien mira:
 *   · Supervisor / Administrador: Validar SERVICON o Devolver al jefe.
 *   · Residente: Publicar a COVINCA u Observar (no repite la validación).
 *   · Visor COVINCA: Observar (motivo y fase) o Aceptar, solo sobre la
 *     versión publicada vigente y con la evidencia completa.
 * Los estados van separados: ejecución, evidencia, SERVICON, publicación,
 * COVINCA. Nada de esto crea otra ejecución: se revisa el mismo registro.
 */

const FASES = [
  { v: 'antes', t: 'Antes', n: 1 }, { v: 'durante', t: 'Durante', n: 2 }, { v: 'despues', t: 'Después', n: 3 },
] as const
/** Estándar PCI (ronda 5, TR-06 y CP-07): 1 Antes, 1 Durante y 1 a 3 Después. */
const MAX_FASE: Record<string, number> = { antes: 1, durante: 1, despues: 3 }
const fueraDeEstandar = (fase: string, n: number) => n > (MAX_FASE[fase] ?? 99)
const faseLegible = (f?: string | null) => ({ antes: 'Antes', durante: 'Durante', despues: 'Después', general: 'General', metrado: 'Metrado', otro: 'Otro' } as Record<string, string>)[f ?? ''] ?? '—'
const ORIGEN: Record<string, string> = { camara_sigov: 'Cámara SIGOV', galeria: 'Galería', archivo_web: 'Archivo web' }

type Tab = 'evidencia' | 'observaciones' | 'historial' | 'documentos'

/** Lo que necesita cualquier vista de revisión de un ítem (página y bandeja). */
/** Foto de galería cuya fecha de toma no se conoce: su «taken_at» es la hora de carga. */
const fechaDesconocida = (f: any) => capturaDesconocida(f)

export function useRevisionDatos(itemId: string) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const item = useQuery({
    queryKey: ['rev-item', itemId],
    queryFn: async () => {
      const [{ data: v, error }, { data: p }] = await Promise.all([
        sb.from('v_pci_items').select('*').eq('id', itemId).maybeSingle(),
        sb.from('pci_items').select('publicacion_version, publicado_at, covinca_estado, covinca_version, publicacion_pendiente, closed_by')
          .eq('id', itemId).maybeSingle(),
      ])
      if (error) throw error
      if (!v) return null
      return { ...(v as any), ...((p ?? {}) as any) }
    },
  })
  const estado = useQuery({
    queryKey: ['rev-estado', itemId],
    queryFn: async () => {
      const [{ data: e }, { data: s }] = await Promise.all([
        sb.rpc('pci_item_estado', { p_item: itemId }), sb.rpc('pci_item_sector' as any, { p_item: itemId } as any),
      ])
      return { ...(e as any), sector: s as string | null }
    },
  })
  const fotos = useQuery({
    queryKey: ['rev-fotos', itemId],
    queryFn: async () => {
      const { data } = await sb.from('v_evidences')
        .select('id, phase, storage_path, thumb_path, master_path, taken_at, cargada_at, created_at, origen_captura, fecha_original, created_by_name, publicada_version, sello_aplicado, lat, lng, apoyo_id, autorizacion_pendiente, archivo_original_path')
        .eq('pci_item_id', itemId).order('taken_at')
      // Ronda 7 (R7-TR-01): Antes → Durante → Después → general, no el orden de llegada
      const ordenFase: Record<string, number> = { antes: 0, durante: 1, despues: 2 }
      const filas = ((data ?? []) as any[]).sort((x, y) => (ordenFase[x.phase] ?? 3) - (ordenFase[y.phase] ?? 3)
        || String(x.taken_at ?? '').localeCompare(String(y.taken_at ?? '')))
      const rutas = [...new Set(filas.flatMap((f) => [f.thumb_path, f.storage_path, f.master_path]).filter(Boolean))] as string[]
      const urls = new Map<string, string>()
      for (let i = 0; i < rutas.length; i += 100) {
        const { data: s } = await sb.storage.from('evidencias').createSignedUrls(rutas.slice(i, i + 100), 3600)
        for (const x of s ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl)
      }
      // «original»: el JPG del celular con su sello y EXIF (master_path); si no hay, la copia de trabajo
      return filas.map((f) => ({ ...f, mini: urls.get(f.thumb_path ?? f.storage_path) ?? null, url: urls.get(f.storage_path) ?? null,
        original: urls.get(f.master_path ?? f.storage_path) ?? urls.get(f.storage_path) ?? null }))
    },
  })
  const obs = useQuery({
    queryKey: ['rev-obs', itemId],
    queryFn: async () => ((await sb.rpc('observaciones_de', { p_item: itemId })).data ?? []) as any[],
  })
  const historial = useQuery({
    queryKey: ['rev-hist', itemId],
    queryFn: async () => ((await sb.rpc('pci_item_historial', { p_item: itemId })).data ?? []) as any[],
  })
  const publicaciones = useQuery({
    queryKey: ['rev-pub', itemId],
    queryFn: async () => {
      const { data } = await sb.from('pci_item_publicaciones').select('version, cuando, nota, evidencias, profiles:quien(full_name)')
        .eq('pci_item_id', itemId).order('version')
      return (data ?? []) as any[]
    },
  })
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['bandeja-revision'] })
    for (const k of ['rev-item', 'rev-estado', 'rev-fotos', 'rev-obs', 'rev-hist', 'rev-pub']) qc.invalidateQueries({ queryKey: [k, itemId] })
    qc.invalidateQueries({ queryKey: ['inicio-pci'] })
  }

  // Lo cargado en apoyo fuera de la vigencia no cuenta hasta que el Supervisor lo autoriza
  const autorizadas = React.useMemo(() => (fotos.data ?? []).filter((f: any) => !f.autorizacion_pendiente), [fotos.data])
  const pendientes = React.useMemo(() => (fotos.data ?? []).filter((f: any) => f.autorizacion_pendiente), [fotos.data])
  return { item, estado, fotos, autorizadas, pendientes, obs, historial, publicaciones, refrescar }
}

/** Lo que el panel de decisión comparte con las fotos: si se está observando y sobre qué fase. */
type ControlObservacion = { observando: boolean; setObservando: (v: boolean) => void; fase: string; setFase: (v: string) => void }
/** Marca naranja de una foto: la fase elegida al observar o una observación aún abierta sobre ella. */
type MarcaFoto = 'seleccion' | 'abierta'

export function RevisionItem({ pciId, itemId }: { pciId: string; itemId: string }) {
  const { role, service, profile } = useSession()
  const volver = useVolver(`/pci/${pciId}`)
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const tab = (sp.get('tab') as Tab) ?? 'evidencia'
  const irA = (t: Tab) => {
    const n = new URLSearchParams(sp.toString()); n.set('tab', t)
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const esVisor = role === 'visor'
  // Rediseño 22/12 (V1): al observar, la fase elegida se marca en su foto (y se puede elegir tocando la bandera)
  const [observando, setObservando] = React.useState(false)
  const [fase, setFase] = React.useState('')
  const control: ControlObservacion = { observando, setObservando, fase, setFase }

  const { item, estado, fotos, autorizadas, pendientes, obs, historial, publicaciones, refrescar } = useRevisionDatos(itemId)

  const i = item.data
  const e = estado.data
  if (item.isLoading) return <PageBody><SkeletonList rows={6} /></PageBody>
  if (!i) {
    return (
      <PageBody>
        <Card><CardContent className="p-6 text-[13px]">
          {esVisor ? 'Este ítem aún no está publicado para COVINCA o no existe.' : 'No tienes acceso a este ítem o ya no existe.'}
          {' '}<Link className="text-primary underline" href={`/pci/${pciId}`}>Volver al PCI</Link>
        </CardContent></Card>
      </PageBody>
    )
  }
  const pciCorto = String(i.pci_code ?? '').replace(/^PCI-\d{4}-0*/, 'PCI ')
  const progresiva = `${i.prog_start_txt ?? fmtProgresiva(i.prog_start_m)}${i.prog_end_m && i.prog_end_m !== i.prog_start_m ? ` → ${i.prog_end_txt ?? fmtProgresiva(i.prog_end_m)}` : ''}`
  const plazo = `${i.term_days} ${i.term_days === 1 ? 'día' : 'días'}`

  // Observaciones abiertas que ya señalan una fase (dato existente de «observaciones_de»)
  const marcas: Record<string, MarcaFoto> = {}
  for (const o of obs.data ?? []) if (o.estado !== 'cerrada' && o.fase) marcas[o.fase] = 'abierta'
  if (observando && fase) marcas[fase] = 'seleccion'

  return (
    <>
      <PageHeader
        title={`${pciCorto} · Ítem ${i.item_number}`}
        actions={<Button variant="ghost" size="sm" onClick={volver} data-volver><ArrowLeft className="size-4" />Volver</Button>}
      >
        <div className="-mt-3 space-y-2.5">
          <p className="text-base leading-6 font-semibold">{i.activity_name ?? 'Actividad sin indicar'}</p>
          <div className="flex flex-wrap gap-1.5 text-[13px]">
            <span className="bg-card inline-flex max-w-full items-center gap-1.5 rounded-sm border border-border px-2 py-0.5 font-medium" title="Progresiva · lado">
              <MapPin className="text-muted-foreground size-3.5 shrink-0" /><span className="truncate">{progresiva} · {i.side ? etiquetaDeLado(i.side) : 'Lado sin indicar'}</span>
            </span>
            <span className={cn('inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-medium',
              e?.plazo === 'vencido' ? 'border-danger-border bg-danger-bg text-danger-ink' : e?.plazo === 'por_vencer' ? 'border-warning-border bg-warning-bg text-warning-ink' : 'border-border bg-card text-foreground')}
              title={`Vencimiento: ${fmtDate(i.due_date)}`}>
              <Clock className="size-3.5" />Plazo {plazo} · vence {fmtDate(i.due_date)}
            </span>
            <span className="bg-card inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-0.5">
              <span className="text-muted-foreground">Sector</span><span className="font-medium">{e?.sector ?? '—'}</span>
            </span>
            <span className="bg-card inline-flex max-w-full items-center gap-1.5 rounded-sm border border-border px-2 py-0.5" title="Responsable">
              <User className="text-muted-foreground size-3.5 shrink-0" /><span className="truncate font-medium">{i.crew_name ?? i.encargado ?? 'Sin asignar'}</span>
            </span>
          </div>
          <nav className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-1.5 text-[13px]">
            <Home className="size-3.5" />
            <Link href={`/pci/${pciId}`} className="hover:text-foreground" title={i.pci_title ?? undefined}>{pciCorto}</Link>
            {i.pci_title && <span className="hidden max-w-[40ch] truncate sm:inline">· {i.pci_title}</span>} /
            <Link href={`/pci/${pciId}?plazo=${i.term_days}`} className="hover:text-foreground">{plazo}</Link> /
            <span className="text-foreground font-medium">Ítem {i.item_number}</span>
          </nav>
        </div>
      </PageHeader>
      <PageBody>
        {/* Escritorio: fotos a la izquierda y decisión a la derecha. Celular: fotos → decisión → historial. */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-4 xl:col-start-1">
            <SegmentedControl
              ariaLabel="Secciones del ítem"
              mode="tabs"
              value={tab}
              onChange={irA}
              options={[
                { value: 'evidencia', label: 'Evidencia', icon: ImageIcon },
                {
                  value: 'observaciones', label: 'Observaciones', icon: MessageSquare,
                  extra: (obs.data ?? []).some((o) => o.estado !== 'cerrada') ? <span aria-label="con observaciones abiertas" className="bg-observado size-1.5 rounded-full" /> : undefined,
                },
                { value: 'historial', label: 'Historial', icon: History },
                { value: 'documentos', label: 'Documentos', icon: FileText },
              ]}
            />

            {tab === 'evidencia' && (
              <TabEvidencia item={i} fotos={autorizadas} pendientes={pendientes} cargando={fotos.isLoading} marcas={marcas}
                onMarcar={observando ? (f) => setFase(fase === f ? '' : f) : undefined} />
            )}
            {tab === 'observaciones' && <TabObservaciones item={i} obs={obs.data ?? []} fotos={autorizadas} rol={role} alCambiar={refrescar} />}
            {tab === 'historial' && <TabHistorial historial={historial.data ?? []} item={i} />}
            {tab === 'documentos' && (
              <DocumentosItem item={i} fotos={autorizadas} historial={historial.data ?? []} publicaciones={publicaciones.data ?? []}
                esVisor={esVisor} meta={{
                  titulo: `${pciCorto} · Ítem ${i.item_number}`, servicio: service.name, cliente: nombreCliente((service as any).client_name),
                  periodo: `Al ${fmtDate(new Date())}`, generadoPor: profile.full_name, cuadrilla: i.crew_name,
                }} />
            )}
          </div>

          <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
            <PanelDecision item={i} estado={e} fotos={autorizadas} rol={role} alCambiar={refrescar} control={control} />
          </div>

          {tab === 'evidencia' && (
            <div className="min-w-0 xl:col-start-1">
              <TabHistorial historial={historial.data ?? []} item={i} titulo="Historial del ítem" />
            </div>
          )}
        </div>
      </PageBody>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
/** Una fase con su foto principal: etiqueta, fecha y hora de captura, lupa para ampliar y la marca de observación. */
function FotoDeFase({ fa, de, principal, marca, onAmpliar, onMarcar }: {
  fa: (typeof FASES)[number]; de: any[]; principal?: boolean; marca?: MarcaFoto
  onAmpliar: (f: any) => void; onMarcar?: (fase: string) => void
}) {
  const primera = de[0]
  const fuera = fueraDeEstandar(fa.v, de.length)
  return (
    <div className="min-w-0 space-y-1.5" data-fase={fa.v}>
      <div className={cn('bg-muted relative overflow-hidden rounded-lg', principal ? 'aspect-[4/3] sm:aspect-[16/9]' : 'aspect-[4/3]',
        marca && 'ring-observado ring-[3px] ring-offset-2 ring-offset-background')}>
        {primera ? (
          <button type="button" onClick={() => onAmpliar(primera)} className="block size-full" aria-label={`Ampliar foto ${fa.t}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {primera.mini && <img src={primera.mini} alt={fa.t} className="size-full object-cover" />}
          </button>
        ) : (
          <div className="text-muted-foreground flex size-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border text-[13px]">
            <ImageIcon className="size-5" />Falta {fa.t}
          </div>
        )}
        <span className="bg-primary pointer-events-none absolute top-2 left-2 rounded-md px-2 py-1 text-xs font-semibold text-white">{fa.t}</span>
        {onMarcar ? (
          <button type="button" onClick={() => onMarcar(fa.v)} aria-pressed={marca === 'seleccion'}
            title={marca === 'seleccion' ? 'Quitar la marca de esta foto' : `Observar la foto ${fa.t}`}
            className={cn('absolute top-1.5 right-1.5 flex size-11 items-center justify-center rounded-md border-2 transition-colors lg:size-9',
              marca === 'seleccion' ? 'bg-observado border-observado text-white' : 'border-observado bg-white/90 text-observado-ink hover:bg-white')}>
            <Flag className="size-4" />
          </button>
        ) : marca ? (
          <span className="bg-observado pointer-events-none absolute top-2 right-2 flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-white">
            <Flag className="size-3.5" />{marca === 'abierta' ? 'Observada' : ''}
          </span>
        ) : null}
        {primera && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-black/60 px-2.5 pt-6 pb-2">
            <span className="min-w-0 truncate text-xs font-medium text-white tabular-nums">
              {fechaDesconocida(primera) ? 'Captura desconocida' : fmtDateTime(primera.taken_at)}
            </span>
            <button type="button" onClick={() => onAmpliar(primera)} aria-label={`Ampliar foto ${fa.t}`}
              className="pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-lg bg-black/55 text-white hover:bg-black/75 lg:size-9">
              <ZoomIn className="size-4" />
            </button>
          </div>
        )}
      </div>
      <div className="text-muted-foreground space-y-0.5 px-0.5 text-xs leading-4">
        <p className="flex flex-wrap items-center gap-x-1.5">
          <span className={cn('font-semibold', !de.length ? 'text-destructive' : fuera ? 'text-warning-ink' : 'text-success-ink')}>
            {de.length ? `${de.length} ${de.length === 1 ? 'foto' : 'fotos'}${fuera ? ` (estándar: ${fa.v === 'despues' ? '1 a 3' : '1'})` : ''}` : `Falta ${fa.t}`}
          </span>
          <span title="Sufijo del archivo oficial: indica la fase, no la cantidad">· archivo ({fa.n})</span>
        </p>
        {primera && fechaDesconocida(primera) && <p className="flex items-center gap-1.5"><Calendar className="size-3 shrink-0" />Captura desconocida (foto de galería sin fecha original)</p>}
        <p className="flex items-start gap-1.5"><Upload className="mt-0.5 size-3 shrink-0" />Origen: {primera ? ORIGEN[primera.origen_captura] ?? 'Cámara SIGOV' : '—'}{primera ? (primera.sello_aplicado === false ? ' · sin sello SIGOV' : ' · con sello SIGOV') : ''}</p>
        <p className="flex items-start gap-1.5"><User className="mt-0.5 size-3 shrink-0" /><span className="min-w-0">{primera?.created_by_name ?? '—'}{primera?.apoyo_id ? ' · apoyo temporal' : ''}{primera?.publicada_version ? ` · v${primera.publicada_version}` : ''}</span></p>
        {primera?.archivo_original_path && (
          <button type="button" className="text-primary flex min-h-11 items-center gap-1.5 text-left underline lg:min-h-0" onClick={async () => {
            const { data } = await createClient().storage.from('evidencias').createSignedUrl(primera.archivo_original_path, 600)
            if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
          }}><Upload className="size-3 shrink-0" />Archivo original (tal como se cargó, sin sello)</button>
        )}
        {de.length > 1 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {de.slice(1, 5).map((x) => (
              <button key={x.id} type="button" onClick={() => onAmpliar(x)} aria-label={`Ampliar otra foto ${fa.t}`} className="bg-muted size-11 overflow-hidden rounded-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {x.mini && <img src={x.mini} alt="" className="size-full object-cover" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function TabEvidencia({ item, fotos, pendientes = [], cargando, marcas = {}, onMarcar }: {
  item: any; fotos: any[]; pendientes?: any[]; cargando: boolean; marcas?: Record<string, MarcaFoto>; onMarcar?: (fase: string) => void
}) {
  const [grande, setGrande] = React.useState<any | null>(null)
  const generales = fotos.filter((f) => !['antes', 'durante', 'despues'].includes(f.phase))
  const deFase = (v: string) => fotos.filter((f) => f.phase === v)
  const [antes, durante, despues] = FASES
  return (
    <div className="space-y-4">
      {onMarcar && (
        <p className="border-observado-border bg-observado-bg text-observado-ink border-l-observado flex items-start gap-2 rounded-md border border-l-[3px] px-3 py-2 text-[13px] font-medium">
          <Flag className="mt-0.5 size-3.5 shrink-0" />Toca la bandera de la foto que observas (opcional): queda como la fase de la observación.
        </p>
      )}
      {/* V1 (22/12): Antes en grande; Durante y Después lado a lado */}
      <FotoDeFase fa={antes} de={deFase(antes.v)} principal marca={marcas[antes.v]} onAmpliar={setGrande} onMarcar={onMarcar} />
      <div className="grid grid-cols-2 gap-3">
        <FotoDeFase fa={durante} de={deFase(durante.v)} marca={marcas[durante.v]} onAmpliar={setGrande} onMarcar={onMarcar} />
        <FotoDeFase fa={despues} de={deFase(despues.v)} marca={marcas[despues.v]} onAmpliar={setGrande} onMarcar={onMarcar} />
      </div>
      {pendientes.length > 0 && (
        <Card className="border-warning-border">
          <CardHeader><CardTitle className="text-warning-ink text-sm">Pendientes de autorización ({pendientes.length})</CardTitle>
            <CardDescription>Cargadas en apoyo temporal fuera de su vigencia (sin conexión). No cuentan como evidencia hasta que el Supervisor las autoriza en «Apoyo temporal › Historial»; no se eliminan solas.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {pendientes.map((x) => (
              <button key={x.id} onClick={() => setGrande(x)} className="bg-muted relative size-20 overflow-hidden rounded-md ring-2 ring-warning/60">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {x.mini && <img src={x.mini} alt="" className="size-full object-cover opacity-80" />}
                <span className="bg-warning absolute right-0 bottom-0 left-0 text-center text-xs font-semibold text-white">{faseLegible(x.phase)}</span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}
      {generales.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-sm">Evidencia general / complementaria</CardTitle>
            <CardDescription>No reemplaza una fase faltante.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {generales.map((x) => (
              <button key={x.id} onClick={() => setGrande(x)} className="bg-muted relative size-20 overflow-hidden rounded-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {x.mini && <img src={x.mini} alt="" className="size-full object-cover" />}
                {marcas[x.phase] && <span className="bg-observado absolute top-1 right-1 rounded p-0.5 text-white"><Flag className="size-3" /></span>}
              </button>
            ))}
          </CardContent>
        </Card>
      )}
      {cargando && <SkeletonList rows={2} />}
      <Dialog open={!!grande} onOpenChange={(v) => !v && setGrande(null)}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{faseLegible(grande?.phase)} · Ítem {item.item_number}</DialogTitle>
            <DialogDescription>
              Captura {grande && fechaDesconocida(grande) ? 'desconocida (galería sin fecha original)' : fmtDateTime(grande?.taken_at)} · Carga {fmtDateTime(grande?.cargada_at ?? grande?.created_at)} · Sincronización {fmtDateTime(grande?.created_at)}
              {grande?.lat == null ? ' · GPS no disponible' : ''}
            </DialogDescription>
          </DialogHeader>
          {grande?.url && <ImageViewer src={grande.original ?? grande.url} alt="Foto" descargar={`ITEM_${item.item_number}(${FASES.find((x) => x.v === grande.phase)?.n ?? 'G'}).${grande.master_path ? 'jpg' : 'webp'}`} className="h-[calc(var(--vh)_*_65)] w-full" />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function TabHistorial({ historial, item, titulo }: { historial: any[]; item: any; titulo?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{titulo ?? 'Historial'}</CardTitle>
        <CardDescription>Inalterable: cada evento con quién, cuándo, origen y versión.</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="text-muted-foreground text-xs">
            <tr className="border-b border-border">
              <th className="py-1.5 text-left font-medium">Fecha</th><th className="text-left font-medium">Usuario</th>
              <th className="text-left font-medium">Origen</th><th className="text-left font-medium">Evento</th>
              <th className="text-left font-medium">Versión</th>
            </tr>
          </thead>
          <tbody>
            {[...historial].reverse().map((h, k) => (
              <tr key={k} className="border-b border-border">
                <td className="py-1.5 whitespace-nowrap">{fmtDateTime(h.cuando)}</td>
                <td>{h.quien ?? (h.tipo === 'conformidad' ? 'No consta' : '—')}</td>
                <td>{h.entidad ?? 'SERVICON'}</td>
                <td className="max-w-md">{h.detalle}</td>
                <td>{h.version ? `v${h.version}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {historial.length === 0 && <p className="text-muted-foreground py-4 text-center text-[13px]">Sin eventos.</p>}
        {item.publicacion_version > 0 && (
          <p className="text-muted-foreground mt-2 text-xs">Versión publicada vigente: v{item.publicacion_version}</p>
        )}
      </CardContent>
    </Card>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function ChipEstado({ texto, tono }: { texto: string; tono: 'info' | 'success' | 'warning' | 'violet' | 'muted' | 'danger' }) {
  const c = {
    danger: 'border-danger-border bg-danger-bg text-danger-ink',
    info: 'border-info-border bg-info-bg text-info-ink', success: 'border-success-border bg-success-bg text-success-ink', warning: 'border-warning-border bg-warning-bg text-warning-ink',
    violet: 'border-info-border bg-info-bg text-info-ink', muted: 'border-neutral-border bg-neutral-bg text-neutral-ink',
  }[tono]
  return <span className={cn('rounded-sm border px-1.5 py-0.5 text-xs leading-4 font-medium', c)}>{texto}</span>
}

/** Motivos rápidos (V1, 22/12): solo escriben en el mismo campo de comentario; no son un dato aparte. */
const MOTIVOS_RAPIDOS = ['Foto movida', 'No se ve el trabajo', 'Progresiva no coincide'] as const

function PanelDecision({ item: i, estado: e, fotos, rol, alCambiar, control }: {
  item: any; estado: any; fotos: any[]; rol: string; alCambiar: () => void
  /** En la página del ítem, la fase se comparte con las fotos para marcarla; en la bandeja va sola. */
  control?: ControlObservacion
}) {
  const sb = React.useMemo(() => createClient(), [])
  const [motivo, setMotivo] = React.useState('')
  const [faseLocal, setFaseLocal] = React.useState<string>('')
  const [observandoLocal, setObservandoLocal] = React.useState(false)
  const [conNota, setConNota] = React.useState(false)
  const fase = control ? control.fase : faseLocal
  const setFase = control ? control.setFase : setFaseLocal
  const observando = control ? control.observando : observandoLocal
  const setObservando = control ? control.setObservando : setObservandoLocal
  const [ocupado, setOcupado] = React.useState(false)
  const esVisor = rol === 'visor'
  // Ronda 6 (VIS-07): el Visor consulta y descarga; solo el Revisor COVINCA decide
  const { service: servicioSesion } = useSession()
  const decideCliente = esVisor && !!servicioSesion?.revisor_cliente
  const esServicon = ['admin', 'supervisor', 'residente'].includes(rol)
  const faltan: string[] = e?.fases_faltantes ?? []

  const llamar = async (fn: () => Promise<{ error: any; data?: any }>, ok: string) => {
    setOcupado(true)
    const { error, data } = await fn()
    setOcupado(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    const omitidos = (data as any)?.omitidos as any[] | undefined
    if (omitidos?.length) toast.warning(`No se publicó: ${omitidos.map((o) => `ítem ${o.item} (${o.motivo})`).join(', ')}`)
    else toast.success(ok)
    setMotivo(''); setFase(''); setObservando(false); setConNota(false)
    alCambiar()
  }
  const validar = (conforme: boolean) => llamar(() => sb.rpc('pci_validar', {
    p_item: i.id, p_conforme: conforme, p_nota: motivo.trim() || null, p_fase: fase || null,
    p_version: esVisor ? i.publicacion_version : null,
  } as any) as any, conforme ? (esVisor ? 'Conforme COVINCA registrado' : 'Validado SERVICON') : 'Observación registrada; la cuadrilla recibe el aviso')
  const publicar = () => llamar(() => sb.rpc('pci_publicar', { p_items: [i.id], p_nota: motivo.trim() || null } as any) as any, 'Publicado a COVINCA')

  const porValidar = ['levantado', 'subsanado'].includes(i.status) && !i.validado_servicon_at
  const porPublicar = !!i.validado_servicon_at && ['levantado', 'subsanado'].includes(i.status)
    && (i.publicacion_version === 0 || i.publicacion_pendiente || i.covinca_estado === 'observado')
  const visorPuedeObservar = esVisor && ['por_revisar', 'conforme'].includes(i.covinca_estado)
    && !(i.covinca_estado === 'observado' && i.covinca_version === i.publicacion_version)
  const visorPuedeAceptar = esVisor && i.covinca_estado === 'por_revisar' && faltan.length === 0
  const motivoAceptar = !esVisor ? '' : i.covinca_estado !== 'por_revisar'
    ? (i.covinca_estado === 'conforme' ? `La versión v${i.covinca_version} ya tiene conformidad.` : 'Espera la nueva versión publicada por SERVICON.')
    : faltan.length ? `La conformidad requiere resolver falta de evidencia (${faltan.map(faseLegible).join(', ')}).` : ''

  // Una sola decisión según el rol y la etapa (mismas condiciones y llamadas que antes; cambia solo la presentación)
  const decision = decideCliente ? {
    positivo: { texto: 'Conforme', Icono: CheckCircle2, tono: 'verde' as const, accion: () => validar(true), deshabilitado: !visorPuedeAceptar },
    observar: { texto: 'Observar', Icono: MessageSquareWarning, enviar: 'Enviar observación', permitido: visorPuedeObservar },
    ayuda: motivoAceptar ? <p className="bg-info-bg text-info-ink flex items-start gap-1.5 rounded-md px-2.5 py-2 text-xs"><Info className="mt-0.5 size-3.5 shrink-0" />{motivoAceptar}</p> : null,
  } : esServicon && porValidar ? {
    positivo: { texto: 'Validar SERVICON', Icono: CheckCircle2, tono: 'verde' as const, accion: () => validar(true), deshabilitado: faltan.length > 0 },
    observar: { texto: 'Devolver al jefe', Icono: RotateCcw, enviar: 'Devolver al jefe', permitido: true },
    ayuda: faltan.length > 0 ? <p className="text-muted-foreground text-xs">Validar SERVICON: falta evidencia requerida ({faltan.map(faseLegible).join(', ')}).</p> : null,
  } : rol === 'residente' && porPublicar ? {
    positivo: { texto: 'Publicar a COVINCA', Icono: Send, tono: 'azul' as const, accion: publicar, deshabilitado: false },
    observar: { texto: 'Observar', Icono: MessageSquareWarning, enviar: 'Enviar observación', permitido: true },
    ayuda: <p className="text-muted-foreground text-xs">Solo con permiso. No requiere segunda validación obligatoria. Publicar no equivale a conformidad del cliente.</p>,
  } : null

  // Si la etapa cambió y ya no hay decisión, se cierra el modo observar (y su marca en la foto)
  const hayDecision = !!decision
  React.useEffect(() => {
    if (!hayDecision && observando) { setObservando(false); setFase('') }
  }, [hayDecision, observando, setObservando, setFase])

  const alternarObservar = () => {
    if (observando) { setObservando(false); setFase('') } else setObservando(true)
  }
  const insertarMotivo = (t: string) => setMotivo((m) => {
    const base = m.trim()
    if (base.toLowerCase().includes(t.toLowerCase())) return m
    return (base ? `${base.replace(/[.\s]+$/, '')}. ${t}.` : `${t}.`).slice(0, 500)
  })
  const faseDeFoto = ['antes', 'durante', 'despues'].includes(fase) ? faseLegible(fase) : ''
  const verCampo = observando || conNota || !!motivo.trim()

  const estados = (
    <div className="grid grid-cols-2 gap-1.5">
      <ChipEstado texto={e?.ejecucion === 'atendido_reportado' ? 'Atendido reportado' : e?.ejecucion === 'en_ejecucion' ? 'En ejecución' : 'Por atender'}
        tono={e?.ejecucion === 'atendido_reportado' ? 'info' : 'muted'} />
      <ChipEstado texto={e?.evidencia === 'completa' ? 'Evidencia completa' : e?.evidencia === 'incompleta' ? 'Evidencia incompleta' : 'Sin evidencia'}
        tono={e?.evidencia === 'completa' ? 'success' : 'violet'} />
      <ChipEstado texto={e?.servicon === 'validado' ? 'Validado SERVICON' : e?.servicon === 'observado' ? 'Observado SERVICON' : e?.servicon === 'por_validar' ? 'Por validar SERVICON' : 'Sin enviar'}
        tono={e?.servicon === 'validado' ? 'success' : e?.servicon === 'observado' ? 'violet' : 'muted'} />
      <ChipEstado texto={i.covinca_estado === 'conforme' ? 'Conforme COVINCA' : i.covinca_estado === 'observado' ? 'Observado COVINCA'
          : i.covinca_estado === 'por_revisar' ? 'Por revisar COVINCA' : 'Borrador interno'}
        tono={i.covinca_estado === 'conforme' ? 'success' : i.covinca_estado === 'observado' ? 'violet' : i.covinca_estado === 'por_revisar' ? 'info' : 'muted'} />
      <ChipEstado texto={e?.plazo === 'vencido' ? 'Vencido' : e?.plazo === 'por_vencer' ? 'Por vencer' : e?.plazo === 'cerrado' ? 'Plazo cerrado' : 'En plazo'}
        tono={e?.plazo === 'vencido' ? 'danger' : e?.plazo === 'por_vencer' ? 'warning' : 'muted'} />
      <ChipEstado texto={i.publicacion_version > 0 ? `Publicado v${i.publicacion_version}${i.publicacion_pendiente ? ' · versión nueva pendiente' : ''}` : 'No publicado'}
        tono={i.publicacion_version > 0 ? 'info' : 'muted'} />
    </div>
  )

  return (
    <Card className="h-fit xl:sticky xl:top-4">
      <CardHeader>
        <CardTitle className="text-base">{decideCliente ? 'Decisión del cliente' : esVisor ? 'Estado del ítem' : 'Revisión'}</CardTitle>
        <CardDescription>Estados separados · Historial inalterable</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {faltan.length > 0 && (
          <p className="bg-warning-bg text-warning-ink border-l-warning flex items-center gap-2 rounded-md border-l-[3px] px-2.5 py-2 text-[13px] font-medium">
            <AlertCircle className="size-4" />Falta foto {faltan.map(faseLegible).join(', ')}
          </p>
        )}

        {/* Revisor COVINCA, Supervisor/Administrador (validar o devolver) o Residente (publicar u observar) */}
        {decision && (
          <div className="space-y-3" data-decision>
            {decideCliente && (
              <Link href="?tab=evidencia" className="text-primary flex min-h-11 items-center gap-1 text-[13px] font-semibold lg:min-h-0"><ExternalLink className="size-3.5" />Ver originales</Link>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={decision.positivo.accion} loading={ocupado} disabled={decision.positivo.deshabilitado}
                className={cn('h-12 px-2 text-sm leading-5 font-semibold whitespace-normal max-lg:h-12',
                  )}>
                <decision.positivo.Icono className="size-[18px]" />{decision.positivo.texto}
              </Button>
              <Button variant="outline" onClick={alternarObservar} disabled={ocupado || !decision.observar.permitido} aria-pressed={observando} aria-expanded={observando}
                className={cn('text-observado-ink hover:bg-observado-bg h-12 px-2 text-sm leading-5 font-semibold whitespace-normal max-lg:h-12',
                  observando && 'bg-observado-bg border-observado-border')}>
                <decision.observar.Icono className="size-[18px]" />{decision.observar.texto}
              </Button>
            </div>
            {decision.ayuda}

            {!verCampo && (
              <button type="button" onClick={() => setConNota(true)}
                className="text-primary flex min-h-11 items-center gap-1.5 text-[13px] font-medium underline-offset-4 hover:underline lg:min-h-0">
                <MessageSquare className="size-3.5" />Agregar nota (opcional)
              </button>
            )}
            {verCampo && (
              <label className="block space-y-1">
                <span className="text-[13px] font-medium">
                  {observando
                    ? (faseDeFoto ? `Comentario para la foto ${faseDeFoto}` : esVisor || rol === 'residente' ? 'Motivo' : 'Motivo de devolución')
                    : 'Nota'}
                  {observando ? <span className="text-observado">*</span> : null}{' '}
                  <span className="text-muted-foreground font-normal">{observando ? '(obligatorio al observar)' : '(opcional; obligatorio al observar)'}</span>
                </span>
                <Textarea rows={3} maxLength={500} value={motivo} onChange={(x) => setMotivo(x.target.value)}
                  className={cn(observando && 'border-observado')}
                  placeholder={!observando ? 'Nota para el registro (opcional)' : faltan[0] ? `Falta foto ${faseLegible(faltan[0]).toLowerCase()}` : 'Qué se debe corregir'} />
              </label>
            )}

            {observando && (
              <>
                <div className="flex flex-wrap gap-1.5" aria-label="Motivos rápidos">
                  {MOTIVOS_RAPIDOS.map((t) => (
                    <button key={t} type="button" onClick={() => insertarMotivo(t)}
                      className="bg-card hover:bg-surface-subtle min-h-11 rounded-md border border-border-strong px-3 text-[13px] font-medium transition-colors lg:min-h-8">
                      {t}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1">
                  <span className="text-[13px] font-medium">Foto o fase observada</span>
                  <Select value={fase || '__ninguna'} onValueChange={(v) => setFase(v === '__ninguna' ? '' : v)}>
                    <SelectTrigger className="h-11 lg:h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__ninguna">No aplica</SelectItem>
                      {['antes', 'durante', 'despues', 'general', 'metrado', 'otro'].map((f) => <SelectItem key={f} value={f}>{faseLegible(f)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {control && <span className="text-muted-foreground block text-xs">También puedes tocar la bandera de la foto.</span>}
                </label>
                <Button onClick={() => validar(false)} loading={ocupado} disabled={!decision.observar.permitido || !motivo.trim()}
                  className="h-12 w-full text-sm font-semibold max-lg:h-12">
                  <Send className="size-4" />{decision.observar.enviar}
                </Button>
              </>
            )}
          </div>
        )}

        {/* Visor COVINCA: consulta y descarga */}
        {esVisor && !decideCliente && (
          <div className="space-y-2" data-visor-consulta>
            <Link href="?tab=evidencia" className="text-primary flex min-h-11 items-center gap-1 text-[13px] font-semibold lg:min-h-0"><ExternalLink className="size-3.5" />Ver originales</Link>
            <p className="bg-info-bg text-info-ink flex items-start gap-1.5 rounded-md px-2.5 py-2 text-xs"><Info className="mt-0.5 size-3.5 shrink-0" />
              Perfil de consulta y descarga. La decisión del cliente (Conforme u Observar) la registra un Revisor COVINCA autorizado.</p>
          </div>
        )}

        {esServicon && !porValidar && !(rol === 'residente' && porPublicar) && (
          <p className="text-muted-foreground text-[13px]">
            {i.status === 'observado' ? 'Observado: la cuadrilla debe subsanar sobre esta misma intervención.'
              : i.status === 'validado' ? 'Cerrado con conformidad COVINCA.'
              : i.validado_servicon_at ? (rol === 'residente' ? `Publicado v${i.publicacion_version}; espera la revisión de COVINCA.` : 'Validado SERVICON; la publicación a COVINCA la hace el Residente.')
              : 'Sin acciones de revisión pendientes.'}
          </p>
        )}
        {rol === 'jefe_cuadrilla' && (
          <p className="text-muted-foreground text-[13px]">La revisión la hacen el Supervisor y COVINCA; el jefe no aprueba su propio trabajo.</p>
        )}

        <div className={cn('space-y-1.5', decision && 'border-t border-border pt-3')}>
          <p className="text-muted-foreground text-xs font-medium">Estado del ítem</p>
          {estados}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-[13px]">
          <span className="flex items-center gap-1.5"><FileText className="size-3.5" />Confirmación / última versión</span>
          <Badge variant="info">{i.publicacion_version > 0 ? `v${i.publicacion_version}` : 'interna'}</Badge>
        </div>
        <DescargarSeleccion item={i} fotos={fotos} />
      </CardContent>
    </Card>
  )
}

/** Descargar las fotos oficiales del ítem como JPG real con su nombre de fase. */
function DescargarSeleccion({ item, fotos }: { item: any; fotos: any[] }) {
  const sb = React.useMemo(() => createClient(), [])
  const [ocupado, setOcupado] = React.useState(false)
  const bajar = async () => {
    setOcupado(true)
    try {
      const { oficiales, faltan } = fotosOficiales(item.item_number, fotos)
      if (!oficiales.length) { toast.info('Sin fotos para descargar'); return }
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      // La misma convención que la Entrega COVINCA y el expediente (PCI_50/7_DIAS/ITEM_53)
      const carpeta = `${carpetaPci(item.pci_code)}/${carpetaPlazo(item.term_days)}/ITEM_${item.item_number}`
      for (const o of oficiales) {
        const { data } = await sb.storage.from('evidencias').download(o.foto.master_path ?? o.foto.storage_path)
        if (data) zip.file(`${carpeta}/${o.nombre}`, await aJpegReal(data))
      }
      zip.file(`${carpeta}/MANIFIESTO.csv`, String.fromCharCode(0xfeff) + ['archivo,fase,captura,original', ...oficiales.map((o) =>
        `${o.nombre},${o.fase},${capturaManifiesto(o.foto)},${o.foto.storage_path}`), ...faltan.map((f) => `FALTA,${f},,`)].join('\r\n'))
      const blob = await zip.generateAsync({ type: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ITEM_${item.item_number}.zip`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo preparar la descarga'))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <Button variant="outline" className="w-full" onClick={bajar} loading={ocupado}>
      <Download className="size-4" />Descargar selección (JPG oficiales)
    </Button>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
const ESTADO_OBS: Record<string, { t: string; c: string }> = {
  abierta: { t: 'Abierta', c: 'border-info-border bg-info-bg text-info-ink' },
  respondida: { t: 'Respondida', c: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  cerrada: { t: 'Cerrada', c: 'border-success-border bg-success-bg text-success-ink' },
}

function TabObservaciones({ item, obs, fotos, rol, alCambiar }: { item: any; obs: any[]; fotos: any[]; rol: string; alCambiar: () => void }) {
  const sb = React.useMemo(() => createClient(), [])
  const [sel, setSel] = React.useState<string | null>(null)
  const [comentario, setComentario] = React.useState('')
  const [ocupado, setOcupado] = React.useState(false)
  const [comparar, setComparar] = React.useState(false)
  const [verFiltro, setVerFiltro] = React.useState('todas')
  const { service, profile } = useSession()
  const o = obs.find((x) => x.id === sel) ?? obs[0]
  if (!o) return <Card><CardContent className="text-muted-foreground p-6 text-[13px]">Este ítem no tiene observaciones de revisión.</CardContent></Card>
  const esVisor = rol === 'visor'
  const decideCliente = esVisor && !!service?.revisor_cliente
  const org = esVisor ? 'COVINCA' : 'SERVICON'
  const fotoDe = (id: string) => fotos.find((f) => f.id === id)

  const accion = async (a: 'responder' | 'mantener' | 'reabrir' | 'comentar') => {
    setOcupado(true)
    const { error } = await sb.rpc('observacion_accion', { p_obs: o.id, p_accion: a, p_texto: comentario.trim() || null, p_evidencias: [], p_version: item.publicacion_version ?? null } as any)
    setOcupado(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success(a === 'mantener' ? 'Observación mantenida' : a === 'reabrir' ? 'Observación reabierta' : 'Registrado en la observación')
    setComentario('')
    alCambiar()
  }
  const conformar = async () => {
    setOcupado(true)
    const { error } = await sb.rpc('pci_validar', { p_item: item.id, p_conforme: true, p_nota: comentario.trim() || null, p_fase: null, p_version: item.publicacion_version } as any)
    setOcupado(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success('Conforme COVINCA: observación cerrada')
    alCambiar()
  }
  const publicadas = (v: number) => fotos.filter((f) => f.publicada_version != null && f.publicada_version <= v)
  const nombreFoto = (f: any) => `ITEM_${item.item_number}(${FASES.find((x) => x.v === f.phase)?.n ?? 'G'}).${f.master_path ? 'jpg' : 'webp'}`
  const descargarFoto = async (f: any) => {
    try {
      const blob = await (await fetch(f.original ?? f.url)).blob()
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombreFoto(f); a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    } catch (e) { toast.error(mensajeAmigable(e, 'No se pudo descargar el archivo')) }
  }
  const versionesObs = [...new Set((o.eventos as any[]).map((ev) => ev.version).filter((v) => v != null))].sort((a: any, b: any) => a - b) as number[]
  const eventosHist = (o.eventos as any[]).filter((ev) => ev.estado_nuevo && ev.estado_nuevo !== ev.estado_anterior)
    .filter((ev) => verFiltro === 'todas' || String(ev.version ?? '') === verFiltro)
  const descargarHistorial = () => descargarExcel(`Historial_${o.codigo}`, {
    titulo: `Historial de la observación ${o.codigo}`, servicio: service.name, periodo: verFiltro === 'todas' ? 'Todas las versiones' : `v${verFiltro}`, generadoPor: profile.full_name,
  }, [{ name: 'Historial', columns: [
    { header: 'Estado', key: 'estado', width: 14 }, { header: 'Fecha', key: 'fecha', width: 18 }, { header: 'Usuario', key: 'autor', width: 22 },
    { header: 'Organización', key: 'organizacion', width: 14 }, { header: 'Versión', key: 'ver', width: 9 }, { header: 'Texto', key: 'texto', width: 60 },
  ], rows: (o.eventos as any[]).filter((ev) => verFiltro === 'todas' || String(ev.version ?? '') === verFiltro).map((ev) => ({
    estado: ESTADO_OBS[ev.estado_nuevo]?.t ?? '—', fecha: fmtDateTime(ev.cuando), autor: ev.autor ?? 'Sistema', organizacion: ev.organizacion, ver: ev.version ? `v${ev.version}` : '', texto: ev.texto ?? '',
  })) }])

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        {obs.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {obs.map((x) => (
              <button key={x.id} onClick={() => setSel(x.id)}
                className={cn('rounded-md border px-2.5 py-1 text-xs font-medium', x.id === o.id ? 'border-primary bg-info-bg' : 'border-border')}>
                {x.codigo} · {ESTADO_OBS[x.estado]?.t}
              </button>
            ))}
          </div>
        )}
        <Card>
          <div className="bg-surface-subtle flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[13px]">
            <MessageSquare className="text-info-ink size-4" />
            <strong>{o.codigo}</strong><span>|</span><strong>{o.motivo}</strong>
            <span className="text-muted-foreground">Origen: {o.origen} | Creada: {fmtDateTime(o.creada_at)}{o.fase ? ` | Fase: ${faseLegible(o.fase)}` : ''}</span>
            <span className={cn('ml-auto rounded-sm border px-1.5 py-0.5 text-xs font-medium', ESTADO_OBS[o.estado]?.c)}>{ESTADO_OBS[o.estado]?.t}</span>
          </div>
          <CardContent className="space-y-0 p-4">
            {(o.eventos as any[]).map((ev, k) => (
              <div key={k} className="relative flex gap-3 pb-4 last:pb-0">
                <span className={cn('mt-1 size-3 shrink-0 rounded-full border-2 border-primary', k === 0 && 'bg-primary')} />
                <div className="min-w-0 text-[13px]">
                  <p><strong>{ev.autor ?? 'Sistema'} ({ev.organizacion})</strong> <span className="text-muted-foreground">— {fmtDateTime(ev.cuando)}{ev.version ? ` · v${ev.version}` : ''}</span></p>
                  {ev.texto && <p>{ev.texto}</p>}
                  {(ev.evidencias as string[]).map((id) => {
                    const f = fotoDe(id)
                    if (!f) return null
                    return (
                      <div key={id} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs">
                        <ImageIcon className="size-3.5" />ITEM_{item.item_number}({FASES.find((x) => x.v === f.phase)?.n ?? 'G'}) · {faseLegible(f.phase)} · {fmtDateTime(f.taken_at)}
                        {f.url && <a href={f.original ?? f.url} target="_blank" rel="noopener" className="text-primary ml-auto flex items-center gap-1"><ExternalLink className="size-3" />Ver original</a>}
                        {f.url && <button onClick={() => descargarFoto(f)} className="text-primary flex items-center gap-1"><Download className="size-3" />Descargar</button>}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <CardTitle className="text-sm">Historial de la observación</CardTitle>
            <div className="flex items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5">Versión
                <select value={verFiltro} onChange={(e) => setVerFiltro(e.target.value)} className="bg-card h-8 rounded-md border border-border px-2">
                  <option value="todas">Todas</option>{versionesObs.map((v) => <option key={v} value={String(v)}>v{v}</option>)}
                </select></label>
              <Button size="sm" variant="outline" onClick={descargarHistorial}><Download className="size-3.5" />Descargar historial</Button>
            </div>
          </CardHeader>
          <CardContent>
            <table className="w-full text-[13px]">
              <thead className="text-muted-foreground text-xs"><tr className="border-b border-border">
                <th className="py-1.5 text-left font-medium">Estado</th><th className="text-left font-medium">Fecha</th>
                <th className="text-left font-medium">Usuario</th><th className="text-left font-medium">Organización</th>
              </tr></thead>
              <tbody>
                {eventosHist.length === 0 && <tr><td colSpan={4} className="text-muted-foreground py-3 text-center">Sin cambios de estado en esta versión.</td></tr>}
                {eventosHist.map((ev, k) => (
                  <tr key={k} className="border-b border-border">
                    <td className="py-1.5"><span className={cn('rounded-sm border px-1.5 py-0.5 text-xs font-medium', ESTADO_OBS[ev.estado_nuevo]?.c)}>{ESTADO_OBS[ev.estado_nuevo]?.t}</span></td>
                    <td>{fmtDateTime(ev.cuando)}</td><td>{ev.autor ?? 'Sistema'}</td><td>{ev.organizacion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader><CardTitle className="text-sm">{decideCliente ? 'Decisión del cliente' : 'Seguimiento'}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-[13px]">
          <p className="flex justify-between">Estado: <strong>{ESTADO_OBS[o.estado]?.t}</strong></p>
          <p className="flex justify-between">Versión publicada: <strong>{item.publicacion_version > 0 ? `v${item.publicacion_version}` : '—'}</strong></p>
          <div>
            <p className="mb-1 text-xs font-medium">Fases (evidencias {esVisor ? 'publicadas' : 'registradas'})</p>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              {FASES.map((fa) => (
                <div key={fa.v} className="bg-secondary rounded-md py-1.5"><p className="text-xs">{fa.t}</p>
                  <p className="font-semibold">{fotos.filter((f) => f.phase === fa.v && (!esVisor || f.publicada_version != null)).length}</p></div>
              ))}
            </div>
          </div>
          {item.publicacion_version > 1 && (
            <Button variant="outline" className="w-full" onClick={() => setComparar(true)}>
              <ArrowLeftRight className="size-4" />Comparar v{item.publicacion_version - 1} / v{item.publicacion_version}
            </Button>
          )}
          {(!esVisor || decideCliente) && (
          <label className="block space-y-1">
            <span className="text-xs font-medium">Comentario</span>
            <Textarea rows={3} maxLength={500} value={comentario} onChange={(x) => setComentario(x.target.value)} placeholder="Verificación de la respuesta" />
          </label>
          )}
          {esVisor && !decideCliente ? (
            <p className="text-muted-foreground text-xs">Perfil de consulta y descarga: las acciones sobre la observación las registra un Revisor COVINCA.</p>
          ) : esVisor && o.origen === 'COVINCA' ? (
            <div className="space-y-2">
              <Button className="w-full" onClick={conformar} loading={ocupado}
                disabled={o.estado !== 'respondida' || item.covinca_estado !== 'por_revisar'}>Conformar y cerrar</Button>
              <Button variant="outline" className="w-full" onClick={() => accion('mantener')} loading={ocupado}
                disabled={o.estado === 'cerrada' || !comentario.trim()}>Mantener observación</Button>
              <Button variant="outline" className="w-full" onClick={() => accion('reabrir')} loading={ocupado}
                disabled={o.estado !== 'cerrada' || !comentario.trim()}>Reabrir</Button>
              <p className="text-muted-foreground text-xs">Cierre requiere revisión del cliente. Mantener y reabrir piden motivo.</p>
            </div>
          ) : !esVisor && o.estado !== 'cerrada' ? (
            <div className="space-y-2">
              <Button className="w-full" variant="outline" onClick={() => accion(o.origen === org ? 'comentar' : 'responder')} loading={ocupado} disabled={!comentario.trim()}>
                {o.origen === org ? 'Agregar comentario' : 'Responder'}
              </Button>
              <p className="text-muted-foreground text-xs">
                {o.origen === 'COVINCA' ? 'La respuesta a COVINCA queda «Respondida» cuando el Residente publica la nueva versión.' : 'La observación SERVICON se cierra al validar la subsanación.'}
              </p>
            </div>
          ) : esVisor && o.estado !== 'cerrada' ? (
            <Button className="w-full" variant="outline" onClick={() => accion('comentar')} loading={ocupado} disabled={!comentario.trim()}>Agregar comentario</Button>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={comparar} onOpenChange={setComparar}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Comparar v{item.publicacion_version - 1} / v{item.publicacion_version}</DialogTitle>
            <DialogDescription>Versiones inmutables: la comparación no modifica originales.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            {[item.publicacion_version - 1, item.publicacion_version].map((v) => (
              <div key={v}>
                <p className="mb-2 text-[13px] font-semibold">Versión v{v}</p>
                {FASES.map((fa) => {
                  const de = publicadas(v).filter((f) => f.phase === fa.v)
                  return (
                    <div key={fa.v} className="mb-2">
                      <p className="text-muted-foreground text-xs">{fa.t}: {de.length || 'sin archivo'}</p>
                      <div className="flex gap-1">{de.slice(0, 3).map((f) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={f.id} src={f.mini ?? ''} alt="" className="bg-muted size-16 rounded object-cover" />
                      ))}</div>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
export function RevisionRapida({ itemId }: { itemId: string }) {
  const { role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const { item, estado, autorizadas, historial, refrescar } = useRevisionDatos(itemId)
  const parte = useQuery({
    queryKey: ['rev-parte', itemId],
    queryFn: async () => ((await sb.from('work_entries').select('work_order_id').eq('pci_item_id', itemId).is('deleted_at', null)
      .order('created_at', { ascending: false }).limit(1)).data?.[0] as any)?.work_order_id as string | undefined,
  })
  const i = item.data
  const supervisor = useQuery({
    queryKey: ['rev-supervisor', i?.assigned_crew_id],
    enabled: !!i?.assigned_crew_id,
    queryFn: async () => ((await sb.from('crews').select('profiles:supervisor_id(full_name)').eq('id', i.assigned_crew_id).maybeSingle()).data as any)?.profiles?.full_name as string | undefined,
  })
  // La foto que se amplía desde la tarjeta de fase (ver y descargar sin bajar)
  const [grande, setGrande] = React.useState<any | null>(null)
  if (item.isLoading) return <Card><CardContent className="p-4"><SkeletonList rows={4} /></CardContent></Card>
  if (!i) return <Card><CardContent className="text-muted-foreground p-4 text-[13px]">No tienes acceso a este ítem o ya no existe.</CardContent></Card>
  const pciCorto = String(i.pci_code ?? '').replace(/^PCI-\d{4}-0*/, 'PCI ')
  const n = (f: string) => autorizadas.filter((x: any) => x.phase === f).length
  const primeraDe = (f: string) => autorizadas.find((x: any) => x.phase === f)
  const hitos = (historial.data ?? []).slice(-4)
  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="space-y-3 p-4 text-[13px]">
          <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">{pciCorto} · Ítem {i.item_number}
            {['levantado', 'subsanado'].includes(i.status) && !i.validado_servicon_at
              ? <span className="border-warning-border bg-warning-bg text-warning-ink rounded-sm border px-1.5 py-0.5 text-xs font-medium">Por validar · SERVICON</span>
              : i.validado_servicon_at ? <span className="border-success-border bg-success-bg text-success-ink rounded-sm border px-1.5 py-0.5 text-xs font-medium">Validado · SERVICON</span> : null}</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {[
              [Calendar, 'Ejecutado', i.closed_at ? fmtDate(i.closed_at) : '—'], [User, 'Cuadrilla', i.crew_name ?? 'Sin asignar'],
              [FileText, 'Actividad', i.activity_name ?? '—'], [User, 'Supervisor asignado', supervisor.data ?? '—'],
              [MapPin, 'Progresiva', `${i.prog_start_txt ?? fmtProgresiva(i.prog_start_m)}${i.prog_end_m && i.prog_end_m !== i.prog_start_m ? ` – ${i.prog_end_txt ?? fmtProgresiva(i.prog_end_m)}` : ''}`],
              [Ruler, 'Metrado', i.metrado_registrado != null ? `${fmtNumber(Number(i.metrado_registrado), 2)} ${i.unit_symbol ?? ''}` : '—'],
              [Clock, 'Plazo', `${i.term_days} ${i.term_days === 1 ? 'día' : 'días'} · vence ${fmtDate(i.due_date)}`],
            ].map(([I, k, v]: any) => (
              <p key={k} className="min-w-0 truncate" title={String(v)}><I className="text-muted-foreground mr-1 inline size-3.5" /><span className="text-muted-foreground">{k}:</span> <strong>{v}</strong></p>
            ))}
          </div>
          {/* 26/12: cada fase con su miniatura; un clic la amplía con descarga, sin bajar por la lista */}
          <div className="grid grid-cols-3 gap-2">
            {FASES.map((f) => {
              const ok = n(f.v) > 0
              const foto = primeraDe(f.v)
              const tono = !ok ? 'border-danger-border bg-danger-bg text-danger-ink' : fueraDeEstandar(f.v, n(f.v)) ? 'border-warning-border bg-warning-bg text-warning-ink' : 'border-success-border bg-success-bg text-success-ink'
              const rotulo = <>{f.t}: {ok ? `${n(f.v)} ${n(f.v) === 1 ? 'foto' : 'fotos'}` : 'falta'}</>
              const titulo = `Archivo oficial ITEM_${i.item_number ?? ''}(${f.n}) · estándar ${f.v === 'despues' ? '1 a 3' : '1'}`
              if (!ok || !foto?.mini) {
                return (
                  <div key={f.v} title={titulo} className={cn('flex min-h-[92px] flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-center text-[13px] font-medium', tono)}>
                    <ImageIcon className="size-5" />{rotulo}
                  </div>
                )
              }
              return (
                <button key={f.v} type="button" title={`${titulo} · clic para ampliar y descargar`} onClick={() => setGrande(foto)}
                  className={cn('group/foto relative overflow-hidden rounded-lg border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring', tono)}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniatura firmada de Storage */}
                  <img src={foto.mini} alt={`${f.t}, ítem ${i.item_number}`} className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover/foto:scale-105" />
                  <span className="flex items-center justify-between gap-1 px-2 py-1.5 text-xs font-semibold">
                    <span className="truncate">{rotulo}</span>
                    {fueraDeEstandar(f.v, n(f.v)) ? <ImageIcon className="size-3.5 shrink-0" /> : <CheckCircle2 className="size-3.5 shrink-0" />}
                  </span>
                  <span aria-hidden className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover/foto:opacity-100 group-focus-visible/foto:opacity-100">
                    <Maximize2 className="size-3.5" />
                  </span>
                </button>
              )
            })}
          </div>
          {/* TR-06: de dónde salen las cifras y qué se usa para validar y exportar */}
          <p className="text-muted-foreground text-xs">Fotos del ítem en todos sus partes (las mismas que se validan y exportan; las de autorización pendiente no cuentan). Estándar PCI: 1 Antes, 1 Durante y 1 a 3 Después; las fotos «General» no completan una fase.</p>
          {hitos.length > 0 && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">Historial</span>
                {parte.data && <Link href={`/campo/${parte.data}`} className="text-primary inline-flex items-center gap-1 text-[13px] underline"><ExternalLink className="size-3" />Ver reporte diario digital</Link>}
              </div>
              <ul className="space-y-1 text-[13px]">
                {hitos.map((h: any, k: number) => (
                  <li key={k} className="flex items-center gap-2"><Clock className="text-muted-foreground size-3" />
                    <span className="min-w-0 flex-1 truncate" title={h.detalle}>{h.quien && <strong>{h.quien}: </strong>}{h.detalle}</span>
                    <span className="text-muted-foreground tabular-nums">{h.cuando ? fmtDateTime(h.cuando) : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!hitos.length && parte.data && <Link href={`/campo/${parte.data}`} className="text-primary inline-flex items-center gap-1 text-[13px] underline"><ExternalLink className="size-3" />Ver reporte diario digital</Link>}
        </CardContent>
      </Card>
      <PanelDecision item={i} estado={estado.data} fotos={autorizadas} rol={role} alCambiar={refrescar} />
      <Dialog open={!!grande} onOpenChange={(v) => !v && setGrande(null)}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{faseLegible(grande?.phase)} · Ítem {i.item_number}</DialogTitle>
            <DialogDescription>
              Captura {grande && fechaDesconocida(grande) ? 'desconocida (galería sin fecha original)' : fmtDateTime(grande?.taken_at)} · Carga {fmtDateTime(grande?.cargada_at ?? grande?.created_at)}
            </DialogDescription>
          </DialogHeader>
          {grande?.url && <ImageViewer src={grande.original ?? grande.url} alt="Foto" descargar={`ITEM_${i.item_number}(${FASES.find((x) => x.v === grande.phase)?.n ?? 'G'}).${grande.master_path ? 'jpg' : 'webp'}`} className="h-[calc(var(--vh)_*_65)] w-full" />}
        </DialogContent>
      </Dialog>
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs"><Info className="size-3.5" />Acción según permisos. Conserva historial y originales.
        <Link href={`/pci/${i.pci_id}/item/${i.id}?tab=historial`} className="text-primary underline">Historial del ítem</Link></p>
    </div>
  )
}
