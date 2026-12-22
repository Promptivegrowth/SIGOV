'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, CircleCheck, CircleX, FileImage, TriangleAlert, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { ImageViewer } from '@/components/shared/image-viewer'
import { cn, fmtDate, startOfWeek, addDays, toISODate } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'

/** Los formatos, en el orden en que se revisan, con su sigla para la celda. */
const TIPOS: Record<string, { nombre: string; sigla: string }> = {
  reporte_diario: { nombre: 'Reporte diario', sigla: 'RD' },
  ats: { nombre: 'ATS – Análisis de Trabajo Seguro', sigla: 'ATS' },
  ats_conductor: { nombre: 'ATS del conductor', sigla: 'AC' },
  charla: { nombre: 'Charla de 5 minutos', sigla: 'CH' },
  checklist_vehicular: { nombre: 'Checklist vehicular', sigla: 'CV' },
  higiene: { nombre: 'Checklist de higiene', sigla: 'HI' },
  inspeccion_equipos: { nombre: 'Inspección de equipos', sigla: 'EQ' },
  petar: { nombre: 'PETAR', sigla: 'PT' },
  otro: { nombre: 'Otro formato', sigla: 'OT' },
}
const ORDEN = Object.keys(TIPOS)

const ESTADOS: Record<string, { label: string; className: string; dot: string }> = {
  pendiente: { label: 'Pendiente', className: 'border-danger-border bg-danger-bg text-danger-ink', dot: 'bg-sem-rojo' },
  observado: { label: 'Observado', className: 'border-observado-border bg-observado-bg text-observado-ink', dot: 'bg-observado' },
  pendiente_revision: { label: 'Por revisar', className: 'border-info-border bg-info-bg text-info-ink', dot: 'bg-info' },
  subsanado: { label: 'Subsanado · por revisar', className: 'border-info-border bg-info-bg text-info-ink', dot: 'bg-info' },
  cargado: { label: 'Registrado en la app', className: 'border-warning-border bg-warning-bg text-warning-ink', dot: 'bg-sem-ambar' },
  conforme: { label: 'Conforme', className: 'border-success-border bg-success-bg text-success-ink', dot: 'bg-sem-verde' },
  borrador: { label: 'En borrador', className: 'border-warning-border bg-warning-bg text-warning-ink', dot: 'bg-sem-ambar' },
  enviado: { label: 'Enviado · por validar', className: 'border-info-border bg-info-bg text-info-ink', dot: 'bg-info' },
  validado: { label: 'Validado', className: 'border-success-border bg-success-bg text-success-ink', dot: 'bg-sem-verde' },
  // Ronda 7 (R7-SSO-04): el checklist de higiene con estado propio
  incompleto: { label: 'Incompleto · «No» sin motivo', className: 'border-danger-border bg-danger-bg text-danger-ink', dot: 'bg-sem-rojo' },
  incumplimiento: { label: 'Observado · incumplimiento', className: 'border-observado-border bg-observado-bg text-observado-ink', dot: 'bg-observado' },
}

const ESTADO_PARTE: Record<string, string> = {
  pendiente: 'sin parte', borrador: 'en borrador', enviado: 'enviado, por validar', observado: 'observado', validado: 'validado',
}

const ITEMS_HIGIENE: Record<string, string> = {
  bloqueador: 'Bloqueador solar', lavado_manos: 'Lavado de manos', hidratacion: 'Hidratación',
  desinfeccion_unidad: 'Desinfección de la unidad', orden_limpieza: 'Orden y limpieza',
}

