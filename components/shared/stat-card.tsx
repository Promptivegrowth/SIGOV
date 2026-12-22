'use client'

import * as React from 'react'
import Link from 'next/link'
import { TrendingUp, TrendingDown, Minus, ArrowRight } from 'lucide-react'
import { cn, fmtNumber } from '@/lib/utils'

export interface StatCardProps {
  label: string
  value: number | string
  unit?: string
  hint?: string
  /** Se acepta por compatibilidad; la celda ya no pinta ícono (DESIGN.md) */
  icon?: React.ComponentType<{ className?: string }>
  trend?: number | null
  trendLabel?: string
  /** Solo `danger` colorea: el valor es un incumplimiento (vencidos, críticos) */
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info'
  href?: string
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
 */
export function StatCard({
  label, value, unit, hint, trend, trendLabel,
  tone = 'default', href, decimals = 0, sparkline,
}: StatCardProps) {
  const numeric = typeof value === 'number' ? value : null
  const alerta = tone === 'danger'

  const TrendIcon = trend == null ? Minus : trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus
  const meta = trendLabel ?? hint

  const inner = (
    <div
      className={cn(
        'bg-card group flex h-full flex-col px-4 py-4 transition-colors duration-150 ease-out lg:px-5',
        href && 'hover:bg-surface-subtle cursor-pointer'
      )}
    >
      <div className="flex items-center gap-2">
        {alerta && <span aria-hidden className="bg-destructive size-2 shrink-0 rounded-full" />}
        <span className="text-text-secondary min-w-0 flex-1 text-[13px] leading-4 font-medium">{label}</span>
        {href && (
          <ArrowRight aria-hidden className="text-muted-foreground group-hover:text-primary size-3.5 shrink-0 transition-colors" />
        )}
      </div>

      <div className="mt-2 flex items-baseline gap-1">
        <span className={cn('text-[28px] leading-8 font-semibold tracking-[-0.01em] tabular-nums', alerta ? 'text-destructive' : 'text-foreground')}>
          {numeric != null ? fmtNumber(numeric, decimals) : value}
        </span>
        {unit && <span className="text-text-secondary text-sm leading-5">{unit}</span>}
      </div>

      {(trend != null || meta) && (
        <div className="text-muted-foreground mt-1 flex min-w-0 items-center gap-2 text-[12px] leading-4">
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

  return href ? (
    <Link href={href} className="focus-visible:ring-ring block h-full focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset">
      {inner}
    </Link>
  ) : inner
}

/**
 * La franja de indicadores: un solo panel con borde y celdas separadas por
 * divisores de 1 px (4 → 2 → 1 columnas). Los divisores salen del hueco de
 * 1 px de la grilla sobre el color del borde, así que también sirven para
 * celdas envueltas en un botón.
 */
export function StatStrip({
  children,
  className,
  movil = 1,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode
  className?: string
  /** Columnas en el celular: 1 por defecto; 2 donde la pantalla lo pedía */
  movil?: 1 | 2
}) {
  return (
    <div {...rest} className={cn('border-border bg-card overflow-hidden rounded-md border', className)}>
      <div
        className={cn(
          'bg-border grid gap-px xl:grid-cols-4 [&>*]:bg-card',
          movil === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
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
