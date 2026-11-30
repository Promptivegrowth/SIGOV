/**
 * Lee los plazos de vencimiento de un oficio de PCI (texto del PDF, de un
 * .txt o pegado). Formato de COVINCA (ejemplos de Elvis, 30/11/2026):
 *
 *   PCI N°065- (ST3) plazos de vencimiento de atención en campo:
 *   Día 1   :  martes, 24 de Noviembre de 2026
 *   Día 14  :  martes, 15 de Diciembre de 2026
 *
 * También acepta la fecha como 24/11/2026. Devuelve las fechas por plazo
 * (días) en ISO y el número de PCI si el texto lo nombra.
 */
const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

export interface PlazosDelOficio {
  fechas: Record<string, string>
  pci: string | null
  /** Las líneas reconocidas, para mostrarlas tal como se leyeron */
  lineas: { plazo: number; fecha: string; texto: string }[]
}

export function leerPlazosDelOficio(texto: string): PlazosDelOficio {
  const t = sinTildes(texto).replace(/ /g, ' ')
  const fechas: Record<string, string> = {}
  const lineas: PlazosDelOficio['lineas'] = []
  const iso = (d: number, m: number, y: number) =>
    d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 2000 && y <= 2100
      ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null
  // «Dia 7 : miercoles, 2 de Diciembre de 2026» o «Dia 7: 02/12/2026»
  const re = /D[ií]a\s*(\d{1,2})\s*[:.\-–]?\s*(?:[a-z]+\s*,?\s*)?(?:(\d{1,2})\s+de\s+([a-z]+)\s+(?:de(?:l)?\s+)?(\d{4})|(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}))/gi
  for (const m of t.matchAll(re)) {
    const plazo = Number(m[1])
    const fecha = m[2]
      ? iso(Number(m[2]), MESES[m[3].toLowerCase()] ?? 0, Number(m[4]))
      : iso(Number(m[5]), Number(m[6]), Number(m[7]))
    if (!fecha || !plazo) continue
    fechas[String(plazo)] = fecha
    lineas.push({ plazo, fecha, texto: m[0].replace(/\s+/g, ' ').trim() })
  }
  const p = /PCI\s*N?\s*[°ºo.]*\s*0*(\d{1,4})/i.exec(t)
  return { fechas, pci: p ? p[1] : null, lineas }
}

/** El número de PCI sin ceros ni prefijo, para comparar «PCI-2026-065» con «065». */
export const numeroDePci = (codigo: string | null | undefined) => {
  const m = /(\d+)\s*$/.exec(String(codigo ?? ''))
  return m ? String(Number(m[1])) : null
}
