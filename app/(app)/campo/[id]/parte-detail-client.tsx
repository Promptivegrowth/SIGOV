'use client'

import { useVolver } from '@/lib/hooks/use-volver'
import { metradoPorUnidad, textoPorUnidad, totalUnico } from '@/lib/metrados'
import { usePuede } from '@/lib/permisos'
import { encolarOriginal } from '@/lib/offline/original'
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'motion/react'
import {
  ArrowLeft, Plus, Camera, Send, CircleCheck, CircleX, MapPin,
  Trash2, Clock, CloudUpload, TriangleAlert, ChevronDown, Ruler, Pencil,
  FileText, Eye, FileDown,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input, Textarea, Field } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { EmptyState, Progresiva } from '@/components/shared/misc'
import { ConfirmDialog } from '@/components/forms/form-dialog'
import { Tip } from '@/components/ui/primitives'
import { CameraCapture } from '@/components/campo/camera-capture'
import { EvidenceGrid } from '@/components/campo/evidence-grid'
import { ParteInforme } from '@/components/campo/parte-informe'
import { HistorialDelParte } from '@/components/campo/historial-del-parte'
import { WORK_ORDER_STATUS, EVIDENCE_PHASE } from '@/lib/constants'
import { cn, fmtDate, fmtNumber, fmtProgresiva, parseProgresiva, uuid, fmtRelative, fmtMetrado } from '@/lib/utils'
import { enqueue, enqueueBlob, getDeviceId } from '@/lib/offline/db'
import { syncNow } from '@/lib/offline/sync'
import { getGpsFix, haptic, camposDeCaptura, type SealedPhoto } from '@/lib/camera'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import { LADOS, etiquetaDeLado } from '@/lib/lados'

