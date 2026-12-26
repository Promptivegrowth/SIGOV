'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, Download, Search, Eye, ArrowRight, Info } from 'lucide-react'
import { toast } from 'sonner'
import { useSession } from '@/lib/hooks/use-session'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { cn, fmtDate, fmtDateTime } from '@/lib/utils'
import { descargarExcel } from '@/lib/reports'
import { mensajeAmigable } from '@/lib/errores'
import { ChipSsoma, abrirArchivoSsoma, usePagina, Paginador } from './comun-ssoma'
import { createClient } from '@/lib/supabase/client'

/**
 * «Historial» (SSOMA_13/14): eventos inmutables del objeto — actor, fecha,
 * versión y resultado— con el antes/después de cada cambio. Solo lectura:
 * el estado actual no borra la observación anterior.
 */
const EVENTO: Record<string, string> = {
  inspeccion_registrada: 'Nueva inspección', revision: 'Revisión', borrador: 'Borrador de revisión', nueva_version: 'Nueva versión',
  hallazgo_creado: 'Hallazgo creado', respuesta: 'Respuesta', verificacion_pendiente: 'Verificación pendiente',
  hallazgo_cerrado: 'Hallazgo cerrado', hallazgo_reabierto: 'Hallazgo reabierto', evidencia: 'Evidencia',
}

