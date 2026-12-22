'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Info, FileText, History, CheckCircle2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { etiquetaPlazo } from '@/lib/hooks/use-plazos-pci'
import { cn, fmtDate, fmtDateTime, fmtNumber } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { leerPlazosDelOficio, numeroDePci, pciDelNombre, type PlazosDelOficio } from '@/lib/oficio-plazos'

/**
 * «Configuración de plazos» (maquetas 06/07 IMPORTACION_PLAZOS; guía 3.2).
 *
 * Dos modos y nunca mezclados en silencio:
 *   · Fechas oficiales directas: la fecha de cada plazo tal como la trae el
 *     oficio. No pide fecha base ni regla; pide la casilla «He contrastado
 *     las fechas con el oficio».
 *   · Calcular vencimientos: fecha base + N días.
 * Cada cambio es una versión con motivo (la primera, al importar, no lo
 * pide). Los ítems ya atendidos conservan su vencimiento.
 */
export type ModoPlazos = 'oficiales' | 'calculo'
export interface ValorPlazos {
  modo: ModoPlazos; fechas: Record<string, string>; fechaBase: string; contrastado: boolean; motivo: string
  /** Ronda 6 (PCI-01): de dónde salieron las fechas, para el historial */
  origen?: string
  /** El N° de PCI que nombra el oficio leído (el servidor rechaza si no es el del PCI) */
  oficioPci?: string | null
}
export interface MetaOficio { origen: string; oficioPci: string | null }
export interface PlazoItems { plazo: number; items: number; vencimiento?: string | null; regla?: string | null; difiere?: boolean; vencidos?: number; fechas_distintas?: number }

function masDias(iso: string, dias: number): string {
  if (!iso) return ''
  const d = new Date(iso + 'T12:00:00Z')
  return new Date(d.getTime() + dias * 86400000).toISOString().slice(0, 10)
}

/** El motivo de que todavía no se pueda confirmar, o null si está listo. */
export function faltaEnPlazos(v: ValorPlazos, plazos: PlazoItems[], pideMotivo: boolean): string | null {
  if (v.modo === 'oficiales') {
    const sin = plazos.filter((p) => !v.fechas[String(p.plazo)])
    if (sin.length) return `Falta la fecha oficial de ${sin.map((p) => etiquetaPlazo(p.plazo)).join(', ')}`
    if (!v.contrastado) return 'Marca «He contrastado las fechas con el oficio»'
  } else if (!v.fechaBase) return 'Indica la fecha base del cálculo'
  if (pideMotivo && !v.motivo.trim()) return 'Escribe el motivo del cambio de plazos'
  return null
}

