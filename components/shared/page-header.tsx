'use client'

import { usePathname } from 'next/navigation'
import { NAV } from '@/lib/constants'
import { grupoDeRuta } from '@/components/layout/menu-grupos'
import { cn } from '@/lib/utils'

/**
 * La cabecera de cada apartado.
 *
 * Dirección sobria (22/12, docs/DESIGN.md): sin banda, sin fondo, sobre el
 * fondo de la página. Caption (el grupo del menú) → H1 → una línea de meta →
 * acciones a la derecha → pestañas o filtros al pie, cerrados por un filete
 * de 1 px. Sin sello, marca de agua ni filete de color. Mismas props: el
 * ícono se acepta pero ya no se pinta.
 *
 * Un título «X · Y» se lee como caption «X» + H1 «Y» (el H1 no lleva «·»).
 * Sin «·», el caption es el grupo del menú al que pertenece la ruta.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
  children,
}: {
  title: string
  description?: string
  icon?: React.ComponentType<{ className?: string }>
  actions?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  const pathname = usePathname()
  const corte = title.indexOf(' · ')
  const delTitulo = corte > 0 ? title.slice(0, corte) : undefined
  const h1 = corte > 0 ? title.slice(corte + 3) : title
  // El apartado activo es la ruta más específica (/ssoma/hallazgos gana a /ssoma)
  const actual = NAV.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]
  const grupo = actual ? grupoDeRuta(actual.href)?.label : undefined
  const caption = delTitulo ?? grupo

  return (
    <header className={cn('px-4 pt-4 lg:px-8 lg:pt-6', children ? 'border-border border-b' : 'pb-3 lg:pb-4', className)}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          {/* En el celular la cabecera es compacta: solo el título y las acciones */}
          {caption && (
            <p className="text-text-secondary mb-1 hidden truncate text-[13px] leading-4 font-medium sm:block">{caption}</p>
          )}
          <h1 className="text-heading text-[20px] leading-7 font-semibold tracking-[-0.01em] text-balance sm:text-[24px] sm:leading-8">
            {h1}
          </h1>
          {description && (
            <p className="text-muted-foreground mt-1 hidden max-w-3xl text-[13px] leading-5 sm:block">{description}</p>
          )}
        </div>
        {/* max-w-full: con muchas acciones el grupo baja de línea y se
            reparte en filas, en vez de salirse de la pantalla por la derecha */}
        {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-full sm:justify-end">{actions}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </header>
  )
}

export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('px-4 py-4 lg:px-8 lg:py-6', className)}>{children}</div>
}