export function ParteDetailClient({ orderId }: { orderId: string }) {
  const { service, profile, can, role, crew } = useSession()
  const volver = useVolver('/campo')
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])
  const [entryOpen, setEntryOpen] = React.useState(false)
  const [cameraFor, setCameraFor] = React.useState<any>(null)
  const [reviewOpen, setReviewOpen] = React.useState(false)
  const [informeOpen, setInformeOpen] = React.useState(false)
  const [bajandoFor001, setBajandoFor001] = React.useState(false)

  /** El FOR:001 de Elvis, en PDF: `2026_10_01_C01_REPORTE_DIARIO.pdf` (P15). */
  const descargarFor001 = async () => {
    setBajandoFor001(true)
    try {
      const { datosFor001, for001Pdf } = await import('@/lib/formato-for001')
      const { rutas } = await import('@/lib/covinca')
      const datos = await datosFor001(sb, orderId)
      const logo = await fetch('/marca/logo-servicon.png').then((r) => r.arrayBuffer()).catch(() => null)
      const doc = await for001Pdf(datos, logo)
      const nombre = rutas.documento({
        fecha: datos.parte.work_date, cuadrilla: datos.cuadrilla?.numero ?? 0, sede: datos.cuadrilla?.sede ?? '',
        tipo: 'reporte_diario', extension: '.pdf',
      }).archivo
      // Sin metrado completo sale solo la vista previa marcada (OBS 4)
      doc.save(datos.incompleto.length ? 'BORRADOR_' + nombre : nombre)
      if (datos.incompleto.length) {
        toast.warning('Borrador – reporte incompleto', { description: datos.incompleto.join('; ') })
      }
    } catch (e) {
      toast.error('No se pudo armar el FOR:001', { description: mensajeAmigable(e) })
    } finally {
      setBajandoFor001(false)
    }
  }
  /** El mismo FOR:001 en Excel, con las columnas de la plantilla (REV3-OBS-19). */
  const descargarFor001Excel = async () => {
    setBajandoFor001(true)
    try {
      const { datosFor001, for001Excel } = await import('@/lib/formato-for001')
      const { rutas } = await import('@/lib/covinca')
      const datos = await datosFor001(sb, orderId)
      const nombre = rutas.documento({
        fecha: datos.parte.work_date, cuadrilla: datos.cuadrilla?.numero ?? 0, sede: datos.cuadrilla?.sede ?? '',
        tipo: 'reporte_diario', extension: '.xlsx',
      }).archivo
      await for001Excel(datos, datos.incompleto.length ? 'BORRADOR_' + nombre : nombre)
    } catch (e) {
      toast.error('No se pudo armar el FOR:001 en Excel', { description: mensajeAmigable(e) })
    } finally {
      setBajandoFor001(false)
    }
  }
  const [editEntry, setEditEntry] = React.useState<any>(null)
  const [confirm, setConfirm] = React.useState<any>(null)

  const deleteEntry = async (entry: any) => {
    const { error } = await sb.from('work_entries')
      .update({ deleted_at: new Date().toISOString() }).eq('id', entry.id)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success('Registro eliminado')
    qc.invalidateQueries({ queryKey: ['work-entries', orderId] })
  }

  const order = useQuery({
    queryKey: ['work-order', orderId],
    queryFn: async () => {
      const { data, error } = await sb
        .from('work_orders')
        .select('*, crews(id, name, color, code)')
        .eq('id', orderId)
        .single()
      if (error) throw error
      return data
    },
  })

  const entries = useQuery({
    queryKey: ['work-entries', orderId],
    queryFn: async () => {
      const { data } = await sb
        .from('v_work_entries')
        .select('*')
        .eq('work_order_id', orderId)
        .order('created_at')
      return data ?? []
    },
  })

  const catalogs = useQuery({
    queryKey: ['campo-catalogs', service.id],
    queryFn: async () => {
      const [acts, secs, units] = await Promise.all([
        sb.from('activities_catalog').select('id, code, name, category, color, unit_id, min_photos, requires_photo')
          .eq('service_id', service.id).eq('is_active', true).is('deleted_at', null).order('code'),
        sb.from('road_sections').select('id, code, name, prog_start_m, prog_end_m')
          .eq('service_id', service.id).is('deleted_at', null).order('code'),
        sb.from('units').select('id, code, symbol'),
      ])
      // VIS-02: los sectores del catálogo aprobado, para mostrar el sector de cada actividad
      const { data: sectores } = await sb.from('service_sectors').select('code, section_id, prog_start_m, prog_end_m, orden').eq('service_id', service.id).order('orden')
      return { activities: acts.data ?? [], sections: secs.data ?? [], units: units.data ?? [], sectores: (sectores ?? []) as any[] }
    },
    staleTime: 10 * 60_000,
  })

  const o = order.data
  const st = o ? WORK_ORDER_STATUS[o.status as keyof typeof WORK_ORDER_STATUS] : null
  const editable = o?.status === 'borrador' || o?.status === 'observado'
  // El dueño del parte es el jefe de ESA cuadrilla, no cualquier jefe
  // (CASO 27: el de la 01 no edita el parte de la 05)
  const isOwner = role === 'jefe_cuadrilla' && !!o && o.crew_id === crew?.id
  const puede = usePuede()
  // Guía Jefe F4: ATS, charla y checklist del vehículo asignado llevan al menos un adjunto
  const sinAdjuntos = useQuery({
    queryKey: ['parte-sin-adjuntos', orderId],
    enabled: !!o && editable,
    queryFn: async () => ((await sb.rpc('parte_sin_adjuntos' as any, { p_work_order: orderId } as any)).data ?? []) as string[],
  })
  // Fotos desde el ordenador: también el supervisor, el residente y el
  // administrador (matriz: «Importar fotos desde galería/PC»); la base
  // comprueba que la cuadrilla esté a su cargo
  const puedeSubirFotos = isOwner || ['admin', 'supervisor', 'residente'].includes(role)

  // Ronda 6 (REP-05): el metrado se totaliza por unidad; con unidades mezcladas no hay un solo número
  const porUnidad = metradoPorUnidad(entries.data ?? [], (e: any) => e.quantity, (e: any) => e.unit_symbol)
  const unico = totalUnico(porUnidad)
  const totalFotos = (entries.data ?? []).reduce((s: number, e: any) => s + Number(e.evidence_count ?? 0), 0)

  // ── Enviar a validación ───────────────────────────────────────────────
  const submit = async () => {
    // Por la función de la base: exige actividades y avisa al supervisor
    const { error } = await sb.rpc('enviar_parte' as any, { p_id: orderId } as any)
    if (error) { qc.invalidateQueries({ queryKey: ['parte-sin-adjuntos', orderId] }); return toast.error(mensajeAmigable(error)) }
    haptic([30, 40, 30])
    toast.success('Parte enviado al supervisor')
    qc.invalidateQueries({ queryKey: ['work-order', orderId] })
    qc.invalidateQueries({ queryKey: ['parte-historial', orderId] })
  }

  const review = async (approve: boolean, notes?: string) => {
    // Solo el supervisor valida u observa (la base lo exige); observar pide motivo
    const { error } = await sb.rpc('revisar_parte' as any, { p_id: orderId, p_validar: approve, p_nota: notes ?? null } as any)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(approve ? 'Parte validado' : 'Parte observado')
    setReviewOpen(false)
    qc.invalidateQueries({ queryKey: ['work-order', orderId] })
    qc.invalidateQueries({ queryKey: ['parte-historial', orderId] })
    // Ronda 7 (SUP-06): Alertas, avisos y tableros dejan de contarlo «por validar»
    for (const k of ['alertas-operativas', 'notificaciones', 'notifications', 'dashboard-kpis', 'pending-review', 'panel-ultimas', 'panel-metrado-unidad', 'dashboard-avance-unidad'])
      qc.invalidateQueries({ queryKey: [k] })
  }

  // Residente: publicar a COVINCA un parte validado (una vez; validado ya no cambia)
  const [publicando, setPublicando] = React.useState(false)
  const publicar = async () => {
    setPublicando(true)
    const { error } = await sb.rpc('parte_publicar', { p_ids: [orderId] } as any)
    setPublicando(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Parte publicado a COVINCA', { description: 'COVINCA ya puede consultarlo con sus fotos.' })
    qc.invalidateQueries({ queryKey: ['work-order', orderId] })
    qc.invalidateQueries({ queryKey: ['parte-historial', orderId] })
  }
  const versionPublicada = Number((o as any)?.publicacion_version ?? 0)

  // CP-03 / CP-18: un enlace directo a un parte fuera del alcance (otra
  // cuadrilla, o no publicado para el Visor) no se lee (RLS); se dice
  // «sin acceso» en vez de un parte vacío, y el intento queda registrado
  const sinAcceso = !order.isLoading && !o
  React.useEffect(() => {
    if (!sinAcceso) return
    void fetch('/api/accesos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evento: 'denegado', ruta: `/campo/${orderId} (parte fuera de tu alcance o inexistente)` }) }).catch(() => {})
  }, [sinAcceso, orderId])
  if (sinAcceso) {
    return (
      <PageBody>
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={TriangleAlert}
              title="Sin acceso a este parte"
              description="El parte no existe o no está dentro de tu alcance (otra cuadrilla, o aún no publicado). El intento quedó registrado en el historial de accesos."
              action={<Button variant="outline" asChild><Link href="/campo"><ArrowLeft className="size-4" />Volver a Reportes diarios</Link></Button>}
            />
          </CardContent>
        </Card>
      </PageBody>
    )
  }

  return (
    <>
      <PageHeader
        title={o ? `Parte del ${fmtDate(o.work_date, 'long')}` : 'Parte diario'}
        description={o?.crews?.name}
        actions={
          <>
            {/* Ronda 6 (REP-04): vuelve a donde se abrió (Centro de reportes, Niveles,
                bandeja…) con sus filtros; por enlace directo, a Reportes diarios */}
            <Button variant="ghost" size="sm" onClick={volver} data-volver>
              <ArrowLeft className="size-4" />
              Volver
            </Button>
            {/* El parte completo como documento: es lo que el supervisor
                necesita para validar y lo que se archiva del contrato. */}
            <Button variant="outline" onClick={() => setInformeOpen(true)}>
              <FileText className="size-4" />
              Ver informe
            </Button>
            <span className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Button variant="outline" loading={bajandoFor001} onClick={descargarFor001}>
                <FileDown className="size-4" />
                FOR:001 PDF
              </Button>
              <Button variant="outline" disabled={bajandoFor001} onClick={descargarFor001Excel}>
                <FileDown className="size-4" />
                FOR:001 Excel
              </Button>
            </span>
            {editable && isOwner && puede('reporte_diario', 'crear') && (
              // En el celular este botón vive en la barra inferior, al alcance del pulgar
              <Button variant="accent" className="hidden lg:inline-flex" onClick={submit} disabled={!entries.data?.length}>
                <Send className="size-4" />
                Enviar a validación
              </Button>
            )}
            {o?.status === 'validado' && role === 'residente' && versionPublicada === 0 && puede('reporte_diario', 'validar') && (
              <Button className="w-full sm:w-auto" onClick={publicar} loading={publicando}>
                <Send className="size-4" />
                Publicar a COVINCA
              </Button>
            )}
            {o?.status === 'enviado' && can.manage && puede('reporte_diario', 'validar') && (
              <Button className="w-full sm:w-auto" onClick={() => setReviewOpen(true)}>
                <CircleCheck className="size-4" />
                Revisar parte
              </Button>
            )}
          </>
        }
      >
        {o && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Badge className={st!.className}>{st!.label}</Badge>
              {role !== 'visor' && role !== 'jefe_cuadrilla' && o.status === 'validado' && (
                <Badge variant={versionPublicada > 0 ? 'info' : 'outline'}>
                  {versionPublicada > 0 ? `Publicado a COVINCA v${versionPublicada}` : 'No publicado a COVINCA'}
                </Badge>
              )}
              {o.weather && <span className="text-muted-foreground text-[12.5px]">Clima: {o.weather}</span>}
              {o.start_time && (
                <span className="text-muted-foreground flex items-center gap-1 text-[12.5px]">
                  <Clock className="size-3.5" />
                  {o.start_time.slice(0, 5)} – {o.end_time?.slice(0, 5) ?? '—'}
                </span>
              )}
              {o.headcount && <span className="text-muted-foreground text-[12.5px]">{o.headcount} personas</span>}
            </div>
            <div className="grid w-full grid-cols-3 gap-2 sm:ml-auto sm:flex sm:w-auto sm:gap-6">
              <div className="bg-card rounded-lg border border-border px-3 py-2 sm:border-0 sm:bg-transparent sm:p-0 sm:text-right">
                <div className="text-[18px] font-bold tabular-nums leading-none">{fmtNumber(entries.data?.length ?? 0)}</div>
                <div className="text-muted-foreground mt-1 text-[12px]">actividades</div>
              </div>
              <div className="bg-card rounded-lg border border-border px-3 py-2 sm:border-0 sm:bg-transparent sm:p-0 sm:text-right" title={porUnidad.length > 1 ? `Metrado por unidad: ${textoPorUnidad(porUnidad)}` : undefined} data-metrado-parte>
                {unico ? (
                  <>
                    <div className="text-[18px] font-bold tabular-nums leading-none">{fmtNumber(unico.valor, Number.isInteger(unico.valor) ? 0 : 2)} <span className="text-[12px] font-semibold">{unico.unidad}</span></div>
                    <div className="text-muted-foreground mt-1 text-[12px]">metrado</div>
                  </>
                ) : porUnidad.length > 1 ? (
                  <>
                    <div className="text-[13px] font-bold tabular-nums leading-tight">{textoPorUnidad(porUnidad)}</div>
                    <div className="text-muted-foreground mt-1 text-[12px]">metrado por unidad</div>
                  </>
                ) : (
                  <>
                    <div className="text-[18px] font-bold tabular-nums leading-none">—</div>
                    <div className="text-muted-foreground mt-1 text-[12px]">metrado</div>
                  </>
                )}
              </div>
              <div className="bg-card rounded-lg border border-border px-3 py-2 sm:border-0 sm:bg-transparent sm:p-0 sm:text-right">
                <div className="text-[18px] font-bold tabular-nums leading-none">{fmtNumber(totalFotos)}</div>
                <div className="text-muted-foreground mt-1 text-[12px]">fotos</div>
              </div>
            </div>
          </div>
        )}
      </PageHeader>

      {/* Celular: la acción principal del parte, fija sobre la barra de campo
          (dentro de la app Android, pegada al borde: la barra es nativa) */}
      {editable && isOwner && puede('reporte_diario', 'crear') && (
        <>
          <div aria-hidden className="h-20 lg:hidden" />
          <div className="safe-bottom fixed inset-x-0 bottom-16 z-30 border-t border-border bg-card/95 px-4 py-3 shadow-[0_-10px_30px_-18px_rgb(1_50_102/0.5)] backdrop-blur-md lg:hidden en-app:bottom-0">
            <Button variant="accent" size="field" className="w-full" onClick={submit} disabled={!entries.data?.length}>
              <Send className="size-5" />
              Enviar a validación
            </Button>
            {!entries.data?.length && (
              <p className="text-muted-foreground mt-1.5 text-center text-[12px]">Registra al menos una actividad para enviar el parte.</p>
            )}
          </div>
        </>
      )}

      <PageBody className="space-y-4">
        {o?.status === 'enviado' && can.manage && puede('reporte_diario', 'validar') && (
          <div className="border-primary/25 bg-primary/[0.05] flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3">
            <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg"><CircleCheck className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] leading-snug font-semibold">Este parte espera tu revisión</p>
              <p className="text-muted-foreground text-[12.5px] leading-snug">Revisa cada actividad con su metrado y sus fotos Antes, Durante y Después; luego valídalo u obsérvalo con un motivo.</p>
            </div>
            <Button className="w-full sm:w-auto" onClick={() => setReviewOpen(true)}>Revisar parte</Button>
          </div>
        )}
        {editable && (sinAdjuntos.data?.length ?? 0) > 0 && (
          <div className="bg-warning/10 border-warning/30 flex items-start gap-3 rounded-xl border px-4 py-3 text-[13px]">
            <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" />
            {/* Ronda 6 (SSOMA-01): la jornada del parte, no la de hoy, y quién lo carga */}
            <p>Para enviar el reporte falta el adjunto de: <strong>{sinAdjuntos.data!.join(', ')}</strong> de la jornada del <strong>{fmtDate(o?.work_date)}</strong>. El jefe de cuadrilla lo carga desde este reporte en la app («Documentos de esta jornada»); el Encargado SSOMA o el Administrador también pueden regularizarlo en Seguridad › Documentos, en la celda de esa fecha.</p>
          </div>
        )}
        {o?.status === 'observado' && o.review_notes && (
          <div className="bg-observado/[0.07] border-observado/30 flex items-start gap-3 rounded-xl border px-4 py-3">
            <TriangleAlert className="text-observado mt-0.5 size-4 shrink-0" />
            <div>
              <p className="text-[13px] font-semibold">Observación del supervisor</p>
              <p className="mt-0.5 text-[13px]">{o.review_notes}</p>
            </div>
          </div>
        )}

        {/* Con fotos pero sin metrado: borrador, no versión oficial (OBS 4, CASO 15) */}
        {(() => {
          const sin = (entries.data ?? []).filter((e: any) => !(Number(e.quantity) > 0))
          if (!sin.length || o?.status === 'validado') return null
          return (
            <div className="border-accent/40 bg-accent/[0.08] flex items-start gap-3 rounded-xl border px-4 py-3">
              <TriangleAlert className="text-accent-foreground mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-[13px] font-semibold">Reporte incompleto</p>
                <p className="text-muted-foreground mt-0.5 text-[12.5px]">
                  {sin.map((e: any) => `«${e.activity_name ?? 'Actividad'}»`).join(', ')} {sin.length === 1 ? 'no tiene' : 'no tienen'} metrado.
                  El FOR:001 sale como «BORRADOR – REPORTE INCOMPLETO» y no se puede enviar ni validar hasta completarlo.
                </p>
              </div>
            </div>
          )
        })()}

        <HistorialDelParte orderId={orderId} estado={o?.status} revisadoEn={o?.reviewed_at} />

        {editable && isOwner && (
          <Button variant="accent" size="field" className="w-full sm:w-auto" onClick={() => setEntryOpen(true)}>
            <Plus className="size-5" />
            Registrar actividad
          </Button>
        )}

        {!!entries.data?.length && (
          <h2 className="text-muted-foreground px-1 pt-1 text-[12.5px] font-semibold tracking-wide uppercase">
            Actividades del parte · {entries.data.length}
          </h2>
        )}
        {entries.isLoading ? (
          <SkeletonList rows={4} />
        ) : !entries.data?.length ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState
                icon={Ruler}
                title="Sin registros aún"
                description={isOwner
                  ? 'Registra la primera actividad ejecutada. Puedes hacerlo sin conexión: se guardará en el dispositivo.'
                  : 'La cuadrilla aún no registra actividades en este parte.'}
                action={editable && isOwner && (
                  <Button variant="accent" onClick={() => setEntryOpen(true)}>
                    <Plus className="size-4" />
                    Registrar actividad
                  </Button>
                )}
              />
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-3">
            {entries.data.map((e: any, i: number) => (
              <motion.li
                key={e.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
              >
                <Card className="overflow-hidden">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-1 size-2.5 shrink-0 rounded-full"
                        style={{ background: e.activity_color ?? 'var(--primary)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold leading-snug">{e.activity_name}</p>
                        <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                          <span className="flex items-center gap-1">
                            <MapPin className="size-3.5" />
                            {e.section_name}
                          </span>
                          <Progresiva from={e.prog_start_m} to={e.prog_end_m} />
                          {(() => {
                            // Sector por subtramo y progresiva (misma regla que Niveles de servicio); si no encaja, se dice por qué
                            const sec = (catalogs.data?.sections ?? []).find((x: any) => x.id === e.section_id)
                            const delTramo = ((catalogs.data as any)?.sectores ?? []).filter((z: any) => z.section_id === e.section_id)
                            const p = Number(e.prog_start_m)
                            const z = delTramo.find((z: any) => p >= z.prog_start_m && p <= z.prog_end_m)
                            if (!catalogs.data) return null
                            if (z) return <span>Sector {z.code}</span>
                            const motivo = !delTramo.length ? 'el subtramo no tiene sectores' : sec && (p < sec.prog_start_m || p > sec.prog_end_m) ? 'la progresiva está fuera del subtramo' : 'sin coincidencia'
                            return <span className="text-warning" title="No se asigna por suposición">Sin sector ({motivo})</span>
                          })()}
                          <span>{etiquetaDeLado(e.side)}</span>
                          {/* Con la cuenta compartida, quién usaba el celular (0124) */}
                          {e.ejecutado_por && <span>Ejecutó: {e.ejecutado_por}</span>}
                        </p>
                        {e.observation && (
                          <p className="bg-secondary/60 mt-2 rounded-md px-2.5 py-1.5 text-[12.5px] italic">&laquo;{e.observation}&raquo;</p>
                        )}
                      </div>
                      <div className={cn('shrink-0 rounded-lg px-2.5 py-1.5 text-right', Number(e.quantity) > 0 ? 'bg-success/10' : 'bg-warning/15')}>
                        <div className="text-[18px] font-bold tabular-nums leading-none">
                          {fmtMetrado(e.quantity)}
                        </div>
                        <div className="text-muted-foreground mt-0.5 text-[12px]">{e.unit_symbol}</div>
                      </div>
                      <div className="hidden shrink-0 gap-1 sm:flex">
                        <Tip label="Ver este registro en el informe">
                          <Button variant="ghost" size="icon-sm" onClick={() => setInformeOpen(true)}>
                            <Eye className="size-3.5" />
                          </Button>
                        </Tip>
                      </div>
                      {editable && isOwner && (
                        <div className="hidden shrink-0 gap-1 sm:flex">
                          <Tip label="Editar registro">
                            <Button variant="ghost" size="icon-sm" onClick={() => setEditEntry(e)}>
                              <Pencil className="size-3.5" />
                            </Button>
                          </Tip>
                          <Tip label="Eliminar registro">
                            <Button
                              variant="ghost" size="icon-sm"
                              onClick={() => setConfirm({
                                title: 'Eliminar el registro de ' + e.activity_name + '?',
                                description: 'Se retira del parte. Las evidencias asociadas se conservan en el archivo.',
                                action: () => deleteEntry(e),
                              })}
                            >
                              <Trash2 className="text-destructive size-3.5" />
                            </Button>
                          </Tip>
                        </div>
                      )}
                    </div>
                    {/* Celular: acciones del registro en su propia fila, con toques de 44 px */}
                    <div className="mt-1 flex items-center justify-end gap-1 sm:hidden">
                      <Button variant="ghost" size="sm" onClick={() => setInformeOpen(true)}>
                        <Eye className="size-4" />Ver en el informe
                      </Button>
                      {editable && isOwner && (
                        <>
                          <Button variant="ghost" size="icon-sm" aria-label="Editar registro" onClick={() => setEditEntry(e)}>
                            <Pencil className="size-4" />
                          </Button>
                          {/* Separado de Editar: con guantes, un toque al lado no debe borrar */}
                          <span aria-hidden className="mx-2 h-6 w-px bg-border" />
                          <Button
                            variant="ghost" size="icon-sm" aria-label="Eliminar registro"
                            onClick={() => setConfirm({
                              title: 'Eliminar el registro de ' + e.activity_name + '?',
                              description: 'Se retira del parte. Las evidencias asociadas se conservan en el archivo.',
                              action: () => deleteEntry(e),
                            })}
                          >
                            <Trash2 className="text-destructive size-4" />
                          </Button>
                        </>
                      )}
                    </div>

                    <EvidenceGrid
                      entryId={e.id}
                      count={e.evidence_count}
                      canAdd={editable && puedeSubirFotos}
                      onAdd={() => setCameraFor(e)}
                      label={e.activity_name + ' en ' + e.section_name}
                      context={{
                        actividad: e.activity_name,
                        tramo: e.section_name,
                        progresivaM: e.prog_start_m,
                        sectionId: e.section_id,
                        cuadrilla: o?.crews?.name,
                      }}
                    />
                  </CardContent>
                </Card>
              </motion.li>
            ))}
          </ul>
        )}

        {o && <MovimientosDelParte orderId={orderId} validado={o.status === 'validado'} />}
      </PageBody>

      {/* ── Diálogo: nueva actividad ─────────────────────────────────── */}
      <EntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        orderId={orderId}
        serviceId={service.id}
        catalogs={catalogs.data}
        onCreated={() => {
          qc.invalidateQueries({ queryKey: ['work-entries', orderId] })
        }}
      />

      {/* ── Cámara ───────────────────────────────────────────────────── */}
      <CameraCapture
        open={!!cameraFor}
        onClose={() => setCameraFor(null)}
        context={{
          servicio: service.name,
          cuadrilla: o?.crews?.name,
          actividad: cameraFor?.activity_name,
          tramo: cameraFor?.section_name,
          progresivaM: cameraFor?.prog_start_m,
          usuario: profile.full_name,
        }}
        onCaptured={async (photo: SealedPhoto, phase) => {
          const clientId = uuid()
          const now = new Date()
          const path = `${service.id}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${clientId}.webp`

          await enqueueBlob({ client_id: clientId, bucket: 'evidencias', path, blob: photo.blob })
          const original = await encolarOriginal(photo, service.id, clientId)
          await enqueue({
            client_id: clientId,
            table: 'evidences',
            payload: {
              service_id: service.id,
              work_entry_id: cameraFor.id,
              phase,
              storage_path: path,
              mime_type: 'image/webp',
              size_bytes: photo.blob.size,
              width: photo.width,
              height: photo.height,
              lat: photo.gps?.lat ?? null,
              lng: photo.gps?.lng ?? null,
              accuracy_m: photo.gps?.accuracy ?? null,
              altitude_m: photo.gps?.altitude ?? null,
              heading: photo.gps?.heading ?? null,
              section_id: cameraFor.section_id,
              progresiva_m: cameraFor.prog_start_m,
              ...camposDeCaptura(photo),
              sha256: photo.sha256,
              ...original,
              device_id: await getDeviceId(),
              device_model: navigator.userAgent.slice(0, 90),
              created_by: profile.id,
            },
            service_id: service.id,
            label: `Evidencia ${EVIDENCE_PHASE[phase].label} · ${cameraFor.activity_name}`,
          })

          toast.success('Evidencia guardada en el dispositivo', {
            description: navigator.onLine ? 'Sincronizando…' : 'Se enviará al recuperar señal',
          })
          void syncNow().then(() => qc.invalidateQueries({ queryKey: ['work-entries', orderId] }))
          setCameraFor(null)
        }}
      />

      {/* ── Edición de un registro ───────────────────────────────────── */}
      <EntryDialog
        open={!!editEntry}
        onOpenChange={(v) => !v && setEditEntry(null)}
        orderId={orderId}
        serviceId={service.id}
        catalogs={catalogs.data}
        editing={editEntry}
        onCreated={() => {
          qc.invalidateQueries({ queryKey: ['work-entries', orderId] })
          setEditEntry(null)
        }}
      />

      <ParteInforme
        open={informeOpen}
        onOpenChange={setInformeOpen}
        order={o}
        entries={entries.data ?? []}
      />

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={() => setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.description}
        confirmLabel="Si, eliminar"
        onConfirm={async () => { await confirm?.action?.() }}
      />

      {/* ── Revisión del supervisor ──────────────────────────────────── */}
      <ReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} onReview={review} />
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function EntryDialog({
  open, onOpenChange, orderId, serviceId, catalogs, onCreated, editing,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  orderId: string
  serviceId: string
  catalogs?: { activities: any[]; sections: any[]; units: any[] }
  onCreated: () => void
  editing?: any
}) {
  const { profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [activityId, setActivityId] = React.useState('')
  const [sectionId, setSectionId] = React.useState('')
  const [progIni, setProgIni] = React.useState('')
  const [progFin, setProgFin] = React.useState('')
  const [side, setSide] = React.useState('derecho')
  const [qty, setQty] = React.useState('')
  const [obs, setObs] = React.useState('')
  // FOR:001: horas, personas y medidas de lo ejecutado
  const VACIO = { hora_inicio: '', hora_fin: '', personas: '', longitud_m: '', ancho_m: '', espesor_m: '' }
  const [for001, setFor001] = React.useState(VACIO)
  const cambiarFor001 = (k: keyof typeof VACIO) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFor001((f) => ({ ...f, [k]: e.target.value }))
  const [saving, setSaving] = React.useState(false)
  const [gpsBusy, setGpsBusy] = React.useState(false)

  // Al abrir en modo edicion se precargan los valores del registro
  React.useEffect(() => {
    if (!open) return
    if (editing) {
      setActivityId(editing.activity_id ?? '')
      setSectionId(editing.section_id ?? '')
      setProgIni(fmtProgresiva(editing.prog_start_m))
      setProgFin(editing.prog_end_m ? fmtProgresiva(editing.prog_end_m) : '')
      setSide(editing.side ?? 'derecho')
      setQty(String(editing.quantity ?? ''))
      setObs(editing.observation ?? '')
      setFor001({
        hora_inicio: editing.hora_inicio?.slice(0, 5) ?? '', hora_fin: editing.hora_fin?.slice(0, 5) ?? '',
        personas: editing.personas != null ? String(editing.personas) : '',
        longitud_m: editing.longitud_m != null ? String(editing.longitud_m) : '',
        ancho_m: editing.ancho_m != null ? String(editing.ancho_m) : '',
        espesor_m: editing.espesor_m != null ? String(editing.espesor_m) : '',
      })
    } else {
      setActivityId(''); setSectionId(''); setProgIni('')
      setProgFin(''); setSide('derecho'); setQty(''); setObs(''); setFor001(VACIO)
    }
  }, [open, editing])

  const activity = catalogs?.activities.find((a) => a.id === activityId)
  const section = catalogs?.sections.find((s) => s.id === sectionId)
  const unit = catalogs?.units.find((u) => u.id === activity?.unit_id)

  const useGps = async () => {
    if (!sectionId) return toast.error('Elige primero el tramo')
    setGpsBusy(true)
    try {
      const fix = await getGpsFix()
      const { data } = await sb.rpc('progresiva_from_point', {
        p_section_id: sectionId,
        p_lng: fix.lng,
        p_lat: fix.lat,
      })
      if (data != null) {
        setProgIni(fmtProgresiva(Number(data)))
        toast.success(`Progresiva calculada: ${fmtProgresiva(Number(data))} (±${fix.accuracy.toFixed(0)} m)`)
      } else {
        toast.warning('No se pudo calcular la progresiva sobre este tramo')
      }
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo obtener la ubicación'))
    } finally {
      setGpsBusy(false)
    }
  }

  const save = async () => {
    if (!activityId || !sectionId || !progIni || !qty) {
      return toast.error('Completa actividad, tramo, progresiva y metrado')
    }
    // CP-15: coma o punto decimal, no negativo, 2 decimales como máximo
    const qtyTxt = qty.trim().replace(',', '.')
    if (!/^\d+(\.\d+)?$/.test(qtyTxt)) return toast.error('El metrado debe ser un número mayor o igual a cero (coma o punto decimal)')
    if (!/^\d+(\.\d{1,2})?$/.test(qtyTxt)) return toast.error('El metrado admite 2 decimales como máximo')
    const qtyNum = Number(qtyTxt)
    if (for001.hora_inicio && for001.hora_fin && for001.hora_fin <= for001.hora_inicio) {
      return toast.error('La hora de fin debe ser posterior a la de inicio')
    }
    const numero = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
    const detalle = {
      hora_inicio: for001.hora_inicio || null,
      hora_fin: for001.hora_fin || null,
      personas: numero(for001.personas),
      longitud_m: numero(for001.longitud_m),
      ancho_m: numero(for001.ancho_m),
      espesor_m: numero(for001.espesor_m),
    }
    if (Object.values(detalle).some((v) => typeof v === 'number' && (!Number.isFinite(v) || v < 0))) {
      return toast.error('Personas, longitud, ancho y espesor deben ser números positivos')
    }
    setSaving(true)

    // Edicion: va directo al servidor, no pasa por la cola offline
    if (editing) {
      const { error } = await sb.from('work_entries').update({
        activity_id: activityId,
        section_id: sectionId,
        prog_start_m: parseProgresiva(progIni) ?? 0,
        prog_end_m: progFin ? (parseProgresiva(progFin) ?? undefined) : undefined,
        side: side as any,
        quantity: qtyNum,
        unit_id: activity?.unit_id ?? null,
        observation: obs || null,
        ...detalle,
      }).eq('id', editing.id)
      setSaving(false)
      if (error) { toast.error(mensajeAmigable(error)); return }
      haptic(40)
      toast.success('Registro actualizado')
      onCreated()
      onOpenChange(false)
      return
    }

    const clientId = uuid()

    const payload: any = {
      client_id: clientId,
      work_order_id: orderId,
      service_id: serviceId,
      activity_id: activityId,
      section_id: sectionId,
      prog_start_m: parseProgresiva(progIni),
      prog_end_m: progFin ? parseProgresiva(progFin) : null,
      side,
      quantity: qtyNum,
      unit_id: activity?.unit_id ?? null,
      observation: obs || null,
      ...detalle,
      started_at: new Date().toISOString(),
      created_by: profile.id,
    }

    // Escritura optimista: primero local, luego servidor
    await enqueue({
      client_id: clientId,
      table: 'work_entries',
      payload,
      service_id: serviceId,
      label: `${activity?.name} · ${progIni}`,
    })

    const r = await syncNow()
    setSaving(false)
    haptic(40)

    if (r.failed > 0 && !navigator.onLine) {
      toast.info('Guardado en el dispositivo', { description: 'Se enviará al recuperar señal' })
    } else {
      toast.success('Registro guardado')
    }

    onCreated()
    onOpenChange(false)
    setActivityId(''); setSectionId(''); setProgIni(''); setProgFin(''); setQty(''); setObs('')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar registro' : 'Registrar actividad ejecutada'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Corrige los datos del registro. Las evidencias ya capturadas se conservan.'
              : 'Se guarda primero en el dispositivo. Si no hay señal, se envía automáticamente al recuperarla.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <Field label="Actividad" required>
            <Select value={activityId} onValueChange={setActivityId}>
              <SelectTrigger className="h-11">
                <SelectValue placeholder="Selecciona la actividad…" />
              </SelectTrigger>
              <SelectContent>
                {catalogs?.activities.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: a.color }} />
                      <span className="font-mono text-[12px]">{a.code}</span>
                      {a.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Tramo" required>
            <Select value={sectionId} onValueChange={setSectionId}>
              <SelectTrigger className="h-11">
                <SelectValue placeholder="Selecciona el tramo…" />
              </SelectTrigger>
              <SelectContent>
                {catalogs?.sections.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Progresiva inicio" required hint="Formato km+m, ej. 12+450">
              <div className="flex gap-1.5">
                <Input value={progIni} onChange={(e) => setProgIni(e.target.value)} placeholder="12+450" className="h-11 font-mono" />
                <Button variant="outline" size="icon-lg" onClick={useGps} loading={gpsBusy} title="Calcular con GPS">
                  <MapPin className="size-4" />
                </Button>
              </div>
            </Field>
            <Field label="Progresiva fin">
              <Input value={progFin} onChange={(e) => setProgFin(e.target.value)} placeholder="12+900" className="h-11 font-mono" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Lado">
              <Select value={side} onValueChange={setSide}>
                <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LADOS.map((l) => (
                    <SelectItem key={l.valor} value={l.valor}>{l.etiqueta}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={`Metrado ejecutado${unit ? ` (${unit.symbol})` : ''}`} required>
              <Input
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="0.0"
                className="h-11 text-right font-semibold tabular-nums"
              />
            </Field>
          </div>

          {/* Lo que el FOR:001 pide de cada actividad */}
          <div className="grid grid-cols-3 gap-3">
            <Field label="Hora inicio">
              <Input type="time" value={for001.hora_inicio} onChange={cambiarFor001('hora_inicio')} className="h-11" />
            </Field>
            <Field label="Hora fin">
              <Input type="time" value={for001.hora_fin} onChange={cambiarFor001('hora_fin')} className="h-11" />
            </Field>
            <Field label="Personas">
              <Input type="number" min={1} max={99} inputMode="numeric" value={for001.personas} onChange={cambiarFor001('personas')} className="h-11 text-right tabular-nums" />
            </Field>
            <Field label="Longitud (m)">
              <Input type="number" min={0} step="any" inputMode="decimal" value={for001.longitud_m} onChange={cambiarFor001('longitud_m')} className="h-11 text-right tabular-nums" />
            </Field>
            <Field label="Ancho (m)">
              <Input type="number" min={0} step="any" inputMode="decimal" value={for001.ancho_m} onChange={cambiarFor001('ancho_m')} className="h-11 text-right tabular-nums" />
            </Field>
            <Field label="Espesor (m)">
              <Input type="number" min={0} step="any" inputMode="decimal" value={for001.espesor_m} onChange={cambiarFor001('espesor_m')} className="h-11 text-right tabular-nums" />
            </Field>
          </div>

          <Field label="Observación">
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Condiciones encontradas, incidencias…" rows={2} />
          </Field>

          {activity?.requires_photo && (
            <div className="bg-accent/10 text-accent-foreground flex items-start gap-2 rounded-lg px-3 py-2.5 text-[12px]">
              <Camera className="mt-0.5 size-3.5 shrink-0" />
              Esta actividad exige al menos {activity.min_photos} fotos con GPS. Podrás capturarlas
              después de guardar el registro.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} loading={saving}>
            <CircleCheck className="size-4" />
            {editing ? 'Guardar cambios' : 'Guardar registro'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReviewDialog({
  open, onOpenChange, onReview,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onReview: (approve: boolean, notes?: string) => void
}) {
  const [notes, setNotes] = React.useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Revisar parte diario</DialogTitle>
          <DialogDescription>
            Valida la revisión interna si la ejecución y la evidencia son conformes, o pide subsanación indicando qué corregir. Validar no publica a COVINCA.
          </DialogDescription>
        </DialogHeader>
        <Field label="Motivo" hint="Obligatorio si pides subsanación">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Ej. faltan fotos del después en el registro 2…" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onReview(false, notes)} disabled={!notes.trim()}>
            <CircleX className="size-4" />
            Pedir subsanación
          </Button>
          <Button variant="success" onClick={() => onReview(true)}>
            <CircleCheck className="size-4" />
            Validar revisión
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Movimientos de materiales del parte (MRPCI_04): lo que la cuadrilla
 * registró como consumo en su reporte. Entra al saldo oficial cuando el
 * Supervisor valida el parte; un reintento sin conexión no lo duplica.
 */
function MovimientosDelParte({ orderId, validado }: { orderId: string; validado: boolean }) {
  const sb = React.useMemo(() => createClient(), [])
  const movs = useQuery({
    queryKey: ['parte-materiales', orderId],
    queryFn: async () => ((await sb.from('movimientos_cuadrilla')
      .select('id, tipo, qty, occurred_on, notes, supplies(code, name, units(symbol))')
      .eq('work_order_id', orderId).is('deleted_at', null).order('created_at')).data ?? []) as any[],
  })
  if (!movs.data?.length) return null
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[14px] font-semibold">Movimientos de materiales</p>
          <Badge variant={validado ? 'success' : 'warning'}>{validado ? 'Confirmados: cuentan en el saldo' : 'Por validar: entran al saldo cuando el Supervisor valide el parte'}</Badge>
        </div>
        <table className="w-full text-[12.5px]">
          <thead className="text-muted-foreground text-[12px]"><tr>
            <th className="py-1 text-left font-medium">Material</th><th className="text-left font-medium">Tipo</th>
            <th className="text-right font-medium">Cantidad</th><th className="pl-3 text-left font-medium">Nota</th>
          </tr></thead>
          <tbody>
            {movs.data.map((m) => (
              <tr key={m.id} className="border-t border-border">
                <td className="py-1">{m.supplies?.name ?? '—'}</td>
                <td>{m.tipo === 'consumo' ? 'Salida por consumo' : m.tipo === 'merma' ? 'Merma' : m.tipo === 'traslado' ? 'Traslado' : m.tipo === 'ajuste' ? 'Ajuste' : m.tipo}</td>
                <td className="text-right tabular-nums">{fmtNumber(Math.abs(Number(m.qty)), 2)} {m.supplies?.units?.symbol ?? ''}</td>
                <td className="text-muted-foreground pl-3">{m.notes ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
