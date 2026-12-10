/**
 * Ronda 7 (R7-REP-08): una sola búsqueda escrita para listas y bandejas, igual que el Centro de
 * reportes. Sin tildes ni mayúsculas; las fechas se encuentran como se ven (30/11/2026, 30/11) o en
 * formato ISO (2026-11-30). Varias palabras: todas deben aparecer.
 */
export const sinTildes = (t: string | null | undefined) =>
  (t ?? '').normalize('NFD').replace(/\p{Mn}+/gu, '').toLowerCase().trim()

/** Las formas en que una fecha ISO se puede escribir al buscarla. */
export function formasDeFecha(iso: string | null | undefined): string[] {
  if (!iso) return []
  const [a, m, d] = String(iso).slice(0, 10).split('-')
  if (!a || !m || !d) return [String(iso)]
  return [`${a}-${m}-${d}`, `${d}/${m}/${a}`, `${d}/${m}`, `${d}-${m}-${a}`, `${Number(d)}/${Number(m)}/${a}`]
}

export function coincideBusqueda(q: string | null | undefined, campos: (string | null | undefined)[], fechas: (string | null | undefined)[] = []): boolean {
  const t = sinTildes(q)
  if (!t) return true
  const texto = [...campos.map(sinTildes), ...fechas.flatMap(formasDeFecha)].join(' | ')
  return t.split(/\s+/).every((palabra) => texto.includes(palabra))
}
