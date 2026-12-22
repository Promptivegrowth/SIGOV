'use client'

import * as React from 'react'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from '@/lib/hooks/use-session'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'
import { NAV, rotuloDeNav, type NavItem } from '@/lib/constants'
import { LayoutDashboard } from 'lucide-react'
import { cn } from '@/lib/utils'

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
      // Fondo sólido con filete superior de 1 px: sin sombra ni vidrio (se lavaba al sol)
      className="safe-bottom bg-card border-border fixed inset-x-0 bottom-0 z-40 border-t lg:hidden en-app:hidden"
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
                  'focus-visible:ring-ring relative flex h-16 flex-col items-center justify-center gap-1 px-0.5 transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset',
                  active ? 'text-primary' : 'text-text-secondary'
                )}
              >
                {/* El activo: línea superior de 2 px, sin burbuja */}
                {active && <span aria-hidden className="bg-primary absolute inset-x-3 top-0 h-0.5 rounded-b-[2px]" />}
                <span className="relative grid h-8 place-items-center">
                  <item.icon aria-hidden className="size-[22px] stroke-[1.75]" />
                  {badge > 0 && (
                    <span className="bg-primary text-primary-foreground ring-card absolute top-0 -right-3 flex h-5 min-w-5 items-center justify-center rounded-[4px] px-1 text-[12px] leading-none font-semibold tabular-nums ring-2">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </span>
                {/* El mismo nombre que en el menú del rol («Reporte diario» para la cuadrilla) */}
                <span className={cn('max-w-full truncate text-[12px] leading-4', active ? 'font-semibold' : 'font-medium')}>
                  {item.href === '/dashboard' ? 'Inicio' : rotuloDeNav(item, role)}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
