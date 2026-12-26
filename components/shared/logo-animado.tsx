import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * El isotipo de Grupo Servicon, animado (26/12, segunda ronda del
 * supervisor: «ese logo tiene que quedar, pero animado»).
 *
 * Las tres figuras son los recortes por color del logotipo oficial
 * (/public/marca/piezas), alineados al mismo marco de 531 × 472: superpuestas
 * reconstruyen la marca exacta. Por eso cada pieza puede moverse sola y, al
 * terminar, queda el logotipo tal como se entrega al cliente.
 *
 * Modos:
 *  · `quieto`: la marca, sin movimiento.
 *  · `entrada`: las tres piezas llegan girando desde su lado y encajan
 *    (una vez). Al pasar el mouse, la marca da un tercio de vuelta.
 *  · `ciclo`: entra y después gira por tercios —cada figura toma el lugar de
 *    la siguiente— mientras las piezas se separan y vuelven: el ciclo que no
 *    se detiene. Para las esperas.
 *
 * `anillo` suma, en las esperas, un aro con los colores de la marca que gira
 * alrededor de la placa. Con «reducir movimiento», todo quieto (globals.css).
 */

const PIEZAS = [
  { color: 'azul', archivo: '/marca/piezas/azul.png' },
  { color: 'verde', archivo: '/marca/piezas/verde.png' },
  { color: 'naranja', archivo: '/marca/piezas/naranja.png' },
] as const

export type ModoLogo = 'quieto' | 'entrada' | 'ciclo'

export function MarcaServicon({
  size = 32,
  modo = 'quieto',
  placa = true,
  anillo = false,
  className,
  titulo = 'Grupo Servicon V&D EIRL',
}: {
  /** Lado de la placa en px */
  size?: number
  modo?: ModoLogo
  /** La placa blanca redondeada detrás (sobre fondos navy) */
  placa?: boolean
  /** Aro de colores girando alrededor: solo en pantallas de espera */
  anillo?: boolean
  className?: string
  /** Nombre accesible; vacío para dejarla decorativa */
  titulo?: string
}) {
  const radio = Math.round(size * 0.24)
  const lado = placa ? size * 0.76 : size
  return (
    <span
      role={titulo ? 'img' : undefined}
      aria-label={titulo || undefined}
      aria-hidden={titulo ? undefined : true}
      className={cn(
        'relative inline-grid shrink-0 place-items-center',
        modo === 'entrada' && 'sigov-logo-entrada',
        modo === 'ciclo' && 'sigov-logo-ciclo',
        className
      )}
      style={{ width: size, height: size, borderRadius: radio }}
    >
      {anillo && (
        <>
          <span aria-hidden className="sigov-logo-halo" style={{ borderRadius: radio + 10 }} />
          <span aria-hidden className="sigov-logo-anillo" style={{ borderRadius: radio + 5 }} />
        </>
      )}
      {placa && (
        <span
          aria-hidden
          className="sigov-logo-placa absolute inset-0 bg-white"
          style={{ borderRadius: radio }}
        />
      )}
      <span
        aria-hidden
        className="sigov-logo-giro relative block"
        style={{ width: lado, height: Math.round((lado * 472) / 531) }}
      >
        {PIEZAS.map((p) => (
          // eslint-disable-next-line @next/next/no-img-element -- tres capas del mismo PNG oficial: next/image no aporta y agrega envoltorios
          <img
            key={p.color}
            src={p.archivo}
            alt=""
            draggable={false}
            className={cn('sigov-logo-pieza absolute inset-0 h-full w-full object-contain', `sigov-logo-${p.color}`)}
          />
        ))}
      </span>
    </span>
  )
}

/**
 * El logotipo del producto: la marca de Servicon en su placa + «SIGOV»
 * (Saira 700, la V en lima) y, si se pide, la bajada. `claro` es para fondos
 * navy. La palabra entra un instante después que las piezas.
 */
export function LogoSigov({
  size = 36,
  claro = false,
  modo = 'entrada',
  bajada,
  className,
}: {
  size?: number
  claro?: boolean
  modo?: ModoLogo
  bajada?: React.ReactNode
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <MarcaServicon
        size={size}
        modo={modo}
        titulo=""
        className="shadow-[0_0_0_1px_rgb(255_255_255/.14),0_8px_20px_-6px_rgb(0_0_0/.45)]"
      />
      <span className={cn('leading-none', modo !== 'quieto' && 'sigov-logo-palabra')}>
        <span
          className={cn('font-marca block font-bold tracking-[0.02em]', claro ? 'text-white' : 'text-heading')}
          style={{ fontSize: Math.round(size * 0.6) }}
        >
          SIGO<span className={claro ? 'text-brand-lima' : 'text-tone-lima'}>V</span>
        </span>
        {bajada && (
          <span className={cn('mt-1 block text-xs font-medium', claro ? 'text-white/75' : 'text-muted-foreground')}>{bajada}</span>
        )}
      </span>
    </span>
  )
}
