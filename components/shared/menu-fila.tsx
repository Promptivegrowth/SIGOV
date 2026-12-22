'use client'

import * as React from 'react'
import Link from 'next/link'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ChevronDown, MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Menú de acciones secundarias (V03/V07 y expediente): las mismas acciones
 * autorizadas que la fila o la cabecera, sin atajos nuevos.
 *
 * - Por defecto el disparador es el ícono ⋮ (filas de tabla/lista).
 * - `rotulo` lo vuelve un botón outline con texto + chevron («Más acciones»),
 *   para la cabecera de página o filas con muchas acciones.
 * - `disabled` en una opción la muestra apagada y no se puede elegir.
 */
export interface OpcionFila {
  t: string
  href?: string
  onClick?: () => void
  icono?: React.ComponentType<{ className?: string }>
  oculta?: boolean
  disabled?: boolean
  /** Acción destructiva: texto en rojo */
  peligro?: boolean
}

export function MenuFila({
  opciones,
  etiqueta = 'Más acciones',
  rotulo,
  size,
  align = 'end',
  className,
}: {
  opciones: OpcionFila[]
  /** Nombre accesible del disparador ⋮ */
  etiqueta?: string
  /** Texto visible del disparador (p. ej. «Más acciones»): botón outline con chevron */
  rotulo?: string
  /** Tamaño del botón con rótulo */
  size?: 'sm' | 'default'
  align?: 'start' | 'end'
  className?: string
}) {
  const visibles = opciones.filter((o) => !o.oculta)
  if (!visibles.length) return null
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        {rotulo ? (
          <Button variant="outline" size={size} className={className} onClick={(e) => e.stopPropagation()}>
            {rotulo}
            <ChevronDown className="size-4" />
          </Button>
        ) : (
          <button
            type="button"
            aria-label={etiqueta}
            className={cn(
              'hover:bg-surface-subtle text-text-secondary focus-visible:ring-ring inline-flex size-8 items-center justify-center rounded-md transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none',
              className
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <MoreVertical className="size-4" />
          </button>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={align}
          sideOffset={4}
          className={cn(
            'bg-popover text-popover-foreground shadow-overlay border-border z-50 min-w-48 rounded-md border p-1 text-[13px]',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-98 data-[state=open]:zoom-in-98 duration-150'
          )}
        >
          {visibles.map((o) => {
            const I = o.icono
            const contenido = <>{I && <I className={cn('size-3.5 shrink-0', o.peligro ? 'text-destructive' : 'text-muted-foreground')} />}{o.t}</>
            const enlace = !!o.href && !o.disabled
            return (
              <Menu.Item
                key={o.t}
                asChild={enlace}
                disabled={o.disabled}
                onSelect={o.onClick}
                className={cn(
                  'data-[highlighted]:bg-surface-subtle flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2.5 outline-none max-lg:min-h-11',
                  'data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
                  o.peligro && 'text-destructive'
                )}
              >
                {enlace ? <Link href={o.href!}>{contenido}</Link> : <span className="flex items-center gap-2">{contenido}</span>}
              </Menu.Item>
            )
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
