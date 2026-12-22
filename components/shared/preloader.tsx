'use client'

import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ServiconMark } from '@/components/shared/logo'

/**
 * El isotipo en movimiento.
 *
 * Las tres figuras del logotipo de Servicon no están puestas una al lado de
 * otra: giran una detrás de otra, y esa idea —el ciclo que no se detiene— es
 * la que se anima aquí. Cada pieza recorre el círculo con un tercio de
 * retraso respecto de la anterior, de modo que el ojo lee un flujo y no tres
 * cosas parpadeando a la vez.
 *
 * Las piezas son recortes del logotipo oficial, no un dibujo parecido: se
 * separaron por color del mismo PNG que se entrega al cliente, así que al
 * detenerse la animación queda exactamente la marca.
 */

const PIEZAS = [
  { archivo: '/marca/piezas/azul.png', retraso: '0s' },
  { archivo: '/marca/piezas/verde.png', retraso: '-0.6s' },
  { archivo: '/marca/piezas/naranja.png', retraso: '-1.2s' },
]

export function LogoEnMovimiento({
  size = 96,
  className,
  /** Detiene el giro: para quien pidió menos movimiento en su sistema */
  quieto = false,
}: {
  size?: number
  className?: string
  quieto?: boolean
}) {
  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: Math.round((size * 472) / 531) }}
      role="img"
      aria-label="Cargando SIGOV"
    >
      <div className={cn('absolute inset-0', !quieto && 'sigov-orbita')}>
        {PIEZAS.map((p) => (
          <img
            key={p.archivo}
            src={p.archivo}
            alt=""
            aria-hidden
            className={cn('absolute inset-0 h-full w-full object-contain', !quieto && 'sigov-pieza')}
            style={{ animationDelay: p.retraso }}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * La pantalla de carga del sistema.
 *
 * Aparece mientras se resuelve la sesión y se bajan los datos del contrato.
 * Dice qué está haciendo —no solo que espere— porque en obra la conexión es
 * mala y un cartel mudo durante ocho segundos parece una aplicación colgada.
 */
export function PantallaDeCarga({
  mensaje = 'Preparando tu espacio de trabajo',
  className,
}: {
  mensaje?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'sigov-pantalla-carga fixed inset-0 z-[100] flex flex-col items-center justify-center gap-7',
        'bg-brand-deep text-white',
        className
      )}
    >
      {/* Sobrio (DESIGN.md): isotipo quieto en placa blanca, «SIGOV» con la V lima y la barra indeterminada */}
      <span className="grid size-14 place-items-center rounded-sm bg-white">
        <ServiconMark size={38} />
      </span>

      <div className="flex flex-col items-center gap-1">
        <p className="font-marca text-[28px] leading-8 font-bold text-white">
          SIGO<span className="text-brand-lima">V</span>
        </p>
        <p className="text-[13px] font-medium text-white/75">Gestión operativa vial</p>
      </div>

      <div className="flex flex-col items-center gap-3">
        <span className="sigov-barra block h-[3px] w-44 overflow-hidden rounded-[2px] bg-white/15" />
        <p className="text-xs text-white/75">{mensaje}</p>
      </div>
    </div>
  )
}

/**
 * Espera dentro de una pantalla (sobrio, DESIGN.md): un indicador pequeño y
 * neutro, sin el isotipo en órbita. Con «reducir movimiento» queda quieto.
 */
export function CargandoEnLinea({
  mensaje,
  className,
}: {
  mensaje?: string
  className?: string
}) {
  return (
    <div role="status" className={cn('flex flex-col items-center justify-center gap-3 py-12', className)}>
      <Loader2 aria-hidden className="text-muted-foreground size-5 animate-spin motion-reduce:animate-none" />
      <p className={cn('text-muted-foreground text-xs', !mensaje && 'sr-only')}>{mensaje ?? 'Cargando…'}</p>
    </div>
  )
}
