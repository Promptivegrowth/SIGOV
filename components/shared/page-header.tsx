'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { NAV } from '@/lib/constants'
import { grupoDeRuta } from '@/components/layout/menu-grupos'
import { cn } from '@/lib/utils'
import { AccesosRapidos } from '@/components/inicio/accesos-rapidos'

/**
 * La cabecera de cada apartado.
 *
 * Dirección sobria con vida (22/12, docs/DESIGN.md): un velo azul muy leve de
 * la marca (`--header-surface`), sin banda ni degradado. Caption (el grupo
 * del menú, en verde de la marca) → H1 navy → una línea de meta → acciones a
 * la derecha → pestañas o filtros al pie, cerrados por un filete de 1 px.
 * Jerarquía de marca (26/12, 4.ª ronda): a la izquierda del título, la placa
 * del apartado —su ícono del menú (o el `icon` que llegue) en blanco sobre
 * el degradado azul de la marca—, y el velo de la cabecera lleva una luz
 * azul que cae desde la derecha. El caption lleva un filete verde delante.
 *
 * Un título «X · Y» se lee como caption «X» + H1 «Y» (el H1 no lleva «·»).
 * Sin «·», el caption es el grupo del menú al que pertenece la ruta.
 *
 * Ranuras:
 * - `actions`: a la derecha del título. Con 3 o más acciones, por debajo de
 *   xl bajan bajo el título (no estrujan el H1); el título además pide un
 *   ancho mínimo antes de compartir la fila.
 * - `tabs`: las pestañas de la página, al ras del filete inferior (`-mb-px`:
 *   el subrayado de 2 px de la activa pisa el filete). No hacen falta
 *   márgenes negativos en el que llama. Junto a ellas puede ir `tabsExtra`
 *   (una fecha, un filtro corto), alineado a la derecha.
 * - `children`: lo que va al pie (filtros, un «volver»), como siempre.
 * - `mono`: el H1 es un código (p. ej. «Detalle de inspección · INS-005» →
 *   caption «Detalle de inspección», H1 «INS-005» en Geist Mono).
 */
export function PageHeader({
  title,
  description,
  icon,
  actions,
  className,
  children,
  tabs,
  tabsExtra,
  mono = false,
}: {
  title: string
  description?: string
  icon?: React.ComponentType<{ className?: string }>
  actions?: React.ReactNode
  className?: string
  children?: React.ReactNode
  /** Pestañas de la página, al ras del filete inferior */
  tabs?: React.ReactNode
  /** Algo corto a la derecha de las pestañas (fecha, filtro) */
  tabsExtra?: React.ReactNode
  /** El H1 es un código: va en mono */
  mono?: boolean
}) {
  const pathname = usePathname()
  const corte = title.indexOf(' · ')
  const delTitulo = corte > 0 ? title.slice(0, corte) : undefined
  const h1 = corte > 0 ? title.slice(corte + 3) : title
  // El apartado activo es la ruta más específica (/ssoma/hallazgos gana a /ssoma)
  const actual = NAV.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]
  const grupo = actual ? grupoDeRuta(actual.href)?.label : undefined
  const caption = delTitulo ?? grupo
  const Icono = icon ?? actual?.icon
  const apilar = contarAcciones(actions) >= 3
  // El Inicio de cada rol lleva sus accesos rápidos bajo el título
  const accesos = pathname === '/dashboard'
  const conPie = Boolean(children || tabs || accesos)

  return (
    <header className={cn('sigov-cabecera bg-header-surface border-border relative border-b px-4 pt-4 lg:px-8 lg:pt-6', (!conPie || (accesos && !children && !tabs)) && 'pb-4 lg:pb-5', className)}>
      <div className={cn('relative flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3', apilar && 'max-xl:flex-col max-xl:items-stretch')}>
        {/* basis-72 pide ancho en fila; apilado (columna) sería alto: se anula */}
        <div className={cn('flex min-w-0 flex-1 basis-72 items-start gap-4', apilar && 'max-xl:basis-auto')}>
          {Icono && (
            <span aria-hidden className="sigov-placa-modulo hidden sm:grid">
              <Icono className="size-6 stroke-[1.8]" />
            </span>
          )}
          <div className="min-w-0 flex-1">
          {/* En el celular la cabecera es compacta: sin caption y con la descripción en dos líneas */}
          {caption && (
            <p className="text-header-caption mb-1 hidden items-center gap-2 truncate text-[13px] leading-4 font-semibold sm:flex">
              <span aria-hidden className="bg-brand-lima h-[3px] w-4 shrink-0 rounded-full" />{caption}
            </p>
          )}
          {/* El saludo («Buenas tardes») y las fechas dependen de la hora local: el servidor (UTC) puede diferir del celular (Lima) */}
          <h1 suppressHydrationWarning className={cn('text-heading text-[20px] leading-7 font-semibold tracking-[-0.01em] text-balance sm:text-[24px] sm:leading-8', mono && 'font-mono tracking-normal')}>
            {h1}
          </h1>
          {description && (
            <p suppressHydrationWarning className="text-text-secondary mt-1 line-clamp-2 max-w-3xl text-[13px] leading-5 sm:line-clamp-none">{description}</p>
          )}
          </div>
        </div>
        {/* max-w-full: con muchas acciones el grupo baja de línea y se
            reparte en filas, en vez de salirse de la pantalla por la derecha */}
        {actions && (
          <div className={cn('flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-full sm:justify-end', apilar && 'max-xl:sm:w-full max-xl:sm:justify-start')}>
            {actions}
          </div>
        )}
      </div>
      {accesos && <AccesosRapidos />}
      {children && <div className="relative mt-4">{children}</div>}
      {tabs && (
        <div className="relative -mb-px mt-4 flex min-w-0 items-end justify-between gap-3">
          <div className="min-w-0 flex-1">{tabs}</div>
          {tabsExtra && <div className="text-muted-foreground hidden shrink-0 pb-3 text-xs sm:block">{tabsExtra}</div>}
        </div>
      )}
    </header>
  )
}

/** Cuántas acciones hay (mira dentro de un fragmento o de un div envoltorio) */
function contarAcciones(nodo: React.ReactNode): number {
  let n = 0
  React.Children.forEach(nodo, (c) => {
    if (!c && c !== 0) return
    if (React.isValidElement(c) && (c.type === React.Fragment || c.type === 'div')) {
      n += contarAcciones((c.props as { children?: React.ReactNode }).children)
    } else n += 1
  })
  return n
}

export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('px-4 py-4 lg:px-8 lg:py-6', className)}>{children}</div>
}
