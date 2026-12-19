import { fmtDate } from '@/lib/utils'

/**
 * Rediseño UX (22/12): utilidades de presentación para listas largas por
 * fecha (Notificaciones, Alertas, Bitácora). Solo ordenan lo ya cargado.
 */

/** Hora local (hh:mm) de un instante; la fecha ya la dice el encabezado del grupo */
export function hora(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit' }).format(d)
}

/** Agrupa filas ya ordenadas (más recientes primero) por día: Hoy, Ayer, el día de la semana o la fecha */
export function agruparPorDia<T>(filas: T[], fecha: (f: T) => string) {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const grupos: { clave: string; titulo: string; filas: T[] }[] = []
  for (const f of filas) {
    const d = new Date(fecha(f))
    const dia = new Date(d)
    dia.setHours(0, 0, 0, 0)
    const clave = Number.isNaN(dia.getTime()) ? 'sin-fecha' : dia.toISOString()
    let g = grupos.find((x) => x.clave === clave)
    if (!g) {
      const dif = Math.round((hoy.getTime() - dia.getTime()) / 86_400_000)
      const titulo = clave === 'sin-fecha' ? 'Sin fecha'
        : dif <= 0 ? 'Hoy'
        : dif === 1 ? 'Ayer'
        : dif < 7 ? new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'short' }).format(dia)
        : fmtDate(dia, 'long')
      g = { clave, titulo, filas: [] }
      grupos.push(g)
    }
    g.filas.push(f)
  }
  return grupos
}