export function FormularioPlazos({ valor, cambiar, plazos, pideMotivo, archivoOficio, pciCodigo, alLeerArchivo }: {
  valor: ValorPlazos; cambiar: (v: ValorPlazos) => void; plazos: PlazoItems[]; pideMotivo: boolean
  /** El oficio ya adjuntado (paso Archivo de la importación) */
  archivoOficio?: File | null
  /** El PCI destino, para avisar si el oficio es de otro */
  pciCodigo?: string | null
  /** El PDF que se leyó: la importación lo adjunta al PCI como oficio */
  alLeerArchivo?: (f: File) => void
}) {
  const fijar = (c: Partial<ValorPlazos>) => cambiar({ ...valor, ...c })
  const total = plazos.reduce((s, p) => s + p.items, 0)
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {([['oficiales', 'Fechas oficiales directas'], ['calculo', 'Calcular vencimientos']] as const).map(([k, t]) => (
          <label key={k} className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px]',
            valor.modo === k ? 'border-primary bg-info-bg font-semibold' : 'border-border')}>
            <input type="radio" name="modo-plazos" checked={valor.modo === k} onChange={() => fijar({ modo: k })} className="size-4" />
            {t}
          </label>
        ))}
      </div>
      {valor.modo === 'oficiales' ? (
        <>
          <p className="bg-info-bg text-info-ink flex items-center gap-2 rounded-md px-3 py-2 text-[13px]">
            <Info className="size-4 shrink-0" />No se requiere fecha base ni regla para fechas oficiales confirmadas.
          </p>
          <label className={cn('flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px]', valor.contrastado ? 'bg-success-bg' : 'bg-surface-subtle')}>
            <input type="checkbox" checked={valor.contrastado} onChange={(e) => fijar({ contrastado: e.target.checked })} className="size-4" />
            He contrastado las fechas con el oficio.
          </label>
          <LectorDeOficio archivoOficio={archivoOficio} pciCodigo={pciCodigo} plazos={plazos} alLeerArchivo={alLeerArchivo}
            alLeer={(f, meta) => fijar({ fechas: { ...valor.fechas, ...f }, contrastado: false, origen: meta.origen, oficioPci: meta.oficioPci })} />
        </>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs"><span className="text-muted-foreground block">Fecha base *</span>
            <Input type="date" value={valor.fechaBase} onChange={(e) => fijar({ fechaBase: e.target.value })} className="h-9" /></label>
          <p className="text-muted-foreground flex-1 text-xs">Regla: vence la fecha base + N días del plazo (el día 1 es el siguiente a la fecha base).</p>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-border">
        <p className="bg-surface-subtle flex items-center gap-2 px-3 py-2 text-[13px] font-semibold">
          <FileText className="size-3.5" />{valor.modo === 'oficiales' ? 'Fechas del oficio' : 'Vencimientos calculados'}
        </p>
        <table className="w-full text-[13px]">
          <thead className="text-muted-foreground text-xs"><tr>
            <th className="px-3 py-1.5 text-left font-medium">Plazo</th><th className="text-center font-medium">Ítems</th>
            <th className="px-3 text-center font-medium">Vencimiento</th>
          </tr></thead>
          <tbody>
            {plazos.map((p) => (
              <tr key={p.plazo} className="border-t border-border">
                <td className="px-3 py-1.5"><CalendarClock className="text-muted-foreground mr-1 inline size-3.5" />{etiquetaPlazo(p.plazo)}</td>
                <td className="text-center tabular-nums">{fmtNumber(p.items)}</td>
                <td className="px-3 py-1 text-center">
                  {valor.modo === 'oficiales' ? (
                    <Input type="date" aria-label={`Vencimiento ${etiquetaPlazo(p.plazo)}`} value={valor.fechas[String(p.plazo)] ?? ''}
                      onChange={(e) => fijar({ fechas: { ...valor.fechas, [String(p.plazo)]: e.target.value }, contrastado: false,
                        origen: !valor.origen ? 'Ingreso manual' : /ajuste manual|^Ingreso manual/.test(valor.origen) ? valor.origen : `${valor.origen} · con ajuste manual` })} className="mx-auto h-8 w-40" />
                  ) : <span className="tabular-nums">{valor.fechaBase ? fmtDate(masDias(valor.fechaBase, p.plazo)) : '—'}</span>}
                </td>
              </tr>
            ))}
            <tr className="bg-surface-subtle border-t border-border font-semibold">
              <td className="px-3 py-1.5">Total</td><td className="text-center tabular-nums">{fmtNumber(total)}</td><td />
            </tr>
          </tbody>
        </table>
      </div>
      {pideMotivo && (
        <label className="block space-y-1 text-xs">
          <span className="font-medium">Motivo del cambio *</span>
          <Textarea rows={2} maxLength={250} value={valor.motivo} onChange={(e) => fijar({ motivo: e.target.value })}
            placeholder="Ej.: oficio corregido por COVINCA" />
        </label>
      )}
    </div>
  )
}

export async function guardarPlazos(sb: ReturnType<typeof createClient>, pciId: string, v: ValorPlazos) {
  const { data, error } = await sb.rpc('pci_configurar_plazos', {
    p_pci: pciId, p_modo: v.modo,
    p_fechas: v.modo === 'oficiales' ? Object.fromEntries(Object.entries(v.fechas).filter(([, x]) => x)) : {},
    p_fecha_base: v.modo === 'calculo' ? v.fechaBase : null, p_motivo: v.motivo.trim() || null, p_contrastado: v.contrastado,
    p_origen: v.modo === 'calculo' ? 'Cálculo desde la fecha base' : (v.origen || 'Ingreso manual'),
    p_oficio_pci: v.modo === 'oficiales' ? (v.oficioPci ?? null) : null,
  } as any)
  if (error) throw error
  return data as any
}

