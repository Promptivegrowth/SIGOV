/**
 * Ronda 7 (R7-MR-01): las cabeceras de los documentos salen del contrato
 * activo —no de «COVINCA 2026 / COVINCA S.A.» fijos— y un contrato de
 * prueba se rotula como tal en pantalla, PDF, Excel e impresión, para que
 * una copia suelta no pase por una programación operativa.
 */

/** El rótulo que llevan los documentos de un contrato no operativo. */
export const ROTULO_NO_OPERATIVO = 'PRUEBA SIGOV – NO OPERATIVO'
export const AVISO_NO_OPERATIVO = `${ROTULO_NO_OPERATIVO} · documento de prueba, sin validez operativa`

type ContratoMin = { code?: string | null; name?: string | null; contract_code?: string | null; client_name?: string | null }

/** Contrato de prueba: su código, nombre o código de contrato lo declaran («PRUEBA», «NO OPERATIVO»). */
export function esContratoNoOperativo(s?: ContratoMin | null): boolean {
  if (!s) return false
  return /(^|[^a-záéíóúñ])prueba([^a-záéíóúñ]|$)|no[\s_-]*operativ/i.test([s.code, s.name, s.contract_code].filter(Boolean).join(' '))
}

/** «COVINCA» → «COVINCA S.A.» (como lo nombra el contrato); cualquier otro cliente, tal cual. */
export function clienteDelContrato(c?: string | null): string {
  const v = (c ?? '').trim()
  if (!v) return '—'
  return /^covinca$/i.test(v) ? 'COVINCA S.A.' : v
}

export interface CabeceraContrato {
  /** Nombre del contrato activo (PROYECTO). */
  proyecto: string
  /** Cliente del contrato activo (CLIENTE). */
  cliente: string
  noOperativo: boolean
  /** El rótulo para títulos, pies y cabeceras de impresión; vacío si el contrato es operativo. */
  marca: string
}

export function cabeceraContrato(s?: ContratoMin | null): CabeceraContrato {
  const noOperativo = esContratoNoOperativo(s)
  return {
    proyecto: (s?.name ?? '').trim() || '—',
    cliente: clienteDelContrato(s?.client_name),
    noOperativo,
    marca: noOperativo ? AVISO_NO_OPERATIVO : '',
  }
}
