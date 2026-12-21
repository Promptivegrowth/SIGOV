'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  CircleCheck, MessageSquareWarning, CalendarClock, ClipboardList, Clock, ClipboardCheck, Send, Camera,
  FileStack, RefreshCw, ChevronRight, ShieldCheck, ArrowRight, Info, type LucideIcon,
} from 'lucide-react'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'
import { SkeletonKpi, SkeletonList } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { cn, fmtDate, fmtNumber } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'

/**
 * Pestaña «Resumen» del Inicio (rediseño UX 22/12, maquetas W1 y W5).
 *
 * Solo presentación: reordena lo que el Inicio ya trae (`inicio_pci`) y los
 * contadores del menú (`usePendingCounts`, la misma consulta en caché que
 * las insignias, no una nueva). Cada fila de «Requiere tu acción» lleva a la
 * página donde se resuelve: aquí no se valida ni se aprueba nada.
 */

type Rol = 'admin' | 'supervisor' | 'residente' | 'visor'
type Tono = 'rojo' | 'naranja' | 'ambar' | 'verde' | 'azul' | 'gris'

const TONO: Record<Tono, { chip: string; texto: string; barra: string }> = {
  rojo: { chip: 'bg-destructive/10 text-destructive', texto: 'text-destructive', barra: 'bg-destructive' },
  naranja: { chip: 'bg-observado/12 text-observado', texto: 'text-observado', barra: 'bg-observado' },
  ambar: { chip: 'bg-warning/15 text-warning', texto: 'text-warning', barra: 'bg-warning' },
  verde: { chip: 'bg-success/12 text-success', texto: 'text-success', barra: 'bg-success' },
  azul: { chip: 'bg-primary/10 text-primary', texto: 'text-primary', barra: 'bg-primary' },
  gris: { chip: 'bg-secondary text-muted-foreground', texto: 'text-foreground', barra: 'bg-muted-foreground/40' },
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)
const nombreFase = (f: string) => ({ antes: 'Antes', durante: 'Durante', despues: 'Después' } as Record<string, string>)[f] ?? f

interface Accion {
  clave: string
  tono: Tono
  icono: LucideIcon
  titulo: string
  detalle: string
  etiqueta?: string
  boton: string
  href: string
  primaria?: boolean
}

