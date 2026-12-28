'use client'

import * as React from 'react'
import Link from 'next/link'
import { TrendingUp, TrendingDown, Minus, ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { NumeroAnimado } from '@/components/shared/numero-animado'

export interface StatCardProps {
  label: string
  /** Número (se formatea), texto o un nodo ya armado */
  value: React.ReactNode
  unit?: string
  hint?: string
  /** Ícono de 16 px junto a la etiqueta, en el tono de la celda */
  icon?: React.ComponentType<{ className?: string }>
  trend?: number | null
  trendLabel?: string
  /**
   * El tono de la celda: pinta el filete corto superior y el ícono, nunca el
   * número. Solo `danger` colorea además el valor (es un incumplimiento).
   * `default` toma el tono que le toca por posición en la franja (azul,
   * verde, navy, lima); los demás fijan uno: `primary`/`info` azul,
   * `success` verde, `warning` ámbar, `navy`, `lima`, `orange`.
   */
  tone?: StatTone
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

export type StatTone = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'alerta' | 'info' | 'navy' | 'lima' | 'orange'

/** El color de acento de cada tono (`default` hereda el de la franja) */
const ACENTO: Record<Exclude<StatTone, 'default'>, string> = {
  primary: 'var(--tone-blue)',
  info: 'var(--tone-blue)',
  success: 'var(--tone-green)',
  warning: 'var(--warning)',
  danger: 'var(--sem-rojo)',
  // Rojo de acento sin pintar la cifra: el indicador es de fallos, pero hoy no hay ninguno
  alerta: 'var(--sem-rojo)',
  navy: 'var(--tone-navy)',
  lima: 'var(--tone-lima)',
  orange: 'var(--tone-orange)',
}

/**
 * Una celda de indicador (vida y color, 22/12).
 *
 * Etiqueta → valor → meta. La identidad de la celda es pequeña: un filete de
 * 3 × 20 px arriba y, si lo hay, el ícono de 16 px junto a la etiqueta, ambos
 * en el tono de la celda. El número queda siempre oscuro salvo un
 * incumplimiento (`tone="danger"`), que va en rojo. Sin burbuja ni elevación;
 * la cifra llega contando (26/12) y las celdas entran en cascada. Va dentro de un `StatStrip`, que pone el borde, los
 * divisores y reparte los tonos por posición.
 * El valor baja a 20/28 en el celular para que los montos quepan en 2 columnas.
 */
export function StatCard({
  label, value, unit, hint, icon: Icon, trend, trendLabel,
  tone = 'default', href, onClick, pressed, ariaLabel, decimals = 0, sparkline,
}: StatCardProps) {
  const alerta = tone === 'danger'
  // Sin tono propio, la celda usa el de su posición en la franja (--kpi)
  const estilo = tone === 'default' ? undefined : ({ '--kpi': ACENTO[tone] } as React.CSSProperties)
  const clicable = Boolean(href || onClick)
  // Un estado en palabras («Publicada con cambios») va al tamaño de KPI secundario
  const textual = typeof value === 'string' && /^[^\d]/.test(value.trim())

  const TrendIcon = trend == null ? Minus : trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus
  const meta = trendLabel ?? hint

  const inner = (
    <div
      className={cn(
        // 26/12 (jerarquía de marca): etiqueta arriba, burbuja del ícono a la
        // derecha en el tono de la celda, cifra grande; el tinte y el filete
        // superior los pone la franja (.sigov-franja en globals.css)
        'bg-card group relative flex h-full flex-col px-4 py-4 transition-colors duration-150 ease-out lg:px-5 lg:py-5',
        clicable && 'hover:bg-surface-subtle cursor-pointer',
        pressed && 'bg-surface-subtle'
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2 pt-0.5">
          {alerta && <span aria-hidden className="sigov-punto-vivo bg-destructive size-2 shrink-0 rounded-full" />}
          <span className="text-text-secondary min-w-0 text-[13px] leading-4 font-semibold">{label}</span>
          {clicable && (
            <ArrowRight aria-hidden className="text-muted-foreground group-hover:text-primary size-3.5 shrink-0 transition-[color,transform] duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transform-none" />
          )}
        </span>
        {Icon && (
          <span aria-hidden className="sigov-kpi-burbuja">
            <Icon className="size-[18px] stroke-[1.9]" />
          </span>
        )}
      </div>

      <div className={cn('flex min-w-0 flex-wrap items-baseline gap-x-1', Icon ? 'mt-1 lg:-mt-2' : 'mt-2')}>
        <span
          className={cn(
            'min-w-0 text-2xl leading-8 font-bold tracking-[-0.02em] tabular-nums break-words',
            !textual && 'sm:text-[32px] sm:leading-9',
            alerta ? 'text-destructive' : 'text-foreground'
          )}
        >
          {typeof value === 'number' ? <NumeroAnimado valor={value} decimales={decimals} /> : value}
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
      <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={ariaLabel} className={foco} style={estilo}>
        {inner}
      </button>
    )
  }
  return href ? (
    <Link href={href} aria-label={ariaLabel} className={foco} style={estilo}>
      {inner}
    </Link>
  ) : <div className="h-full" style={estilo}>{inner}</div>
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
 * divisores de 1 px. Cada celda lleva arriba un filete de 3 × 20 px en su
 * tono (`--kpi`): el de su posición en la franja (azul, verde, navy, lima)
 * o el que fije la celda (`style={{ '--kpi': … }}`), p. ej. rojo si es alerta.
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
    <div {...rest} className={cn('sigov-franja-tarjetas', className)}>
      <div
        className={cn(
          // Propuesta Enterprise (28/12): cada indicador es su propia tarjeta,
          // con separación entre ellas; los tonos por posición siguen en .sigov-franja
          'sigov-franja grid gap-3 lg:gap-4 [&>*]:border-border [&>*]:bg-card [&>*]:overflow-hidden [&>*]:rounded-xl [&>*]:border',
          movil === 2 ? 'grid-cols-2' : 'grid-cols-1',
          COLUMNAS[columnas]
        )}
      >
        {children}
      </div>
    </div>
  )
}

/** Tendencia: trazo de 1.5 px en el tono de la celda, sin relleno */
function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(...data, 1)
  const min = Math.min(...data, 0)
  const range = max - min || 1
  const w = 100
  const h = 24
  const step = w / (data.length - 1)
  const points = data.map((d, i) => `${i * step},${h - ((d - min) / range) * h}`).join(' ')

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="mt-3 h-6 w-full text-(--kpi,var(--tone-blue))" aria-hidden="true">
      <polyline className="sigov-sparkline" points={points} pathLength={100} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
