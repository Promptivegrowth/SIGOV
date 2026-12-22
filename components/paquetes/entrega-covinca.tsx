'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, ArrowRight, HardDrive, Info } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Checkbox, Progress } from '@/components/ui/primitives'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { armarEstructuraCovinca, estimarFotos, type AvanceCovinca, type RamasCovinca } from '@/lib/estructura-covinca'
import { RAIZ, carpetaCuadrilla, codigoCuadrilla, carpetaPci, carpetaPlazo } from '@/lib/covinca'
import { mensajeAmigable } from '@/lib/errores'
import { cn, fmtDate } from '@/lib/utils'
import { Chip, Rotulo, ArbolZip } from './descarga-ui'

const TODAS = '__todas__'

/** Las ramas del ZIP, agrupadas como las lee el Visor: fotos, reportes y SSOMA, formatos. */
const GRUPOS: { titulo: string; ramas: { clave: keyof RamasCovinca; titulo: string; detalle: string }[] }[] = [
  {
    titulo: 'Fotos',
    ramas: [
      { clave: 'pci', titulo: 'Fotos PCI por plazo e ítem', detalle: 'PCI › plazo › ítem, con ITEM_n(1) Antes, (2) Durante y (3) Después' },
      { clave: 'rutinario', titulo: 'Panel diario por cuadrilla', detalle: 'Todas las fotos del día de cada cuadrilla, también las de PCI' },
      { clave: 'niveles', titulo: 'Niveles de servicio', detalle: 'Las mismas fotos, por sector y actividad' },
    ],
  },
  {
    titulo: 'Reportes y SSOMA',
    ramas: [
      { clave: 'reportes', titulo: 'Reportes diarios en PDF', detalle: 'Un PDF por día y cuadrilla' },
      { clave: 'documentos', titulo: 'ATS, charla y checklist vehicular', detalle: 'Las fotos de los documentos del día' },
    ],
  },
  {
    titulo: 'Formatos',
    ramas: [
      { clave: 'programacion', titulo: 'Programación semanal (PS-ST04)', detalle: 'Actividades y recursos por cuadrilla y semana' },
      { clave: 'materiales', titulo: 'Seguimiento diario de materiales (Formato 8)', detalle: 'Uno por mes, para todas las cuadrillas' },
    ],
  },
]

/** Primer y último día de un mes AAAA-MM, o de una de sus quincenas. */
function rangoDelMes(mes: string, parte: Periodo = 'mes') {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const [d1, d2] = parte === 'q1' ? [1, 15] : parte === 'q2' ? [16, ultimo] : [1, ultimo]
  const dd = (d: number) => String(d).padStart(2, '0')
  return { desde: `${mes}-${dd(d1)}`, hasta: `${mes}-${dd(d2)}` }
}

type Periodo = 'mes' | 'q1' | 'q2'

const PERIODOS: { v: Periodo; t: string }[] = [
  { v: 'mes', t: 'Mes completo' },
  { v: 'q1', t: 'Del 1 al 15' },
  { v: 'q2', t: 'Del 16 a fin de mes' },
]

/** Desde aquí el navegador puede quedarse sin memoria al armar el ZIP. */
const LIMITE_RECOMENDADO = 1.5e9

