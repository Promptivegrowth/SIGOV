'use client'

import * as React from 'react'

/**
 * El último recurso: cuando lo que falla es el armazón mismo.
 *
 * `app/error.tsx` atrapa lo que pasa dentro de la aplicación, pero no lo
 * que se rompe en el layout raíz —los proveedores, el tema, la sesión—,
 * porque ese error se lleva por delante el propio armazón que lo dibujaría.
 * Por eso este archivo trae su propio `<html>` y no depende de nada:
 * ni de estilos, ni de componentes, ni de tipografías, que es justo lo que
 * podría estar fallando.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  React.useEffect(() => {
    console.error('SIGOV · fallo en el armazón:', error)
  }, [error])

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: 'calc(var(--vh, 1vh) * 100)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem',
          textAlign: 'center',
          // Sin CSS disponible: los valores de los tokens de DESIGN.md, escritos a mano
          background: '#F4F6F9',
          color: '#0F1B2D',
          fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, sans-serif',
        }}
      >
        <div style={{ maxWidth: 460 }}>
          <h1 style={{ fontSize: 20, lineHeight: '28px', fontWeight: 600, color: '#013266', margin: '0 0 8px' }}>
            SIGOV no pudo abrirse
          </h1>
          <p style={{ fontSize: 14, lineHeight: '20px', color: '#3D4B5F', margin: '0 0 20px' }}>
            Algo falló antes de cargar la plataforma. No se perdió nada de lo
            registrado. Vuelve a intentarlo y, si sigue igual, avísanos
            {error.digest ? ` con el código ${error.digest}` : ''}.
          </p>
          <button
            onClick={reset}
            style={{
              border: 0,
              borderRadius: 6,
              height: 36,
              padding: '0 16px',
              fontSize: 14,
              fontWeight: 500,
              color: '#fff',
              background: '#014B97',
              cursor: 'pointer',
            }}
          >
            Reintentar
          </button>
        </div>
      </body>
    </html>
  )
}
