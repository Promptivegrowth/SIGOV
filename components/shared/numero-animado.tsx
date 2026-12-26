'use client'

import * as React from 'react'
import { fmtNumber } from '@/lib/utils'

/**
 * Una cifra que llega contando (26/12, observación del supervisor: «que no sea
 * tan plano»).
 *
 * Cuenta desde 0 la primera vez y, si el dato cambia (Actualizar, cambio de
 * filtro), desde el valor anterior hasta el nuevo. Dura poco —lo justo para
 * que el ojo note el dato, no para hacerlo esperar— y desacelera al final.
 * Con «reducir movimiento» muestra el valor directo.
 *
 * El número exacto va siempre en el DOM para lectores de pantalla y en el
 * render del servidor: lo animado es solo la presentación.
 */
export function NumeroAnimado({
  valor,
  decimales = 0,
  duracion = 1600,
  formato,
}: {
  valor: number
  decimales?: number
  duracion?: number
  /** Formateo propio; por defecto, el de cifras del sistema */
  formato?: (n: number) => string
}) {
  const fmt = React.useCallback((n: number) => (formato ? formato(n) : fmtNumber(n, decimales)), [formato, decimales])
  const ref = React.useRef<HTMLSpanElement>(null)
  const previo = React.useRef(0)

  // Antes del primer pintado: así no se ve la cifra final y luego el 0
  useAntesDePintar(() => {
    const el = ref.current
    if (!el || !Number.isFinite(valor)) return
    const desde = previo.current
    previo.current = valor
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (quieto || desde === valor) {
      el.textContent = fmt(valor)
      return
    }
    el.textContent = fmt(desde)
    let raf = 0
    const t0 = performance.now()
    const paso = (t: number) => {
      const p = Math.min(1, (t - t0) / duracion)
      const e = 1 - Math.pow(1 - p, 3) // desacelera al final
      const n = desde + (valor - desde) * e
      // Mientras cuenta, enteros si el dato es entero: sin decimales bailando
      el.textContent = p < 1 ? fmt(decimales ? n : Math.round(n)) : fmt(valor)
      if (p < 1) raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [valor, duracion, fmt, decimales])

  return (
    <span ref={ref} className="tabular-nums">
      {fmt(valor)}
    </span>
  )
}

/**
 * Para las celdas que reciben la cifra ya formateada («1,234», «12.5»): si el
 * texto es solo un número en el formato del sistema, lo anima conservando sus
 * decimales; si es otra cosa («—», «Sin meta»), lo deja tal cual.
 */
export function CifraAnimada({ texto }: { texto: string }) {
  const leido = React.useMemo(() => leerCifra(texto), [texto])
  if (!leido) return <>{texto}</>
  return <NumeroAnimado valor={leido.valor} decimales={leido.decimales} />
}

function leerCifra(texto: string): { valor: number; decimales: number } | null {
  const t = texto.trim()
  if (!/^-?[\d.,\s  ]+$/.test(t) || !/\d/.test(t)) return null
  const partes = new Intl.NumberFormat('es-PE').formatToParts(1234.5)
  const miles = partes.find((p) => p.type === 'group')?.value ?? ','
  const decimal = partes.find((p) => p.type === 'decimal')?.value ?? '.'
  const limpio = t.replace(/[\s  ]/g, '').split(miles).join('').replace(decimal, '.')
  const valor = Number(limpio)
  if (!Number.isFinite(valor)) return null
  const decimales = limpio.includes('.') ? limpio.split('.')[1].length : 0
  // Comprobación de ida y vuelta: si no se reescribe igual, no se toca
  if (fmtNumber(valor, decimales).replace(/[\s  ]/g, '') !== t.replace(/[\s  ]/g, '')) return null
  return { valor, decimales }
}

const useAntesDePintar =typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect
