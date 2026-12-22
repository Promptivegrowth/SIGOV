'use client'

import * as React from 'react'
import Link from 'next/link'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { badgeVariants } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

/**
 * Piezas de presentación de las pantallas de PCI fuera del detalle (lista,
 * tablero, estado situacional, asignación, apoyo e importación), con la
 * dirección sobria (docs/DESIGN.md): celdas de cifra sin ícono para ir dentro
 * de un `StatStrip`, etiquetas como `Badge`, pestañas subrayadas de 2 px y
 * selector segmentado con borde. No consultan nada: solo pintan lo que reciben.
 */

export type Tono = 'rojo' | 'naranja' | 'ambar' | 'verde' | 'azul' | 'gris' | 'info'

type VarianteBadge = 'danger' | 'observado' | 'warning' | 'success' | 'info' | 'neutral'

/** El tono solo para estados reales; naranja = «Observado». */
export const TONO: Record<Tono, { chip: string; texto: string; barra: string; badge: VarianteBadge }> = {
  rojo: { chip: 'bg-danger-bg text-danger-ink', texto: 'text-destructive', barra: 'bg-destructive', badge: 'danger' },
  naranja: { chip: 'bg-observado-bg text-observado-ink', texto: 'text-observado-ink', barra: 'bg-observado', badge: 'observado' },
  ambar: { chip: 'bg-warning-bg text-warning-ink', texto: 'text-warning-ink', barra: 'bg-warning', badge: 'warning' },
  verde: { chip: 'bg-success-bg text-success-ink', texto: 'text-success-ink', barra: 'bg-success', badge: 'success' },
  azul: { chip: 'bg-info-bg text-info-ink', texto: 'text-foreground', barra: 'bg-primary', badge: 'info' },
  info: { chip: 'bg-info-bg text-info-ink', texto: 'text-foreground', barra: 'bg-info', badge: 'info' },
  gris: { chip: 'bg-neutral-bg text-neutral-ink', texto: 'text-foreground', barra: 'bg-muted-foreground/40', badge: 'neutral' },
}

/** Etiqueta de estado: el `Badge` del sistema en el tono del estado. */
export function Etiqueta({ tono, className, children, title }: { tono: Tono; className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={cn(badgeVariants({ variant: TONO[tono].badge }), className)}>
      {children}
    </span>
  )
}

/**
 * Celda de cifra para un `StatStrip`: etiqueta 13/500 → valor 28 → meta 12.
 * Sin ícono ni burbuja; el valor solo se colorea si es un incumplimiento
 * (tono «rojo»), con un punto de 8 px junto a la etiqueta. El ícono se acepta
 * por compatibilidad pero no se pinta.
 */
export function Kpi({
  etiqueta, tono, valor, de, pie, barra, href, onClick, className,
}: {
  etiqueta: string
  icono?: LucideIcon
  tono: Tono
  valor: React.ReactNode
  de?: string
  pie?: React.ReactNode
  barra?: number
  href?: string
  onClick?: () => void
  className?: string
}) {
  const alerta = tono === 'rojo'
  const clase = cn(
    'bg-card flex h-full min-w-0 flex-col px-4 py-4 text-left lg:px-5',
    (href || onClick) && 'hover:bg-surface-subtle cursor-pointer transition-colors duration-150 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset',
    className,
  )
  const contenido = (
    <>
      <span className="flex items-center gap-2">
        {alerta && <span aria-hidden className="bg-destructive size-2 shrink-0 rounded-full" />}
        <span className="text-text-secondary min-w-0 text-[13px] leading-4 font-medium">{etiqueta}</span>
      </span>
      <span className="mt-2 flex items-baseline gap-1">
        <span className={cn('text-2xl leading-8 font-semibold tracking-[-0.01em] tabular-nums sm:text-[28px]', alerta ? 'text-destructive' : 'text-foreground')}>{valor}</span>
        {de && <span className="text-text-secondary text-sm tabular-nums">/ {de}</span>}
      </span>
      {barra != null && (
        <span className="bg-muted mt-2 block h-1 overflow-hidden rounded-[2px]">
          <span className="bg-success block h-full" style={{ width: `${Math.min(Math.max(barra, 0), 100)}%` }} />
        </span>
      )}
      {pie && <span className="text-muted-foreground mt-1 text-xs leading-4">{pie}</span>}
    </>
  )
  if (href) return <Link href={href} className={clase}>{contenido}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={clase}>{contenido}</button>
  return <div className={clase}>{contenido}</div>
}

/** Pestañas subrayadas (2 px primario en la activa), como las del detalle del PCI. */
export function Pestanas<T extends string>({
  valor, cambiar, opciones, etiqueta, className,
}: {
  valor: T
  cambiar: (v: T) => void
  opciones: readonly { v: T; t: string; n?: number | null; icono?: LucideIcon; className?: string }[]
  etiqueta: string
  className?: string
}) {
  return (
    <div role="tablist" aria-label={etiqueta} className={cn('flex gap-1 overflow-x-auto border-b border-border', className)}>
      {opciones.map(({ v, t, n, icono: I, className: c }) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={valor === v}
          onClick={() => cambiar(v)}
          className={cn(
            'relative flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-sm whitespace-nowrap transition-colors lg:min-h-10',
            valor === v
              ? 'text-primary font-semibold after:bg-primary after:absolute after:inset-x-0 after:bottom-0 after:h-0.5'
              : 'text-text-secondary hover:text-foreground font-medium',
            c,
          )}
        >
          {I && <I className="size-4" />}
          {t}
          {n != null && (
            <span className={cn('rounded-sm px-1.5 text-xs leading-4 font-medium tabular-nums', valor === v ? 'bg-info-bg text-primary' : 'bg-neutral-bg text-neutral-ink')}>{n}</span>
          )}
        </button>
      ))}
    </div>
  )
}

/** Conmutador de dos o más opciones: grupo segmentado con borde, activo en blanco con borde. */
export function Segmentado<T extends string>({
  valor, cambiar, opciones, etiqueta, className,
}: {
  valor: T
  cambiar: (v: T) => void
  opciones: readonly { v: T; t: string; icono?: LucideIcon }[]
  etiqueta: string
  className?: string
}) {
  return (
    <div role="group" aria-label={etiqueta} className={cn('bg-surface-subtle border-border inline-flex max-w-full gap-0.5 overflow-x-auto rounded-md border p-0.5', className)}>
      {opciones.map(({ v, t, icono: I }) => (
        <button
          key={v}
          type="button"
          aria-pressed={valor === v}
          onClick={() => cambiar(v)}
          className={cn(
            'flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-sm border px-3 text-[13px] font-medium whitespace-nowrap transition-colors sm:min-h-7',
            valor === v ? 'bg-card border-border-strong text-foreground' : 'text-text-secondary hover:text-foreground border-transparent',
          )}
        >
          {I && <I className="size-4" />}
          {t}
        </button>
      ))}
    </div>
  )
}

/**
 * Panel plegable solo en el celular: por debajo de `lg` se abre y cierra
 * con su cabecera; en escritorio siempre está abierto. El ícono se acepta
 * por compatibilidad y se pinta gris, en línea, sin cuadro.
 */
export function Plegable({
  titulo, icono: Icono, resumen, abiertoInicial = false, className, cuerpoClassName, children,
}: {
  titulo: React.ReactNode
  icono?: LucideIcon
  resumen?: React.ReactNode
  abiertoInicial?: boolean
  className?: string
  cuerpoClassName?: string
  tono?: Tono
  children: React.ReactNode
}) {
  const [abierto, setAbierto] = React.useState(abiertoInicial)
  const id = React.useId()
  return (
    <section className={cn('bg-card rounded-lg border border-border', className)}>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls={id}
        className="flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left lg:pointer-events-none lg:cursor-default"
      >
        {Icono && <Icono className="text-muted-foreground size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-5 font-semibold">{titulo}</span>
          {resumen && <span className="text-muted-foreground block text-[13px] leading-5">{resumen}</span>}
        </span>
        <ChevronDown className={cn('text-muted-foreground size-5 shrink-0 transition-transform lg:hidden', abierto && 'rotate-180')} aria-hidden />
      </button>
      <div id={id} className={cn('px-4 pb-4', !abierto && 'max-lg:hidden', cuerpoClassName)}>{children}</div>
    </section>
  )
}

/** Barra fina de avance (verde sobre gris), radio 2. */
export function BarraAvance({ valor, className, tono = 'verde' }: { valor: number; className?: string; tono?: Tono }) {
  return (
    <span className={cn('bg-muted block h-1.5 overflow-hidden rounded-[2px]', className)} role="img" aria-label={`${Math.round(valor)} %`}>
      <span className={cn('block h-full', TONO[tono].barra)} style={{ width: `${Math.min(Math.max(valor, 0), 100)}%` }} />
    </span>
  )
}
