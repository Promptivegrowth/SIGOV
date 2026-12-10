'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { ServiconMark } from '@/components/shared/logo'
import { ServiceSwitcher } from './service-switcher'
import { SyncIndicator } from './sync-indicator'
import { useSession } from '@/lib/hooks/use-session'
import { NAV, APP, ROLES, MENU_POR_ROL, rotuloDeNav, type NavItem } from '@/lib/constants'
import { useRutasOcultas, rutaOculta } from '@/lib/permisos'
import { cn } from '@/lib/utils'
import { Tip } from '@/components/ui/primitives'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'

export function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
}: {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onMobileClose: () => void
}) {
  const pathname = usePathname()
  const { role, hasModule, crew, service } = useSession()
  const counts = usePendingCounts()

  // «Ver» por módulo (Roles y permisos) oculta del menú lo apagado para el rol
  const ocultas = useRutasOcultas(service.id, role)
  const permitidos = NAV.filter(
    (n) => n.roles.includes(role) && (!n.module || hasModule(n.module)) && !rutaOculta(ocultas, n.href)
  )
  // El menú del rol en el orden de su maqueta; el resto, en «Más»
  const menu = MENU_POR_ROL[role]
  const items: NavItem[] = menu
    ? menu.map((m) => permitidos.find((n) => n.href === m.href)).filter(Boolean) as NavItem[]
    : permitidos
  const mas: NavItem[] = menu ? permitidos.filter((n) => !menu.some((m) => m.href === n.href)) : []
  // La entrada activa es la ruta más específica (/ssoma/hallazgos gana a /ssoma)
  const activa = permitidos.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href
  const [verMas, setVerMas] = React.useState(false)
  React.useEffect(() => {
    if (mas.some((n) => n.href === activa)) setVerMas(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  const badgeFor = (key?: string) => {
    if (key === 'pci') return counts.pciCritical
    if (key === 'sync') return counts.pendingSync
    if (key === 'partes') return counts.partesPorValidar
    if (key === 'alertas') return counts.alertasAbiertas
    return 0
  }
  // R7-SUP-01: la insignia de PCI dice su alcance (mis pendientes, no el contrato)
  const a = counts.pciAlcance
  const tituloBadge = (key?: string) => key === 'pci' && a
    ? `Mis pendientes: ${a.mis_pendientes} ítem${a.mis_pendientes === 1 ? '' : 's'} de PCI publicados, vencidos o por vencer en 7 días ${a.acotado ? 'en tus cuadrillas' : 'en el contrato'}${a.acotado ? ` · Total del contrato: ${a.total_contrato}` : ''}`
    : undefined

  const content = (
    <>
      {/* El rol de quien entró, que es lo que encabeza el menú en el mockup.
          La marca ya no va aquí: vive en la banda superior, y repetirla
          dejaba «SIGOV» escrito dos veces en la misma pantalla. */}
      <div className={cn(
        'flex h-[62px] shrink-0 items-center gap-2.5 border-b border-white/10 px-4',
        collapsed && 'lg:justify-center lg:px-0'
      )}>
        <ServiconMark size={26} claro />
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold leading-tight text-white">
              {ROLES[role].label}
            </div>
            <div className="text-[10.5px] leading-tight text-white/55">
              {crew ? crew.code : service.code}
            </div>
          </div>
        )}
        <button
          onClick={onMobileClose}
          className="ml-auto rounded-md p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Cerrar menú"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Selector de servicio */}
      <div className={cn('px-3 pb-3', collapsed && 'lg:px-2')}>
        <ServiceSwitcher collapsed={collapsed} />
      </div>

      {/* Navegación */}
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" aria-label="Navegación principal">
        <ul className="space-y-0.5">
          {[...items, ...(verMas ? mas : [])].map((item) => {
            const active = item.href === activa
            const badge = badgeFor(item.badge)
            const link = (
              <Link
                href={item.href}
                prefetch
                className={cn(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-all duration-150',
                  active
                    ? 'bg-white/[0.13] text-white'
                    : 'text-white/62 hover:bg-white/[0.07] hover:text-white',
                  collapsed && 'lg:justify-center lg:px-0 lg:py-3'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="bg-accent absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <item.icon className={cn('size-[18px] shrink-0', active && 'text-accent')} />
                {!collapsed && <span className="flex-1 truncate">{rotuloDeNav(item, role)}</span>}
                {badge > 0 &&
                  (collapsed ? (
                    <span className="bg-destructive absolute top-1.5 right-2 size-2 rounded-full ring-2 ring-sidebar" />
                  ) : (
                    <span
                      title={tituloBadge(item.badge)}
                      aria-label={tituloBadge(item.badge)}
                      className={cn(
                        'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold tabular-nums',
                        item.badge === 'pci' || item.badge === 'alertas'
                          ? 'bg-destructive text-white'
                          : 'bg-accent text-accent-foreground'
                      )}
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  ))}
              </Link>
            )
            return (
              <li key={item.href}>
                {collapsed ? (
                  <Tip label={item.label} side="right">
                    {link}
                  </Tip>
                ) : (
                  link
                )}
              </li>
            )
          })}
        </ul>
        {mas.length > 0 && (
          <button
            onClick={() => setVerMas((v) => !v)}
            className={cn('mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[12.5px] font-medium text-white/55 transition-colors hover:bg-white/[0.07] hover:text-white',
              collapsed && 'lg:justify-center lg:px-0')}
          >
            <span className="text-[16px] leading-none">{verMas ? '−' : '+'}</span>
            {!collapsed && <span>{verMas ? 'Menos' : `Más (${mas.length})`}</span>}
          </button>
        )}
      </nav>

      {/* Pie: sincronización + colapsar */}
      <div className="mt-auto shrink-0 border-t border-sidebar-border px-3 py-3">
        <SyncIndicator collapsed={collapsed} />
        <button
          onClick={onToggle}
          className={cn(
            'mt-2 hidden w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] font-medium text-white/45 transition-colors hover:bg-white/[0.07] hover:text-white/80 lg:flex',
            collapsed && 'justify-center px-0'
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {!collapsed && <span>Contraer</span>}
        </button>
        {!collapsed && (
          <div className="px-3 pt-2 text-[9.5px] tracking-wider text-white/25 uppercase">
            v{APP.version} · {APP.builtBy}
          </div>
        )}
      </div>
    </>
  )

  return (
    <>
      {/* Escritorio */}
      <aside
        className={cn(
          'bg-sidebar fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-sidebar-border transition-[width] duration-300 ease-out lg:flex',
          collapsed ? 'w-[72px]' : 'w-[264px]'
        )}
      >
        {content}
      </aside>

      {/* Móvil */}
      <div
        className={cn(
          'fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        onClick={onMobileClose}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'bg-sidebar fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col transition-transform duration-300 ease-out lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {content}
      </aside>
    </>
  )
}