type Pagina = {
  id: string; storage_path: string; taken_at: string | null; recibida_at: string
  toma: number; etiqueta: string; estado_toma: 'observada' | 'por_revisar' | 'vigente' | 'reemplazada'
  motivo: string | null; revisada_at: string | null; url?: string
}
const ESTADO_TOMA: Record<Pagina['estado_toma'], { label: string; className: string }> = {
  observada: { label: 'observada', className: 'border-observado-border bg-observado-bg text-observado-ink' },
  por_revisar: { label: 'pendiente de revisión', className: 'border-info-border bg-info-bg text-info-ink' },
  vigente: { label: 'vigente · conforme', className: 'border-success-border bg-success-bg text-success-ink' },
  reemplazada: { label: 'reemplazada', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
}
const hora = (iso: string | null) => iso ? new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'

type Fila = {
  crew_id: string; crew_code: string; crew_name: string; crew_numero: number | null
  fecha: string; tipo: string; vehicle_id: string | null; placa: string | null; titulo: string | null
  documento_id: string | null; estado: string; paginas: number; observacion: string | null; digital: boolean
}

const nombreDe = (f: Fila) =>
  (TIPOS[f.tipo]?.nombre ?? f.tipo) + (f.placa ? ` · ${f.placa}` : '') + (f.titulo ? ` · ${f.titulo}` : '')

/**
 * El tablero SSOMA (OBS-59): cuadrilla × día × formato, con lo que falta en
 * rojo y lo que espera revisión en azul. Un clic en la celda abre los
 * documentos de ese día con sus fotos; el Ing. SSOMA da conformidad u
 * observa (OBS-55/60), y el jefe de cuadrilla se entera en la app.
 */
export function TableroDocumentos({ crewFilter }: { crewFilter: string }) {
  const { service, role } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [lunes, setLunes] = React.useState(() => startOfWeek(new Date()))
  const [celda, setCelda] = React.useState<{ crew: string; fecha: string } | null>(null)
  const dias = React.useMemo(() => Array.from({ length: 7 }, (_, i) => toISODate(addDays(lunes, i))), [lunes])
  const puedeRevisar = ['admin', 'supervisor', 'residente', 'ing_seguridad'].includes(role)

  const tablero = useQuery({
    queryKey: ['ssoma-tablero', service.id, dias[0], crewFilter],
    queryFn: async () => {
      const { data, error } = await sb.rpc('ssoma_tablero' as any, {
        p_service_id: service.id,
        p_desde: dias[0],
        p_hasta: dias[6],
        p_crew_id: crewFilter === 'todas' ? null : crewFilter,
      } as any)
      if (error) throw error
      return (data ?? []) as Fila[]
    },
  })

  const filas = tablero.data ?? []
  const cuadrillas = React.useMemo(() => {
    const m = new Map<string, Fila>()
    filas.forEach((f) => { if (!m.has(f.crew_id)) m.set(f.crew_id, f) })
    return [...m.values()].sort((a, b) => (a.crew_numero ?? 99) - (b.crew_numero ?? 99) || a.crew_code.localeCompare(b.crew_code))
  }, [filas])
  const hoy = toISODate(new Date())
  const porRevisar = filas.filter((f) => ['pendiente_revision', 'subsanado'].includes(f.estado)).length
  const faltan = filas.filter((f) => f.estado === 'pendiente' && f.fecha <= hoy && f.tipo !== 'reporte_diario').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => setLunes(addDays(lunes, -7))} aria-label="Semana anterior">
          <ChevronLeft className="size-4" />
        </Button>
        <span className="min-w-52 text-center text-[13px] font-semibold">
          Semana del {fmtDate(dias[0])} al {fmtDate(dias[6])}
        </span>
        <Button variant="outline" size="icon" onClick={() => setLunes(addDays(lunes, 7))} aria-label="Semana siguiente">
          <ChevronRight className="size-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setLunes(startOfWeek(new Date()))}>Esta semana</Button>
        <div className="ml-auto flex flex-wrap gap-2 text-[12px]">
          <Badge variant="info">{porRevisar} por revisar</Badge>
          <Badge variant={faltan ? 'danger' : 'neutral'}>{faltan} faltantes</Badge>
        </div>
      </div>

      <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
        {['pendiente', 'observado', 'pendiente_revision', 'cargado', 'conforme'].map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={cn('size-2 rounded-full', ESTADOS[k].dot)} />
            {k === 'pendiente' ? 'Falta' : ESTADOS[k].label}
          </span>
        ))}
        <span>RD reporte · ATS · CH charla · CV checklist vehicular · HI higiene</span>
      </div>

      {tablero.isLoading ? (
        <SkeletonList rows={6} />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[860px] text-[12px]">
              <thead>
                <tr className="border-b border-border">
                  <th className="bg-surface-subtle text-text-secondary sticky left-0 h-10 px-3 text-left font-semibold">Cuadrilla</th>
                  {dias.map((d) => (
                    <th key={d} className={cn('bg-surface-subtle text-text-secondary h-10 px-2 text-center font-semibold first-letter:uppercase', d === hoy && 'text-primary')}>
                      {new Date(d + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit' })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cuadrillas.map((c) => (
                  <tr key={c.crew_id} className="border-b border-border last:border-0">
                    <td className="sticky left-0 bg-card px-3 py-2">
                      <span className="font-mono text-[13px] font-medium">{c.crew_code}</span>
                      <span className="text-muted-foreground block max-w-40 truncate">{c.crew_name}</span>
                    </td>
                    {dias.map((d) => {
                      const docs = filas
                        .filter((f) => f.crew_id === c.crew_id && f.fecha === d)
                        .sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo))
                      const futuro = d > hoy
                      return (
                        <td key={d} className="px-1.5 py-1.5 text-center">
                          <button
                            onClick={() => setCelda({ crew: c.crew_id, fecha: d })}
                            className={cn(
                              'hover:bg-surface-subtle flex min-h-9 w-full flex-wrap items-center justify-center gap-1 rounded-md p-1.5 transition-colors',
                              futuro && 'opacity-40',
                            )}
                            aria-label={`Documentos de ${c.crew_code} el ${d}`}
                          >
                            {docs.map((f, i) => {
                              const e = futuro && f.estado === 'pendiente' ? null : ESTADOS[f.estado]
                              return (
                                <span
                                  key={i}
                                  title={`${nombreDe(f)}: ${ESTADOS[f.estado]?.label ?? f.estado}`}
                                  className={cn(
                                    'rounded-sm border px-1 py-px font-mono text-[12px] font-medium',
                                    e ? e.className : 'border-neutral-border bg-neutral-bg text-neutral-ink',
                                  )}
                                >
                                  {TIPOS[f.tipo]?.sigla ?? '?'}
                                </span>
                              )
                            })}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {celda && (
        <DocumentosDeLaCelda
          filas={filas.filter((f) => f.crew_id === celda.crew && f.fecha === celda.fecha)}
          puedeRevisar={puedeRevisar}
          onClose={() => setCelda(null)}
        />
      )}
    </div>
  )
}

function DocumentosDeLaCelda({ filas, puedeRevisar, onClose }: { filas: Fila[]; puedeRevisar: boolean; onClose: () => void }) {
  const primera = filas[0]
  // Ronda 7 (R7-SSO-01): el estado del parte va aparte del de cada documento
  const parte = filas.find((f) => f.tipo === 'reporte_diario')
  const estadoParte = parte?.documento_id ? parte.estado : null
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[calc(var(--vh)_*_90)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{primera?.crew_code} · {primera?.crew_name}</DialogTitle>
          <DialogDescription>Documentos del {primera ? fmtDate(primera.fecha, 'long') : ''}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5 text-[12px]">
          {[...filas]
            .sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo))
            .map((f, i) => (
              <span key={i} className={cn('rounded-sm border px-1.5 py-0.5 font-medium', ESTADOS[f.estado]?.className ?? 'border-neutral-border bg-neutral-bg text-neutral-ink')}>
                {f.tipo === 'reporte_diario' ? 'Parte' : TIPOS[f.tipo]?.sigla ?? f.tipo}{f.placa ? ` ${f.placa}` : ''}: {f.tipo === 'reporte_diario' ? (ESTADO_PARTE[f.estado] ?? f.estado) : (ESTADOS[f.estado]?.label ?? f.estado)}
              </span>
            ))}
        </div>
        <div className="space-y-3">
          {[...filas]
            .sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo))
            .map((f, i) => <DocumentoRevisable key={i} fila={f} puedeRevisar={puedeRevisar} estadoParte={estadoParte} />)}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function DocumentoRevisable({ fila, puedeRevisar, estadoParte }: { fila: Fila; puedeRevisar: boolean; estadoParte: string | null }) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const { service, role } = useSession()
  const archivo = React.useRef<HTMLInputElement>(null)
  const [subiendo, setSubiendo] = React.useState(false)
  const [nota, setNota] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [ampliada, setAmpliada] = React.useState<string | null>(null)
  const e = ESTADOS[fila.estado]
  // Ronda 7: el checklist de higiene también admite la foto del formato en papel (regularización)
  const conPaginas = fila.tipo !== 'reporte_diario'
  const hoy = toISODate(new Date())
  const registrado = !!fila.documento_id || fila.digital
  const parteValidado = estadoParte === 'validado'
  // Ronda 6 (SSOMA-01): SSOMA y el Administrador regularizan la foto de una jornada
  // (también la anterior o ya cerrada). La página queda en ESA jornada y guarda la fecha real de carga.
  const puedeRegularizar = ['admin', 'ing_seguridad'].includes(role) && conPaginas && fila.fecha <= hoy
    && !['conforme', 'cargado'].includes(fila.estado)
  const faltaAlgo = ['pendiente', 'observado', 'incompleto', 'incumplimiento'].includes(fila.estado)
    || (!!fila.documento_id && conPaginas && !fila.digital && fila.paginas === 0)

  const regularizar = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast.error('Sube la foto del formato (JPG, PNG o WEBP).'); return }
    setSubiendo(true)
    const clientId = crypto.randomUUID()
    const ahora = new Date()
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const ruta = `${service.id}/ssoma/${ahora.getFullYear()}/${String(ahora.getMonth() + 1).padStart(2, '0')}/${clientId}.${ext}`
    try {
      const bytes = await file.arrayBuffer()
      const huella = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map((b) => b.toString(16).padStart(2, '0')).join('')
      const dim = await createImageBitmap(file).then((b) => { const d = { w: b.width, h: b.height }; b.close(); return d }).catch(() => null)
      const up = await sb.storage.from('documentos').upload(ruta, file, { contentType: file.type, upsert: false })
      if (up.error) throw up.error
      const { error } = await sb.rpc('cargar_pagina_documento' as any, {
        p_client_id: clientId, p_service_id: service.id, p_crew_id: fila.crew_id, p_fecha: fila.fecha, p_tipo: fila.tipo,
        p_storage_path: ruta, p_vehicle_id: fila.vehicle_id, p_titulo: fila.titulo, p_taken_at: ahora.toISOString(),
        p_sha256: huella, p_width: dim?.w ?? null, p_height: dim?.h ?? null, p_size_bytes: file.size,
      } as any)
      if (error) {
        await sb.storage.from('documentos').remove([ruta]) // solo esa ruta exacta: no queda un archivo huérfano
        throw error
      }
      toast.success(`Página cargada en la jornada del ${fmtDate(fila.fecha)}`, { description: 'Queda registrada la fecha real de carga (hoy). SSOMA la revisa como siempre.' })
      qc.invalidateQueries({ queryKey: ['ssoma-tablero'] })
      qc.invalidateQueries({ queryKey: ['documento-paginas', fila.documento_id] })
    } catch (e) {
      toast.error(mensajeAmigable(e, 'No se pudo cargar la página'))
    } finally {
      setSubiendo(false)
      if (archivo.current) archivo.current.value = ''
    }
  }

  const paginas = useQuery({
    queryKey: ['documento-paginas', fila.documento_id],
    enabled: !!fila.documento_id && conPaginas,
    queryFn: async () => {
      // Ronda 7 (R7-SSO-03): cada página con su toma (original / corrección n), su estado y sus horas
      const { data, error } = await sb.rpc('documento_paginas_tomas' as any, { p_documento_id: fila.documento_id } as any)
      if (error) throw error
      const pags = (data ?? []) as Pagina[]
      if (!pags.length) return [] as Pagina[]
      const { data: firmadas } = await sb.storage.from('documentos').createSignedUrls(pags.map((p) => p.storage_path), 3600)
      const porRuta = new Map((firmadas ?? []).map((x: any) => [x.path, x.signedUrl as string]))
      return pags.map((p, i) => ({ ...p, url: porRuta.get(p.storage_path) ?? (firmadas?.[i] as any)?.signedUrl }))
    },
  })

  const higiene = useQuery({
    queryKey: ['higiene-del-dia', fila.crew_id, fila.fecha],
    enabled: fila.tipo === 'higiene' && fila.digital,
    queryFn: async () => {
      const { data, error } = await sb.from('hygiene_checks')
        .select('item, done, notes, created_at')
        .eq('crew_id', fila.crew_id).eq('checked_on', fila.fecha).is('deleted_at', null)
      if (error) throw error
      return (data ?? []) as { item: string; done: boolean; notes: string | null; created_at: string }[]
    },
  })

  const revisar = async (conforme: boolean) => {
    if (!conforme && !nota.trim()) {
      toast.error('Escribe la observación: el jefe de cuadrilla necesita saber qué corregir.')
      return
    }
    setBusy(true)
    const { error } = await sb.rpc('revisar_documento' as any, {
      p_documento_id: fila.documento_id, p_conforme: conforme, p_nota: nota.trim() || null,
    } as any)
    setBusy(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success(conforme ? 'Documento conforme' : 'Documento observado: el jefe de cuadrilla ya fue avisado')
    setNota('')
    qc.invalidateQueries({ queryKey: ['ssoma-tablero'] })
  }

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <FileImage className="text-muted-foreground size-4" />
        <span className="text-[13px] font-semibold">{nombreDe(fila)}</span>
        <Badge className={cn('ml-auto', e?.className)} variant="neutral">{e?.label ?? fila.estado}</Badge>
      </div>
      <p className="text-muted-foreground mt-1 text-[12px]">Fecha {fmtDate(fila.fecha)} · {nombreDe(fila)} · {e?.label ?? fila.estado}</p>
      {/* Lo que falta, dicho en el cuadro (ronda 5). Ronda 7: si se registró en la app no es «Falta» */}
      {!registrado && fila.tipo !== 'reporte_diario' && (
        <p className="text-warning mt-1 text-[12px]">{fila.fecha <= hoy ? 'Falta: la cuadrilla aún no registró este documento para el día.' : 'Aún no corresponde: es un día futuro.'}</p>
      )}
      {/* Ronda 7 (R7-SSO-01): quién regulariza y por dónde, según el estado del parte; sin abrir permisos */}
      {fila.tipo !== 'reporte_diario' && fila.fecha <= hoy && faltaAlgo && (
        <div className="bg-surface-subtle border-border mt-1.5 rounded-md border px-2.5 py-1.5 text-[12px]">
          <p className="font-semibold">Quién lo regulariza</p>
          {parteValidado ? (
            <p className="text-muted-foreground">Jornada cerrada: el parte del {fmtDate(fila.fecha)} ya está validado, así que el jefe de cuadrilla ya no puede cargarlo desde la app{fila.estado === 'observado' ? ' (salvo subsanar este documento observado desde su reporte)' : ''}. Lo regulariza el <b>Encargado SSOMA</b> o el <b>Administrador</b> en <b>Seguridad › Documentos › semana del {fmtDate(fila.fecha)} › celda {fila.crew_code} / día</b>, con «Regularizar: cargar foto». La validación del parte no cambia.</p>
          ) : (
            <p className="text-muted-foreground">El <b>jefe de cuadrilla</b> lo {fila.tipo === 'higiene' ? 'completa en la app (Mi jornada › Checklist de higiene)' : 'carga desde el reporte de esa jornada en la app'} mientras el parte no esté validado (parte {ESTADO_PARTE[estadoParte ?? 'pendiente'] ?? estadoParte}). También el <b>Encargado SSOMA</b> o el <b>Administrador</b> aquí, en Seguridad › Documentos.</p>
          )}
          {puedeRegularizar
            ? <p className="text-foreground mt-0.5 font-medium">Tu perfil puede regularizarlo aquí: la página queda en la jornada del {fmtDate(fila.fecha)}, con la fecha real de carga.</p>
            : <p className="text-muted-foreground mt-0.5">Tu perfil es de consulta para este documento.</p>}
        </div>
      )}
      {fila.documento_id && conPaginas && !fila.digital && paginas.isSuccess && paginas.data.length === 0 && (
        <p className="text-warning mt-1 text-[12px]">Registrado sin páginas fotografiadas: falta el archivo o la foto del formato.</p>
      )}
      {paginas.isLoading && <p className="text-muted-foreground mt-1 text-[12px]">Cargando las páginas…</p>}
      {paginas.isError && <p className="text-destructive mt-1 text-[12px]">No se pudieron cargar las páginas. <button className="underline" onClick={() => paginas.refetch()}>Reintentar</button></p>}
      {fila.digital && fila.tipo !== 'reporte_diario' && fila.tipo !== 'higiene' && (
        <p className="text-muted-foreground mt-1 text-[12px]">También se registró en el formulario de la app.</p>
      )}
      {/* Ronda 7 (R7-SSO-04): el checklist de higiene, punto por punto, con el motivo de cada «No» */}
      {fila.tipo === 'higiene' && fila.digital && (
        <div className="mt-2 rounded-md border border-border">
          <p className="border-b border-border px-2.5 py-1 text-[12px] font-semibold">Registrado en la app · {higiene.data?.length ?? '…'} de 5 puntos</p>
          {higiene.isLoading && <p className="text-muted-foreground px-2.5 py-1 text-[12px]">Cargando el checklist…</p>}
          {Object.entries(ITEMS_HIGIENE).map(([k, nombre]) => {
            const it = higiene.data?.find((h) => h.item === k)
            if (!higiene.data) return null
            return (
              <div key={k} className="flex items-start gap-2 border-b border-border px-2.5 py-1 text-[12px] last:border-0">
                <span className="min-w-44">{nombre}</span>
                {!it ? <span className="text-destructive font-medium">Sin marcar</span>
                  : it.done ? <span className="text-success font-medium">Sí</span>
                  : (
                    <span className="text-destructive">
                      <b>No</b> · {it.notes?.trim() ? <>motivo: {it.notes.trim()}</> : <b>sin motivo (incompleto)</b>}
                    </span>
                  )}
              </div>
            )
          })}
        </div>
      )}
      {fila.observacion && ['observado', 'subsanado'].includes(fila.estado) && (
        <p className="text-observado-ink mt-2 flex items-start gap-1.5 text-[12px]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          {fila.observacion}
        </p>
      )}
      {conPaginas && (paginas.data?.length ?? 0) > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {paginas.data!.map((pg, i, todas) => {
            const et = ESTADO_TOMA[pg.estado_toma]
            // Con correcciones, cada foto no es una página distinta: «Foto 2 · Corrección 1»
            const rotulo = todas.some((t) => t.toma > 0) ? 'Foto' : 'Pág.'
            return (
              <div key={pg.id} className={cn('w-36 overflow-hidden rounded-md border border-border text-[12px]', pg.estado_toma === 'reemplazada' && 'opacity-60')}>
                <button onClick={() => pg.url && setAmpliada(pg.url)} className="block w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pg.url} alt={`${rotulo} ${i + 1} · ${pg.etiqueta}`} className="h-28 w-full object-cover" />
                </button>
                <div className="space-y-0.5 p-1.5">
                  <p className="font-semibold">{rotulo} {i + 1} · {pg.etiqueta}</p>
                  <span className={cn('inline-block rounded-sm border px-1 font-medium', et.className)}>{et.label}</span>
                  <p className="text-muted-foreground">Tomada {hora(pg.taken_at)}</p>
                  <p className="text-muted-foreground">Cargada {hora(pg.recibida_at)}</p>
                  {pg.motivo && <p className="text-destructive">Motivo: {pg.motivo}</p>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {puedeRegularizar && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
            onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void regularizar(f) }} />
          <Button size="sm" variant="outline" loading={subiendo} onClick={() => archivo.current?.click()} data-regularizar>
            <Upload className="size-4" />{fila.fecha < hoy ? `Regularizar: cargar foto (jornada del ${fmtDate(fila.fecha)})` : 'Cargar foto del formato'}
          </Button>
          {fila.fecha < hoy && <span className="text-muted-foreground text-[12px]">Queda en esa jornada, con la fecha real de carga.</span>}
        </div>
      )}
      {puedeRevisar && fila.documento_id && conPaginas && ['pendiente_revision', 'subsanado'].includes(fila.estado) && (
        <div className="mt-3 space-y-2">
          <Textarea
            value={nota}
            onChange={(ev) => setNota(ev.target.value)}
            rows={2}
            placeholder="Observación para el jefe de cuadrilla (obligatoria si se observa)…"
          />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" loading={busy} onClick={() => revisar(false)}>
              <CircleX className="size-4" />Observar
            </Button>
            <Button size="sm" loading={busy} onClick={() => revisar(true)}>
              <CircleCheck className="size-4" />Conforme
            </Button>
          </div>
        </div>
      )}
      {ampliada && (
        <Dialog open onOpenChange={() => setAmpliada(null)}>
          <DialogContent className="max-w-4xl">
            <DialogHeader><DialogTitle>{nombreDe(fila)}</DialogTitle></DialogHeader>
            <ImageViewer src={ampliada} alt={nombreDe(fila)} descargar={`${fila.fecha}_${fila.crew_code}_${fila.tipo}.webp`} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
