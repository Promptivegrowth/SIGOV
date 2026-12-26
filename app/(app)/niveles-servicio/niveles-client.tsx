'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Search, Layers, MapPin, Camera, ArrowRight, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate, fmtNumber, fmtProgresiva, toISODate, addDays } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'

/**
 * Niveles de servicio (guía 9.8): explorar lo ejecutado por Sector >
 * Actividad > Fecha > intervención, con su evidencia y su reporte diario.
 * Es consulta de las mismas intervenciones (al Visor, las publicadas): no
 * es otra captura ni otro conteo; si una intervención también atiende un
 * PCI, apunta al mismo registro.
 */
export function NivelesClient() {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const f = {
    desde: sp.get('desde') ?? toISODate(addDays(new Date(), -30)), hasta: sp.get('hasta') ?? toISODate(new Date()),
    sector: sp.get('sector') ?? '', act: sp.get('act') ?? '', crew: sp.get('crew') ?? '', q: sp.get('q') ?? '',
  }
  const fijar = (c: Partial<typeof f>) => {
    const n = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(c)) { if (v) n.set(k, v); else n.delete(k) }
    router.replace(`${pathname}?${n.toString()}`, { scroll: false })
  }
  const [q, setQ] = React.useState(f.q)
  React.useEffect(() => { const t = setTimeout(() => q !== f.q && fijar({ q }), 400); return () => clearTimeout(t) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const cuadrillas = useCuadrillasDelAlcance('id, code, name')
  const datos = useQuery({
    queryKey: ['ns', service.id, f],
    queryFn: async () => {
      const { data, error } = await sb.rpc('niveles_servicio', {
        p_service: service.id, p_desde: f.desde, p_hasta: f.hasta, p_sector: f.sector || null,
        p_activity: f.act || null, p_crew: f.crew || null, p_q: f.q || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  const d = datos.data
  // Sugerencias del buscador: actividades, códigos y cuadrillas (la búsqueda va al servidor: se acumula lo visto)
  const vistosNiveles = React.useRef<string[]>([])
  const sugerenciasNiveles = React.useMemo(() => {
    vistosNiveles.current = sugerir(vistosNiveles.current,
      ((d?.actividades ?? []) as any[]).flatMap((a) => [a.codigo, a.actividad]),
      ((d?.intervenciones ?? []) as any[]).flatMap((x) => [x.codigo, x.actividad, x.cuadrilla]),
      ((cuadrillas.data ?? []) as any[]).map((c) => c.name))
    return vistosNiveles.current
  }, [d, cuadrillas.data])
  // Selección y descarga (guía 9.8: «Descargar selección»), y fotos de cada intervención
  const [sel, setSel] = React.useState<Set<string>>(new Set())
  React.useEffect(() => { setSel(new Set()) }, [datos.data])
  const [bajando, setBajando] = React.useState(false)
  const [fotosDe, setFotosDe] = React.useState<any | null>(null)
  const fotos = useQuery({
    queryKey: ['ns-fotos', fotosDe?.id], enabled: !!fotosDe,
    queryFn: async () => {
      const { data } = await sb.from('evidences').select('id, phase, storage_path, thumb_path, master_path, taken_at').eq('work_entry_id', fotosDe.id).is('deleted_at', null).order('taken_at')
      const lista = (data ?? []) as any[]
      const { data: f } = await sb.storage.from('evidencias').createSignedUrls(lista.map((x) => x.thumb_path ?? x.storage_path), 3600)
      const { data: o } = await sb.storage.from('evidencias').createSignedUrls(lista.map((x) => x.master_path ?? x.storage_path), 3600)
      return lista.map((x, i) => ({ ...x, mini: f?.[i]?.signedUrl, original: o?.[i]?.signedUrl }))
    },
  })
  const estadoTxt = (x: any) => x.publicado ? 'Publicado a COVINCA' : x.estado === 'validado' ? 'Validado SERVICON' : x.estado === 'enviado' ? 'Por validar' : x.estado === 'observado' ? 'Observado' : 'En borrador'
  const estadoTono = (x: any) => x.publicado ? 'info' : x.estado === 'validado' ? 'success' : x.estado === 'observado' ? 'destructive' : 'warning'
  const descargarSeleccion = async () => {
    const filas = ((d?.intervenciones ?? []) as any[]).filter((x) => sel.has(x.id))
    if (!filas.length) return
    setBajando(true)
    try {
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const { data: ev } = await sb.from('evidences').select('id, work_entry_id, phase, storage_path, master_path, taken_at').in('work_entry_id', filas.map((x) => x.id)).is('deleted_at', null)
      const evs = (ev ?? []) as any[]
      const { data: urls } = await sb.storage.from('evidencias').createSignedUrls(evs.map((e) => e.master_path ?? e.storage_path), 3600)
      const n = { antes: 1, durante: 2, despues: 3 } as Record<string, number>
      await Promise.all(evs.map(async (e, i) => {
        const x = filas.find((f) => f.id === e.work_entry_id)
        const url = urls?.[i]?.signedUrl
        if (!x || !url) return
        const blob = await (await fetch(url)).blob()
        const ext = (e.master_path ?? e.storage_path).split('.').pop()
        zip.file(`${x.fecha}_${x.codigo}_${fmtProgresiva(x.prog_inicio).replace('+', '-')}/${x.codigo}(${n[e.phase] ?? 'G'})_${e.id.slice(0, 6)}.${ext}`, blob)
      }))
      const csv = ['Fecha;Sector;Código;Actividad;Progresiva;Metrado;Unidad;Cuadrilla;Fotos;Estado',
        ...filas.map((x) => [x.fecha, x.sector ?? '', x.codigo, x.actividad, `${fmtProgresiva(x.prog_inicio)}${x.prog_fin && x.prog_fin !== x.prog_inicio ? ' - ' + fmtProgresiva(x.prog_fin) : ''}`,
          String(x.metrado).replace('.', ','), x.unidad ?? '', x.cuadrilla ?? '', x.fotos, estadoTxt(x)].map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n')
      zip.file('listado.csv', '\ufeff' + csv)
      const blob = await zip.generateAsync({ type: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Niveles_de_servicio_${f.desde}_${f.hasta}.zip`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 3000)
      toast.success(`Descargadas ${filas.length} intervenciones`, { description: `${evs.length} fotos originales y el listado.` })
    } catch (e) { toast.error(mensajeAmigable(e, 'No se pudo preparar la descarga')) } finally { setBajando(false) }
  }
  return (
    <>
      <PageHeader title="Niveles de servicio" description="Sector › Actividad › Fecha › intervención, con su evidencia y reporte diario." />
      <PageBody className="space-y-4">
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <div className="relative min-w-0 basis-full sm:min-w-60 sm:basis-auto sm:flex-[2]">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar código, actividad o cuadrilla" sugerencias={sugerenciasNiveles} className="pl-8" />
            </div>
            <label className="min-w-0 flex-1 text-[12px] sm:flex-none"><span className="text-muted-foreground">Desde</span><Input type="date" value={f.desde} onChange={(e) => fijar({ desde: e.target.value })} className="h-9" /></label>
            <label className="min-w-0 flex-1 text-[12px] sm:flex-none"><span className="text-muted-foreground">Hasta</span><Input type="date" value={f.hasta} onChange={(e) => fijar({ hasta: e.target.value })} className="h-9" /></label>
            <Select value={f.crew || '__t'} onValueChange={(v) => fijar({ crew: v === '__t' ? '' : v })}>
              <SelectTrigger className="h-9 min-w-40 max-sm:basis-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="__t">Cuadrilla: Todas</SelectItem>
                {(cuadrillas.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </CardContent>
        </Card>
        {datos.error && <p className="text-destructive text-[13px]">No se pudo cargar: {mensajeAmigable(datos.error)}</p>}
        {datos.isLoading ? <SkeletonList rows={6} /> : d && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[260px_minmax(0,1fr)] [&>*]:min-w-0">
            {/* En el celular, Sector y Actividad lado a lado y con alto acotado: antes ocupaban dos pantallas antes de la lista */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1 xl:content-start">
              <Card>
                <CardHeader><CardTitle className="text-sm">Sector</CardTitle></CardHeader>
                <CardContent className="max-h-64 space-y-1 overflow-y-auto p-3 pt-0 xl:max-h-none">
                  <Opcion activa={!f.sector} onClick={() => fijar({ sector: '' })} texto="Todos" n={null} />
                  {(d.sectores as any[]).map((s) => (
                    <Opcion key={s.sector} activa={f.sector === s.sector} onClick={() => fijar({ sector: s.sector })}
                      texto={s.sector === 'Sin sector' ? 'Sin sector' : `Sector ${s.sector}`} n={s.intervenciones} />
                  ))}
                  {/* VIS-02: el sector sale del subtramo y la progresiva (catálogo aprobado); lo que no encaja se explica, no se asigna */}
                  {((d as any).sin_sector ?? []).length > 0 && (
                    <div className="text-muted-foreground border-t border-border pt-2 text-[12px]">
                      <p className="font-medium">Por qué hay «Sin sector»:</p>
                      {((d as any).sin_sector as any[]).map((z) => <p key={z.motivo}>· {z.motivo}: {fmtNumber(z.intervenciones)}</p>)}
                      <p className="mt-1">No se asignan por suposición: corrige la progresiva o el subtramo en el parte de origen.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm">Actividad</CardTitle></CardHeader>
                <CardContent className="max-h-64 space-y-1 overflow-y-auto p-3 pt-0 xl:max-h-none">
                  <Opcion activa={!f.act} onClick={() => fijar({ act: '' })} texto="Todas" n={null} />
                  {(d.actividades as any[]).map((a) => (
                    <Opcion key={a.activity_id} activa={f.act === a.activity_id} onClick={() => fijar({ act: a.activity_id })}
                      texto={`${a.codigo} · ${a.actividad}`} n={a.intervenciones} detalle={`${fmtNumber(Number(a.metrado), 2)} ${a.unidad ?? ''}`} />
                  ))}
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Intervenciones</CardTitle>
                <CardDescription className="flex flex-wrap items-center justify-between gap-2">{fmtNumber((d.intervenciones as any[]).length)} en el filtro (hasta 300 más recientes).
                  <Button size="sm" variant="outline" onClick={descargarSeleccion} loading={bajando} disabled={!sel.size}><Download className="size-3.5" />Descargar selección{sel.size ? ` (${sel.size})` : ''}</Button></CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                {(d.intervenciones as any[]).length === 0 ? <p className="text-muted-foreground px-4 pb-6 text-[13px]">Sin registros.</p> : (
                  <>
                  {/* Celular: una tarjeta por intervención, con las mismas acciones (seleccionar, fotos, reporte) */}
                  <ul className="divide-y divide-border border-t border-border md:hidden">
                    {(d.intervenciones as any[]).map((x) => (
                      <li key={x.id} className="flex gap-3 px-3 py-3 text-[13px]">
                        {/* La casilla se ve de 20 px; la etiqueta alrededor da el área de 44 px al dedo */}
                        <label className="-m-3 flex shrink-0 cursor-pointer items-start p-3">
                          <input type="checkbox" aria-label="Seleccionar intervención" className="mt-1 size-5" checked={sel.has(x.id)} onChange={(e) => setSel((s0) => { const n = new Set(s0); if (e.target.checked) n.add(x.id); else n.delete(x.id); return n })} />
                        </label>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0"><strong>{x.codigo}</strong> · {x.actividad}{x.pci_item_id && <Badge variant="info" className="ml-1">PCI</Badge>}</p>
                            <Badge variant={estadoTono(x) as any} className="shrink-0">{estadoTxt(x)}</Badge>
                          </div>
                          <p className="text-muted-foreground mt-1 text-[13px]">
                            {fmtDate(x.fecha)} · {x.sector ? `Sector ${x.sector}` : <span className="text-warning" title={x.sector_motivo ?? 'Sin sector'}>Sin sector</span>} · <MapPin className="inline size-3" />{fmtProgresiva(x.prog_inicio)}{x.prog_fin && x.prog_fin !== x.prog_inicio ? ` – ${fmtProgresiva(x.prog_fin)}` : ''}
                          </p>
                          {/* Metrado y cuadrilla comparten fila con las dos acciones: una fila menos por intervención */}
                          <div className="flex items-center gap-1">
                            <p className="text-muted-foreground min-w-0 flex-1 text-[13px]">{fmtNumber(Number(x.metrado), 2)} {x.unidad} · {x.cuadrilla}</p>
                            <Button size="sm" variant="ghost" className="px-2" disabled={!x.fotos} onClick={() => setFotosDe(x)} aria-label={`${x.fotos} fotos`}><Camera className="size-4" />{x.fotos}</Button>
                            <Button size="sm" variant="ghost" className="px-2 text-primary" asChild><Link href={`/campo/${x.work_order_id}`}>Reporte<ArrowRight className="size-4" /></Link></Button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <table className="hidden w-full text-[13px] md:table [&_td]:h-10 [&_td]:px-3 [&_td]:py-2 [&_th]:h-10 [&_th]:px-3">
                    <thead className="bg-surface-subtle text-text-secondary text-xs"><tr>
                      <th className="w-8 pl-3"><input type="checkbox" aria-label="Seleccionar todas" checked={sel.size > 0 && sel.size === (d.intervenciones as any[]).length}
                        onChange={(e) => setSel(e.target.checked ? new Set((d.intervenciones as any[]).map((x) => x.id)) : new Set())} /></th>
                      {/* 26/12: la tabla comparte ancho con el panel de sectores; por debajo de 2xl,
                          sector, progresiva, metrado y fotos van en una línea bajo la actividad */}
                      <th className="px-3 py-2 text-left font-semibold">Fecha · cuadrilla</th><th className="text-left font-semibold max-2xl:hidden">Sector</th>
                      <th className="text-left font-semibold">Actividad</th><th className="text-left font-semibold max-2xl:hidden">Progresiva</th>
                      <th className="text-right font-semibold max-2xl:hidden">Metrado</th>
                      <th className="text-center font-semibold max-2xl:hidden">Fotos</th><th className="text-left font-semibold whitespace-nowrap">Estado</th>
                      <th className="bg-surface-subtle sticky right-0 z-10 shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]"><span className="sr-only">Reporte</span></th>
                    </tr></thead>
                    <tbody>
                      {(d.intervenciones as any[]).map((x) => (
                        <tr key={x.id} className="group border-t border-border">
                          <td className="pl-3"><input type="checkbox" aria-label="Seleccionar intervención" checked={sel.has(x.id)} onChange={(e) => setSel((s0) => { const n = new Set(s0); if (e.target.checked) n.add(x.id); else n.delete(x.id); return n })} /></td>
                          <td className="px-3 py-2 whitespace-nowrap">{fmtDate(x.fecha)}{x.cuadrilla && <span className="text-muted-foreground block max-w-36 truncate text-[12px] leading-tight" title={x.cuadrilla}>{x.cuadrilla}</span>}</td>
                          <td className="max-2xl:hidden">{x.sector ?? <span className="text-warning cursor-help" title={x.sector_motivo ?? 'Sin sector'}>Sin sector</span>}{!x.sector && x.sector_motivo && <span className="text-muted-foreground block max-w-48 text-[12px] leading-tight">{x.sector_motivo}</span>}</td>
                          <td className="max-w-[20rem]"><span className="flex items-center gap-1.5"><span className="font-mono text-[13px] font-medium whitespace-nowrap">{x.codigo}</span>{x.pci_item_id && <Badge variant="info">PCI</Badge>}</span><span className="text-text-secondary block truncate text-[12px] leading-tight" title={x.actividad}>{x.actividad}</span>
                            {/* Por debajo de 2xl: los datos de las columnas ocultas, en una línea */}
                            <span className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] leading-tight 2xl:hidden">
                              <span className={cn(!x.sector && 'text-warning-ink')}>{x.sector ? `Sector ${x.sector}` : 'Sin sector'}</span>
                              <span className="inline-flex items-center gap-0.5 whitespace-nowrap"><MapPin className="size-3" />{fmtProgresiva(x.prog_inicio)}{x.prog_fin && x.prog_fin !== x.prog_inicio ? ` – ${fmtProgresiva(x.prog_fin)}` : ''}</span>
                              <span className="text-foreground font-medium whitespace-nowrap tabular-nums">{fmtNumber(Number(x.metrado), 2)} {x.unidad}</span>
                              <button disabled={!x.fotos} onClick={() => setFotosDe(x)} className="text-primary disabled:text-muted-foreground inline-flex items-center gap-0.5"><Camera className="size-3" />{x.fotos}</button>
                            </span></td>
                          <td className="whitespace-nowrap max-2xl:hidden"><MapPin className="mr-1 inline size-3" />{fmtProgresiva(x.prog_inicio)}{x.prog_fin && x.prog_fin !== x.prog_inicio ? ` – ${fmtProgresiva(x.prog_fin)}` : ''}</td>
                          <td className="text-right whitespace-nowrap tabular-nums max-2xl:hidden">{fmtNumber(Number(x.metrado), 2)} {x.unidad}</td>
                          <td className="text-center max-2xl:hidden"><button disabled={!x.fotos} onClick={() => setFotosDe(x)} className="text-primary disabled:text-muted-foreground inline-flex items-center gap-1"><Camera className="size-3" />{x.fotos}</button></td>
                          <td><Badge variant={estadoTono(x) as any} className="whitespace-nowrap">{estadoTxt(x)}</Badge></td>
                          <td className="bg-card group-hover:bg-surface-subtle sticky right-0 z-[1] pr-3 text-right shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]"><Link className="text-primary inline-flex items-center gap-1 whitespace-nowrap" href={`/campo/${x.work_order_id}`}>Reporte<ArrowRight className="size-3" /></Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        )}
        <Dialog open={!!fotosDe} onOpenChange={(o) => !o && setFotosDe(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader><DialogTitle>Fotos · {fotosDe?.codigo} · {fotosDe ? fmtDate(fotosDe.fecha) : ''}</DialogTitle>
              <DialogDescription>{fotosDe?.actividad} · {fotosDe?.cuadrilla}. Pulsa una foto para abrir el original.</DialogDescription></DialogHeader>
            {fotos.isLoading ? <SkeletonList rows={2} /> : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(fotos.data ?? []).map((x: any) => (
                  <a key={x.id} href={x.original} target="_blank" rel="noopener" className="space-y-1 text-[12px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={x.mini} alt="" className="bg-muted aspect-square w-full rounded-md object-cover" />
                    <span className="block capitalize">{x.phase ?? 'general'}{x.taken_at ? ` · ${fmtDate(x.taken_at)}` : ''}</span>
                  </a>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </PageBody>
    </>
  )
}

function Opcion({ activa, onClick, texto, n, detalle }: { activa: boolean; onClick: () => void; texto: string; n: number | null; detalle?: string }) {
  return (
    <button onClick={onClick} className={cn('flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] max-lg:min-h-11', activa ? 'bg-surface-subtle text-primary font-semibold' : 'hover:bg-surface-subtle')}>
      <span className="min-w-0 flex-1 truncate"><Layers className="mr-1 inline size-3" />{texto}{detalle && <span className="text-muted-foreground block pl-4 text-[12px] font-normal">{detalle}</span>}</span>
      {n != null && <span className="text-muted-foreground tabular-nums">{n}</span>}
    </button>
  )
}
