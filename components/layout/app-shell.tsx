'use client'


import { useRastroNavegacion } from '@/lib/hooks/use-volver'
import { MarcaVigenteSync } from '@/components/gestion/config-secciones'
import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'
import { BottomNav } from './bottom-nav'
import { InstallPrompt } from './install-prompt'
import { OfflineBanner } from './offline-banner'
import { useSession } from '@/lib/hooks/use-session'
import { NAV } from '@/lib/constants'
import { useRutasOcultas, rutaOculta } from '@/lib/permisos'
import { cn } from '@/lib/utils'

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  // Ronda 6 (REP-04): el rastro de pantallas de la pestaña, para que «Volver» regrese al origen
  useRastroNavegacion()
  const router = useRouter()
  const { can, role, hasModule, service } = useSession()
  const [collapsed, setCollapsed] = React.useState(false)
  const [mobileOpen, setMobileOpen] = React.useState(false)

  // Preferencia de sidebar colapsado
  React.useEffect(() => {
    setCollapsed(localStorage.getItem('sigov.sidebar') === 'collapsed')
  }, [])

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((v) => {
      localStorage.setItem('sigov.sidebar', v ? 'expanded' : 'collapsed')
      return !v
    })
  }, [])

  // Atajo «[»: contrae o expande la barra lateral (fuera de campos de texto)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      toggleCollapsed()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleCollapsed])

  React.useEffect(() => setMobileOpen(false), [pathname])

  // Cada pantalla entra subiendo 8 px (26/12). Se reinicia la animación sobre
  // el mismo nodo en vez de remontar la página: el estado de la pantalla y
  // de los layouts anidados no se pierde.
  const pagina = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const el = pagina.current
    if (!el) return
    el.classList.remove('sigov-pagina-entra')
    void el.offsetWidth
    el.classList.add('sigov-pagina-entra')
  }, [pathname])

  // Guardia de acceso: un módulo apagado para el servicio activo — o un módulo
  // fuera del rol — no debe ser alcanzable escribiendo la URL a mano. Mientras
  // se redirige no se muestra nada: ni un instante de la página ajena.
  const ocultas = useRutasOcultas(service.id, role)
  const bloqueada = React.useMemo(() => {
    // Las sub-páginas de Gestión (roles, cuadrillas, historial de accesos, catálogos) no
    // tienen entrada propia en el menú: heredan la regla de «Gestión» (solo Administrador).
    const ruta = pathname === '/gestion' || pathname.startsWith('/gestion/') ? '/gestion/usuarios' : pathname
    const item = NAV.filter((n) => ruta === n.href || ruta.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]
    if (rutaOculta(ocultas, pathname)) return true
    // El Jefe atiende desde la app sus hallazgos SSOMA y carga versiones de sus documentos (guía Jefe F6; la base limita a su cuadrilla)
    if (role === 'jefe_cuadrilla' && (pathname.startsWith('/ssoma/hallazgos') || pathname === '/ssoma/documentos')) return false
    if (!item) return false
    return Boolean((item.module && !hasModule(item.module)) || !item.roles.includes(role))
  }, [pathname, hasModule, role, ocultas])
  React.useEffect(() => {
    if (!bloqueada) return
    // CP-01: el intento queda en el historial de accesos (quién, qué ruta, cuándo)
    void fetch('/api/accesos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evento: 'denegado', ruta: pathname }) }).catch(() => {})
    router.replace('/dashboard')
  }, [bloqueada, router]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cn('bg-background min-h-[calc(var(--vh)_*_100)]', can.field && 'field-mode')}>
      <Sidebar
        collapsed={collapsed}
        onToggle={toggleCollapsed}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      <div
        className={cn(
          'flex min-h-[calc(var(--vh)_*_100)] flex-col transition-[padding] duration-200 ease-out motion-reduce:transition-none',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-[260px]'
        )}
      >
        {/* Dirección sobria (22/12): sin banda de marca ni pie de campaña en
            degradado. La marca va en la barra lateral (escritorio) y en el
            encabezado compacto (celular); la página, sobre su fondo neutro. */}
        <Topbar onMenuClick={() => setMobileOpen(true)} />
        <OfflineBanner />
        <MarcaVigenteSync />

        {/* El hueco inferior es para la barra web de campo; dentro de la app
            Android esa barra no se pinta (la pone la app) y el hueco sobra */}
        <main className="flex-1 pb-24 lg:pb-0 en-app:pb-4">
          <div ref={pagina} className="sigov-pagina sigov-pagina-entra">
            {bloqueada ? null : children}
          </div>
        </main>
      </div>

      <BottomNav />
      <InstallPrompt />
    </div>
  )
}
