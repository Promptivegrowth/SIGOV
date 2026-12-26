'use client'

import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ETAPAS_DE_CARGA, PARTICULAS } from '@/components/shared/boot-screen'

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
 *
 * 26/12 (3.ª ronda): es el MISMO dibujo que el arranque (`boot-screen.tsx`,
 * clases `.sgc-*`), para que al recargar se vea una sola espera y no dos.
 * Mientras el arranque está en pantalla, esta queda oculta por CSS. El
 * mensaje empieza por el de la ruta y sigue por las etapas de carga.
 */
export function PantallaDeCarga({
  mensaje = 'Preparando tu espacio de trabajo',
  className,
}: {
  mensaje?: string
  className?: string
}) {
  const etapas = React.useMemo(() => [mensaje, ...ETAPAS_DE_CARGA.filter((e) => e !== mensaje)], [mensaje])
  const [paso, setPaso] = React.useState(0)
  React.useEffect(() => {
    const t = setInterval(() => setPaso((p) => Math.min(p + 1, etapas.length - 1)), 1700)
    return () => clearInterval(t)
  }, [etapas])

  return (
    <div role="status" className={cn('sigov-pantalla-carga sgc z-[100]', className)}>
      <span aria-hidden className="sgc-luz" />
      <span aria-hidden className="sgc-part">
        {PARTICULAS.map(([x, retraso, dura], k) => (
          <i key={k} style={{ left: `${x}%`, animationDuration: `${dura}s`, animationDelay: `${retraso}s` }} />
        ))}
      </span>
      <div className="sgc-in">
        <div aria-hidden className="sgc-logo">
          <span className="sgc-orbita"><span><i /><i /><i /></span></span>
          <span className="sgc-halo" />
          <span className="sgc-aro" />
          <span className="sgc-placa" />
          <span className="sgc-giro">
            {/* eslint-disable-next-line @next/next/no-img-element -- las tres capas del isotipo oficial, iguales al arranque inline */}
            <img className="sgc-az" src="/marca/piezas/azul.png" alt="" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="sgc-ve" src="/marca/piezas/verde.png" alt="" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="sgc-na" src="/marca/piezas/naranja.png" alt="" />
          </span>
        </div>
        <p className="sgc-word">SIGO<b>V</b></p>
        <p className="sgc-tag">Gestión Operativa Vial 4.0</p>
        <div aria-hidden className="sgc-ruta">
          <span className="sgc-regla" />
          <span className="sgc-linea" />
          <span className="sgc-viaje"><span className="sgc-estela" /></span>
        </div>
        <p className="sgc-msg"><span key={paso}>{etapas[paso]}</span></p>
      </div>
      <div className="sgc-pie">Grupo Servicon V&amp;D EIRL · Promptive</div>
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
