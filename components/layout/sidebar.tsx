'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronDown, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { ServiconLogo } from '@/components/shared/logo'
import { MarcaServicon } from '@/components/shared/logo-animado'
import { ServiceSwitcher } from './service-switcher'
import { SyncIndicator } from './sync-indicator'
import { useSession } from '@/lib/hooks/use-session'
import { NAV, APP, ROLES, rotuloDeNav, type NavItem } from '@/lib/constants'
import { armarGrupos } from './menu-grupos'
import { useRutasOcultas, rutaOculta } from '@/lib/permisos'
import { cn } from '@/lib/utils'
import { Tip } from '@/components/ui/primitives'
import { usePendingCounts } from '@/lib/hooks/use-pending-counts'

/**
 * La barra lateral (propuesta Enterprise, 28/12): superficie clara con filete
 * derecho, como las consolas de gestión. La marca vive en el isotipo, el
 * ítem activo (píldora azul tenue con su barra) y los contadores; el resto es
 * neutro para que el contenido mande. Qué destinos aparecen lo siguen
 * decidiendo NAV, el rol, los módulos del contrato y «Ver» por módulo.
 */
// 28/12 (2.ª vuelta): «muy blanco» → la barra va en el navy de la marca;
// .sigov-lateral-marca redefine los tokens dentro de ella (globals.css)
const BARRA = 'sigov-lateral-marca bg-sidebar border-sidebar-border border-r'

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
  // El menú agrupado por tarea; cada grupo muestra lo principal del rol
  // (MENU_POR_ROL) y despliega el resto. Destinos y permisos, los de siempre.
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
  // Si entre los pendientes hay vencidos, el contador lleva un punto rojo
  const hayVencidos = (key?: string) => key === 'pci' && Number(a?.mis_vencidos ?? 0) > 0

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
          'group relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-[14px] leading-5 transition-colors duration-150 ease-out lg:min-h-9',
          active
            ? 'sigov-item-activo bg-nav-pill text-primary font-semibold'
            : 'text-text-secondary hover:bg-surface-subtle hover:text-foreground font-medium',
          collapsed && 'lg:justify-center lg:px-0'
        )}
      >
        {active && <span aria-hidden className="sigov-indicador bg-primary absolute inset-y-2 left-0 w-[3px] rounded-r-full" />}
        <item.icon className={cn('size-[18px] shrink-0 stroke-[1.75] transition-colors duration-150', active ? 'text-primary' : 'text-text-tertiary group-hover:text-foreground')} />
        <span className={cn('flex-1 truncate', collapsed && 'lg:hidden')}>{rotuloDeNav(item, role)}</span>
        {badge > 0 && collapsed && (
          <span aria-hidden className={cn('ring-sidebar absolute top-1.5 right-2 hidden size-2 rounded-full ring-2 lg:block', hayVencidos(item.badge) ? 'bg-[#F04438]' : 'bg-primary')} />
        )}
        {badge > 0 && (
          <span
            title={tituloBadge(item.badge)}
            aria-label={tituloBadge(item.badge)}
            className={cn(
              'inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-1 rounded-full px-1.5 text-[12px] leading-4 font-semibold tabular-nums',
              active ? 'bg-primary text-primary-foreground' : 'bg-surface-subtle text-text-secondary ring-border ring-1 ring-inset',
              collapsed && 'lg:hidden'
            )}
          >
            {hayVencidos(item.badge) && <span aria-hidden className="size-1.5 rounded-full bg-[#F04438]" />}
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
      {/* La marca: el isotipo Servicon animado, la palabra y el rol de quien entró */}
      <div className={cn(
        'flex h-16 shrink-0 items-center gap-3 px-4',
        collapsed && 'lg:justify-center lg:px-0'
      )}>
        <MarcaServicon size={36} modo="entrada" titulo="" className="shadow-[0_0_0_1px_var(--border),0_2px_6px_-2px_rgb(16_24_40/.18)]" />
        <div className={cn('min-w-0', collapsed && 'lg:hidden')}>
          <div className="font-marca text-heading text-[19px] leading-5 font-bold">
            SIGO<span className="text-brand-lima">V</span>
          </div>
          <div className="text-muted-foreground mt-0.5 truncate text-[12px] leading-4">
            {ROLES[role].label}{crew ? ` · ${crew.code}` : ''}
          </div>
        </div>
        <button
          onClick={onMobileClose}
          className="text-text-secondary hover:bg-surface-subtle hover:text-foreground ml-auto grid size-11 place-items-center rounded-lg transition-colors lg:hidden"
          aria-label="Cerrar menú"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* El contrato activo, como espacio de trabajo */}
      <div className={cn('px-3 pb-3', collapsed && 'lg:px-2')}>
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
            <section key={g.id} className={cn(i > 0 && 'mt-5', collapsed && i > 0 && 'lg:border-border lg:mt-2 lg:border-t lg:pt-2')}>
              {g.secundarios.length > 0 ? (
                <button
                  type="button"
                  onClick={() => alternar(g.id)}
                  aria-expanded={abierto}
                  aria-controls={idLista}
                  className={cn(
                    'text-text-tertiary hover:text-foreground flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-[12px] leading-4 font-semibold tracking-[0.06em] uppercase transition-colors duration-150 ease-out lg:min-h-7',
                    collapsed && 'lg:hidden'
                  )}
                >
                  <span className="flex-1 truncate">{g.label}</span>
                  {avisoOculto && <span className="bg-warning size-2 rounded-full" role="img" aria-label="Hay pendientes en este grupo" />}
                  <span className="text-[12px] font-medium tracking-normal normal-case tabular-nums opacity-70">{!abierto ? `+${g.secundarios.length}` : ''}</span>
                  <ChevronDown aria-hidden className={cn('size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none', !abierto && '-rotate-90')} />
                </button>
              ) : (
                <p className={cn('text-text-tertiary flex min-h-7 items-center px-3 text-[12px] leading-4 font-semibold tracking-[0.06em] uppercase', collapsed && 'lg:hidden')}>
                  {g.label}
                </p>
              )}
              <ul id={idLista} className="mt-0.5 space-y-0.5">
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
                    className="text-text-tertiary hover:bg-surface-subtle hover:text-foreground mt-0.5 hidden h-7 w-full items-center justify-center rounded-md lg:flex"
                  >
                    <ChevronDown className={cn('size-3.5 transition-transform', abierto && 'rotate-180')} />
                  </button>
                </Tip>
              )}
            </section>
          )
        })}
      </nav>

      {/* Pie: sincronización + contraer + firma */}
      <div className="border-sidebar-border mt-auto shrink-0 border-t px-3 py-3">
        <SyncIndicator collapsed={collapsed} />
        <button
          onClick={onToggle}
          className={cn(
            'text-text-secondary hover:bg-surface-subtle hover:text-foreground mt-1 hidden min-h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[13px] leading-4 font-medium transition-colors lg:flex',
            collapsed && 'justify-center px-0'
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {!collapsed && <span>Contraer menú</span>}
          {!collapsed && <kbd className="text-muted-foreground border-border ml-auto rounded-[4px] border px-1 font-mono text-[12px] leading-4">[</kbd>}
        </button>
        {!collapsed && (
          <div className="flex items-center justify-between gap-2 px-3 pt-3">
            <ServiconLogo width={92} claro className="opacity-85" />
            <span className="text-muted-foreground font-mono text-[12px] leading-4">v{APP.version}</span>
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
          'fixed inset-y-0 left-0 z-40 hidden flex-col transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex',
          BARRA,
          collapsed ? 'w-[72px]' : 'w-[260px]'
        )}
      >
        {content}
      </aside>

      {/* Móvil: cajón con velo desenfocado */}
      <div
        className={cn(
          'fixed inset-0 z-50 bg-[rgb(12_17_27/.45)] backdrop-blur-[2px] transition-opacity duration-200 motion-reduce:transition-none lg:hidden',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        onClick={onMobileClose}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[288px] flex-col shadow-[0_24px_48px_-12px_rgb(16_24_40/.25)] transition-transform duration-200 ease-out motion-reduce:transition-none lg:hidden',
          BARRA,
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {content}
      </aside>
    </>
  )
}
