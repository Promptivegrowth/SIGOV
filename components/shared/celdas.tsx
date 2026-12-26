import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * Piezas de celda para las tablas (26/12, 5.ª ronda: «a la tabla le falta
 * vida, color; está muy básica»). Solo presentación.
 *
 * El color de un avatar o de un código sale del propio texto (un hash
 * estable), no de su posición en la lista: reordenar o filtrar no repinta a
 * nadie, y la misma persona tiene el mismo color en todas las pantallas.
 */

// Tonos de la marca para identidades: legibles en claro y oscuro
const TONOS = [
  { fondo: 'bg-[#DCE8F7] dark:bg-[#5B9BE0]/20', texto: 'text-[#014B97] dark:text-[#8FBAEB]', borde: 'border-[#AFC9EA] dark:border-[#5B9BE0]/40' },
  { fondo: 'bg-[#DCEFE3] dark:bg-[#3FB96A]/20', texto: 'text-[#0B6B2E] dark:text-[#6FD08F]', borde: 'border-[#A9D5B8] dark:border-[#3FB96A]/40' },
  { fondo: 'bg-[#FCE3D3] dark:bg-[#F08A4B]/20', texto: 'text-[#9F3C08] dark:text-[#FFA470]', borde: 'border-[#F2BE9C] dark:border-[#F08A4B]/40' },
  { fondo: 'bg-[#E3E9F5] dark:bg-[#A9C4E6]/20', texto: 'text-[#013266] dark:text-[#A9C4E6]', borde: 'border-[#BFCDE6] dark:border-[#A9C4E6]/40' },
  { fondo: 'bg-[#E9F4DC] dark:bg-[#8CCB5E]/20', texto: 'text-[#3F7A1C] dark:text-[#8CCB5E]', borde: 'border-[#C5E2A6] dark:border-[#8CCB5E]/40' },
  { fondo: 'bg-[#EEE6F7] dark:bg-[#B79BE0]/20', texto: 'text-[#5B3A8C] dark:text-[#C9B3EE]', borde: 'border-[#D3C2EA] dark:border-[#B79BE0]/40' },
]

export function tonoDe(texto: string) {
  let h = 0
  for (let i = 0; i < texto.length; i++) h = (h * 31 + texto.charCodeAt(i)) >>> 0
  return TONOS[h % TONOS.length]
}

export function iniciales(nombre?: string | null) {
  const p = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : p[0]?.[1] ?? '')).toUpperCase() || '—'
}

/** Persona: avatar de iniciales en su color + nombre y, si se da, una meta */
export function Persona({ nombre, meta, vacio, className }: {
  nombre?: string | null
  meta?: React.ReactNode
  /** Texto si no hay persona (p. ej. «Sin jefe»): se pinta como aviso */
  vacio?: string
  className?: string
}) {
  if (!nombre) {
    return (
      <span className={cn('text-warning-ink inline-flex items-center gap-2 text-[13px] font-medium', className)}>
        <span aria-hidden className="border-warning-border grid size-8 shrink-0 place-items-center rounded-full border border-dashed text-xs">?</span>
        {vacio ?? '—'}
      </span>
    )
  }
  const t = tonoDe(nombre)
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
      <span aria-hidden className={cn('grid size-8 shrink-0 place-items-center rounded-full border text-[12px] font-semibold', t.fondo, t.texto, t.borde)}>
        {iniciales(nombre)}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate font-medium">{nombre}</span>
        {meta && <span className="text-muted-foreground block truncate text-xs">{meta}</span>}
      </span>
    </span>
  )
}

/** Código (cuadrilla, placa, sector): cápsula mono en su color */
export function CodigoChip({ children, color, className }: { children: string; color?: string; className?: string }) {
  const t = tonoDe(color ?? children)
  return (
    <span className={cn('inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[12px] leading-4 font-semibold whitespace-nowrap', t.fondo, t.texto, t.borde, className)}>
      {children}
    </span>
  )
}
