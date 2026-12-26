'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  MessageSquareWarning, CalendarClock, ClipboardList, Clock, ClipboardCheck, Send, Camera,
  FileStack, RefreshCw, ChevronRight, ArrowRight, type LucideIcon,
} from 'lucide-react'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'
import { SkeletonStatStrip, SkeletonList } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { StatStrip } from '@/components/shared/stat-card'
import { CifraAnimada } from '@/components/shared/numero-animado'
import { ProgressBar } from '@/components/shared/misc'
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

// Sobrio (DESIGN.md): el tono solo pinta el punto de estado y el badge de la fila
const TONO: Record<Tono, { punto: string; badge: 'vencido' | 'observado' | 'warning' | 'info' | 'neutral' }> = {
  rojo: { punto: 'bg-destructive', badge: 'vencido' },
  naranja: { punto: 'bg-observado', badge: 'observado' },
  ambar: { punto: 'bg-warning', badge: 'warning' },
  verde: { punto: 'bg-primary', badge: 'info' },
  azul: { punto: 'bg-primary', badge: 'neutral' },
  gris: { punto: 'bg-muted-foreground', badge: 'neutral' },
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
        <SkeletonStatStrip cells={4} />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.45fr_1fr]">
          <div className="bg-card rounded-lg border border-border p-4"><SkeletonList rows={5} /></div>
          <div className="bg-card rounded-lg border border-border p-4"><SkeletonList rows={4} /></div>
        </div>
      </div>
    )
  }

  // Una sola fila por bloque lleva el botón primario
  const primera = acciones.findIndex((a) => a.primaria)

  return (
    <div className="space-y-6">
      {!!error && (
        <div className="border-l-danger bg-danger-bg rounded-md border-l-[3px] px-4 py-3 text-[13px]">
          No se pudo cargar el Inicio: {mensajeAmigable(error)}. Usa Actualizar para reintentar.
        </div>
      )}

      {filtrosActivos && (
        <div className="border-l-primary bg-info-bg flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border-l-[3px] px-4 py-2.5 text-[13px]">
          <span className="min-w-0 flex-1">Cifras acotadas por los filtros de «Detalle»: <strong className="font-semibold">{filtrosActivos}</strong></span>
          <Button size="sm" variant="outline" onClick={alQuitarFiltros}>Quitar filtros</Button>
        </div>
      )}

      {borrador && d && (
        <div className="border-l-warning bg-warning-bg rounded-md border-l-[3px] px-4 py-3" role="note">
          <p className="text-sm font-semibold">PCI en borrador · no publicado a las cuadrillas</p>
          <p className="text-text-secondary text-[13px]">
            Sus {fmtNumber(total)} ítems están en preparación: no son pendientes de atención ni cuentan en el avance. Quita el filtro de PCI para ver el resumen del contrato.
          </p>
        </div>
      )}

      {/* ═══ Cuatro cifras: una franja con divisores ═════════════════ */}
      {d && (
        <section aria-label="Cifras principales">
          <StatStrip movil={2}>
            <Kpi
              etiqueta="Ítems PCI atendidos"
              valor={fmtNumber(atendidos)} de={fmtNumber(total)}
              barra={borrador ? undefined : total > 0 ? (100 * atendidos) / total : 0}
              pie={borrador ? 'PCI en borrador · sin avance operativo' : <>{d.avance == null ? 'Sin registros' : `${fmtNumber(Number(d.avance), 1)} %`} · {fmtNumber(completa)} con sus 3 fotos</>}
              onClick={alVerDetalle}
            />
            <Kpi
              etiqueta="Observaciones abiertas"
              valor={fmtNumber(observaciones)}
              pie={`${fmtNumber(Number(ev.conformes_covinca ?? 0))} conformes COVINCA`}
              href={observaciones > 0 ? '/revision' : undefined}
            />
            <Kpi
              etiqueta={borrador ? 'Con plazo vencido (borrador)' : 'Vencidos al corte'} alerta={vencidos > 0}
              valor={fmtNumber(vencidos)}
              pie={porVencer7 != null && !borrador
                ? <><span className="text-text-secondary font-medium">{fmtNumber(porVencer7)} {plural(porVencer7, 'vence', 'vencen')} en 7 días</span> · {fmtNumber(Number(d.plazos_por_completar ?? 0))} {plural(Number(d.plazos_por_completar ?? 0), 'plazo abierto', 'plazos abiertos')}</>
                : `${fmtNumber(Number(d.plazos_por_completar ?? 0))} ${plural(Number(d.plazos_por_completar ?? 0), 'plazo', 'plazos')} por completar`}
              href={vencidos > 0 ? '/pci' : undefined}
            />
            <Kpi
              etiqueta="Reportes diarios por revisar"
              valor={fmtNumber(partesPorValidar)}
              pie={`${fmtNumber(porValidar)} ${plural(porValidar, 'ítem', 'ítems')} por validar SERVICON`}
              href="/campo"
            />
          </StatStrip>
        </section>
      )}

      {/* ═══ Requiere tu acción + avance por plazo ═══════════════════ */}
      <div className="grid items-start gap-6 xl:grid-cols-[1.45fr_1fr]">
        <section aria-labelledby="requiere-accion">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="requiere-accion" className="sigov-titulo text-foreground flex items-center gap-2 text-base leading-6 font-semibold">
              Requiere tu acción
              <Badge variant="neutral">{acciones.length}</Badge>
            </h2>
            <button type="button" onClick={alVerDetalle} className="text-primary min-h-11 px-1 text-[13px] font-medium hover:underline sm:min-h-0">
              Ver detalle
            </button>
          </div>
          {acciones.length === 0 ? (
            <div className="border-l-success bg-success-bg rounded-md border-l-[3px] px-4 py-3">
              <p className="text-[13px] font-medium">Nada pendiente por ahora: sin vencidos, observaciones ni validaciones en espera.</p>
            </div>
          ) : (
            <ul className="sigov-escalonado sigov-franja-panel bg-card divide-y divide-border overflow-hidden rounded-md border border-border">
              {acciones.map((a, i) => <FilaAccion key={a.clave} a={a} primaria={i === primera} />)}
            </ul>
          )}
        </section>

        <section aria-labelledby="avance-plazo" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="avance-plazo" className="sigov-titulo text-foreground text-base leading-6 font-semibold">Avance por plazo</h2>
            <Link href="/mis-cuadrillas" className="text-primary inline-flex min-h-11 items-center px-1 text-[13px] font-medium hover:underline sm:min-h-0">
              {rol === 'supervisor' ? 'Mis cuadrillas' : 'Cuadrillas'}
            </Link>
          </div>
          <div className="sigov-franja-panel bg-card rounded-md border border-border px-4">
            {plazos.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-[13px]">Sin ítems en los PCI publicados.</p>
            ) : (
              <ul className="sigov-escalonado divide-y divide-border">
                {plazos.map((p) => {
                  const t = Number(p.total)
                  const a = Number(p.atendidos)
                  const pend = Number(p.pendientes)
                  return (
                    <li key={p.plazo} className="py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-sm font-semibold">Plazo {p.plazo} {p.plazo === 1 ? 'día' : 'días'}</p>
                        <span className="text-sm font-semibold tabular-nums">{fmtNumber(a)} / {fmtNumber(t)}</span>
                      </div>
                      <div className="text-muted-foreground mt-0.5 mb-2 flex items-baseline justify-between gap-3 text-xs">
                        <span>Vence desde el {fmtDate(p.vencimiento)}</span>
                        <span className="tabular-nums">{pend > 0 ? `${fmtNumber(pend)} ${plural(pend, 'pendiente', 'pendientes')}` : 'Completo'}</span>
                      </div>
                      <div role="img" aria-label={`${a} de ${t} atendidos`}>
                        <ProgressBar value={a} max={t || 1} showValue={false} tone="primary" />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className={cn('rounded-md border-l-[3px] px-4 py-3 text-[13px]', alDia ? 'border-l-success bg-success-bg' : 'border-l-warning bg-warning-bg')}>
            <span className="font-medium">{alDia ? 'Sincronización al día' : 'Sincronización pendiente'}</span>
            <span className="text-text-secondary"> · última: {ultimaSync ? new Date(ultimaSync).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : 'sin registro'}</span>
          </div>

          <Button type="button" variant="outline" onClick={alVerDetalle} className="w-full">
            Filtros, tablas y exportación en «Detalle» <ArrowRight className="size-4" />
          </Button>
        </section>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
/** Celda de la franja: mismo estilo que `StatCard`, con clic propio y barra de avance */
function Kpi({ etiqueta, valor, de, pie, barra, href, onClick, alerta }: {
  etiqueta: string
  valor: string
  de?: string
  pie?: React.ReactNode
  barra?: number
  href?: string
  onClick?: () => void
  /** Solo un incumplimiento real (vencidos) pinta el valor en rojo */
  alerta?: boolean
}) {
  const clase = cn(
    'bg-card group flex h-full w-full flex-col px-4 py-4 text-left transition-colors duration-150 ease-out lg:px-5',
    (href || onClick) && 'hover:bg-surface-subtle focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset',
  )
  const contenido = (
    <>
      <span className="flex items-center gap-2">
        {alerta && <span aria-hidden className="bg-destructive size-2 shrink-0 rounded-full" />}
        <span className="text-text-secondary min-w-0 flex-1 text-[13px] leading-4 font-medium">{etiqueta}</span>
        {(href || onClick) && (
          <ArrowRight aria-hidden className="text-muted-foreground group-hover:text-primary size-3.5 shrink-0 transition-[color,transform] duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transform-none" />
        )}
      </span>
      <span className="mt-2 flex items-baseline gap-1">
        <span className={cn('text-xl leading-7 font-semibold tracking-[-0.01em] tabular-nums sm:text-[28px] sm:leading-8', alerta ? 'text-destructive' : 'text-foreground')}><CifraAnimada texto={valor} /></span>
        {de && <span className="text-text-secondary text-sm leading-5 tabular-nums">/ {de}</span>}
      </span>
      {barra != null && (
        <span className="sigov-riel mt-2.5 block h-1.5 overflow-hidden rounded-full">
          <span className="sigov-crece sigov-barra-viva sigov-barra-kpi block h-full rounded-full" style={{ width: `${Math.min(Math.max(barra, 0), 100)}%` }} />
        </span>
      )}
      {pie && <span className="text-muted-foreground mt-1.5 text-xs leading-4">{pie}</span>}
    </>
  )
  // El filete de la franja va en rojo si la celda es una alerta
  const estilo = alerta ? ({ '--kpi': 'var(--sem-rojo)' } as React.CSSProperties) : undefined
  if (href) return <Link href={href} className={clase} style={estilo}>{contenido}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={clase} style={estilo}>{contenido}</button>
  return <div className={clase} style={estilo}>{contenido}</div>
}

/** Fila de acción: punto de estado, título, meta, un badge y un botón */
function FilaAccion({ a, primaria }: { a: Accion; primaria: boolean }) {
  const t = TONO[a.tono]
  return (
    <li>
      <Link
        href={a.href}
        className="sigov-fila-accion group hover:bg-surface-subtle focus-visible:ring-ring flex min-h-14 items-center gap-3 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        <span aria-hidden className={cn('sigov-punto-vivo mt-1.5 size-2 shrink-0 self-start rounded-full', t.punto)} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-5 font-semibold">{a.titulo}</span>
          <span className="text-muted-foreground block text-xs leading-4">{a.detalle}</span>
        </span>
        {a.etiqueta && <Badge variant={t.badge} className="hidden md:inline-flex">{a.etiqueta}</Badge>}
        <span
          className={cn(
            'hidden h-8 min-w-20 shrink-0 items-center justify-center rounded-md border px-3 text-[13px] font-medium transition-colors sm:inline-flex',
            primaria
              ? 'border-primary bg-primary text-primary-foreground group-hover:bg-primary-hover'
              : 'border-border-strong bg-card text-foreground group-hover:bg-surface-subtle',
          )}
        >
          {a.boton}
        </span>
        <ChevronRight className="text-muted-foreground size-5 shrink-0 sm:hidden" aria-hidden />
      </Link>
    </li>
  )
}
