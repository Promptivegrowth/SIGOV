'use client'

import { SiPuede } from '@/components/shared/si-puede'
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Eye, Layers, Pencil, Search, Filter, Download, Upload, FileText, Calendar, User, Save, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { StatStrip } from '@/components/shared/stat-card'
import { cn, fmtDate, fmtDateTime, fmtNumber } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { descargarExcel } from '@/lib/reports'
import { ChipSsoma, TIPOS_DOCUMENTO, NotaSsoma, abrirArchivoSsoma, subirArchivoSsoma, usePagina, Paginador, KpiSsoma, PanelFiltros } from './comun-ssoma'
import { LoadError, EmptyState } from '@/components/shared/misc'
import { Elegir } from './control-ssoma'
import { Tip } from '@/components/ui/primitives'

/**
 * «Documentos y vigencias» (SSOMA_07/08): SOAT, revisión técnica, póliza,
 * licencias y vencimientos de equipos, con versiones. Cargar una versión
 * nueva no otorga conformidad automática: cada versión se revisa
 * (Conforme / Observado, motivo obligatorio) y el historial se conserva.
 */
export function DocumentosSsoma({ filtroObjeto }: { filtroObjeto?: { vehicle_id?: string | null; equipment_id?: string | null } }) {
  const { service, role, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [f, setF] = React.useState({ q: '', crew: '', tipo: '', vigencia: '', revision: '' })
  const [aplicado, setAplicado] = React.useState(f)
  const [abierto, setAbierto] = React.useState('')
  const [nueva, setNueva] = React.useState<any | null>(null)
  const datos = useQuery({
    queryKey: ['ssoma-docs', service.id, aplicado],
    queryFn: async () => {
      const { data, error } = await sb.rpc('ssoma_documentos_lista' as any, {
        p_service: service.id, p_crew: aplicado.crew || null, p_tipo: aplicado.tipo || null, p_vigencia: aplicado.vigencia || null,
        p_revision: aplicado.revision || null, p_q: aplicado.q || null,
      } as any)
      if (error) throw error
      return data as any
    },
  })
  // Selector de cuadrillas con el alcance del rol (el Jefe, solo la suya)
  const cuadrillas = useCuadrillasDelAlcance('id, code, name')
  let filas = (datos.data?.filas ?? []) as any[]
  if (filtroObjeto) filas = filas.filter((x) => (filtroObjeto.vehicle_id && x.vehicle_id === filtroObjeto.vehicle_id) || (filtroObjeto.equipment_id && x.equipment_id === filtroObjeto.equipment_id))
  const pag = usePagina(filas)
  const k = datos.data?.kpis ?? {}
  // Lista desplegable del buscador: código, nombre y tipo de los documentos cargados
  const sugerencias = React.useMemo(() => {
    const fs: any[] = datos.data?.filas ?? []
    return sugerir(fs.map((x) => x.codigo), fs.map((x) => x.nombre), fs.map((x) => (TIPOS_DOCUMENTO as Record<string, string>)[x.tipo] ?? x.tipo))
  }, [datos.data])
  const puedeRevisar = ['ing_seguridad', 'admin'].includes(role)
  const refrescar = () => qc.invalidateQueries({ queryKey: ['ssoma-docs'] })
  const exportar = () => descargarExcel('Documentos_SSOMA', { titulo: 'SSOMA · Documentos y vigencias', servicio: service.name, periodo: fmtDate(new Date()), generadoPor: profile.full_name },
    [{ name: 'Documentos', columns: [
      { header: 'Código', key: 'codigo', width: 10 }, { header: 'Documento', key: 'nombre', width: 30 }, { header: 'Equipo/cuadrilla', key: 'crew_name', width: 22 },
      { header: 'Versión', key: 'ver', width: 8 }, { header: 'Vencimiento', key: 'vence', width: 12 }, { header: 'Vigencia', key: 'vigencia', width: 12 }, { header: 'Última revisión', key: 'rev', width: 14 },
    ], rows: filas.map((x) => ({ ...x, ver: `v${x.ultima?.version}`, vence: x.ultima?.vence_on ? fmtDate(x.ultima.vence_on) : 'No aplica', rev: x.ultima?.revision })) }])

  // Las mismas acciones en la tarjeta (celular) y en la tabla (escritorio)
  const verArchivo = (x: any) => abrirArchivoSsoma(x.ultima.archivo_path).catch((e) => toast.error(mensajeAmigable(e)))
  const puedeSubir = ['jefe_cuadrilla', 'admin', 'residente'].includes(role)
  const acciones = (x: any) => (
    <>
      <Button size="sm" variant="outline" disabled={!x.ultima?.archivo_path} onClick={() => verArchivo(x)}><Eye className="size-3.5" />Ver archivo</Button>
      <Button size="sm" variant="outline" onClick={() => setAbierto(x.id)}><Layers className="size-3.5" />Ver versiones</Button>
      {puedeRevisar && <Button size="sm" onClick={() => setAbierto(x.id)}><Pencil className="size-3.5" />Revisar</Button>}
      {puedeSubir && <Button size="sm" variant="outline" onClick={() => setNueva(x)}><Upload className="size-3.5" />Nueva versión</Button>}
    </>
  )
  // Escritorio (26/12): todo en una sola línea. La acción principal con su
  // texto; las demás como íconos con su nombre al pasar (y para lectores)
  const accionesEnLinea = (x: any) => {
    const sinArchivo = !x.ultima?.archivo_path
    return (
      <span className="flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
        {puedeRevisar && (
          <Button size="sm" className="h-8 px-3" onClick={() => setAbierto(x.id)}><Pencil className="size-3.5" />Revisar</Button>
        )}
        <Tip label={sinArchivo ? 'Sin archivo cargado' : 'Ver archivo'}>
          {/* El span deja ver el aviso aunque el botón esté desactivado */}
          <span className={cn('inline-flex', sinArchivo && 'cursor-not-allowed')}>
            <Button size="icon-sm" variant="outline" aria-label={sinArchivo ? 'Ver archivo (sin archivo cargado)' : 'Ver archivo'} disabled={sinArchivo}
              className={cn('size-8', sinArchivo && 'border-dashed bg-surface-subtle text-muted-foreground opacity-60')} onClick={() => verArchivo(x)}>
              <Eye className="size-4" />
            </Button>
          </span>
        </Tip>
        <Tip label="Ver versiones">
          <Button size="icon-sm" variant="outline" aria-label="Ver versiones" className="size-8" onClick={() => setAbierto(x.id)}><Layers className="size-4" /></Button>
        </Tip>
        {puedeSubir && (
          <Tip label="Subir nueva versión">
            <Button size="icon-sm" variant="outline" aria-label="Subir nueva versión" className="size-8" onClick={() => setNueva(x)}><Upload className="size-4" /></Button>
          </Tip>
        )}
      </span>
    )
  }

  return (
    <div className="space-y-4">
      {!filtroObjeto && (
        <StatStrip movil={2}>
          <KpiSsoma icono={FileText} valor={k.documentos} texto="Documentos" tono="info" cargando={datos.isLoading} />
          <KpiSsoma icono={Layers} valor={k.pendiente} texto="Pendiente de revisión" tono="ambar" cargando={datos.isLoading} />
          <KpiSsoma icono={Pencil} valor={k.observado} texto="Observado" tono="ambar" cargando={datos.isLoading} />
          <KpiSsoma icono={CheckCircle2} valor={k.conformes} texto="Conformes" tono="verde" cargando={datos.isLoading} />
        </StatStrip>
      )}
      {!filtroObjeto && (
        <PanelFiltros activos={[aplicado.q, aplicado.crew, aplicado.tipo, aplicado.vigencia, aplicado.revision].filter(Boolean).length}>
        <Card>
          <CardContent className="grid grid-cols-2 items-end gap-3 p-4 lg:flex lg:flex-nowrap">
            <div className="relative col-span-2 min-w-0 flex-1 lg:min-w-40"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && setAplicado(f)} placeholder="Buscar documento (código, nombre, tipo)..." sugerencias={sugerencias} className="pl-8" /></div>
            <Elegir etiqueta="Cuadrilla:" valor={f.crew} cambiar={(v) => setF({ ...f, crew: v })} todos="Todas" opciones={(cuadrillas.data ?? []).map((c) => [c.id, c.name])} />
            <Elegir etiqueta="Tipo:" valor={f.tipo} cambiar={(v) => setF({ ...f, tipo: v })} todos="Todos" opciones={Object.entries(TIPOS_DOCUMENTO)} />
            <Elegir etiqueta="Vigencia:" valor={f.vigencia} cambiar={(v) => setF({ ...f, vigencia: v })} todos="Todas" opciones={[['vigente', 'Vigente'], ['vencido', 'Vencido'], ['no_aplica', 'No aplica']]} />
            <Elegir etiqueta="Última revisión:" valor={f.revision} cambiar={(v) => setF({ ...f, revision: v })} todos="Todas" opciones={[['pendiente', 'Pendiente'], ['conforme', 'Conforme'], ['observado', 'Observado']]} />
            <Button className="shrink-0" onClick={() => setAplicado(f)}><Filter className="size-4" />Aplicar</Button>
            <SiPuede modulo="ssoma" accion="exportar"><Button variant="outline" className="shrink-0" onClick={exportar} disabled={!filas.length}><Download className="size-4" />Exportar</Button></SiPuede>
          </CardContent>
        </Card>
        </PanelFiltros>
      )}
      <Card>
        <CardContent className="overflow-x-auto p-0">
          {/* Rediseño UX (22/12): carga, error (p. ej. el 504 del servidor) y vacío se distinguen */}
          {datos.isLoading ? <div className="p-4"><SkeletonList rows={5} /></div> : datos.isError ? (
            <LoadError message={mensajeAmigable(datos.error)} onRetry={() => datos.refetch()} />
          ) : !filas.length ? (
            <EmptyState icon={FileText} title="Sin documentos" description="No hay documentos con estos filtros." className="py-10" />
          ) : (
            <>
            {/* Celular y tableta: una tarjeta por documento */}
            <ul className="divide-y divide-border lg:hidden">
              {pag.visibles.map((x) => (
                <li key={x.id} className="px-4 py-3.5">
                  <button type="button" onClick={() => setAbierto(abierto === x.id ? '' : x.id)} aria-expanded={abierto === x.id} className="flex w-full items-start gap-3 text-left">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-[14px] leading-snug font-semibold">{x.nombre}</p>
                      <p className="text-muted-foreground text-[13px]"><span className="font-mono">{x.codigo}</span> · {TIPOS_DOCUMENTO[x.tipo] ?? x.tipo} · {x.crew_name ?? 'Sin cuadrilla'}</p>
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span className="text-text-secondary font-mono text-[12px]">v{x.ultima?.version}</span>
                        <ChipSsoma estado={x.vigencia} /><ChipSsoma estado={x.ultima?.revision} />
                        <span className="text-muted-foreground text-[13px]">Vence: {x.ultima?.vence_on ? fmtDate(x.ultima.vence_on) : 'No aplica'}</span>
                      </p>
                    </div>
                    {abierto === x.id ? <ChevronDown className="text-muted-foreground mt-1 size-5 shrink-0" /> : <ChevronRight className="text-muted-foreground mt-1 size-5 shrink-0" />}
                  </button>
                  <div className="mt-3 flex flex-wrap gap-2">{acciones(x)}</div>
                  {abierto === x.id && <div className="bg-surface-subtle -mx-4 mt-3 border-t border-border px-4 py-3"><PanelDocumento doc={x} puedeRevisar={puedeRevisar} alCambiar={refrescar} /></div>}
                </li>
              ))}
            </ul>
            <Table className="hidden text-[13px] lg:table">
              <TableHeader><TableRow className="hover:bg-transparent">
                <TableHead className="w-8" />{['Documento', 'Equipo/cuadrilla', 'Versión', 'Vencimiento', 'Vigencia', 'Última revisión', 'Acciones'].map((t) => <TableHead key={t} className={t === 'Acciones' ? 'text-right' : undefined}>{t}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>
                {pag.visibles.map((x) => (
                  <React.Fragment key={x.id}>
                    <TableRow data-state={abierto === x.id ? 'selected' : undefined}>
                      <TableCell className="pr-0 pl-2"><button onClick={() => setAbierto(abierto === x.id ? '' : x.id)} aria-label={abierto === x.id ? 'Plegar' : 'Desplegar'} aria-expanded={abierto === x.id} className="hover:bg-surface-subtle flex size-8 items-center justify-center rounded-md">{abierto === x.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button></TableCell>
                      <TableCell><span className="font-semibold">{x.nombre}</span><span className="text-muted-foreground block text-[12px]"><span className="font-mono">{x.codigo}</span> · {TIPOS_DOCUMENTO[x.tipo] ?? x.tipo}</span></TableCell>
                      <TableCell>{x.crew_name ?? '—'}</TableCell>
                      <TableCell className="font-mono">v{x.ultima?.version}</TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">{x.ultima?.vence_on ? fmtDate(x.ultima.vence_on) : 'No aplica'}</TableCell>
                      <TableCell><ChipSsoma estado={x.vigencia} /></TableCell>
                      <TableCell><ChipSsoma estado={x.ultima?.revision} /></TableCell>
                      <TableCell className="w-px">{accionesEnLinea(x)}</TableCell>
                    </TableRow>
                    {abierto === x.id && (
                      <TableRow className="hover:bg-transparent"><TableCell colSpan={8} className="bg-surface-subtle px-4 py-3"><PanelDocumento doc={x} puedeRevisar={puedeRevisar} alCambiar={refrescar} /></TableCell></TableRow>
                    )}
                  </React.Fragment>
                ))}
              </TableBody>
            </Table>
            </>
          )}
          <Paginador p={pag} />
          <p className="text-muted-foreground border-t border-border px-3 py-2 text-[12px]">{fmtNumber(filas.length)} documentos</p>
        </CardContent>
      </Card>
      {nueva && <NuevaVersion doc={nueva} cerrar={() => setNueva(null)} alGuardar={() => { setNueva(null); refrescar() }} />}
    </div>
  )
}

function PanelDocumento({ doc, puedeRevisar, alCambiar }: { doc: any; puedeRevisar: boolean; alCambiar: () => void }) {
  const sb = React.useMemo(() => createClient(), [])
  const [resultado, setResultado] = React.useState('')
  const [motivo, setMotivo] = React.useState('')
  const [ocupado, setOcupado] = React.useState(false)
  // La revisión va sobre la versión que se está viendo (por defecto, la última)
  const versiones = [...((doc.versiones ?? []) as any[])].sort((a, b) => b.version - a.version)
  const [verId, setVerId] = React.useState<string>(doc.ultima?.id ?? versiones[0]?.id ?? '')
  const u = versiones.find((v) => v.id === verId) ?? doc.ultima ?? {}
  const esUltima = !versiones.length || u.version === versiones[0]?.version
  const borr = useQuery({
    queryKey: ['ssoma-borrador', 'documento', doc.id, verId],
    enabled: puedeRevisar && !!verId,
    queryFn: async () => ((await sb.rpc('ssoma_borrador' as any, { p_objeto_tipo: 'documento', p_objeto_id: doc.id, p_version: verId } as any)).data ?? null) as any,
  })
  React.useEffect(() => { setResultado(borr.data?.resultado ?? ''); setMotivo(borr.data?.motivo ?? '') }, [borr.data, verId])
  const revisar = async (borrador: boolean) => {
    setOcupado(true)
    const { error } = await sb.rpc('ssoma_revisar' as any, { p_objeto_tipo: 'documento', p_objeto_id: doc.id, p_resultado: resultado || null, p_motivo: motivo, p_borrador: borrador, p_version: u.id ?? null } as any)
    setOcupado(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success(borrador ? 'Borrador de revisión guardado' : `Revisión registrada en v${u.version}`)
    if (!borrador) { setResultado(''); setMotivo('') }
    alCambiar()
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-2 text-[13px]">
        <p className="flex items-center gap-2 font-semibold"><FileText className="size-4" />{doc.nombre} · versión {u.version}</p>
        <p className="text-muted-foreground flex flex-wrap gap-3"><span><Calendar className="mr-1 inline size-3.5" />Cargado el {fmtDate(u.cargado_at)}</span><span><User className="mr-1 inline size-3.5" />Por: {u.cargado_por ?? '—'}</span></p>
        <dl className="divide-border border-border bg-card divide-y rounded-md border">
          <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-text-secondary">Vigencia</dt><dd><ChipSsoma estado={doc.vigencia === 'vencido' ? 'vencido' : doc.vigencia === 'vigente' ? 'vigente' : 'no_aplica'} /></dd></div>
          <div className="flex items-start justify-between gap-3 px-3 py-2"><dt className="text-text-secondary">Revisión</dt><dd className="text-right"><ChipSsoma estado={u.revision === 'conforme' ? 'conforme' : u.revision === 'observado' ? 'observado' : 'pendiente'} />{u.motivo && <span className="text-muted-foreground mt-1 block text-[12px]">{u.motivo}</span>}</dd></div>
        </dl>
        {puedeRevisar ? (
          <>
            {!esUltima && <NotaSsoma>Revisas la versión v{u.version} (hay una más reciente). Su fecha no cambia la aptitud del vehículo o equipo: rige la última versión.</NotaSsoma>}
            {borr.data && <NotaSsoma tono="ambar">Borrador recuperado del {fmtDateTime(borr.data.cuando)}.</NotaSsoma>}
            <p className="font-medium">Resultado <span className="text-destructive">*</span></p>
            <div className="flex gap-2">
              {(['conforme', 'observado'] as const).map((r) => (
                <label key={r} className={cn('bg-card flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 transition-colors lg:min-h-9',
                  resultado === r ? 'border-primary bg-info-bg font-medium' : 'border-border-strong hover:bg-surface-subtle')}>
                  <input type="radio" name={`res-${doc.id}`} checked={resultado === r} onChange={() => setResultado(r)} />{r === 'conforme' ? 'Conforme' : 'Observado'}
                </label>
              ))}
            </div>
            <label className="block space-y-1"><span className="font-medium">Motivo de revisión <span className="text-destructive">*</span></span>
              <Textarea rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ingrese el motivo de la revisión..." /></label>
            <NotaSsoma>La carga de una nueva versión no otorga conformidad automática.</NotaSsoma>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => revisar(true)} loading={ocupado}><Save className="size-4" />Guardar borrador</Button>
              <Button onClick={() => revisar(false)} loading={ocupado} disabled={!resultado || !motivo.trim()}><CheckCircle2 className="size-4" />Registrar revisión</Button>
            </div>
          </>
        ) : <NotaSsoma>La revisión la registra el Encargado SSOMA. La carga de una nueva versión no otorga conformidad automática.</NotaSsoma>}
      </div>
      <div className="text-[13px]">
        <p className="mb-2 flex items-center gap-2 font-semibold"><Layers className="size-4" />Historial de versiones</p>
        <div className="overflow-x-auto">
        <Table className="bg-card min-w-[30rem] rounded-md border border-border">
          <TableHeader><TableRow className="hover:bg-transparent"><TableHead>Versión</TableHead><TableHead>Estado</TableHead><TableHead>Vencimiento</TableHead><TableHead>Última revisión</TableHead><TableHead className="bg-surface-subtle sticky right-0 z-10 text-right shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">Acciones</TableHead></TableRow></TableHeader>
          <TableBody>
            {(doc.versiones as any[]).map((v) => (
              <TableRow key={v.id} className="group" data-state={v.id === u.id ? 'selected' : undefined}>
                <TableCell className="font-mono">v{v.version}</TableCell>
                <TableCell><ChipSsoma estado={!v.vence_on ? 'no_aplica' : v.vence_on < new Date().toISOString().slice(0, 10) ? 'vencido' : 'vigente'} /></TableCell>
                <TableCell className="tabular-nums">{v.vence_on ? fmtDate(v.vence_on) : '—'}</TableCell>
                <TableCell><ChipSsoma estado={v.revision} /></TableCell>
                {/* Acciones en una línea, fijas a la derecha: el ícono del archivo con su nombre al pasar y la revisión compacta */}
                <TableCell className={cn('sticky right-0 z-[1] text-right shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)] group-hover:bg-surface-subtle', v.id === u.id ? 'bg-surface-subtle' : 'bg-card')}>
                  <span className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                    <Tip label={v.archivo_path ? 'Ver archivo' : 'Sin archivo cargado'}>
                      <span className="inline-flex">
                        <Button size="icon-sm" variant="outline" aria-label="Ver archivo" disabled={!v.archivo_path}
                          className={cn(!v.archivo_path && 'border-dashed')}
                          onClick={() => abrirArchivoSsoma(v.archivo_path).catch((e) => toast.error(mensajeAmigable(e)))}><Eye className="size-3.5" /></Button>
                      </span>
                    </Tip>
                    {puedeRevisar && (v.id === u.id
                      ? <span className="bg-info-bg text-info-ink border-info-border inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-semibold whitespace-nowrap"><Pencil className="size-3.5" />En revisión</span>
                      : <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => setVerId(v.id)}><Pencil className="size-3.5" />Revisar</Button>)}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
        {(doc.versiones as any[]).some((v) => !v.archivo_path) && <p className="text-muted-foreground mt-2 text-[12px]">Las versiones sin archivo son fechas registradas antes del control de versiones.</p>}
      </div>
    </div>
  )
}

function NuevaVersion({ doc, cerrar, alGuardar }: { doc: any; cerrar: () => void; alGuardar: () => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [archivo, setArchivo] = React.useState<File | null>(null)
  const [vence, setVence] = React.useState('')
  const [nota, setNota] = React.useState('')
  const [ocupado, setOcupado] = React.useState(false)
  const guardar = async () => {
    if (!archivo) return
    setOcupado(true)
    try {
      const ruta = await subirArchivoSsoma(service.id, `documentos/${doc.id}`, archivo)
      const { data, error } = await sb.rpc('ssoma_documento_version' as any, { p_documento: doc.id, p_vence: vence || null, p_archivo_path: ruta, p_archivo_nombre: archivo.name, p_nota: nota || null } as any)
      if (error) throw error
      toast.success(`Versión v${(data as any).version} cargada`, { description: 'Queda pendiente de revisión SSOMA.' })
      alGuardar()
    } catch (e) { toast.error(mensajeAmigable(e)) } finally { setOcupado(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nueva versión · {doc.nombre}</DialogTitle>
          <DialogDescription>La versión anterior se conserva en el historial. Cargar no otorga conformidad: SSOMA la revisa.</DialogDescription></DialogHeader>
        <div className="space-y-3 text-[13px]">
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            className="file:bg-card file:text-foreground file:border-border-strong w-full text-[13px] file:mr-3 file:min-h-11 file:rounded-md file:border file:px-4 file:font-medium lg:file:min-h-9" />
          {doc.tipo !== 'otro' && <label className="block"><span className="text-muted-foreground text-[12px]">Vence</span><Input type="date" value={vence} onChange={(e) => setVence(e.target.value)} /></label>}
          <Input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional)" />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={cerrar}>Cancelar</Button><Button onClick={guardar} loading={ocupado} disabled={!archivo}><Upload className="size-4" />Cargar versión</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

