'use client'

import * as React from 'react'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from '@/lib/hooks/use-session'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'
import { NAV, rotuloDeNav, type NavItem } from '@/lib/constants'
import { LayoutDashboard } from 'lucide-react'
import { cn } from '@/lib/utils'

const CORTOS: Record<string, string> = { 'Programación': 'Programa' }

/** La primera palabra basta en la barra: «Reportes diarios» → «Reportes» */
function rotuloCorto(rotulo: string) {
  const palabras = rotulo.split(' ')
  // «Mi jornada» → «Jornada»: el posesivo solo no dice nada
  const clave = /^mis?$/i.test(palabras[0]) && palabras[1] ? palabras[1] : palabras[0]
  const primera = clave.charAt(0).toUpperCase() + clave.slice(1)
  return CORTOS[primera] ?? primera
}

/**
 * Barra inferior del MODO CAMPO.
 * Objetivos táctiles de 56 px: se usa con guantes, de pie, bajo el sol.
 */
export function BottomNav() {
  const pathname = usePathname()
  const { role, hasModule } = useSession()
  const counts = usePendingCounts()
  // Dentro de la app (T9) la barra inferior es la nativa del rol: no se duplica
  const [enApp, setEnApp] = React.useState(false)
  React.useEffect(() => { setEnApp(/SIGOV-App/.test(navigator.userAgent)) }, [])

  const dashboard: NavItem = {
    href: '/dashboard', label: 'Inicio', icon: LayoutDashboard, roles: [], field: true,
  }

  const items = [
    dashboard,
    ...NAV.filter((n) => n.field && n.roles.includes(role) && (!n.module || hasModule(n.module))),
  ].slice(0, 5)

  const badgeFor = (key?: string) =>
    key === 'pci' ? counts.pciCritical : key === 'sync' ? counts.pendingSync : 0

  if (enApp) return null

  return (
    <nav
      // en-app:hidden evita que la barra web asome un instante antes de la hidratación
      // Propuesta Enterprise: barra flotante con radio y sombra; el fondo sigue sólido (el vidrio se lavaba al sol)
      className="bg-card border-border fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+10px)] z-40 overflow-hidden rounded-2xl border shadow-[0_12px_32px_-12px_rgb(16_24_40/.35)] lg:hidden en-app:hidden"
      aria-label="Navegación de campo"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
          const badge = badgeFor(item.badge)
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'focus-visible:ring-ring relative flex h-16 flex-col items-center justify-center gap-1 px-0.5 transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset active:[&>span:first-child]:bg-nav-pill',
                  active ? 'text-primary' : 'text-text-secondary'
                )}
              >
                {/* El activo: píldora azul tenue detrás del ícono (vida y color, 22/12) */}
                <span className={cn('relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-150 ease-out', active && 'bg-nav-pill')}>
                  <item.icon aria-hidden className={cn('size-[22px]', active ? 'stroke-2' : 'stroke-[1.75]')} />
                  {badge > 0 && (
                    <span className="bg-primary text-primary-foreground ring-card absolute -top-0.5 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-[4px] px-1 text-[12px] leading-none font-semibold tabular-nums ring-2">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </span>
                {/* Nombre corto: con cinco destinos en 390 px, «Programación» y
                    «Reportes diarios» salían cortados («Programac…») */}
                <span className={cn('max-w-full truncate text-[12px] leading-4', active ? 'font-semibold' : 'font-medium')}>
                  {item.href === '/dashboard' ? 'Inicio' : rotuloCorto(rotuloDeNav(item, role))}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
