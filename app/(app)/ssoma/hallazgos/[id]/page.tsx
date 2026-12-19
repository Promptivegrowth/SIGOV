import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CargandoSsoma } from '../../cargando-ssoma'
import { HallazgoDetalle } from '@/components/ssoma/hallazgo-detalle'

export const metadata: Metadata = { title: 'Hallazgo SSOMA' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense fallback={<CargandoSsoma titulo="Hallazgo" conKpis={false} />}>
      <HallazgoDetalle id={id} />
    </Suspense>
  )
}
