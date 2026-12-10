import { fmtNumber, fmtMetrado } from '@/lib/utils'

/**
 * Ronda 7 (R7-MR-03 / R7-MR-06): filas de `avance_diario_por_unidad` (una por
 * día y unidad) y sus totales por unidad. Nunca se suman unidades distintas;
 * lo registrado se separa por estado del parte y lo programado (con meta) de
 * lo ejecutado sin meta en el período.
 */
export interface FilaAvanceUnidad {
  dia: string
  unidad: string
  meta: number
  partidas: number
  culminadas?: number
  registrado: number
  borrador: number
  por_validar: number
  observado: number
  validado: number
  registrado_programado: number
  validado_programado: number
  registrado_sin_meta: number
  validado_sin_meta: number
  registros: number
  fotos: number
}

export const CAMPOS_AVANCE = ['meta', 'partidas', 'registrado', 'borrador', 'por_validar', 'observado', 'validado',
  'registrado_programado', 'validado_programado', 'registrado_sin_meta', 'validado_sin_meta', 'registros', 'fotos'] as const
export type TotalesUnidad = Record<(typeof CAMPOS_AVANCE)[number], number> & { unidad: string }

const nuevo = (unidad: string): TotalesUnidad => ({ unidad, ...Object.fromEntries(CAMPOS_AVANCE.map((c) => [c, 0])) } as TotalesUnidad)
const redondear = (v: number) => Math.round(v * 1000) / 1000
/** «0,50 m³», «10 m²»: la cifra con su unidad y sus decimales reales. */
export const cant = (v: number, u: string) => `${fmtMetrado(redondear(v))} ${u}`
export const pct = (a: number, b: number) => `${fmtNumber((100 * a) / b, 1)} %`

/** Qué hay en lo registrado según el estado del parte (solo lo que no es cero). */
export function estadoDelRegistrado(t: Pick<TotalesUnidad, 'borrador' | 'por_validar' | 'observado' | 'validado'>, u: string) {
  return ([['borrador', t.borrador], ['por validar', t.por_validar], ['observado', t.observado], ['validado', t.validado]] as const)
    .filter(([, v]) => Number(v) > 0).map(([e, v]) => `${e} ${cant(Number(v), u)}`).join(' · ') || 'sin registros'
}

export function totalesPorUnidad(filas: FilaAvanceUnidad[]): TotalesUnidad[] {
  const m = new Map<string, TotalesUnidad>()
  for (const f of filas) {
    const t = m.get(f.unidad) ?? nuevo(f.unidad)
    for (const c of CAMPOS_AVANCE) t[c] = redondear(t[c] + Number(f[c] ?? 0))
    m.set(f.unidad, t)
  }
  // Primero las unidades con meta (las comparables), luego lo más registrado
  return [...m.values()].sort((a, b) => Number(b.meta > 0) - Number(a.meta > 0) || b.meta - a.meta || b.registrado - a.registrado || a.unidad.localeCompare(b.unidad))
}
