import { fmtNumber } from '@/lib/utils'

/**
 * Ronda 6 (REP-05): un metrado solo se suma con otro de la misma unidad.
 * «1 und + 0,50 m³» no es «1,5»: se muestran los subtotales por unidad y,
 * como total general, el número de actividades.
 */
export interface SubtotalUnidad { unidad: string; total: number; actividades: number }

export function metradoPorUnidad<T>(filas: T[], cantidad: (f: T) => number | string | null | undefined, unidad: (f: T) => string | null | undefined): SubtotalUnidad[] {
  const m = new Map<string, SubtotalUnidad>()
  for (const f of filas) {
    const q = Number(cantidad(f) ?? 0)
    const u = (unidad(f) ?? '').trim() || 'sin unidad'
    const s = m.get(u) ?? { unidad: u, total: 0, actividades: 0 }
    s.total = Math.round((s.total + (Number.isFinite(q) ? q : 0)) * 100) / 100
    s.actividades += 1
    m.set(u, s)
  }
  return [...m.values()].sort((a, b) => b.actividades - a.actividades || a.unidad.localeCompare(b.unidad))
}

/** «1 und · 0,50 m³» (precisión de 2 decimales, sin ceros de relleno en enteros). */
export function textoPorUnidad(subtotales: SubtotalUnidad[]): string {
  if (!subtotales.length) return '—'
  return subtotales.map((s) => `${fmtNumber(s.total, Number.isInteger(s.total) ? 0 : 2)} ${s.unidad}`).join(' · ')
}

/** El total que se puede mostrar en un solo número: solo si hay una unidad. */
export function totalUnico(subtotales: SubtotalUnidad[]): { valor: number; unidad: string } | null {
  return subtotales.length === 1 ? { valor: subtotales[0].total, unidad: subtotales[0].unidad } : null
}
