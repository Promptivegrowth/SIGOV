'use client'


import { useRastroNavegacion } from '@/lib/hooks/use-volver'
import { MarcaVigenteSync } from '@/components/gestion/config-secciones'
import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'
import { BottomNav } from './bottom-nav'
import { PieDeCampana } from './banda-de-marca'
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

  React.useEffect(() => setMobileOpen(false), [pathname])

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
          'flex min-h-[calc(var(--vh)_*_100)] flex-col transition-[padding] duration-300 ease-out',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-[264px]'
        )}
      >
        {/* Rediseño UX (22/12): sin la banda de marca de 62 px. La marca va
            en la barra lateral (escritorio) y en el encabezado compacto
            (celular); la campaña sigue cerrando la pantalla en escritorio. */}
        <Topbar onMenuClick={() => setMobileOpen(true)} />
        <OfflineBanner />
        <MarcaVigenteSync />

        {/* El hueco inferior es para la barra web de campo; dentro de la app
            Android esa barra no se pinta (la pone la app) y el hueco sobra */}
        <main className="flex-1 pb-24 lg:pb-0 en-app:pb-4">
          <AnimatePresence mode="wait">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {bloqueada ? null : children}
            </motion.div>
          </AnimatePresence>
        </main>

        <PieDeCampana className="hidden lg:flex" />
      </div>

      <BottomNav />
      <InstallPrompt />
    </div>
  )
}
