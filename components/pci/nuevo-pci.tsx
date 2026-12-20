'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { FileSpreadsheet, ArrowRight, Upload } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pciDelNombre } from '@/lib/oficio-plazos'
import { dejarArchivo } from '@/lib/traspaso-archivo'
import { cn } from '@/lib/utils'

/**
 * «Nuevo PCI» en dos pasos (W2; cambio aprobado el 19/12/2026). Elvis, en la
 * llamada: «la única función que uno debería ingresar es: escribe el PCI 69
 * e importa el Excel».
 *
 * Paso 1, aquí: el N.º de PCI y el Excel de COVINCA.
 * Paso 2, en el importador: lee el Excel, asigna las columnas, muestra los
 * ítems por plazo y las filas con error, y crea el PCI con sus ítems en un
 * solo paso. Las reglas de la importación no cambian.
 *
 * Para registrar solo la cabecera, sin Excel, queda el formulario completo
 * de antes («Sin Excel»).
 */
export function NuevoPci({ open, onOpenChange, alSinExcel }: { open: boolean; onOpenChange: (v: boolean) => void; alSinExcel: () => void }) {
  const router = useRouter()
  const [numero, setNumero] = React.useState('')
  const [archivo, setArchivo] = React.useState<File | null>(null)
  const [editado, setEditado] = React.useState(false)
  const entrada = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (!open) { setNumero(''); setArchivo(null); setEditado(false) }
  }, [open])

  const elegir = (f: File | null | undefined) => {
    if (!f) return
    setArchivo(f)
    // «PCI 69.xlsx» → 69, si no se escribió otro
    const n = pciDelNombre(f.name)
    if (n && !editado) setNumero(n)
  }

  const listo = numero.trim().length > 0 && !!archivo
  const continuar = () => {
    if (!listo) return
    dejarArchivo(archivo!)
    onOpenChange(false)
    router.push(`/importar?kind=pci&nuevo=${encodeURIComponent(numero.trim())}`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nuevo PCI</DialogTitle>
          <DialogDescription>Escribe el N.º del PCI y elige el Excel de COVINCA. En el siguiente paso revisas los ítems antes de crear el PCI.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold">N.º de PCI</span>
            <Input
              value={numero}
              onChange={(e) => { setNumero(e.target.value); setEditado(true) }}
              placeholder="69"
              inputMode="numeric"
              autoFocus
              className="h-11 text-[16px]"
            />
            <span className="text-muted-foreground mt-1 block text-[12px]">Basta el número (69). También vale el código completo (PCI-2026-069).</span>
          </label>

          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">Excel de COVINCA</span>
            <button
              type="button"
              onClick={() => entrada.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); elegir(e.dataTransfer.files?.[0]) }}
              className={cn('flex min-h-24 w-full items-center gap-3 rounded-xl border-2 border-dashed p-4 text-left transition-colors',
                archivo ? 'border-success/50 bg-success/5' : 'border-border hover:border-primary/40 hover:bg-primary/[0.03]')}
            >
              {archivo ? <FileSpreadsheet className="text-success size-8 shrink-0" /> : <Upload className="text-muted-foreground size-8 shrink-0" />}
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium">{archivo ? archivo.name : 'Elegir o arrastrar el Excel'}</span>
                <span className="text-muted-foreground block text-[12px]">{archivo ? 'Toca para cambiarlo' : '.xlsx, .xls o .csv'}</span>
              </span>
            </button>
            <input ref={entrada} type="file" accept=".xlsx,.xls,.csv" className="hidden"
              onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = '' }} />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => { onOpenChange(false); alSinExcel() }}>Sin Excel: solo la cabecera</Button>
          <Button onClick={continuar} disabled={!listo}>
            Revisar ítems <ArrowRight className="size-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
