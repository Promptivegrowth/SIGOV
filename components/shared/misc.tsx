'use client'

import * as React from 'react'
import { CircleAlert, Inbox, type LucideIcon } from 'lucide-react'
import { cn, fmtProgresiva, toISODate } from '@/lib/utils'
import { SEMAFORO, type Semaforo } from '@/lib/constants'
import { Button } from '@/components/ui/button'

// ─── Estado vacío ─────────────────────────────────────────────────────────
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    // Panel con borde, ícono de 18 px en un círculo tenue de la marca (36 px),
    // título, una frase y una acción outline (DESIGN.md, vida y color). Dentro de una tarjeta o una celda no repite
    // el borde: ya lo pone el contenedor.
    <div
      className={cn(
        'border-border bg-card flex flex-col items-center justify-center rounded-md border px-6 py-10 text-center',
        'in-data-[slot=card]:border-0 in-data-[slot=card]:bg-transparent in-[td]:border-0 in-[td]:bg-transparent',
        className
      )}
    >
      <span aria-hidden className="bg-info-bg text-primary mb-3 grid size-9 place-items-center rounded-full">
        <Icon className="size-[18px] stroke-[1.75]" />
      </span>
      <h3 className="text-foreground text-sm leading-5 font-semibold">{title}</h3>
      {description && (
        <p className="text-muted-foreground mt-1 max-w-md text-[13px] leading-5">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// ─── Semáforo de PCI ──────────────────────────────────────────────────────
export function SemaforoDot({ value, className }: { value: Semaforo; className?: string }) {
  const s = SEMAFORO[value] ?? SEMAFORO.verde
  return (
    <span
      role="img"
      aria-label={s.label}
      className={cn('inline-block size-2 shrink-0 rounded-full', s.className, className)}
      title={s.label}
    />
  )
}

/**
 * El color es el dato, pero el texto va en su «tinta» para leerse (AA) sobre
 * el fondo tenue. Radio 4, borde de 1 px y punto de 6 px; «Vencido» es el
 * único estado relleno (sólido, texto blanco).
 */
export function SemaforoBadge({ value, days }: { value: Semaforo; days?: number | null }) {
  const s = SEMAFORO[value] ?? SEMAFORO.verde
  const relleno = value === 'vencido'
  return (
    <span
      className="inline-flex h-6 items-center gap-1.5 rounded-[4px] border px-2 text-[12px] leading-4 font-medium whitespace-nowrap"
      style={
        relleno
          ? { color: '#fff', background: 'var(--sem-vencido)', borderColor: 'var(--sem-vencido)' }
          : {
              color: `var(--sem-${value}-ink)`,
              background: `color-mix(in oklch, var(--sem-${value}) 12%, transparent)`,
              borderColor: `color-mix(in oklch, var(--sem-${value}) 35%, transparent)`,
            }
      }
    >
      {!relleno && <span aria-hidden className="size-1.5 rounded-full" style={{ background: `var(--sem-${value})` }} />}
      {s.label}
      {days != null && value !== 'ok' && (
        <span className="tabular-nums opacity-80">
          {days < 0 ? `${Math.abs(days)}d` : `${days}d`}
        </span>
      )}
    </span>
  )
}

// ─── Progresiva ───────────────────────────────────────────────────────────
export function Progresiva({
  from,
  to,
  className,
}: {
  from: number | null | undefined
  to?: number | null
  className?: string
}) {
  return (
    <span className={cn('font-mono text-[12px] tabular-nums whitespace-nowrap', className)}>
      {fmtProgresiva(from)}
      {to != null && to !== from && <span className="text-muted-foreground"> → {fmtProgresiva(to)}</span>}
    </span>
  )
}

// ─── Barra de progreso con etiqueta ───────────────────────────────────────
export function ProgressBar({
  value,
  max = 100,
  label,
  className,
  showValue = true,
  tone,
}: {
  value: number
  max?: number
  label?: string
  className?: string
  showValue?: boolean
  tone?: 'primary' | 'success' | 'warning' | 'danger'
}) {
  const pct = Math.min((value / (max || 1)) * 100, 100)
  const auto = pct >= 100 ? 'success' : pct >= 60 ? 'primary' : pct >= 30 ? 'warning' : 'danger'
  const t = tone ?? auto
  // Cada tono, con su degradado (claro → pleno) y el color de su halo
  const colors = {
    primary: 'sigov-barra-primary',
    success: 'sigov-barra-success',
    warning: 'sigov-barra-warning',
    danger: 'sigov-barra-danger',
  }
  return (
    <div className={className}>
      {(label || showValue) && (
        <div className="mb-1 flex items-center justify-between gap-2 text-[12px] leading-4">
          {label && <span className="text-muted-foreground truncate">{label}</span>}
          {showValue && <span className="text-text-secondary font-semibold tabular-nums">{pct.toFixed(0)}%</span>}
        </div>
      )}
      {/* 26/12 (2.ª ronda): riel hundido de 8 px; la barra se llena al aparecer,
          con degradado del tono, un brillo que la recorre y la punta encendida */}
      <div className="sigov-riel h-2 overflow-hidden rounded-full">
        {pct > 0 && <div className={cn('sigov-crece sigov-barra-viva h-full rounded-full', colors[t])} style={{ width: `${Math.max(pct, 2)}%` }} />}
      </div>
    </div>
  )
}

// ─── Filtro por rango de fechas (presets) ─────────────────────────────────
export const DATE_PRESETS = [
  { key: '7d', label: '7 días', days: 7 },
  { key: '30d', label: '30 días', days: 30 },
  { key: '90d', label: '90 días', days: 90 },
  { key: 'ytd', label: 'Este año', days: 365 },
] as const

export type DatePresetKey = (typeof DATE_PRESETS)[number]['key']

export function DateRangeTabs({
  value,
  onChange,
}: {
  value: DatePresetKey
  onChange: (v: DatePresetKey) => void
}) {
  // Grupo segmentado con borde: 32 px en escritorio, 44 en el celular (dedo)
  return (
    <div role="group" aria-label="Periodo" className="border-border bg-surface-subtle no-scrollbar inline-flex h-11 max-w-full items-stretch overflow-x-auto rounded-md border p-0.5 lg:h-8">
      {DATE_PRESETS.map((p) => (
        <button
          key={p.key}
          type="button"
          aria-pressed={value === p.key}
          onClick={() => onChange(p.key)}
          className={cn(
            'focus-visible:ring-ring shrink-0 rounded-[4px] border px-3 text-[13px] leading-4 font-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none',
            value === p.key
              ? 'bg-card text-foreground border-border-strong'
              : 'text-text-secondary hover:text-foreground border-transparent'
          )}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}

export function rangeFromPreset(key: DatePresetKey): { from: string; to: string } {
  const to = new Date()
  const preset = DATE_PRESETS.find((p) => p.key === key) ?? DATE_PRESETS[1]
  const from = key === 'ytd' ? new Date(to.getFullYear(), 0, 1) : new Date(Date.now() - preset.days * 86400000)
  const iso = (d: Date) => toISODate(d)
  return { from: iso(from), to: iso(to) }
}

// ─── Error de carga con reintento ─────────────────────────────────────────
export function LoadError({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <EmptyState
      icon={CircleAlert}
      title="No se pudieron cargar los datos"
      description={message ?? 'Revisa tu conexión e inténtalo de nuevo.'}
      action={onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Reintentar</Button>}
    />
  )
}
