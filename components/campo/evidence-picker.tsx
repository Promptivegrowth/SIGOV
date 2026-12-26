'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Images, Search, Check, MapPin, Calendar, X, Link2, CircleCheck, Maximize2,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input, Textarea } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, DateRangeTabs, rangeFromPreset, type DatePresetKey } from '@/components/shared/misc'
import { ImageViewer } from '@/components/shared/image-viewer'
import { EVIDENCE_PHASE } from '@/lib/constants'
import { cn, fmtDate, fmtDateTime, fmtNumber, fmtProgresiva } from '@/lib/utils'
import { codigoDeLado } from '@/lib/lados'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'

/**
 * Galería de evidencias ya capturadas.
 *
 * Permite ADJUNTAR una foto existente a otro registro o ítem de PCI sin volver
 * a subirla: la evidencia original queda intacta (es inmutable) y se crea un
 * vínculo. Así una misma foto sustenta, por ejemplo, el parte diario y el
 * levantamiento del ítem de PCI al que corresponde.
 */
export function EvidencePicker({
  open,
  onOpenChange,
  target,
  onLinked,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  /** A qué se va a adjuntar */
  target: { work_entry_id?: string; pci_item_id?: string; asset_id?: string; talk_id?: string; label?: string }
  onLinked?: () => void
}) {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [q, setQ] = React.useState('')
  const [debounced, setDebounced] = React.useState('')
  const [preset, setPreset] = React.useState<DatePresetKey>('90d')
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [zoom, setZoom] = React.useState<any>(null)
  const [saving, setSaving] = React.useState(false)
  const [justificacion, setJustificacion] = React.useState('')

  const range = React.useMemo(() => rangeFromPreset(preset), [preset])

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  React.useEffect(() => {
    if (!open) { setSelected(new Set()); setQ(''); setJustificacion('') }
  }, [open])

  const gallery = useQuery({
    queryKey: ['evidence-gallery', service.id, range.from, range.to, debounced],
    enabled: open,
    queryFn: async () => {
      // Ronda 7 (R7-JEF-08): la galería conoce el destino; primero las fotos del registro y las que
      // coinciden, y cada foto dice qué no coincide (progresiva, lado, fecha o actividad)
      const { data, error } = await sb.rpc('evidence_gallery_destino' as any, {
        p_service_id: service.id,
        p_from: range.from,
        p_to: range.to,
        p_search: debounced || null,
        p_limit: 120,
        p_work_entry: target.work_entry_id ?? null,
        p_pci_item: target.work_entry_id ? null : target.pci_item_id ?? null,
      } as any)
      if (error) throw error
      const rows = (data ?? []) as any[]
      if (!rows.length) return []
      const { data: signed } = await sb.storage
        .from('evidencias')
        .createSignedUrls(rows.map((r) => r.storage_path), 3600)
      return rows.map((r, i) => ({ ...r, url: signed?.[i]?.signedUrl ?? null }))
    },
  })

  // El destino, para mostrar «origen → destino» cuando la foto viene de otro frente
  const destino = useQuery({
    queryKey: ['evidence-destino', target.work_entry_id, target.pci_item_id],
    enabled: open && !!(target.work_entry_id || target.pci_item_id),
    queryFn: async () => {
      if (target.work_entry_id) {
        const { data } = await sb.from('work_entries').select('prog_start_m, prog_end_m, side, activity_id, work_order_id').eq('id', target.work_entry_id).maybeSingle()
        if (!data) return null
        const [act, wo] = await Promise.all([
          data.activity_id ? sb.from('activities_catalog').select('name').eq('id', data.activity_id).maybeSingle() : Promise.resolve({ data: null }),
          sb.from('work_orders').select('work_date').eq('id', data.work_order_id).maybeSingle(),
        ])
        return { ini: data.prog_start_m as number | null, fin: data.prog_end_m as number | null, lado: data.side as string | null,
          actividad: (act.data as any)?.name as string | null, fecha: (wo.data as any)?.work_date as string | null }
      }
      const { data } = await sb.from('pci_items').select('prog_start_m, prog_end_m, side, activity_id').eq('id', target.pci_item_id!).maybeSingle()
      if (!data) return null
      const act = data.activity_id ? await sb.from('activities_catalog').select('name').eq('id', data.activity_id).maybeSingle() : { data: null }
      return { ini: data.prog_start_m as number | null, fin: data.prog_end_m as number | null, lado: data.side as string | null,
        actividad: (act.data as any)?.name as string | null, fecha: null as string | null }
    },
  })

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const link = async () => {
    if (!selected.size) return
    if (excepciones.length && justificacion.trim().length < 10) {
      toast.error('Escribe la justificación (mínimo 10 caracteres): la foto viene de otro frente.')
      return
    }
    setSaving(true)
    const rows = [...selected].map((evidence_id) => {
      const ex = excepciones.find((e) => e.id === evidence_id)
      return {
        evidence_id,
        service_id: service.id,
        work_entry_id: target.work_entry_id ?? null,
        pci_item_id: target.pci_item_id ?? null,
        asset_id: target.asset_id ?? null,
        talk_id: target.talk_id ?? null,
        created_by: profile.id,
        // La excepción queda dicha en el vínculo; la foto original no cambia (fecha, fase y GPS)
        note: ex ? `Excepción (${(ex.diferencias as string[]).join(', ')}): ${justificacion.trim()} · Origen: ${origenTxt(ex)}` : null,
      }
    })
    const { error } = await sb.from('evidence_links').upsert(rows, { ignoreDuplicates: true })
    setSaving(false)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success(
      `${selected.size} ${selected.size === 1 ? 'evidencia adjuntada' : 'evidencias adjuntadas'}`,
      { description: 'La foto original no se duplicó: se reutiliza el archivo ya sellado.' }
    )
    onLinked?.()
    onOpenChange(false)
  }

  const rows = gallery.data ?? []
  // Lista desplegable del buscador: actividades, tramos y progresivas de las fotos ya cargadas
  const sugerencias = React.useMemo(() => {
    const rs: any[] = gallery.data ?? []
    return sugerir(rs.map((e) => e.activity_name), rs.map((e) => e.section_name), rs.map((e) => e.progresiva_txt))
  }, [gallery.data])
  const excepciones = rows.filter((e: any) => selected.has(e.id) && (e.diferencias ?? []).length > 0)
  const origenTxt = (e: any) => [e.progresiva_txt ?? '—', codigoDeLado(e.origen_lado) || '—', e.origen_fecha ? fmtDate(e.origen_fecha) : '—', e.activity_name ?? 'sin actividad'].join(' · ')
  const d = destino.data
  const destinoTxt = d ? [d.ini != null ? (d.fin != null && d.fin !== d.ini ? `${fmtProgresiva(d.ini)} – ${fmtProgresiva(d.fin)}` : fmtProgresiva(d.ini)) : '—',
    codigoDeLado(d.lado) || '—', d.fecha ? fmtDate(d.fecha) : '(ítem PCI)', d.actividad ?? 'sin actividad'].join(' · ') : '—'

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[calc(var(--vh)_*_92)]">
        <DialogHeader>
          <DialogTitle>
            Adjuntar desde la galería
          </DialogTitle>
          <DialogDescription>
            Reutiliza una foto ya capturada{target.label ? ` para ${target.label}` : ''}. No se vuelve a subir:
            se enlaza el archivo original, que conserva su GPS, su fecha y su hash intactos.
          </DialogDescription>
        </DialogHeader>

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
            <Input
              placeholder="Buscar por actividad, tramo o cuadrilla…"
              sugerencias={sugerencias}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-9"
            />
            {q && (
              <button
                onClick={() => setQ('')}
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2"
                aria-label="Limpiar"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <DateRangeTabs value={preset} onChange={setPreset} />
          <span className="text-muted-foreground ml-auto text-[12px] tabular-nums">
            {fmtNumber(rows.length)} evidencias
          </span>
        </div>

        {/* Rejilla */}
        <div className="min-h-[320px] max-h-[calc(var(--vh)_*_52)] overflow-y-auto">
          {gallery.isLoading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="aspect-[4/3] rounded-lg" />
              ))}
            </div>
          ) : !rows.length ? (
            <EmptyState
              icon={Images}
              title={debounced ? 'Sin resultados' : 'No hay evidencias en el periodo'}
              description={debounced
                ? `Ninguna foto coincide con "${debounced}".`
                : 'Amplía el rango de fechas o captura una foto nueva.'}
            />
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
              {rows.map((e: any) => {
                const isSel = selected.has(e.id)
                const phase = EVIDENCE_PHASE[(e.phase as keyof typeof EVIDENCE_PHASE) ?? 'general']
                const dif: string[] = e.diferencias ?? []
                return (
                  <button
                    key={e.id}
                    onClick={() => !e.del_registro && toggle(e.id)}
                    disabled={e.del_registro}
                    title={e.del_registro ? 'Ya es evidencia de este registro' : dif.length ? `Otro frente: no coincide ${dif.join(', ')}` : undefined}
                    className={cn(
                      'group relative overflow-hidden rounded-lg border-2 text-left transition-all',
                      isSel ? 'border-primary ring-primary/20 ring-2' : dif.length ? 'border-warning/50 hover:border-warning' : 'border-border hover:border-primary/40',
                      e.del_registro && 'cursor-default opacity-70'
                    )}
                  >
                    <div className="bg-muted aspect-[4/3] overflow-hidden">
                      {e.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={e.url}
                          alt={e.activity_name ?? 'Evidencia'}
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center">
                          <Images className="text-muted-foreground size-5" />
                        </div>
                      )}
                    </div>

                    {isSel && (
                      <span className="bg-primary absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full text-white">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                    )}

                    {/* Antes de reutilizar una foto hay que poder verla bien */}
                    {e.url && (
                      <span
                        role="button"
                        tabIndex={0}
                        title="Ver la foto en grande"
                        onClick={(ev) => { ev.stopPropagation(); setZoom(e) }}
                        onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.stopPropagation(); setZoom(e) } }}
                        className={cn(
                          'absolute bottom-1.5 right-1.5 flex size-6 items-center justify-center rounded-md bg-black/55 text-white transition-colors hover:bg-black/75',
                          isSel && 'bottom-1.5'
                        )}
                      >
                        <Maximize2 className="size-3.5" />
                      </span>
                    )}

                    {Number(e.usos) > 1 && (
                      <span className="absolute top-1.5 left-1.5 flex items-center gap-0.5 rounded-sm bg-black/60 px-1 py-0.5 text-[12px] font-medium text-white tabular-nums">
                        <Link2 className="size-2" />
                        {e.usos}
                      </span>
                    )}

                    <div className="p-2">
                      <p className="truncate text-[12px] font-medium">{e.activity_name ?? 'Sin actividad'}</p>
                      <p className="text-muted-foreground flex items-center gap-1 truncate text-[12px]">
                        <MapPin className="size-2.5 shrink-0" />
                        {e.section_name ?? '—'} · {e.progresiva_txt ?? '—'}{e.origen_lado ? ` · ${codigoDeLado(e.origen_lado)}` : ''}
                      </p>
                      <p className="text-muted-foreground text-[12px]">{e.origen_fecha ? fmtDate(e.origen_fecha) : ''}</p>
                      {e.del_registro
                        ? <p className="text-success text-[12px] font-semibold">Ya es de este registro</p>
                        : dif.length > 0
                          ? <p className="text-warning text-[12px] font-semibold">Otro frente: {dif.join(', ')}</p>
                          : <p className="text-success text-[12px] font-semibold">Coincide con el registro</p>}
                      <div className="mt-1 flex items-center justify-between gap-1">
                        <Badge variant={phase.variant}>
                          {phase.label}
                        </Badge>
                        <span className="text-muted-foreground text-[12px] tabular-nums">
                          ±{Number(e.accuracy_m ?? 0).toFixed(0)}m
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {excepciones.length > 0 && (
          <div className="bg-warning-bg border-sem-ambar space-y-2 rounded-md border-l-[3px] p-3 text-[12px]">
            <p className="font-semibold">Excepción: {excepciones.length === 1 ? 'la foto elegida viene' : `${excepciones.length} fotos elegidas vienen`} de otro frente</p>
            <p><span className="text-muted-foreground">Destino:</span> {destinoTxt}</p>
            {excepciones.map((e: any) => (
              <p key={e.id}><span className="text-muted-foreground">Origen ({EVIDENCE_PHASE[(e.phase as keyof typeof EVIDENCE_PHASE) ?? 'general'].label}):</span> {origenTxt(e)} — <b className="text-warning">no coincide {(e.diferencias as string[]).join(', ')}</b></p>
            ))}
            <Textarea value={justificacion} onChange={(ev) => setJustificacion(ev.target.value)} rows={2}
              placeholder="Justificación obligatoria: por qué esta foto sustenta este registro…" />
            <p className="text-muted-foreground text-[12px]">La foto se enlaza sin cambiar su fecha, fase ni GPS originales; la justificación queda en el vínculo.</p>
          </div>
        )}

        <DialogFooter>
          <span className="text-muted-foreground mr-auto self-center text-[12px]">
            {selected.size > 0
              ? `${selected.size} seleccionada${selected.size === 1 ? '' : 's'}`
              : 'Toca las fotos que quieras adjuntar'}
          </span>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={link} loading={saving} disabled={!selected.size || (excepciones.length > 0 && justificacion.trim().length < 10)}>
            <Link2 className="size-4" />
            Adjuntar {selected.size > 0 ? `(${selected.size})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={!!zoom} onOpenChange={() => setZoom(null)}>
      <DialogContent size="lg" className="p-0">
        {zoom && (
          <>
            <ImageViewer
              src={zoom.url}
              alt={zoom.activity_name ?? 'Evidencia'}
              descargar={`SIGOV_evidencia_${zoom.id}.webp`}
              className="h-[calc(var(--vh)_*_62)] w-full rounded-t-2xl"
            />
            <div className="space-y-1 p-4 text-[12px]">
              <p className="font-semibold">{zoom.activity_name ?? 'Evidencia'}</p>
              <p className="text-muted-foreground">
                {zoom.section_name ?? ''} {zoom.progresiva_txt ?? ''} · {fmtDate(zoom.taken_at)}
              </p>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
    </>
  )
}
