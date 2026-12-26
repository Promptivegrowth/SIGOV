'use client'

import * as React from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * El indicador de las esperas (26/12, el supervisor vio «la barra muy
 * genérica»).
 *
 * En vez de una barra que barre, una regla de progresivas —las marcas cada
 * pocos metros que se leen en una vía— con un cometa de los colores de la
 * marca que la recorre. Con `pasos`, la regla tiene hitos: cada uno se
 * enciende y se marca con un check cuando el cometa llega, y el que está en
 * curso late. Sin `pasos`, el cometa va y viene (espera sin etapas).
 *
 * Los hitos son las etapas reales de la pantalla que lo usa (la bienvenida
 * ya pasaba por «Sesión», «Contrato» y «Espacio de trabajo»); aquí no se
 * inventa avance. Con «reducir movimiento» queda la regla con los hitos,
 * sin cometa.
 */
export function RutaDeHitos({
  pasos,
  actual = 0,
  className,
}: {
  /** Etiquetas cortas de cada etapa; sin ellas, espera indeterminada */
  pasos?: string[]
  /** Índice de la etapa en curso */
  actual?: number
  className?: string
}) {
  const conHitos = !!pasos && pasos.length > 1
  const n = pasos?.length ?? 0
  const avance = conHitos ? Math.min(1, Math.max(0, actual / (n - 1))) : 0

  return (
    <div className={cn('sigov-ruta w-full', className)}>
      <div className="relative h-7">
        {/* La regla: línea base y marcas de progresiva */}
        <span aria-hidden className="sigov-ruta-regla absolute inset-x-0 top-1/2 h-[6px] -translate-y-1/2" />
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-white/15" />

        {conHitos ? (
          <>
            {/* Tramo recorrido, con el cometa en la punta */}
            <span
              aria-hidden
              className="sigov-ruta-tramo absolute top-1/2 left-0 h-[3px] -translate-y-1/2 rounded-full"
              style={{ width: `${avance * 100}%` }}
            >
              <span className="sigov-ruta-cometa absolute top-1/2 right-0 translate-x-1/2 -translate-y-1/2" />
            </span>
            {pasos!.map((p, i) => {
              const hecho = i < actual
              const enCurso = i === actual
              return (
                <span
                  key={p}
                  aria-hidden
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${(i / (n - 1)) * 100}%` }}
                >
                  <span
                    className={cn(
                      'relative grid size-5 place-items-center rounded-full border-2 transition-[background-color,border-color,transform] duration-500',
                      hecho && 'border-brand-lima bg-brand-lima scale-100',
                      enCurso && 'sigov-ruta-latido border-white bg-[#013266] scale-110',
                      !hecho && !enCurso && 'border-white/30 bg-[#013266]'
                    )}
                  >
                    {hecho && <Check className="sigov-ruta-check size-3 text-[#01294F]" strokeWidth={3.5} />}
                    {enCurso && <span className="size-1.5 rounded-full bg-white" />}
                  </span>
                </span>
              )
            })}
          </>
        ) : (
          // Sin etapas: el cometa recorre la regla una y otra vez
          <span aria-hidden className="sigov-ruta-viaje absolute inset-0 overflow-hidden rounded-full">
            <span className="sigov-ruta-estela absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full" />
          </span>
        )}
      </div>

      {conHitos && (
        <div aria-hidden className="relative mt-2 h-4">
          {pasos!.map((p, i) => (
            <span
              key={p}
              className={cn(
                'absolute top-0 text-[12px] leading-4 font-medium whitespace-nowrap transition-colors duration-500',
                i === 0 ? 'left-0' : i === n - 1 ? 'right-0' : '-translate-x-1/2',
                i <= actual ? 'text-white' : 'text-white/45'
              )}
              style={i > 0 && i < n - 1 ? { left: `${(i / (n - 1)) * 100}%` } : undefined}
            >
              {p}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
