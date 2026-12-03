'use client'

import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'

/**
 * Ronda 6 (REP-04): «Volver» lleva a la pantalla desde la que se abrió la
 * ficha (con su pestaña, filtros y página, que viven en la URL o en la
 * sesión), no a un listado fijo. Solo si se llegó por un enlace directo, sin
 * nada antes en esta pestaña, se usa el destino predeterminado del módulo.
 *
 * El rastro es la pila de rutas visitadas en esta pestaña (sessionStorage):
 * si la nueva ruta es la penúltima, fue un «atrás» y se desapila.
 */
const CLAVE = 'sigov:rastro'

function leer(): string[] {
  try { return JSON.parse(sessionStorage.getItem(CLAVE) ?? '[]') } catch { return [] }
}

/** Se monta una vez en el armazón de la app y anota cada pantalla. */
export function useRastroNavegacion() {
  const pathname = usePathname()
  React.useEffect(() => {
    const ruta = pathname
    const pila = leer()
    if (pila[pila.length - 1] === ruta) return
    if (pila[pila.length - 2] === ruta) pila.pop()
    else pila.push(ruta)
    try { sessionStorage.setItem(CLAVE, JSON.stringify(pila.slice(-30))) } catch { /* sin sesión: Volver usa el destino fijo */ }
    // Solo la ruta: cambiar un filtro (misma ruta) no es una pantalla nueva
  }, [pathname])
}

/** Una función «volver»: atrás si hay de dónde, o el destino del módulo. */
export function useVolver(destino: string) {
  const router = useRouter()
  return React.useCallback(() => {
    if (leer().length > 1 && window.history.length > 1) router.back()
    else router.push(destino)
  }, [router, destino])
}

/**
 * Un estado que se recuerda en la sesión de la pestaña (filtros de una
 * pantalla de consulta): al volver de una ficha, o al entrar desde el menú,
 * la pantalla aparece como se dejó.
 */
export function useRecordado<T>(clave: string, inicial: T): [T, (v: T) => void] {
  const [valor, setValor] = React.useState<T>(inicial)
  React.useEffect(() => {
    try {
      const s = sessionStorage.getItem(`sigov:${clave}`)
      if (s != null) setValor(JSON.parse(s))
    } catch { /* nada recordado */ }
  }, [clave])
  const poner = React.useCallback((v: T) => {
    setValor(v)
    try { sessionStorage.setItem(`sigov:${clave}`, JSON.stringify(v)) } catch { /* sin sesión */ }
  }, [clave])
  return [valor, poner]
}
