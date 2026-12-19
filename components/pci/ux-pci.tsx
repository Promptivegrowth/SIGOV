'use client'

import * as React from 'react'
import Link from 'next/link'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Piezas de presentación de las pantallas de PCI fuera del detalle (lista,
 * tablero, estado situacional, asignación, apoyo e importación), con el
 * lenguaje del rediseño UX 22/12 (`resumen-inicio`, `resumen-pci`): tarjetas
 * blancas redondeadas, cifras con icono en cuadro, etiquetas al 12 % y
 * pestañas subrayadas. No consultan nada: solo pintan lo que reciben.
 */

export type Tono = 'rojo' | 'naranja' | 'ambar' | 'verde' | 'azul' | 'gris' | 'info'

export const TONO: Record<Tono, { chip: string; texto: string; barra: string }> = {
  rojo: { chip: 'bg-destructive/10 text-destructive', texto: 'text-destructive', barra: 'bg-destructive' },
  naranja: { chip: 'bg-observado/12 text-observado', texto: 'text-observado', barra: 'bg-observado' },
  ambar: { chip: 'bg-warning/15 text-warning', texto: 'text-warning', barra: 'bg-warning' },
  verde: { chip: 'bg-success/12 text-success', texto: 'text-success', barra: 'bg-success' },
  azul: { chip: 'bg-primary/10 text-primary', texto: 'text-primary', barra: 'bg-primary' },
  info: { chip: 'bg-info/12 text-info', texto: 'text-info', barra: 'bg-info' },
  gris: { chip: 'bg-secondary text-muted-foreground', texto: 'text-foreground', barra: 'bg-muted-foreground/40' },
}

/** Etiqueta de estado: fondo al 12 % y texto del mismo tono. */
export function Etiqueta({ tono, className, children, title }: { tono: Tono; className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap', TONO[tono].chip, className)}>
      {children}
    </span>
  )
}

/** Cifra compacta: en el celular caben dos por fila sin perder la etiqueta. */
export function Kpi({
  etiqueta, icono: Icono, tono, valor, de, pie, barra, href, onClick, className,
}: {
  etiqueta: string
  icono: LucideIcon
  tono: Tono
  valor: React.ReactNode
  de?: string
  pie?: React.ReactNode
  barra?: number
  href?: string
  onClick?: () => void
  className?: string
}) {
  const t = TONO[tono]
  const clase = cn(
    'bg-card flex h-full min-w-0 flex-col gap-1.5 rounded-xl border border-border p-3 text-left sm:gap-2 sm:p-4',
    (href || onClick) && 'hover:border-primary/40 transition-colors hover:shadow-sm focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
    className,
  )
  const contenido = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-[12.5px] leading-snug font-medium sm:text-[13px]">{etiqueta}</span>
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', t.chip)}><Icono className="size-4" /></span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className={cn('text-[24px] leading-none font-bold tabular-nums sm:text-[28px]', tono === 'gris' ? 'text-foreground' : t.texto)}>{valor}</span>
        {de && <span className="text-muted-foreground text-[13px] tabular-nums">/ {de}</span>}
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

/** Pestañas subrayadas, como las del detalle del PCI. */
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
            'relative flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-[14px] font-semibold whitespace-nowrap transition-colors',
            valor === v
              ? 'text-primary after:bg-primary after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full'
              : 'text-muted-foreground hover:text-foreground',
            c,
          )}
        >
          {I && <I className="size-4" />}
          {t}
          {n != null && (
            <span className={cn('rounded-full px-1.5 text-[12px] tabular-nums', valor === v ? 'bg-primary/10' : 'bg-secondary')}>{n}</span>
          )}
        </button>
      ))}
    </div>
  )
}

/** Conmutador de dos o más opciones (segmentado), táctil en el celular. */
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
    <div role="group" aria-label={etiqueta} className={cn('bg-secondary inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg p-1', className)}>
      {opciones.map(({ v, t, icono: I }) => (
        <button
          key={v}
          type="button"
          aria-pressed={valor === v}
          onClick={() => cambiar(v)}
          className={cn(
            'flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-semibold whitespace-nowrap transition-colors sm:min-h-8',
            valor === v ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground hover:text-foreground',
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
 * Tarjeta plegable solo en el celular: por debajo de `lg` se abre y cierra
 * con su cabecera; en escritorio siempre está abierta.
 */
export function Plegable({
  titulo, icono: Icono, resumen, abiertoInicial = false, className, cuerpoClassName, children, tono,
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
    <section className={cn('bg-card rounded-xl border border-border', className)}>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls={id}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left lg:pointer-events-none lg:cursor-default"
      >
        {Icono && <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', TONO[tono ?? 'azul'].chip)}><Icono className="size-4" /></span>}
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] leading-snug font-semibold">{titulo}</span>
          {resumen && <span className="text-muted-foreground block text-[12.5px] leading-snug">{resumen}</span>}
        </span>
        <ChevronDown className={cn('text-muted-foreground size-5 shrink-0 transition-transform lg:hidden', abierto && 'rotate-180')} aria-hidden />
      </button>
      <div id={id} className={cn('px-4 pb-4', !abierto && 'max-lg:hidden', cuerpoClassName)}>{children}</div>
    </section>
  )
}

/** Barra fina de avance (verde sobre gris). */
export function BarraAvance({ valor, className, tono = 'verde' }: { valor: number; className?: string; tono?: Tono }) {
  return (
    <span className={cn('bg-secondary block h-2 overflow-hidden rounded-full', className)} role="img" aria-label={`${Math.round(valor)} %`}>
      <span className={cn('block h-full rounded-full', TONO[tono].barra)} style={{ width: `${Math.min(Math.max(valor, 0), 100)}%` }} />
    </span>
  )
}
