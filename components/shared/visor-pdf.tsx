'use client'

import * as React from 'react'
import { FileText, ExternalLink, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { enApp, entregarArchivo } from '@/lib/app-nativa'
import { cn } from '@/lib/utils'

/**
 * Ronda 6 (REP-01): el WebView de Android no dibuja un PDF dentro de un
 * iframe (la vista previa quedaba en blanco). En el navegador se ve el PDF
 * dentro de la página; en la app se ofrece abrirlo con el visor del teléfono
 * o guardarlo en Descargas/SIGOV.
 */
export function VisorPdf({ url, nombre, className }: { url: string; nombre: string; className?: string }) {
  const [app, setApp] = React.useState(false)
  React.useEffect(() => setApp(enApp()), [])
  const archivo = /\.pdf$/i.test(nombre) ? nombre : `${nombre}.pdf`
  const entregar = async (modo: 'abrir' | 'guardar') => {
    try {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      await entregarArchivo(await r.blob(), archivo, modo)
    } catch (e: any) {
      toast.error('No se pudo preparar el PDF', { description: String(e?.message ?? e) })
    }
  }
  if (!app) return <iframe src={url} title={nombre} className={cn('w-full rounded-lg border border-border bg-white', className)} />
  return (
    <div className={cn('bg-muted/30 grid place-items-center rounded-lg border border-border p-6 text-center', className)} data-visor-pdf="app">
      <div className="max-w-sm space-y-3">
        <FileText className="text-primary mx-auto size-10" />
        <p className="text-[14px] font-semibold">{archivo}</p>
        <p className="text-muted-foreground text-[12.5px]">En la app el PDF se abre con el visor del teléfono. También puedes guardarlo en Descargas/SIGOV.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => void entregar('abrir')}><ExternalLink className="size-4" />Abrir el PDF</Button>
          <Button variant="outline" onClick={() => void entregar('guardar')}><Download className="size-4" />Guardar</Button>
        </div>
      </div>
    </div>
  )
}
