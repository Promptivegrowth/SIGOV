'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { useSession } from '@/lib/hooks/use-session'
import { NAV, MENU_POR_ROL, rotuloDeNav } from '@/lib/constants'
import { useRutasOcultas, rutaOculta } from '@/lib/permisos'

/**
 * Accesos rápidos del Inicio (propuesta Enterprise, 28/12).
 *
 * Solo atajos de navegación: salen de los mismos destinos que el menú
 * lateral ya permite al rol (NAV + rol + módulos del contrato + «Ver» por
 * módulo), en el orden de su menú principal (MENU_POR_ROL). No añade
 * destinos ni permisos; la guardia del shell y la base siguen mandando.
 */
export function AccesosRapidos({ max = 6 }: { max?: number }) {
  const { role, hasModule, service } = useSession()
  const ocultas = useRutasOcultas(service.id, role)
  const permitidos = NAV.filter(
    (n) => n.href !== '/dashboard' && n.roles.includes(role) && (!n.module || hasModule(n.module)) && !rutaOculta(ocultas, n.href)
  )
  const menu = MENU_POR_ROL[role]
  const orden = (href: string) => {
    const i = menu?.findIndex((m) => m.href === href) ?? -1
    return i < 0 ? 999 : i
  }
  const items = [...permitidos].sort((a, b) => orden(a.href) - orden(b.href)).slice(0, max)
  if (items.length < 2) return null

  return (
    <nav aria-label="Accesos rápidos" className="mt-4">
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">
        {items.map((n) => (
          <li key={n.href} className="shrink-0 sm:shrink">
            <Link
              href={n.href}
              prefetch
              className="group bg-card border-border hover:border-border-strong flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 shadow-[0_1px_2px_rgb(16_24_40/.04)] transition-[border-color,box-shadow] duration-150 ease-out hover:shadow-[0_4px_12px_-4px_rgb(16_24_40/.14)]"
            >
              <span aria-hidden className="bg-info-bg text-primary grid size-7 shrink-0 place-items-center rounded-md">
                <n.icon className="size-4 stroke-[1.9]" />
              </span>
              <span className="text-foreground min-w-0 flex-1 truncate text-[13px] leading-4 font-medium whitespace-nowrap">{rotuloDeNav(n, role)}</span>
              <ArrowUpRight aria-hidden className="text-muted-foreground group-hover:text-primary size-3.5 shrink-0 transition-colors" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
