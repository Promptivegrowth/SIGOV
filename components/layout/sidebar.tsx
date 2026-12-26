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
 * La barra lateral: navy plano (sin degradado ni grano), separadores blancos
 * al 10 % y el foco en blanco, porque el azul del anillo no se ve sobre azul.
 */
const BARRA = cn(
  'bg-[#013266] dark:bg-[#0A1A30]',
  '[&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-[-2px] [&_:focus-visible]:outline-white [&_:focus-visible]:outline-solid'
)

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
  // Si entre los pendientes hay vencidos, el contador lleva un punto rojo (no una píldora roja)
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
          'group relative flex min-h-11 items-center gap-3 rounded-md px-3 text-[14px] leading-5 transition-colors duration-150 ease-out lg:min-h-9',
          active
            ? 'sigov-item-activo bg-white/[0.12] font-semibold text-white'
            : 'font-medium text-[#E6ECF3] hover:bg-white/[0.06] hover:text-white',
          collapsed && 'lg:justify-center lg:px-0'
        )}
      >
        {/* El ítem activo: barra lima de 3 px que crece al llegar, con un halo leve (26/12) */}
        {active && <span aria-hidden className="sigov-indicador bg-brand-lima absolute inset-y-1.5 left-0 w-[3px] rounded-r-[2px]" />}
        {/* Vida y color (22/12): el ícono activo en lima; al pasar, toma un tinte lima suave */}
        <item.icon className={cn('size-[18px] shrink-0 stroke-[1.75] transition-[color,transform] duration-200 ease-out group-hover:scale-110 motion-reduce:group-hover:scale-100', active ? 'text-brand-lima' : 'text-[#C3D2E4] group-hover:text-[#CFE8BE]')} />
        <span className={cn('flex-1 truncate', collapsed && 'lg:hidden')}>{rotuloDeNav(item, role)}</span>
        {badge > 0 && collapsed && (
          <span aria-hidden className={cn('absolute top-1.5 right-2 hidden size-2 rounded-full ring-2 ring-[#013266] lg:block dark:ring-[#0A1A30]', hayVencidos(item.badge) ? 'bg-[#F04438]' : 'bg-white/80')} />
        )}
        {badge > 0 && (
          <span
            title={tituloBadge(item.badge)}
            aria-label={tituloBadge(item.badge)}
            className={cn(
              // Contador neutro; el punto rojo avisa que hay vencidos
              'inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-1 rounded-[4px] bg-white/[0.14] px-1.5 text-[12px] leading-4 font-semibold text-white tabular-nums',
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
      {/* La marca y el rol de quien entró: el isotipo Servicon animado (26/12),
          la palabra con la uve lima y el rol debajo. */}
      <div className={cn(
        'flex h-16 shrink-0 items-center gap-3 px-4',
        collapsed && 'lg:justify-center lg:px-0'
      )}>
        <MarcaServicon size={38} modo="entrada" titulo="" className="shadow-[0_0_0_1px_rgb(255_255_255/.16),0_6px_16px_-4px_rgb(0_0_0/.45)]" />
        <div className={cn('min-w-0', collapsed && 'lg:hidden')}>
          <div className="font-marca text-[20px] leading-5 font-bold text-white">
            SIGO<span className="text-brand-lima">V</span>
          </div>
          <div className="mt-1 truncate text-[12px] leading-4 text-[#9FB3CC]">
            {ROLES[role].label}{crew ? ` · ${crew.code}` : ''}
          </div>
        </div>
        <button
          onClick={onMobileClose}
          className="ml-auto grid size-11 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/[0.06] hover:text-white lg:hidden"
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
            <section key={g.id} className={cn(i > 0 && 'mt-4', collapsed && i > 0 && 'lg:mt-2 lg:border-t lg:border-white/10 lg:pt-2')}>
              {/* El rótulo del grupo; si tiene destinos plegados, es el botón que los muestra */}
              {g.secundarios.length > 0 ? (
                <button
                  type="button"
                  onClick={() => alternar(g.id)}
                  aria-expanded={abierto}
                  aria-controls={idLista}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-[12px] leading-4 font-semibold text-[#9FB3CC] transition-colors duration-150 ease-out hover:text-white lg:min-h-8',
                    collapsed && 'lg:hidden'
                  )}
                >
                  <span className="flex-1 truncate">{g.label}</span>
                  {avisoOculto && <span className="size-2 rounded-full bg-[#F59E5B]" role="img" aria-label="Hay pendientes en este grupo" />}
                  <ChevronDown aria-hidden className={cn('size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none', !abierto && '-rotate-90')} />
                </button>
              ) : (
                <p className={cn('flex min-h-8 items-center px-3 text-[12px] leading-4 font-semibold text-[#9FB3CC]', collapsed && 'lg:hidden')}>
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
                    className="mt-0.5 hidden h-7 w-full items-center justify-center rounded-md text-[#9FB3CC] hover:bg-white/[0.06] hover:text-white lg:flex"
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
            'mt-2 hidden min-h-9 w-full items-center gap-2.5 rounded-md px-3 text-[13px] leading-4 font-medium text-[#B8C7DA] transition-colors hover:bg-white/[0.06] hover:text-white lg:flex',
            collapsed && 'justify-center px-0'
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {!collapsed && <span>Contraer</span>}
        </button>
        {!collapsed && (
          <div className="flex items-center justify-between gap-2 px-3 pt-3">
            {/* La empresa que responde por el sistema, en su versión clara */}
            <ServiconLogo width={96} claro className="opacity-80" />
            <span className="text-[12px] leading-4 text-[#9FB3CC]">v{APP.version}</span>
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
          collapsed ? 'w-[72px]' : 'w-[248px]'
        )}
      >
        {content}
      </aside>

      {/* Móvil */}
      <div
        className={cn(
          'fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 motion-reduce:transition-none lg:hidden',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        onClick={onMobileClose}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col transition-transform duration-200 ease-out motion-reduce:transition-none lg:hidden',
          BARRA,
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {content}
      </aside>
    </>
  )
}
