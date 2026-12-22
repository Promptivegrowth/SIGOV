'use client'

import * as React from 'react'
import { AlertTriangle, RotateCcw, Home } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Lo que se ve cuando algo falla dentro de la aplicación.
 *
 * Sin este archivo, cualquier excepción que escapara de un componente
 * dejaba la plataforma en blanco con el texto crudo de Next —«Application
 * error: a client-side exception has occurred»— sin decir qué pasó, sin
 * manera de volver y sin rastro de dónde. Ocurrió de verdad: un equipo con
 * la aceleración por hardware desactivada no podía dibujar el mapa, el
 * mapa lanzó, y con él se cayó el panel entero, los indicadores, las
 * alertas y todo lo demás, que no tenían nada que ver.
 *
 * Un fallo en una parte no puede llevarse el resto por delante. Aquí se
 * detiene, se dice en castellano y se ofrece salir de ahí.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  React.useEffect(() => {
    console.error('SIGOV · fallo no controlado:', error)
  }, [error])

  return (
    <div className="flex min-h-[calc(var(--vh)_*_100)] flex-col items-center justify-center gap-5 p-8 text-center">
      <div className="space-y-2">
        <h1 className="text-heading flex items-center justify-center gap-2 text-xl leading-7 font-semibold">
          <AlertTriangle className="text-destructive size-5 shrink-0" aria-hidden />
          Algo se rompió en esta pantalla
        </h1>
        <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
          No se perdió nada de lo registrado. Vuelve a intentarlo; si sigue pasando,
          avísanos con el código de abajo para poder ubicarlo.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button onClick={reset}>
          <RotateCcw /> Reintentar
        </Button>
        <Button variant="outline" onClick={() => { window.location.href = '/dashboard' }}>
          <Home /> Ir al panel
        </Button>
      </div>

      {/* El detalle técnico está, pero no encima: quien lo necesita lo abre. */}
      <details className="max-w-xl text-left">
        <summary className="text-muted-foreground cursor-pointer text-xs">
          Detalle técnico
        </summary>
        <pre className="bg-muted text-muted-foreground mt-2 max-h-52 overflow-auto rounded-md p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
          {error.digest ? `Código: ${error.digest}\n\n` : ''}
          {error.message}
        </pre>
      </details>
    </div>
  )
}