const gb = (b: number) => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`

/** El mes AAAA-MM de hoy (hora de Lima) y el anterior. */
const mesDeLima = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 7)
const mesAnterior = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}

/**
 * La estructura que escribe `armarEstructuraCovinca` (lib/covinca.ts,
 * `rutas`), con marcadores <…> donde el nombre sale de cada registro. Solo
 * enseña la forma de las carpetas: no dice cuántos archivos habrá.
 */
function plantillaDelZip(ramas: RamasCovinca, mes: string, cq: { carpeta: string; codigo: string }, filtro: { pci: string | null; plazo: string | null } = { pci: null, plazo: null }): string[] {
  const mr = `${RAIZ}/MANTENIMIENTO_RUTINARIO/${mes}`
  const docs = `${mr}/REPORTES_DIARIOS_CHARLAS_ATS/${cq.carpeta}`
  const r: string[] = []
  if (ramas.pci) {
    for (const k of [1, 2, 3]) r.push(`${RAIZ}/PCI/${filtro.pci ?? 'PCI_<n>'}/${filtro.plazo ?? '<plazo: 1_DIA, 2_DIAS…>'}/ITEM_<n>/ITEM_<n>(${k}).jpg`)
  }
  if (ramas.rutinario) {
    r.push(`${mr}/${cq.carpeta}/<DD>/<CODIGO>_foto<k>.jpg`)
    r.push(`${mr}/${cq.carpeta}/<DD>/ITEM_<n>(<etapa>).jpg`)
  }
  if (ramas.niveles) r.push(`${mr}/NIVELES_DE_SERVICIO_${mes}/<SECTOR>/<ACTIVIDAD>/<AAAA-MM-DD>_KM-<km+m>_<LADO>_<FASE>.jpg`)
  if (ramas.reportes) r.push(`${docs}/REPORTE_DIARIO/<AAAA_MM_DD>_${cq.codigo}_REPORTE_DIARIO.pdf`)
  if (ramas.documentos) {
    r.push(`${docs}/CHARLAS_ATS/<AAAA-MM-DD>_${cq.codigo}_ATS_<detalle>.jpg`)
    r.push(`${docs}/CHARLA_SEGURIDAD/<AAAA-MM-DD>_${cq.codigo}_CHARLA-5-MIN.jpg`)
    r.push(`${docs}/CHECKLIST_VEHICULOS/<AAAA-MM-DD>_${cq.codigo}_CHECKLIST_VEHICULO-<nn>.jpg`)
    r.push(`${docs}/PETAR_ACTIVIDADES/<AAAA-MM-DD>_${cq.codigo}_PETAR_<detalle>.jpg`)
  }
  if (ramas.programacion) {
    const p = `${mr}/PROGRAMACION_SEMANAL_DE_ACTIVIDADES_Y_RECURSOS/${cq.carpeta}`
    r.push(`${p}/<lunes>_al_<domingo>_${cq.codigo}_PROGRAMACION-ACTIVIDADES.xlsx`)
    r.push(`${p}/<lunes>_al_<domingo>_${cq.codigo}_PROGRAMACION-RECURSOS.xlsx`)
  }
  if (ramas.materiales) r.push(`${mr}/SEGUIMIENTO_DIARIO_DE_MATERIALES/${mes}/${mes}_SEGUIMIENTO-DIARIO-DE-MATERIALES_<n>-CUADRILLAS.xlsx`)
  if (r.length) r.push('INDICE.xlsx')
  return r
}

/**
 * La entrega con la estructura documental que aprobó COVINCA (ZIP de Elvis):
 * las mismas carpetas y nombres, armados solos desde lo registrado.
 * Rediseño 22/12 (maqueta V1): intervalo, qué incluir y vista previa del ZIP.
 */
export function EntregaCovinca() {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [mes, setMes] = React.useState(mesDeLima)
  const [cuadrilla, setCuadrilla] = React.useState(TODAS)
  const [periodo, setPeriodo] = React.useState<Periodo>('mes')
  // Filtro por PCI y por plazo (cambio aprobado el 19/12/2026): acota las fotos
  const [pci, setPci] = React.useState(TODAS)
  const [plazo, setPlazo] = React.useState(TODAS)
  const [ramas, setRamas] = React.useState<RamasCovinca>({ programacion: true, materiales: true, rutinario: true, niveles: true, reportes: true, documentos: true, pci: true })
  const [avance, setAvance] = React.useState<AvanceCovinca | null>(null)

  const cuadrillas = useQuery({
    queryKey: ['covinca-cuadrillas', service.id],
    queryFn: async () => {
      const { data, error } = await sb.from('crews').select('id, code, name, numero, sede')
        .eq('service_id', service.id).is('deleted_at', null).order('numero')
      if (error) throw error
      return data ?? []
    },
  })

  const pcis = useQuery({
    queryKey: ['covinca-pcis', service.id],
    queryFn: async () => {
      const { data, error } = await sb.from('pcis').select('id, code')
        .eq('service_id', service.id).is('deleted_at', null).order('code')
      if (error) throw error
      return (data ?? []) as { id: string; code: string }[]
    },
  })
  const plazos = useQuery({
    queryKey: ['covinca-plazos', service.id, pci],
    queryFn: async () => {
      let c = sb.from('pci_items').select('term_days').eq('service_id', service.id).is('deleted_at', null)
      if (pci !== TODAS) c = c.eq('pci_id', pci)
      const { data, error } = await c
      if (error) throw error
      return [...new Set((data ?? []).map((f: any) => Number(f.term_days)).filter((d) => d > 0))].sort((a, b) => a - b)
    },
  })
  // Si el plazo elegido no existe en el PCI elegido, vuelve a «todos»
  React.useEffect(() => {
    if (plazo !== TODAS && plazos.data && !plazos.data.includes(Number(plazo))) setPlazo(TODAS)
  }, [plazos.data, plazo])
  const pciId = pci === TODAS ? null : pci
  const plazoDias = plazo === TODAS ? null : Number(plazo)
  const pciElegido = pcis.data?.find((p) => p.id === pci) ?? null
  const filtroPci = { pci: pciElegido ? carpetaPci(pciElegido.code) : null, plazo: plazoDias ? carpetaPlazo(plazoDias) : null }

  // Cuánto pesarán las fotos (OBS-23: los originales JPG pesan ~3 MB)
  const conFotos = ramas.rutinario || ramas.niveles || ramas.pci
  const estimado = useQuery({
    queryKey: ['covinca-estimado', service.id, mes, periodo, cuadrilla, pciId, plazoDias],
    enabled: conFotos && /^\d{4}-\d{2}$/.test(mes),
    queryFn: () => estimarFotos({
      sb, servicioId: service.id, ...rangoDelMes(mes, periodo),
      cuadrillaId: cuadrilla === TODAS ? null : cuadrilla,
      pciId, plazoDias,
    }),
  })
  const muyGrande = conFotos && (estimado.data?.bytes ?? 0) > LIMITE_RECOMENDADO

  const nombreZip = `SERVICON_COVINCA_${mes}${periodo === 'mes' ? '' : periodo === 'q1' ? '_01-15' : '_16-fin'}${cuadrilla === TODAS ? '' : '_' + (cuadrillas.data?.find((c: any) => c.id === cuadrilla)?.code ?? '')}${filtroPci.pci ? '_' + filtroPci.pci : ''}${filtroPci.plazo ? '_' + filtroPci.plazo : ''}.zip`

  const armar = async () => {
    if (!Object.values(ramas).some(Boolean)) { toast.error('Elige al menos una carpeta'); return }
    const { desde, hasta } = rangoDelMes(mes, periodo)
    setAvance({ paso: 'Preparando', hechos: 0, total: 1 })
    try {
      const zip = await armarEstructuraCovinca({
        sb, servicioId: service.id, servicioNombre: service.name,
        cliente: service.client_name, contrato: service.contract_code,
        desde, hasta, cuadrillaId: cuadrilla === TODAS ? null : cuadrilla,
        pciId, plazoDias,
        ramas, generadoPor: profile.full_name, alAvanzar: setAvance,
      })
      const url = URL.createObjectURL(zip)
      const a = document.createElement('a')
      a.href = url
      a.download = nombreZip
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('Entrega lista', { description: `${(zip.size / 1048576).toFixed(1)} MB · revisa el INDICE.xlsx` })
    } catch (e: any) {
      toast.error('No se pudo armar la entrega', { description: mensajeAmigable(e, 'Inténtalo de nuevo.') })
    } finally {
      setAvance(null)
    }
  }

  // ─── Solo presentación: lo que se ve del intervalo y del ZIP ──────────
  const mesValido = /^\d{4}-\d{2}$/.test(mes)
  const rango = mesValido ? rangoDelMes(mes, periodo) : null
  const hoyMes = mesDeLima()
  const elegida: any = cuadrilla === TODAS ? null : cuadrillas.data?.find((c: any) => c.id === cuadrilla)
  const cq = elegida?.numero && elegida?.sede
    ? { carpeta: carpetaCuadrilla(elegida.numero, elegida.sede), codigo: codigoCuadrilla(elegida.numero) }
    : { carpeta: 'CUADRILLA_<n>_<SEDE>', codigo: '<Cnn>' }
  const plantilla = React.useMemo(
    () => (mesValido ? plantillaDelZip(ramas, mes, cq, filtroPci) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ramas, mes, mesValido, cq.carpeta, cq.codigo, filtroPci.pci, filtroPci.plazo],
  )
  const nadaElegido = !Object.values(ramas).some(Boolean)

  return (
    <Card className="overflow-hidden">
      <CardContent className="grid gap-0 p-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* ─── Izquierda: intervalo, filtros y qué incluir ─── */}
        <div className="space-y-5 p-4 sm:p-5">
          <div>
            <h2 className="text-base leading-6 font-semibold">Entrega COVINCA</h2>
            <p className="text-muted-foreground text-[13px]">
              Las carpetas y nombres que aprobó COVINCA, armados solos desde lo registrado.
            </p>
          </div>

          <div>
            <Rotulo>Intervalo de fechas</Rotulo>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes" className="w-auto min-w-44 flex-1" />
              {rango && (
                <span className="text-muted-foreground flex items-center gap-1.5 text-[13px] tabular-nums">
                  {fmtDate(rango.desde)}<ArrowRight className="size-3.5" />{fmtDate(rango.hasta)}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Atajos de mes">
              <Chip activo={mes === hoyMes && periodo === 'mes'} onClick={() => { setMes(hoyMes); setPeriodo('mes') }}>Este mes</Chip>
              <Chip activo={mes === mesAnterior(hoyMes) && periodo === 'mes'} onClick={() => { setMes(mesAnterior(hoyMes)); setPeriodo('mes') }}>Mes pasado</Chip>
            </div>
            <div className="bg-surface-subtle border-border mt-2 inline-flex flex-wrap gap-0.5 rounded-md border p-0.5" role="group" aria-label="Período">
              {PERIODOS.map((p) => (
                <button key={p.v} type="button" aria-pressed={periodo === p.v} onClick={() => setPeriodo(p.v)}
                  className={cn('h-7 rounded-sm border px-3 text-[13px] font-medium max-lg:h-11',
                    periodo === p.v ? 'bg-card border-border-strong text-foreground' : 'text-text-secondary hover:text-foreground border-transparent')}>
                  {p.t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Rotulo>Cuadrilla</Rotulo>
            <Select value={cuadrilla} onValueChange={setCuadrilla}>
              <SelectTrigger aria-label="Cuadrilla"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todas las cuadrillas{cuadrillas.data?.length ? ` (${cuadrillas.data.length})` : ''}</SelectItem>
                {(cuadrillas.data ?? []).map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.numero ? `CUADRILLA_${c.numero}_${c.sede}` : c.code} · {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <Rotulo>PCI</Rotulo>
              <Select value={pci} onValueChange={setPci}>
                <SelectTrigger aria-label="PCI"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todos los PCI</SelectItem>
                  {(pcis.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.code}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0">
              <Rotulo>Plazo</Rotulo>
              <Select value={plazo} onValueChange={setPlazo}>
                <SelectTrigger aria-label="Plazo"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todos los plazos</SelectItem>
                  {(plazos.data ?? []).map((d) => <SelectItem key={d} value={String(d)}>{d === 1 ? '1 día' : `${d} días`}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {(pciId || plazoDias) && (
              <p className="text-muted-foreground col-span-full -mt-1 flex items-start gap-1.5 text-xs">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                Solo van las fotos de {[pciElegido && carpetaPci(pciElegido.code).replace('_', ' '), plazoDias && (plazoDias === 1 ? 'plazo de 1 día' : `plazo de ${plazoDias} días`)].filter(Boolean).join(', ')}. Los reportes, documentos y formatos no cambian con este filtro.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <Rotulo className="mb-0">Qué incluir</Rotulo>
            {GRUPOS.map((g) => (
              <div key={g.titulo} className="space-y-2">
                <p className="text-text-secondary text-xs font-semibold">{g.titulo}</p>
                {g.ramas.map((r) => {
                  const marcado = ramas[r.clave]
                  return (
                    <label key={r.clave}
                      className={cn('flex min-h-11 cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 transition-colors',
                        marcado ? 'border-border-strong bg-card' : 'border-border hover:bg-surface-subtle')}>
                      <Checkbox
                        checked={marcado}
                        onCheckedChange={(v) => setRamas((x) => ({ ...x, [r.clave]: v === true }))}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium">{r.titulo}</span>
                        <span className="text-muted-foreground block text-xs">{r.detalle}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            ))}
          </div>
        </div>

        {/* ─── Derecha: vista previa del ZIP y descarga ─── */}
        <div className="bg-surface-subtle flex flex-col gap-4 border-t border-border p-4 sm:p-5 lg:border-t-0 lg:border-l">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm leading-5 font-semibold">Vista previa del ZIP</h3>
            <span className="bg-card text-text-secondary rounded-sm border border-border px-1.5 py-0.5 text-xs">Carpetas PCI › plazo › ítem</span>
          </div>
          <ArbolZip nombreZip={nombreZip} rutas={plantilla} porCarpeta={6} />
          <p className="text-muted-foreground -mt-2 flex items-start gap-1.5 text-xs">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            Es la forma de las carpetas; lo que va entre &lt; &gt; sale de cada registro. Los ítems PCI solo aparecen si
            tienen fotos, y la semana que cruza de mes va en los dos meses. El detalle, archivo por archivo, queda en el INDICE.xlsx.
          </p>

          <div className="mt-auto space-y-3">
            <div className="bg-card flex items-start gap-3 rounded-lg border border-border p-3">
              <HardDrive className="text-primary mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 text-[13px]">
                {!conFotos ? (
                  <p className="font-medium">Sin fotos: solo reportes y formatos</p>
                ) : estimado.isLoading ? (
                  <p className="text-muted-foreground">Calculando el tamaño…</p>
                ) : estimado.data ? (
                  estimado.data.fotos === 0 ? (
                    <p className="font-medium">Sin fotos en ese período</p>
                  ) : (
                    <>
                      <p className={cn('font-semibold', muyGrande && 'text-destructive')}>Tamaño estimado ≈ {gb(estimado.data.bytes)}</p>
                      <p className="text-muted-foreground text-[13px]">
                        {estimado.data.fotos.toLocaleString('es-PE')} fotos ({estimado.data.conOriginal.toLocaleString('es-PE')} con original) · JPG de 4080 × 3060
                      </p>
                    </>
                  )
                ) : (
                  <p className="text-muted-foreground">No se pudo calcular el tamaño.</p>
                )}
                {muyGrande && (
                  <p className="text-destructive mt-1 text-[13px]">Es mucho para armarlo de una vez en el navegador: elige una cuadrilla o una quincena.</p>
                )}
              </div>
            </div>

            {avance && (
              <div className="space-y-1.5">
                <div className="text-muted-foreground flex justify-between text-xs">
                  <span>{avance.paso}</span>
                  <span>{avance.total > 1 ? `${avance.hechos} de ${avance.total}` : ''}</span>
                </div>
                <Progress value={avance.total ? (avance.hechos / avance.total) * 100 : 0} />
              </div>
            )}

            <Button onClick={armar} loading={!!avance} variant={muyGrande ? 'outline' : 'success'} size="lg" className="w-full" disabled={nadaElegido}>
              <Download className="size-5" />
              {muyGrande ? 'Armar de todas formas' : 'Descargar ZIP'}
            </Button>
            <p className="text-muted-foreground text-xs">
              {nadaElegido ? 'Elige al menos una carpeta.' : 'Se arma en este navegador y se descarga en este equipo; no cierres la pestaña mientras avanza.'}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
