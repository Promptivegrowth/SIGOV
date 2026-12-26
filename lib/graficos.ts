/**
 * Movimiento común de los gráficos (26/12, observación del supervisor: «los
 * gráficos tienen que ser animados»).
 *
 * Las series se dibujan al llegar: las barras suben, las líneas se trazan y
 * el anillo se cierra. Una sola duración y una sola curva para todo el
 * sistema, así el tablero se mueve como una pieza y no como cuatro
 * librerías. Con «reducir movimiento» se apaga.
 */
const quieto =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const ANIMACION = {
  isAnimationActive: !quieto,
  animationBegin: 250,
  animationDuration: 1600,
  animationEasing: 'ease-out' as const,
}

/** Para series que acompañan a la principal: entran un poco después */
export const ANIMACION_SEGUNDA = { ...ANIMACION, animationBegin: 600 }
