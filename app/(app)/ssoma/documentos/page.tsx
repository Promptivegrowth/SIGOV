import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CargandoSsoma } from '../cargando-ssoma'
import { ControlSsoma } from '@/components/ssoma/control-ssoma'

export const metadata: Metadata = { title: 'Documentos SSOMA' }

export default function Page() {
  return (
    <Suspense fallback={<CargandoSsoma titulo="SSOMA · Documentos y vigencias" conKpis={false} />}>
      <ControlSsoma pestana="documentos" titulo="SSOMA · Documentos y vigencias" subtitulo="Gestión documental SSOMA, control de versiones, vigencias y revisiones" />
    </Suspense>
  )
}
