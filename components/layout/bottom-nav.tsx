'use client'

import * as React from 'react'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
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
      // Fondo casi sólido: el vidrio translúcido se lavaba al sol
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/97 shadow-[0_-8px_24px_-16px_rgb(1_50_102/0.35)] backdrop-blur-md lg:hidden en-app:hidden"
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
                  'relative flex h-16 flex-col items-center justify-center gap-1 px-0.5 transition-colors',
                  active ? 'text-primary' : 'text-foreground/70'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="bottom-active"
                    className="bg-primary/10 ring-primary/15 absolute top-1.5 h-8 w-14 rounded-full ring-1"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative grid h-8 place-items-center">
                  <item.icon className={cn('size-[22px]', active && 'stroke-[2.3]')} />
                  {badge > 0 && (
                    <span className="bg-accent ring-card absolute top-0 -right-3 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[12px] leading-none font-bold text-white ring-2">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </span>
                {/* El mismo nombre que en el menú del rol («Reporte Diario» para la cuadrilla) */}
                <span className={cn('max-w-full truncate text-[12px] leading-none', active ? 'font-semibold' : 'font-medium')}>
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
