'use client'

import * as React from 'react'
import { Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'

/**
 * Confirmar una baja con su motivo (pedido de Elvis, 30/11: eliminar lo que
 * se cargó por error). El motivo queda en la auditoría junto con quién y
 * cuándo; el registro no se borra físicamente.
 */
export function DialogoMotivo({ abierto, titulo, descripcion, accion = 'Eliminar', alConfirmar, alCerrar }: {
  abierto: boolean
  titulo: string
  descripcion: React.ReactNode
  accion?: string
  /** Devuelve false si no se pudo (el cuadro sigue abierto con el motivo escrito) */
  alConfirmar: (motivo: string) => Promise<boolean | void>
  alCerrar: () => void
}) {
  const [motivo, setMotivo] = React.useState('')
  const [enviando, setEnviando] = React.useState(false)
  React.useEffect(() => { if (abierto) setMotivo('') }, [abierto])
  return (
    <Dialog open={abierto} onOpenChange={(v) => { if (!v && !enviando) alCerrar() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Trash2 className="text-destructive size-5" />{titulo}</DialogTitle>
          <DialogDescription asChild><div className="space-y-1.5 text-[13px]">{descripcion}</div></DialogDescription>
        </DialogHeader>
        <label className="block space-y-1 text-[12.5px]">
          <span className="font-medium">Motivo *</span>
          <Textarea rows={3} maxLength={250} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se importó por error, ítem duplicado…" />
        </label>
        <p className="text-muted-foreground text-[11.5px]">Queda en la auditoría con tu usuario, la fecha y el motivo.</p>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={enviando} onClick={alCerrar}>Cancelar</Button>
          <Button variant="destructive" loading={enviando} disabled={!motivo.trim()} onClick={async () => {
            setEnviando(true)
            try { const r = await alConfirmar(motivo.trim()); if (r !== false) alCerrar() } finally { setEnviando(false) }
          }}><Trash2 className="size-4" />{accion}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
