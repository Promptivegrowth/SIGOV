'use client'

import * as React from 'react'
import Link from 'next/link'
import { TrendingUp, TrendingDown, Minus, ArrowRight } from 'lucide-react'
import { cn, fmtNumber } from '@/lib/utils'

export interface StatCardProps {
  label: string
  /** Número (se formatea), texto o un nodo ya armado */
  value: React.ReactNode
  unit?: string
  hint?: string
  /** Se acepta por compatibilidad; la celda ya no pinta ícono (DESIGN.md) */
  icon?: React.ComponentType<{ className?: string }>
  trend?: number | null
  trendLabel?: string
  /** Solo `danger` colorea: el valor es un incumplimiento (vencidos, críticos) */
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info'
  href?: string
  /**
   * Celda clicable sin navegación (filtro, abrir panel): se pinta como
   * `<button>`. Usar esto en vez de envolver la celda en otro botón.
   */
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  /** `aria-pressed` del botón (celda que actúa como filtro activo) */
  pressed?: boolean
  /** Nombre accesible del link o botón, si la etiqueta no basta */
  ariaLabel?: string
  decimals?: number
  sparkline?: number[]
  /** Se acepta por compatibilidad; ya no hay entrada escalonada */
  index?: number
}

/**
 * Una celda de indicador (dirección sobria, 22/12).
 *
 * Etiqueta → valor → meta, sin burbuja de ícono, riel de color, count-up ni
 * elevación. El color aparece solo cuando el valor es un incumplimiento
 * (`tone="danger"`): el valor en rojo y un punto de 8 px junto a la
 * etiqueta. Va dentro de un `StatStrip`, que pone el borde y los divisores.
 * El valor baja a 20/28 en el celular para que los montos quepan en 2 columnas.
 */
export function StatCard({
  label, value, unit, hint, trend, trendLabel,
  tone = 'default', href, onClick, pressed, ariaLabel, decimals = 0, sparkline,
}: StatCardProps) {
  const alerta = tone === 'danger'
  const clicable = Boolean(href || onClick)
  // Un estado en palabras («Publicada con cambios») va al tamaño de KPI secundario
  const textual = typeof value === 'string' && /^[^\d]/.test(value.trim())

  const TrendIcon = trend == null ? Minus : trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus
  const meta = trendLabel ?? hint

  const inner = (
    <div
      className={cn(
        'bg-card group flex h-full flex-col px-4 py-4 transition-colors duration-150 ease-out lg:px-5',
        clicable && 'hover:bg-surface-subtle cursor-pointer',
        pressed && 'bg-surface-subtle'
      )}
    >
      <div className="flex items-center gap-2">
        {alerta && <span aria-hidden className="bg-destructive size-2 shrink-0 rounded-full" />}
        <span className="text-text-secondary min-w-0 flex-1 text-[13px] leading-4 font-medium">{label}</span>
        {clicable && (
          <ArrowRight aria-hidden className="text-muted-foreground group-hover:text-primary size-3.5 shrink-0 transition-colors" />
        )}
      </div>

      <div className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-1">
        <span
          className={cn(
            'min-w-0 text-xl leading-7 font-semibold tracking-[-0.01em] tabular-nums break-words',
            !textual && 'sm:text-[28px] sm:leading-8',
            alerta ? 'text-destructive' : 'text-foreground'
          )}
        >
          {typeof value === 'number' ? fmtNumber(value, decimals) : value}
        </span>
        {unit && <span className="text-text-secondary text-sm leading-5">{unit}</span>}
      </div>

      {(trend != null || meta) && (
        <div className="text-muted-foreground mt-1 flex min-w-0 items-center gap-2 text-xs leading-4">
          {trend != null && (
            <span className="text-text-secondary flex shrink-0 items-center gap-0.5 font-medium tabular-nums">
              <TrendIcon aria-hidden className="size-3" />
              {Math.abs(trend).toFixed(1)}%
            </span>
          )}
          {meta && <span className="min-w-0">{meta}</span>}
        </div>
      )}

      {sparkline && sparkline.length > 1 && <Sparkline data={sparkline} />}
    </div>
  )

  const foco =
    'focus-visible:ring-ring block h-full w-full text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset'

  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={ariaLabel} className={foco}>
        {inner}
      </button>
    )
  }
  return href ? (
    <Link href={href} aria-label={ariaLabel} className={foco}>
      {inner}
    </Link>
  ) : inner
}

/** Columnas desde `sm` según el número de celdas de la franja */
const COLUMNAS = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 xl:grid-cols-4',
  5: 'sm:grid-cols-3 xl:grid-cols-5',
  6: 'sm:grid-cols-3 xl:grid-cols-6',
} as const

/**
 * La franja de indicadores: un solo panel con borde y celdas separadas por
 * divisores de 1 px.
 *
 * Cada celda pinta su filete derecho e inferior y la grilla se corre 1 px
 * fuera del panel (que recorta): la última columna y la última fila no
 * duplican el borde, y el hueco de una fila incompleta queda en blanco, no
 * en gris. Sirve también para celdas envueltas en un link o botón.
 *
 * `columnas` (4 por defecto) dice cuántas celdas hay por fila en escritorio:
 * 2 → 2 · 3 → 3 desde sm · 4 → 2 en sm y 4 en xl · 5/6 → 3 en sm y 5/6 en xl.
 */
export function StatStrip({
  children,
  className,
  movil = 1,
  columnas = 4,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode
  className?: string
  /** Columnas en el celular: 1 por defecto; 2 donde la pantalla lo pedía */
  movil?: 1 | 2
  /** Celdas por fila en escritorio (según cuántas hay) */
  columnas?: 2 | 3 | 4 | 5 | 6
}) {
  return (
    <div {...rest} className={cn('border-border bg-card overflow-hidden rounded-md border', className)}>
      <div
        className={cn(
          '-mr-px -mb-px grid [&>*]:border-border [&>*]:bg-card [&>*]:border-r [&>*]:border-b',
          movil === 2 ? 'grid-cols-2' : 'grid-cols-1',
          COLUMNAS[columnas]
        )}
      >
        {children}
      </div>
    </div>
  )
}

/** Tendencia: trazo neutro de 1.5 px, sin relleno */
function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(...data, 1)
  const min = Math.min(...data, 0)
  const range = max - min || 1
  const w = 100
  const h = 24
  const step = w / (data.length - 1)
  const points = data.map((d, i) => `${i * step},${h - ((d - min) / range) * h}`).join(' ')

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="text-muted-foreground mt-3 h-6 w-full" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
