'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import { ChevronDown, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { ServiconMark } from '@/components/shared/logo'
import { ServiceSwitcher } from './service-switcher'
import { SyncIndicator } from './sync-indicator'
import { useSession } from '@/lib/hooks/use-session'
import { NAV, APP, ROLES, rotuloDeNav, type NavItem } from '@/lib/constants'
import { armarGrupos } from './menu-grupos'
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
  // Rediseño UX (22/12): el menú agrupado por tarea, en vez de diez entradas
  // y un «Más (20)». Cada grupo muestra lo principal del rol (MENU_POR_ROL) y
  // despliega el resto; los destinos y permisos son los mismos de siempre.
  const grupos = armarGrupos(permitidos, role)
  // La entrada activa es la ruta más específica (/ssoma/hallazgos gana a /ssoma)
  const activa = permitidos.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href
  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set())
  React.useEffect(() => {
    try {
      const guardado = JSON.parse(localStorage.getItem('sigov.menu.grupos') ?? '[]')
      if (Array.isArray(guardado)) setAbiertos(new Set(guardado.filter((x) => typeof x === 'string')))
    } catch { /* preferencia ilegible: se empieza plegado */ }
  }, [])
  const alternar = (id: string) => setAbiertos((prev) => {
    const n = new Set(prev)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    try { localStorage.setItem('sigov.menu.grupos', JSON.stringify([...n])) } catch { /* sin almacenamiento */ }
    return n
  })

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

  const enlace = (item: NavItem) => {
    const active = item.href === activa
    const badge = badgeFor(item.badge)
    const link = (
      <Link
        href={item.href}
        prefetch
        aria-current={active ? 'page' : undefined}
        className={cn(
          // 44 px de alto en el celular (dedo); 36 px en escritorio (ratón)
          'group relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium transition-all duration-150 lg:min-h-9 lg:text-[13.5px]',
          active
            ? 'bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.08)] ring-1 ring-white/10'
            : 'text-white/75 hover:bg-white/[0.07] hover:text-white',
          collapsed && 'lg:justify-center lg:px-0'
        )}
      >
        {active && (
          <motion.span
            layoutId="nav-active"
            className="bg-brand-lima absolute top-1/2 left-0 h-6 w-1 -translate-y-1/2 rounded-r-full shadow-[0_0_12px_rgba(107,180,59,.6)]"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          />
        )}
        <item.icon className={cn('size-[18px] shrink-0', active && 'text-white')} />
        <span className={cn('flex-1 truncate', collapsed && 'lg:hidden')}>{rotuloDeNav(item, role)}</span>
        {badge > 0 &&
          (collapsed ? (
            <span className="bg-destructive absolute top-1.5 right-2 hidden size-2 rounded-full ring-2 ring-sidebar lg:block" />
          ) : null)}
        {badge > 0 && (
          <span
            title={tituloBadge(item.badge)}
            aria-label={tituloBadge(item.badge)}
            className={cn(
              'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[12px] leading-none font-bold tabular-nums',
              // Un solo color para «hay pendientes», con texto blanco legible (AA)
              'bg-accent text-accent-foreground',
              collapsed && 'lg:hidden'
            )}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </Link>
    )
    return (
      <li key={item.href}>
        {collapsed ? (
          <Tip label={rotuloDeNav(item, role)} side="right">
            {link}
          </Tip>
        ) : (
          link
        )}
      </li>
    )
  }

  const content = (
    <>
      {/* La marca y el rol de quien entró, como en la maqueta W1: el
          isotipo, SIGOV con la uve verde y el rol debajo. Sustituye a la
          banda de marca de 62 px que encabezaba cada pantalla. */}
      <div className={cn(
        'flex h-16 shrink-0 items-center gap-2.5 px-4',
        collapsed && 'lg:justify-center lg:px-0'
      )}>
        {/* El isotipo sobre un halo del color del rol: el mismo gesto de la bienvenida */}
        <span className="relative grid size-10 shrink-0 place-items-center">
          <span
            aria-hidden
            className="absolute -inset-2 rounded-full opacity-70 blur-md"
            style={{ background: `radial-gradient(closest-side, color-mix(in oklch, ${ROLES[role].color} 70%, transparent), transparent)` }}
          />
          <span className="relative grid size-10 place-items-center rounded-xl bg-white shadow-[0_6px_16px_-8px_rgba(0,0,0,.6)]">
            <ServiconMark size={28} />
          </span>
        </span>
        <div className={cn('min-w-0', collapsed && 'lg:hidden')}>
          <div className="font-marca text-[19px] leading-none font-bold tracking-tight text-white">
            SIGO<span className="text-brand-lima">V</span>
          </div>
          <div className="mt-1 truncate text-[12px] leading-tight text-white/65">
            {ROLES[role].label}{crew ? ` · ${crew.code}` : ''}
          </div>
        </div>
        <button
          onClick={onMobileClose}
          className="ml-auto grid size-11 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Cerrar menú"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Selector de servicio */}
      <div className={cn('px-3 pb-2', collapsed && 'lg:px-2')}>
        <ServiceSwitcher collapsed={collapsed} />
      </div>

      {/* Navegación, agrupada por tarea */}
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" aria-label="Navegación principal">
        {grupos.map((g, i) => {
          const contieneActiva = g.secundarios.some((n) => n.href === activa)
          const abierto = abiertos.has(g.id) || contieneActiva
          const avisoOculto = !abierto && g.secundarios.some((n) => badgeFor(n.badge) > 0)
          const visibles = abierto ? [...g.principales, ...g.secundarios] : g.principales
          const idLista = `menu-grupo-${g.id}`
          return (
            <section key={g.id} className={cn(i > 0 && 'mt-3', collapsed && i > 0 && 'lg:mt-2 lg:border-t lg:border-white/10 lg:pt-2')}>
              {/* El rótulo del grupo; si tiene destinos plegados, es el botón que los muestra */}
              {g.secundarios.length > 0 ? (
                <button
                  type="button"
                  onClick={() => alternar(g.id)}
                  aria-expanded={abierto}
                  aria-controls={idLista}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-[12px] font-semibold tracking-[0.1em] text-white/65 uppercase transition-colors hover:text-white lg:min-h-8',
                    collapsed && 'lg:hidden'
                  )}
                >
                  <span className="flex-1 truncate">{g.label}</span>
                  {avisoOculto && <span className="bg-observado size-2 rounded-full" aria-label="Hay avisos en este grupo" />}
                  {!abierto && <span className="rounded-full bg-white/10 px-1.5 text-[12px] font-medium tracking-normal normal-case text-white/75">+{g.secundarios.length}</span>}
                  <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', !abierto && '-rotate-90')} />
                </button>
              ) : (
                <p className={cn('flex min-h-8 items-center px-3 text-[12px] font-semibold tracking-[0.1em] text-white/65 uppercase', collapsed && 'lg:hidden')}>
                  {g.label}
                </p>
              )}
              <ul id={idLista} className="space-y-0.5">
                {visibles.map(enlace)}
              </ul>
              {/* Con la barra contraída no hay rótulo: un botón pequeño despliega el grupo */}
              {collapsed && g.secundarios.length > 0 && (
                <Tip label={`${abierto ? 'Ocultar' : 'Ver'} ${g.label.toLowerCase()} (${g.secundarios.length})`} side="right">
                  <button
                    type="button"
                    onClick={() => alternar(g.id)}
                    aria-expanded={abierto}
                    aria-label={`${abierto ? 'Ocultar' : 'Ver'} más de ${g.label}`}
                    className="mt-0.5 hidden h-7 w-full items-center justify-center rounded-md text-white/45 hover:bg-white/[0.07] hover:text-white lg:flex"
                  >
                    <ChevronDown className={cn('size-3.5 transition-transform', abierto && 'rotate-180')} />
                  </button>
                </Tip>
              )}
            </section>
          )
        })}
      </nav>

      {/* Pie: sincronización + colapsar */}
      <div className="mt-auto shrink-0 border-t border-white/10 px-3 py-3">
        <SyncIndicator collapsed={collapsed} />
        <button
          onClick={onToggle}
          className={cn(
            'mt-2 hidden w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] font-medium text-white/65 transition-colors hover:bg-white/[0.07] hover:text-white lg:flex',
            collapsed && 'justify-center px-0'
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {!collapsed && <span>Contraer</span>}
        </button>
        {!collapsed && (
          <div className="px-3 pt-2 text-[12px] text-white/60">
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
          'sigov-sidebar fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-white/[0.06] transition-[width] duration-300 ease-out lg:flex',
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
          'sigov-sidebar fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col transition-transform duration-300 ease-out lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {content}
      </aside>
    </>
  )
}