export function ResumenInicio({
  rol, datos: d, cargando, error, ultimaSync, filtrosActivos, alQuitarFiltros, alVerDetalle,
}: {
  rol: Rol
  datos: any
  cargando: boolean
  error: unknown
  ultimaSync?: string | null
  /** Texto de los filtros de «Detalle» que también acotan estas cifras (vacío: ninguno) */
  filtrosActivos: string
  alQuitarFiltros: () => void
  alVerDetalle: () => void
}) {
  // La misma consulta (y la misma caché) que las insignias del menú
  const { partesPorValidar, pciAlcance, pendingSync } = usePendingCounts()

  const ev = d?.evidencia ?? {}
  const total = Number(d?.total ?? 0)
  const atendidos = Number(d?.atendidos ?? 0)
  const vencidos = Number(d?.vencidos ?? 0)
  const observaciones = Number(ev.observaciones_abiertas ?? 0)
  const porValidar = Number(ev.por_validar ?? 0)
  const porPublicar = Number(ev.por_publicar ?? 0)
  const incompleta = Number(ev.incompleta ?? 0)
  const completa = Number(ev.completa ?? 0)
  const borrador = !!d?.borrador
  // «Por vencer en 7 días» = vencidos o por vencer (insignia del menú) menos los ya vencidos
  const porVencer7 = pciAlcance ? Math.max(Number(pciAlcance.mis_pendientes) - Number(pciAlcance.mis_vencidos), 0) : null
  const alDia = !!ultimaSync && Date.now() - new Date(ultimaSync).getTime() < 30 * 60_000
  const esSupervisor = rol === 'supervisor'
  const plazos = (d?.por_plazo ?? []) as any[]

  const acciones: Accion[] = []
  if (d && !borrador) {
    if (vencidos > 0) acciones.push({
      clave: 'vencidos', tono: 'rojo', icono: Clock,
      titulo: `${fmtNumber(vencidos)} ${plural(vencidos, 'ítem vencido', 'ítems vencidos')} sin atender`,
      detalle: `Plazo cumplido al ${fmtDate(d.corte)} · ${fmtNumber(Number(d.plazos_por_completar ?? 0))} ${plural(Number(d.plazos_por_completar ?? 0), 'plazo', 'plazos')} por completar`,
      etiqueta: 'Vencido', boton: 'Ver ítems', href: '/pci',
    })
    if (porVencer7 != null && porVencer7 > 0) acciones.push({
      clave: 'por-vencer', tono: 'ambar', icono: CalendarClock,
      titulo: `${fmtNumber(porVencer7)} ${plural(porVencer7, 'ítem vence', 'ítems vencen')} en los próximos 7 días`,
      detalle: esSupervisor ? 'En tus cuadrillas · aún a tiempo de levantarlos con sus 3 fotos' : 'En el contrato · aún a tiempo de levantarlos con sus 3 fotos',
      etiqueta: '7 días', boton: 'Ver PCI', href: '/pci',
    })
    if (observaciones > 0) acciones.push({
      clave: 'observaciones', tono: 'naranja', icono: MessageSquareWarning,
      titulo: `${fmtNumber(observaciones)} ${plural(observaciones, 'observación abierta', 'observaciones abiertas')}`,
      detalle: 'Ítems devueltos por SERVICON o COVINCA que esperan su corrección',
      etiqueta: 'Por corregir', boton: 'Revisar', href: '/revision',
    })
    if (porValidar > 0) acciones.push({
      clave: 'por-validar', tono: 'verde', icono: ClipboardCheck,
      titulo: `${fmtNumber(porValidar)} ${plural(porValidar, 'ítem atendido espera', 'ítems atendidos esperan')} tu validación`,
      detalle: 'Validación SERVICON · al validarlos quedan listos para publicar a COVINCA',
      etiqueta: 'Por validar', boton: 'Validar', primaria: true,
      href: esSupervisor ? '/revision-reportes?tab=por_validar' : '/revision-reportes?tab=todos',
    })
    if ((rol === 'residente' || rol === 'admin') && porPublicar > 0) acciones.push({
      clave: 'por-publicar', tono: 'azul', icono: Send,
      titulo: `${fmtNumber(porPublicar)} ${plural(porPublicar, 'ítem validado', 'ítems validados')} por publicar a COVINCA`,
      detalle: 'Validados por SERVICON, sin publicar o con una versión nueva pendiente',
      etiqueta: 'Por publicar', boton: 'Publicar', href: '/revision-reportes?tab=por_publicar',
    })
    if (incompleta > 0) {
      const ej = ((d.incompletos ?? []) as any[])[0]
      acciones.push({
        clave: 'incompleta', tono: 'ambar', icono: Camera,
        titulo: `${fmtNumber(incompleta)} ${plural(incompleta, 'atendido', 'atendidos')} con evidencia incompleta`,
        detalle: ej ? `Ej.: ${ej.pci} · ítem ${ej.item} · falta ${(ej.faltan as string[]).map(nombreFase).join(', ')}` : 'Les falta alguna de las fotos Antes, Durante o Después',
        etiqueta: 'Faltan fotos', boton: 'Revisar',
        href: esSupervisor ? '/revision-reportes' : '/revision-reportes?tab=todos',
      })
    }
  }
  if (partesPorValidar > 0) acciones.push({
    clave: 'partes', tono: 'azul', icono: ClipboardList,
    titulo: `${fmtNumber(partesPorValidar)} ${plural(partesPorValidar, 'reporte diario', 'reportes diarios')} por revisar`,
    detalle: 'Enviados por las cuadrillas y a la espera de revisión',
    etiqueta: 'Enviado', boton: 'Revisar', href: '/campo',
  })
  if (d && !filtrosActivos && Number(d.borradores?.items ?? 0) > 0) {
    const n = Number(d.borradores.items)
    const pcis = Number(d.borradores.pcis ?? 0)
    acciones.push({
      clave: 'borradores', tono: 'gris', icono: FileStack,
      titulo: `${fmtNumber(n)} ${plural(n, 'ítem', 'ítems')} en ${fmtNumber(pcis)} ${plural(pcis, 'PCI', 'PCI')} en borrador`,
      detalle: 'Las cuadrillas no los ven hasta que se publiquen; no cuentan en estas cifras',
      etiqueta: 'Borrador', boton: 'Ver PCI', href: '/pci',
    })
  }
  if (pendingSync > 0) acciones.push({
    clave: 'sync', tono: 'ambar', icono: RefreshCw,
    titulo: `${fmtNumber(pendingSync)} ${plural(pendingSync, 'envío', 'envíos')} sin sincronizar en este equipo`,
    detalle: 'Se enviarán al recuperar la conexión',
    boton: 'Ver', href: '/sincronizacion',
  })

  if (cargando) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <SkeletonKpi key={i} />)}</div>
        <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
          <div className="bg-card rounded-xl border border-border p-4"><SkeletonList rows={5} /></div>
          <div className="bg-card rounded-xl border border-border p-4"><SkeletonList rows={4} /></div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {!!error && (
        <div className="border-destructive/30 bg-destructive/[0.06] rounded-lg border px-4 py-3 text-[13px]">
          No se pudo cargar el Inicio: {mensajeAmigable(error)}. Usa Actualizar para reintentar.
        </div>
      )}

      {filtrosActivos && (
        <div className="bg-info/[0.07] flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3.5 py-2.5 text-[12.5px]">
          <Info className="text-info size-4 shrink-0" />
          <span className="min-w-0 flex-1">Cifras acotadas por los filtros de «Detalle»: <strong>{filtrosActivos}</strong></span>
          <Button size="sm" variant="outline" onClick={alQuitarFiltros}>Quitar filtros</Button>
        </div>
      )}

      {borrador && d && (
        <div className="border-warning/40 bg-warning/8 rounded-xl border px-4 py-3" role="note">
          <p className="text-[13.5px] font-semibold">PCI en borrador · no publicado a las cuadrillas</p>
          <p className="text-muted-foreground text-[12.5px]">
            Sus {fmtNumber(total)} ítems están en preparación: no son pendientes de atención ni cuentan en el avance. Quita el filtro de PCI para ver el resumen del contrato.
          </p>
        </div>
      )}

      {/* ═══ Cuatro cifras ═══════════════════════════════════════════ */}
      {d && (
        <section aria-label="Cifras principales" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Kpi
            etiqueta="Ítems PCI atendidos" icono={CircleCheck} tono="verde"
            valor={fmtNumber(atendidos)} de={fmtNumber(total)}
            barra={borrador ? undefined : total > 0 ? (100 * atendidos) / total : 0}
            pie={borrador ? 'PCI en borrador · sin avance operativo' : <>{d.avance == null ? 'Sin registros' : `${fmtNumber(Number(d.avance), 1)} %`} · {fmtNumber(completa)} con sus 3 fotos</>}
            onClick={alVerDetalle}
          />
          <Kpi
            etiqueta="Observaciones abiertas" icono={MessageSquareWarning} tono={observaciones > 0 ? 'naranja' : 'gris'}
            valor={fmtNumber(observaciones)}
            pie={`${fmtNumber(Number(ev.conformes_covinca ?? 0))} conformes COVINCA`}
            href={observaciones > 0 ? '/revision' : undefined}
          />
          <Kpi
            etiqueta={borrador ? 'Con plazo vencido (borrador)' : 'Vencidos al corte'} icono={Clock} tono={vencidos > 0 ? 'rojo' : 'verde'}
            valor={fmtNumber(vencidos)}
            pie={porVencer7 != null && !borrador
              ? <><strong className={cn(porVencer7 > 0 && 'text-warning')}>{fmtNumber(porVencer7)} {plural(porVencer7, 'vence', 'vencen')} en 7 días</strong> · {fmtNumber(Number(d.plazos_por_completar ?? 0))} {plural(Number(d.plazos_por_completar ?? 0), 'plazo abierto', 'plazos abiertos')}</>
              : `${fmtNumber(Number(d.plazos_por_completar ?? 0))} ${plural(Number(d.plazos_por_completar ?? 0), 'plazo', 'plazos')} por completar`}
            href={vencidos > 0 ? '/pci' : undefined}
          />
          <Kpi
            etiqueta="Reportes diarios por revisar" icono={ClipboardList} tono="azul"
            valor={fmtNumber(partesPorValidar)}
            pie={`${fmtNumber(porValidar)} ${plural(porValidar, 'ítem', 'ítems')} por validar SERVICON`}
            href="/campo"
          />
        </section>
      )}

      {/* ═══ Requiere tu acción + avance por plazo ═══════════════════ */}
      <div className="grid items-start gap-5 xl:grid-cols-[1.45fr_1fr]">
        <section aria-labelledby="requiere-accion">
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            {/* Lo primero que hay que hacer, con el peso de un título y no de una etiqueta gris */}
            <h2 id="requiere-accion" className="font-marca flex items-center gap-2 text-[18px] font-bold tracking-tight">
              Requiere tu acción
              <span className={cn('rounded-full px-2 py-0.5 font-sans text-[12px] font-bold tabular-nums', acciones.length ? 'bg-accent text-accent-foreground' : 'bg-success/15 text-success-ink')}>{acciones.length}</span>
            </h2>
            <button type="button" onClick={alVerDetalle} className="text-primary min-h-11 px-1 text-[13px] font-semibold hover:underline sm:min-h-0">
              Ver detalle
            </button>
          </div>
          {acciones.length === 0 ? (
            <div className="bg-success/8 border-success/25 flex items-center gap-3 rounded-xl border px-4 py-4">
              <ShieldCheck className="text-success size-5 shrink-0" />
              <p className="text-[13.5px] font-medium">Nada pendiente por ahora: sin vencidos, observaciones ni validaciones en espera.</p>
            </div>
          ) : (
            <ul className="bg-card divide-y divide-border overflow-hidden rounded-xl border border-border">
              {acciones.map((a) => <FilaAccion key={a.clave} a={a} />)}
            </ul>
          )}
        </section>

        <section aria-labelledby="avance-plazo" className="space-y-3">
          <div className="flex items-center justify-between gap-3 px-1">
            <h2 id="avance-plazo" className="font-marca text-[18px] font-bold tracking-tight">Avance por plazo</h2>
            <Link href="/mis-cuadrillas" className="text-primary inline-flex min-h-11 items-center px-1 text-[13px] font-semibold hover:underline sm:min-h-0">
              {rol === 'supervisor' ? 'Mis cuadrillas' : 'Cuadrillas'}
            </Link>
          </div>
          <div className="bg-card rounded-xl border border-border px-4 py-1">
            {plazos.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-[13px]">Sin ítems en los PCI publicados.</p>
            ) : (
              <ul className="divide-y divide-border">
                {plazos.map((p) => {
                  const t = Number(p.total)
                  const a = Number(p.atendidos)
                  const pend = Number(p.pendientes)
                  return (
                    <li key={p.plazo} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold">Plazo {p.plazo} {p.plazo === 1 ? 'día' : 'días'}</p>
                          <p className="text-muted-foreground text-[12px]">Vence desde el {fmtDate(p.vencimiento)}</p>
                        </div>
                        <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold', pend > 0 ? TONO.naranja.chip : TONO.verde.chip)}>
                          {pend > 0 ? `${fmtNumber(pend)} ${plural(pend, 'pendiente', 'pendientes')}` : 'Completo'}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="bg-secondary h-2 flex-1 overflow-hidden rounded-full" role="img" aria-label={`${a} de ${t} atendidos`}>
                          <div className="bg-success h-full rounded-full" style={{ width: `${t > 0 ? (100 * a) / t : 0}%` }} />
                        </div>
                        <span className="w-20 shrink-0 text-right text-[13px] font-semibold tabular-nums">{fmtNumber(a)} / {fmtNumber(t)}</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {plazos.length > 0 && (
              <p className="text-muted-foreground flex items-center gap-4 border-t border-border py-2.5 text-[12px]">
                <span className="flex items-center gap-1.5"><span className="bg-success size-2.5 rounded-sm" />Atendidos</span>
                <span className="flex items-center gap-1.5"><span className="bg-secondary size-2.5 rounded-sm border border-border" />Pendientes</span>
              </p>
            )}
          </div>

          <div className={cn('flex items-center gap-2.5 rounded-xl px-4 py-3 text-[13px] font-medium', alDia ? 'bg-success/10 text-success' : 'bg-warning/12 text-warning')}>
            <RefreshCw className="size-4 shrink-0" />
            <span className="min-w-0">
              {alDia ? 'Sincronización al día' : 'Sincronización pendiente'}
              <span className="text-muted-foreground font-normal"> · última: {ultimaSync ? new Date(ultimaSync).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : 'sin registro'}</span>
            </span>
          </div>

          <button type="button" onClick={alVerDetalle}
            className="text-primary hover:bg-primary/[0.05] flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-[13px] font-semibold">
            Filtros, tablas y exportación en «Detalle» <ArrowRight className="size-4" />
          </button>
        </section>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function Kpi({ etiqueta, icono: Icono, tono, valor, de, pie, barra, href, onClick }: {
  etiqueta: string
  icono: LucideIcon
  tono: Tono
  valor: string
  de?: string
  pie?: React.ReactNode
  barra?: number
  href?: string
  onClick?: () => void
}) {
  const t = TONO[tono]
  const clase = cn(
    'bg-card relative flex h-full flex-col gap-2 overflow-hidden rounded-xl border border-border/80 p-4 text-left shadow-[0_1px_2px_rgb(1_50_102/0.05)] sm:p-5 dark:shadow-none',
    (href || onClick) && 'hover:border-primary/40 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgb(1_50_102/0.35)] focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
  )
  const contenido = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-muted-foreground text-[13px] leading-snug font-medium">{etiqueta}</span>
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', t.chip)}><Icono className="size-4" /></span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className={cn('font-marca text-[30px] leading-none font-bold tabular-nums sm:text-[36px]', tono === 'gris' ? 'text-foreground' : t.texto)}>{valor}</span>
        {de && <span className="text-muted-foreground text-[14px] tabular-nums">/ {de}</span>}
      </span>
      {barra != null && (
        <span className="bg-secondary block h-1.5 overflow-hidden rounded-full">
          <span className="bg-success block h-full rounded-full" style={{ width: `${Math.min(Math.max(barra, 0), 100)}%` }} />
        </span>
      )}
      {pie && <span className="text-muted-foreground mt-auto text-[12px] leading-snug">{pie}</span>}
    </>
  )
  if (href) return <Link href={href} className={clase}>{contenido}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={clase}>{contenido}</button>
  return <div className={clase}>{contenido}</div>
}

function FilaAccion({ a }: { a: Accion }) {
  const t = TONO[a.tono]
  const Icono = a.icono
  return (
    <li>
      <Link
        href={a.href}
        className="group hover:bg-secondary/50 focus-visible:bg-secondary/60 relative flex min-h-16 items-center gap-3 px-4 py-3 outline-none"
      >
        <span aria-hidden className={cn('absolute inset-y-2.5 left-0 w-1 rounded-r-full', t.barra)} />
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', t.chip)}><Icono className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] leading-snug font-semibold">{a.titulo}</span>
          <span className="text-muted-foreground line-clamp-2 block text-[12.5px] leading-snug">{a.detalle}</span>
        </span>
        {a.etiqueta && (
          <span className={cn('hidden shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold md:inline', t.chip)}>{a.etiqueta}</span>
        )}
        <span
          className={cn(
            'hidden h-9 min-w-24 shrink-0 items-center justify-center rounded-lg border px-4 text-[13px] font-semibold transition-colors sm:inline-flex',
            a.primaria
              ? 'border-primary bg-primary text-primary-foreground group-hover:bg-primary/90'
              : 'text-primary border-border bg-card group-hover:border-primary/50',
          )}
        >
          {a.boton}
        </span>
        <ChevronRight className="text-muted-foreground size-5 shrink-0 sm:hidden" aria-hidden />
      </Link>
    </li>
  )
}
