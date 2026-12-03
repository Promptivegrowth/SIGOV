import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ObservacionesClient } from './observaciones-client'

export const metadata: Metadata = {
  title: 'Observaciones de campo',
  description: 'Hallazgos de campo fuera del inventario, para programarlos',
}

export default function ObservacionesPage() {
  // Suspense: la página lee ?id= para abrir una ficha exacta (ronda 6, OBS-02)
  return (
    <Suspense>
      <ObservacionesClient />
    </Suspense>
  )
}
