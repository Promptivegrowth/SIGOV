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
  return { fechas, pci: pciDelTexto(t), lineas }
}

/**
 * Ronda 6 (PCI-01): el número de PCI que nombra el oficio. Acepta
 * «PCI N°065-», «PCI Nº 66», «PCI-2026-066», «PCI 066». null si no lo nombra.
 */
export function pciDelTexto(texto: string): string | null {
  const t = sinTildes(texto)
  const m = /PCI\s*[-_]?\s*(?:N(?:ro|um(?:ero)?)?\s*[°º.:]*\s*|No\.?\s*)?(?:20\d{2}\s*[-_/]\s*)?0*(\d{1,4})(?!\d)/i.exec(t)
  return m ? String(Number(m[1])) : null
}

/** El número de PCI en el nombre del archivo («PCI_OFICIO_066_CRUZADO.txt», «Oficio PCI 90.pdf»). */
export function pciDelNombre(nombre: string): string | null {
  const m = /pci\D{0,12}?(?:20\d{2}\D{1,3})?0*(\d{1,4})(?!\d)/i.exec(nombre.replace(/\.[a-z0-9]+$/i, ''))
  return m ? String(Number(m[1])) : null
}

/** El número de PCI sin ceros ni prefijo, para comparar «PCI-2026-065» con «065». */
export const numeroDePci = (codigo: string | null | undefined) => {
  const m = /(\d+)\s*$/.exec(String(codigo ?? ''))
  return m ? String(Number(m[1])) : null
}
