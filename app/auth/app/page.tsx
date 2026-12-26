'use client'

import * as React from 'react'
import { createClient } from '@/lib/supabase/client'
import { PantallaDeCarga } from '@/components/shared/preloader'

/** Marca de que la sesión del navegador es propia (emitida para la web interna), y de quién. */
const PROPIA = 'sigov-sesion-propia'

/** El usuario dueño de una llave de acceso (sin validarla: eso lo hace el servidor). */
function sujeto(token: string): string | null {
  try {
    const cuerpo = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(cuerpo.padEnd(cuerpo.length + ((4 - (cuerpo.length % 4)) % 4), '='))).sub ?? null
  } catch {
    return null
  }
}

/**
 * Entrada desde la app (revisión visual 18/11, T9: paridad web/móvil).
 *
 * La app abre esta ruta en su visor web con su llave de acceso en el
 * fragmento (#at=…&next=/ruta). El fragmento no viaja al servidor ni queda en
 * los registros. Desde aquí se abre la pantalla pedida, con los mismos
 * módulos, reglas y datos que en la web.
 *
 * Sesión permanente (cambio aprobado el 19/12/2026): la web interna tiene su
 * propia sesión, con su propia llave de renovación (/api/auth/sesion-app), y
 * la reutiliza mientras sea del mismo usuario. Así ninguna de las dos invalida
 * a la otra al renovarse.
 *
 * Las apps anteriores (1.23 o menos) también mandan su llave de renovación
 * (rt). Solo se usa si no se pudo emitir la sesión propia.
 */
export default function EntradaDesdeApp() {
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    const p = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const at = p.get('at'), rt = p.get('rt')
    const next = p.get('next') && p.get('next')!.startsWith('/') ? p.get('next')! : '/dashboard'
    // El fragmento con las llaves no debe quedar en el historial
    window.history.replaceState(null, '', '/auth/app')
    if (!at) { setError('No llegó la sesión de la app. Vuelve a abrir la sección.'); return }
    const sb = createClient()
    const quien = sujeto(at)
    const entrar = () => {
      try { localStorage.setItem('sigov-en-app', '1') } catch { /* sin almacenamiento */ }
      window.location.replace(next)
    }
    void (async () => {
      // 1) Ya hay una sesión propia del mismo usuario y sigue viva: se reutiliza
      let marca: string | null = null
      try { marca = localStorage.getItem(PROPIA) } catch { /* sin almacenamiento */ }
      if (quien && marca === quien) {
        const { data } = await sb.auth.getUser()
        if (data.user?.id === quien) return entrar()
      }
      // 2) Se pide una sesión propia para la web interna
      const r = await fetch('/api/auth/sesion-app', { method: 'POST', headers: { Authorization: `Bearer ${at}` } }).catch(() => null)
      const llaves = r?.ok ? await r.json().catch(() => null) : null
      if (llaves?.access_token && llaves?.refresh_token) {
        const { error: e } = await sb.auth.setSession({ access_token: llaves.access_token, refresh_token: llaves.refresh_token })
        if (!e) {
          try { if (quien) localStorage.setItem(PROPIA, quien) } catch { /* sin almacenamiento */ }
          return entrar()
        }
      }
      // 3) Solo con apps anteriores: la llave compartida, como antes
      if (rt) {
        const { error: e } = await sb.auth.setSession({ access_token: at, refresh_token: rt })
        if (!e) {
          try { localStorage.removeItem(PROPIA) } catch { /* sin almacenamiento */ }
          return entrar()
        }
      }
      setError(r && r.status === 401
        ? 'La sesión de la app venció. Cierra sesión en la app y vuelve a entrar.'
        : 'No se pudo abrir la sección. Revisa la señal y vuelve a intentarlo.')
    })()
  }, [])
  // Mientras se abre, la misma pantalla de carga del sistema (26/12): la app la
  // reconoce como «todavía cargando» y sigue cubriendo con la suya, idéntica,
  // hasta que el destino terminó de abrir. Antes se veía un instante un texto
  // suelto sobre blanco entre la carga de la app y el sistema.
  if (!error) return <PantallaDeCarga mensaje="Abriendo SIGOV" />
  return (
    <main className="flex min-h-[calc(var(--vh)_*_100)] items-center justify-center p-6 text-center text-[14px]">
      <p className="text-destructive">{error}</p>
    </main>
  )
}