/** La tarjeta de plazos del PCI: lo vigente, cambiarlo como versión nueva y el historial. */
export function PlazosDelPci({ pciId, editable, alGuardar }: { pciId: string; editable: boolean; alGuardar?: () => void }) {
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [vista, setVista] = React.useState<'vigente' | 'editar' | 'historial'>('vigente')
  const [valor, setValor] = React.useState<ValorPlazos | null>(null)
  const [guardando, setGuardando] = React.useState(false)
  const r = useQuery({
    queryKey: ['pci-plazos', pciId],
    queryFn: async () => {
      const { data, error } = await sb.rpc('pci_plazos_resumen', { p_pci: pciId } as any)
      if (error) throw error
      return data as any
    },
  })
  const d = r.data
  if (!d) return null
  const plazos: PlazoItems[] = d.plazos ?? []
  const editar = () => {
    setValor({
      modo: d.modo, fechaBase: d.fecha_base ?? '', contrastado: false, motivo: '',
      fechas: Object.fromEntries(plazos.map((p) => [String(p.plazo), p.vencimiento ?? ''])),
    })
    setVista('editar')
  }
  const falta = valor ? faltaEnPlazos(valor, plazos, d.version >= 1) : null
  const guardar = async () => {
    if (!valor) return
    setGuardando(true)
    try {
      const x = await guardarPlazos(sb, pciId, valor)
      toast.success(`Plazos guardados como versión v${x.version}`, { description: `${x.items} ${x.items === 1 ? 'ítem abierto actualizado' : 'ítems abiertos actualizados'}; lo atendido conserva su vencimiento.` })
      setVista('vigente')
      qc.invalidateQueries({ queryKey: ['pci-plazos', pciId] })
      alGuardar?.()
    } catch (e) { toast.error(mensajeAmigable(e)) } finally { setGuardando(false) }
  }

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm"><CalendarClock className="size-4" />Plazos del PCI
            <Badge variant="info">v{d.version}</Badge>
            <Badge variant="outline">{d.modo === 'oficiales' ? 'Fechas oficiales directas' : 'Calculados'}</Badge>
          </CardTitle>
          <CardDescription className="text-xs">
            {d.modo === 'oficiales'
              ? `Fechas del oficio${d.contrastado_at ? ` · contrastadas el ${fmtDate(d.contrastado_at)}` : ''}.`
              : `Fecha base ${fmtDate(d.fecha_base)} + N días.`}
          </CardDescription>
        </div>
        <div className="bg-surface-subtle border-border inline-flex gap-0.5 rounded-md border p-0.5">
          {([['vigente', 'Vigente'], ['historial', `Historial (${(d.versiones ?? []).length})`]] as const).map(([k, t]) => (
            <button key={k} onClick={() => setVista(k)} className={cn('rounded-sm border px-3 py-1 text-[13px] font-medium',
              vista === k ? 'bg-card border-border-strong text-foreground' : 'text-text-secondary border-transparent')}>{t}</button>
          ))}
          {editable && <button onClick={editar} className={cn('rounded-sm border px-3 py-1 text-[13px] font-medium',
            vista === 'editar' ? 'bg-card border-border-strong text-foreground' : 'text-text-secondary border-transparent')}>Cambiar plazos</button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {vista === 'vigente' && (
          <div className="flex flex-wrap gap-2">
            {plazos.map((p) => (
              <div key={p.plazo} className="rounded-lg border border-border px-3 py-2 text-[13px]">
                <p className="font-semibold">{etiquetaPlazo(p.plazo)} · {fmtNumber(p.items)} ítems</p>
                <p className="text-muted-foreground">Vence {fmtDate(p.vencimiento)}{(p.fechas_distintas ?? 1) > 1 ? ' (la más frecuente)' : ''}</p>
                {!!p.vencidos && <p className="text-destructive text-xs">{fmtNumber(p.vencidos)} abiertos ya vencidos</p>}
                {p.difiere && <p className="text-warning-ink text-xs" title="La fecha guardada en los ítems es la que usan todos los roles y la app">La regla daría {fmtDate(p.regla)}; contrasta con el oficio</p>}
              </div>
            ))}
            {!plazos.length && <p className="text-muted-foreground text-[13px]">El PCI aún no tiene ítems.</p>}
          </div>
        )}
        {vista === 'editar' && valor && (
          <>
            <FormularioPlazos valor={valor} cambiar={setValor} plazos={plazos} pideMotivo={d.version >= 1} pciCodigo={d.codigo} />
            <p className="text-warning-ink flex items-center gap-2 text-xs"><TriangleAlert className="size-3.5" />
              Solo se recalculan los ítems abiertos; lo atendido conserva su vencimiento. Queda como versión v{d.version + 1}.</p>
            <div className="flex items-center justify-end gap-2">
              {falta && <span className="text-muted-foreground text-xs">{falta}</span>}
              <Button variant="outline" onClick={() => setVista('vigente')}>Cancelar</Button>
              <Button onClick={guardar} loading={guardando} disabled={!!falta}><CheckCircle2 className="size-4" />Guardar versión v{d.version + 1}</Button>
            </div>
          </>
        )}
        {vista === 'historial' && (
          <ul className="space-y-2">
            {(d.versiones as any[]).map((v) => (
              <li key={v.version} className="rounded-lg border border-border px-3 py-2 text-[13px]">
                <p className="flex flex-wrap items-center gap-2"><History className="text-muted-foreground size-3.5" />
                  <strong>v{v.version}</strong>
                  <Badge variant="outline">{v.modo === 'oficiales' ? 'Fechas oficiales' : `Cálculo desde ${fmtDate(v.fecha_base)}`}</Badge>
                  <span className="text-muted-foreground">{v.quien ?? 'Sistema'} · {fmtDateTime(v.cuando)}</span>
                  {v.items > 0 && <span className="text-muted-foreground">· {v.items} ítems actualizados</span>}
                </p>
                <p className="text-muted-foreground mt-0.5">
                  {Object.entries(v.vencimientos ?? {}).sort(([a], [b]) => Number(a) - Number(b)).map(([k, f]) => `${etiquetaPlazo(Number(k))}: ${fmtDate(String(f))}`).join(' · ') || '—'}
                </p>
                {v.origen && <p className="text-muted-foreground mt-0.5">Origen de las fechas: {v.origen}</p>}
                {v.motivo && <p className="mt-0.5">Motivo: {v.motivo}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Ronda 5 (pedido de Elvis, 30/11): las fechas del oficio se leen del PDF,
 * de un .txt o del texto pegado, y llenan la tabla. La casilla «He
 * contrastado» queda desmarcada: la confirma la persona, no el sistema.
 *
 * Ronda 6 (PCI-01): si el oficio (su texto o el nombre del archivo) es de
 * otro PCI, las fechas NO se aplican y se muestran ambos números; las
 * vigentes no cambian. Un PDF escaneado sin texto no propone fechas: se
 * escriben a mano y el historial lo registra como ingreso manual.
 */
type Lectura = PlazosDelOficio & { origen: string; pciLeido: string | null; bloqueado: boolean }
function LectorDeOficio({ archivoOficio, pciCodigo, plazos, alLeer, alLeerArchivo }: {
  archivoOficio?: File | null; pciCodigo?: string | null; plazos: PlazoItems[]
  alLeer: (fechas: Record<string, string>, meta: MetaOficio) => void
  alLeerArchivo?: (f: File) => void
}) {
  const [leyendo, setLeyendo] = React.useState(false)
  const [pegar, setPegar] = React.useState(false)
  const [texto, setTexto] = React.useState('')
  const [leido, setLeido] = React.useState<Lectura | null>(null)
  const [sinTexto, setSinTexto] = React.useState<string | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const delPci = numeroDePci(pciCodigo)
  /** true si se aplicaron las fechas */
  const aplicar = (r: PlazosDelOficio, origen: string, nombreArchivo?: string): boolean => {
    setSinTexto(null)
    const pciLeido = r.pci ?? (nombreArchivo ? pciDelNombre(nombreArchivo) : null)
    if (pciLeido && delPci && pciLeido !== delPci) {
      setLeido({ ...r, origen, pciLeido, bloqueado: true })
      toast.error(`El oficio es del PCI N° ${pciLeido.padStart(3, '0')}, no del ${pciCodigo}`, { description: 'No se aplicó ninguna fecha; las vigentes no cambian.' })
      return false
    }
    const usados = Object.fromEntries(Object.entries(r.fechas).filter(([k]) => plazos.some((p) => String(p.plazo) === k)))
    if (!Object.keys(usados).length) { toast.error('El oficio no trae fechas para los plazos de este PCI'); return false }
    alLeer(usados, { origen: `${pciLeido ? `Oficio PCI N° ${pciLeido.padStart(3, '0')}` : 'Oficio sin N° de PCI'} · ${origen}`, oficioPci: pciLeido })
    setLeido({ ...r, origen, pciLeido, bloqueado: false })
    toast.success(`${Object.keys(usados).length} fechas leídas del oficio`, { description: 'Revísalas y marca «He contrastado las fechas con el oficio».' })
    return true
  }
  const leerArchivo = async (f: File) => {
    setLeyendo(true)
    try {
      const fd = new FormData(); fd.append('archivo', f)
      const res = await fetch('/api/oficio-plazos', { method: 'POST', body: fd })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (j.codigo === 'sin_texto') {
          // PDF escaneado: no se asume ninguna fecha; la persona las escribe y queda registrado
          setLeido(null); setSinTexto(f.name)
          alLeer({}, { origen: `Ingreso manual · PDF sin texto legible (${f.name})`, oficioPci: pciDelNombre(f.name) && delPci && pciDelNombre(f.name) !== delPci ? null : pciDelNombre(f.name) })
          if (/\.pdf$/i.test(f.name) && !(pciDelNombre(f.name) && delPci && pciDelNombre(f.name) !== delPci)) alLeerArchivo?.(f)
          return
        }
        toast.error(j.error ?? 'No se pudo leer el oficio'); return
      }
      const ok = aplicar(j, f.name, f.name)
      if (ok && (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name))) alLeerArchivo?.(f)
    } catch (e) { toast.error(mensajeAmigable(e, 'No se pudo leer el oficio')) } finally { setLeyendo(false) }
  }
  const faltan = leido && !leido.bloqueado ? plazos.filter((p) => !leido.fechas[String(p.plazo)]) : []
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-border p-3 text-[13px]">
      <p className="font-semibold">Leer las fechas del oficio{pciCodigo ? <span className="text-muted-foreground font-normal"> · destino {pciCodigo}</span> : null}</p>
      <div className="flex flex-wrap gap-2">
        {archivoOficio && <Button size="sm" variant="outline" loading={leyendo} onClick={() => void leerArchivo(archivoOficio)}><FileText className="size-3.5" />Del oficio adjunto ({archivoOficio.name})</Button>}
        <Button size="sm" variant="outline" loading={leyendo && !archivoOficio} onClick={() => inputRef.current?.click()}><FileText className="size-3.5" />Subir oficio (PDF o .txt)</Button>
        <Button size="sm" variant="outline" onClick={() => setPegar(!pegar)}>Pegar el texto</Button>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf,text/plain,.txt" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void leerArchivo(f); e.target.value = '' }} />
      </div>
      {pegar && (
        <div className="space-y-1.5">
          <Textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={'PCI N°090 — Día 1 : martes, 1 de Diciembre de 2026 — Día 7 : lunes, 7 de Diciembre de 2026'} />
          <Button size="sm" disabled={!texto.trim()} onClick={() => aplicar(leerPlazosDelOficio(texto), 'texto pegado')}>Leer fechas</Button>
        </div>
      )}
      {sinTexto && (
        <div role="alert" className="bg-warning-bg text-warning-ink space-y-0.5 rounded-md px-3 py-2">
          <p className="flex items-center gap-1.5 font-semibold"><TriangleAlert className="size-3.5" />{sinTexto} no tiene texto legible (parece escaneado).</p>
          <p className="text-foreground">No se asumió ninguna fecha. Escribe cada vencimiento tal como figura en el oficio y marca «He contrastado»: el historial lo registrará como <strong>ingreso manual</strong>.</p>
        </div>
      )}
      {leido?.bloqueado && (
        <div role="alert" className="bg-danger-bg text-danger-ink space-y-1 rounded-md px-3 py-2">
          <p className="flex items-center gap-1.5 font-semibold"><TriangleAlert className="size-3.5" />Oficio de otro PCI: no se aplicaron las fechas.</p>
          <p className="text-foreground">El oficio ({leido.origen}) es del <strong>PCI N° {leido.pciLeido!.padStart(3, '0')}</strong>; el PCI abierto es <strong>{pciCodigo}</strong> (N° {delPci!.padStart(3, '0')}). Las fechas vigentes no cambiaron. Sube el oficio del {pciCodigo} o, si el número del destino está mal, corrígelo antes de leer.</p>
        </div>
      )}
      {leido && !leido.bloqueado && (
        <div className="space-y-1">
          <p className="text-success-ink flex items-center gap-1.5"><CheckCircle2 className="size-3.5" />Leído de {leido.origen}{leido.pciLeido ? ` · PCI N° ${leido.pciLeido.padStart(3, '0')}` : ''}{pciCodigo && leido.pciLeido ? ` = ${pciCodigo}` : ''}:</p>
          <ul className="text-muted-foreground ml-5 list-disc">{leido.lineas.map((l) => <li key={l.plazo}>{etiquetaPlazo(l.plazo)} → {new Date(l.fecha + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</li>)}</ul>
          {!leido.pciLeido && <p className="text-warning-ink flex items-center gap-1.5"><TriangleAlert className="size-3.5" />El oficio no indica el número de PCI: confirma que corresponde al {pciCodigo ?? 'PCI destino'} antes de marcar «He contrastado».</p>}
          {faltan.length > 0 && <p className="text-warning-ink flex items-center gap-1.5"><TriangleAlert className="size-3.5" />El oficio no trae fecha para {faltan.map((p) => etiquetaPlazo(p.plazo)).join(', ')}: complétala a mano.</p>}
        </div>
      )}
    </div>
  )
}