export function HistorialSsoma({ eventos, titulo, alcance }: { eventos: any[]; titulo: string; alcance?: string }) {
  const { service, profile } = useSession()
  // Los filtros se editan en borrador y se aplican con «Aplicar»
  const vacio = { actor: '', evento: '', desde: '', hasta: '', q: '' }
  const [b, setB] = React.useState(vacio)
  const [f, setF] = React.useState(vacio)
  const [abierto, setAbierto] = React.useState('')
  const verVersion = async (e: any) => {
    const { data } = await createClient().from('ssoma_documento_versiones' as any).select('archivo_path').eq('documento_id', e.documento_id).eq('version', e.version).maybeSingle()
    if (!(data as any)?.archivo_path) return toast.info(`La versión v${e.version} no tiene archivo (fecha registrada antes del control de versiones)`)
    abrirArchivoSsoma((data as any).archivo_path).catch((er) => toast.error(mensajeAmigable(er)))
  }
  const actores = [...new Set(eventos.map((e) => e.actor))]
  // Lista desplegable del buscador: códigos, títulos, actores y versiones de los eventos
  const sugerencias = React.useMemo(() => sugerir(eventos.map((e) => e.codigo), eventos.map((e) => e.titulo), eventos.map((e) => e.actor), eventos.map((e) => (e.version ? `v${e.version}` : null))), [eventos])
  const filas = eventos.filter((e) => (!f.actor || e.actor === f.actor) && (!f.evento || e.tipo === f.evento)
    && (!f.desde || e.cuando.slice(0, 10) >= f.desde) && (!f.hasta || e.cuando.slice(0, 10) <= f.hasta)
    && (!f.q || `${e.codigo} ${e.titulo} ${e.detalle ?? ''} ${e.actor} v${e.version ?? ''}`.toLowerCase().includes(f.q.toLowerCase())))
  const pag = usePagina(filas)
  const exportar = () => descargarExcel(`Historial_${titulo.replace(/\W+/g, '_')}`, {
    titulo: `Historial · ${titulo}`, servicio: service.name, periodo: fmtDateTime(new Date()), generadoPor: profile.full_name,
  }, [{ name: 'Historial', columns: [
    { header: 'Código', key: 'codigo', width: 10 }, { header: 'Fecha/hora', key: 'fecha', width: 18 }, { header: 'Actor', key: 'actor', width: 22 },
    { header: 'Evento', key: 'titulo', width: 40 }, { header: 'Detalle', key: 'detalle', width: 50 }, { header: 'Versión', key: 'ver', width: 8 }, { header: 'Resultado', key: 'resultado', width: 14 },
  ], rows: filas.map((e) => ({ ...e, fecha: fmtDateTime(e.cuando), ver: e.version ? `v${e.version}` : '' })) }])

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-2 text-[12px]">
          <Sel etiqueta="Actor" valor={b.actor} cambiar={(v) => setB({ ...b, actor: v })} opciones={actores.map((a) => [a, a])} />
          <Sel etiqueta="Evento" valor={b.evento} cambiar={(v) => setB({ ...b, evento: v })} opciones={Object.entries(EVENTO)} />
          <label><span className="text-muted-foreground block">Desde</span><Input type="date" value={b.desde} onChange={(e) => setB({ ...b, desde: e.target.value })} className="h-9" /></label>
          <label><span className="text-muted-foreground block">Hasta</span><Input type="date" value={b.hasta} onChange={(e) => setB({ ...b, hasta: e.target.value })} className="h-9" /></label>
          <div className="relative min-w-56 flex-1"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input value={b.q} onChange={(e) => setB({ ...b, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && setF(b)} placeholder="Buscar evento (código, descripción, actor, versión...)" sugerencias={sugerencias} className="pl-8" /></div>
          <Button size="sm" variant="outline" onClick={() => setF(b)}>Aplicar</Button>
          <Button size="sm" variant="outline" onClick={() => { setB(vacio); setF(vacio) }}>Limpiar</Button>
          <SiPuede modulo="ssoma" accion="exportar"><Button size="sm" variant="outline" onClick={exportar} disabled={!filas.length}><Download className="size-4" />Exportar historial</Button></SiPuede>
        </div>
        {alcance && <p className="text-muted-foreground text-[12px]">{alcance}</p>}
        <div className="overflow-x-auto">
          <Table className="min-w-[46rem] text-[13px]">
            <TableHeader><TableRow className="hover:bg-transparent">
              <TableHead className="w-6" /><TableHead>Fecha/hora</TableHead><TableHead>Actor</TableHead>
              <TableHead>Evento</TableHead><TableHead>Versión</TableHead><TableHead>Resultado</TableHead><TableHead><span className="sr-only">Acciones</span></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filas.length === 0 && <TableRow className="hover:bg-transparent"><TableCell colSpan={7} className="text-muted-foreground py-6 text-center">{eventos.length ? 'Ningún evento coincide con los filtros. Pulsa «Limpiar».' : 'Sin eventos registrados.'}</TableCell></TableRow>}
              {pag.visibles.map((e) => (
                <React.Fragment key={e.id}>
                  <TableRow data-state={abierto === e.id ? 'selected' : undefined}>
                    <TableCell className="pr-0 pl-2"><button onClick={() => setAbierto(abierto === e.id ? '' : e.id)} aria-label="Ver evento" className="hover:bg-surface-subtle flex size-8 items-center justify-center rounded-md">{abierto === e.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button></TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{fmtDateTime(e.cuando)}</TableCell>
                    <TableCell className="min-w-32">{e.actor}</TableCell>
                    <TableCell className="min-w-56 whitespace-normal">{e.hallazgo_codigo ? String(e.titulo).replace(e.hallazgo_codigo, '').trim() : e.titulo}{e.hallazgo_id && <Link href={`/ssoma/hallazgos/${e.hallazgo_id}`} className="text-primary ml-1 font-mono hover:underline">{e.hallazgo_codigo}</Link>}</TableCell>
                    <TableCell className="font-mono">{e.version ? `v${e.version}` : '—'}</TableCell>
                    <TableCell>{e.resultado ? <ChipSsoma estado={e.resultado} /> : '—'}</TableCell>
                    <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setAbierto(abierto === e.id ? '' : e.id)}><Eye className="size-3.5" />Ver evento</Button></TableCell>
                  </TableRow>
                  {abierto === e.id && (
                    <TableRow className="hover:bg-transparent"><TableCell colSpan={7} className="bg-surface-subtle h-auto px-4 py-3">
                      <p className="mb-2 font-semibold"><span className="font-mono">{e.codigo}</span> · {e.titulo}</p>
                      {e.detalle && <p className="mb-2">{e.detalle}</p>}
                      {(e.antes || e.despues) && (
                        <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                          <Bloque titulo="Antes (versión anterior)" datos={e.antes} />
                          <ArrowRight className="text-muted-foreground mx-auto size-5" />
                          <Bloque titulo="Después (versión actual)" datos={e.despues} destacado />
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(e.evidencias as any[] ?? []).map((x) => (
                          <Button key={x.id} size="sm" variant="outline" onClick={() => abrirArchivoSsoma(x.storage_path).catch((er) => toast.error(mensajeAmigable(er)))}>
                            <Eye className="size-3.5" />Ver evidencia {x.codigo}</Button>
                        ))}
                        {e.documento_id && e.version && <Button size="sm" variant="outline" onClick={() => verVersion(e)}><Eye className="size-3.5" />Ver versión v{e.version}</Button>}
                        {e.hallazgo_id && <Link href={`/ssoma/hallazgos/${e.hallazgo_id}`}><Button size="sm" variant="outline"><ArrowRight className="size-3.5" />Abrir hallazgo</Button></Link>}
                      </div>
                    </TableCell></TableRow>
                  )}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
        <Paginador p={pag} />
        <p className="text-muted-foreground flex items-start gap-2 text-[12px]"><Info className="mt-0.5 size-3.5 shrink-0" />Solo lectura · No editar ni borrar eventos. El estado actual no borra la observación anterior; el evento histórico se mantiene registrado.</p>
      </CardContent>
    </Card>
  )
}

function Bloque({ titulo, datos, destacado }: { titulo: string; datos: any; destacado?: boolean }) {
  return (
    <div className={cn('bg-card space-y-1 rounded-md border p-3 text-[12px]', destacado ? 'border-border-strong' : 'border-border')}>
      <p className={cn('mb-1 text-[13px] font-semibold', !destacado && 'text-text-secondary')}>{titulo}{datos?.version ? ` · v${datos.version}` : ''}</p>
      {!datos ? <p className="text-muted-foreground">—</p> : Object.entries(datos).filter(([k]) => k !== 'version').map(([k, v]) => (
        <p key={k} className="flex items-center justify-between gap-2"><span className="text-muted-foreground">{k === 'vence_on' ? 'Vence' : k === 'revision' || k === 'ultima_revision' ? 'Revisión' : k === 'estado' ? 'Estado' : k}</span>
          <span>{k === 'vence_on' ? fmtDate(String(v)) : <ChipSsoma estado={String(v)} />}</span></p>
      ))}
    </div>
  )
}

function Sel({ etiqueta, valor, cambiar, opciones }: { etiqueta: string; valor: string; cambiar: (v: string) => void; opciones: [string, string][] }) {
  return (
    <label><span className="text-muted-foreground block">{etiqueta}</span>
      <Select value={valor || '__'} onValueChange={(v) => cambiar(v === '__' ? '' : v)}>
        <SelectTrigger className="h-9 min-w-36"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="__">Todos</SelectItem>{opciones.map(([k, t]) => <SelectItem key={k} value={k}>{t}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  )
}
