'use client'

import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { Button } from '@/components/ui/button'
import { Input, Field } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { programacionSemanalXlsx } from '@/lib/formato-programacion'
import { f7Xlsx } from '@/lib/formato-f7'
import { semanaDelContrato } from '@/lib/covinca'
import { agruparSemana, tablaSemana, datosSemana, metaSemana } from './grilla-semanal'
import { tablaPdf } from '@/lib/formato-mrpci'
import { mensajeAmigable } from '@/lib/errores'
import { cabeceraContrato } from '@/lib/contrato'

/** El logo de la cabecera del formato, una sola vez por sesión. */
let logoCache: ArrayBuffer | null = null
export async function logoServicon(): Promise<ArrayBuffer | null> {
  if (logoCache) return logoCache
  try {
    logoCache = await (await fetch('/marca/logo-servicon.png')).arrayBuffer()
  } catch { /* sin logo, el formato sale igual */ }
  return logoCache
}

/**
 * Descarga la programación de la semana en el formato de COVINCA
 * (PROGRAMACION SEMANAL · PS-ST04), una cuadrilla por archivo. La cabecera
 * —residente, supervisor, visor COVINCA, n.º de semana del contrato y fecha— se
 * guarda en la semana para no volver a escribirla.
 */
export function FormatoCovinca({
  open, onClose, plan, lunes, cuadrillas, asegurarPlan,
}: {
  open: boolean
  onClose: () => void
  plan: any
  lunes: string
  cuadrillas: { id: string; code: string; name: string }[]
  asegurarPlan: () => Promise<string>
}) {
  const { service, can } = useSession()
  const contrato = React.useMemo(() => cabeceraContrato(service), [service])
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [cuadrilla, setCuadrilla] = React.useState(cuadrillas[0]?.id ?? '')
  const [cab, setCab] = React.useState({ residente: '', supervisor: '', inspector: '', semana_contrato: '', emitido_on: '' })
  const [busy, setBusy] = React.useState(false)
  const [busyF7, setBusyF7] = React.useState(false)

  /** El F7 «Requerimiento de recursos» de la semana: metrado × rendimiento − stock (P12, P36). */
  const descargarF7 = async () => {
    if (!cuadrilla) { toast.error('Elige la cuadrilla'); return }
    setBusyF7(true)
    try {
      const { buffer, nombre, filas, sinRendimiento } = await f7Xlsx({
        sb, servicioId: service.id, fecha: lunes, cuadrillaId: cuadrilla, logo: await logoServicon(),
      })
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const a = document.createElement('a')
      a.href = url
      a.download = nombre
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('F7 descargado', {
        description: `${nombre} · ${filas} renglones` + (sinRendimiento ? ` · ${sinRendimiento} partida${sinRendimiento === 1 ? '' : 's'} sin rendimiento (llenar a mano)` : ''),
      })
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo generar el F7'))
    } finally {
      setBusyF7(false)
    }
  }

  React.useEffect(() => {
    if (!open) return
    setCab({
      residente: plan?.residente ?? '',
      supervisor: plan?.supervisor ?? '',
      inspector: plan?.inspector ?? '',
      // Si no se fijó, la que corresponde desde el 01/10/2026 (P41)
      semana_contrato: plan?.semana_contrato != null ? String(plan.semana_contrato)
        : semanaDelContrato(lunes) >= 1 ? String(semanaDelContrato(lunes)) : '',
      emitido_on: plan?.emitido_on ?? new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10),
    })
    if (!cuadrilla && cuadrillas[0]) setCuadrilla(cuadrillas[0].id)
  }, [open, plan, cuadrillas, cuadrilla])

  const descargar = async () => {
    if (!cuadrilla) { toast.error('Elige la cuadrilla'); return }
    setBusy(true)
    try {
      if (can.manage) {
        const planId = await asegurarPlan()
        const { error } = await sb.from('weekly_plans').update({
          residente: cab.residente.trim() || null,
          supervisor: cab.supervisor.trim() || null,
          inspector: cab.inspector.trim() || null,
          semana_contrato: cab.semana_contrato.trim() ? Number(cab.semana_contrato) : null,
          emitido_on: cab.emitido_on || null,
        }).eq('id', planId)
        if (error) throw error
        qc.invalidateQueries({ queryKey: ['weekly-plan'] })
      }
      const { buffer, nombre, filas } = await programacionSemanalXlsx({
        sb, servicioId: service.id, cliente: service.client_name, fecha: lunes,
        cuadrillaId: cuadrilla, logo: await logoServicon(),
        proyecto: contrato.proyecto, marca: contrato.marca || null,
      })
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const a = document.createElement('a')
      a.href = url
      a.download = nombre
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('Programación descargada', { description: `${nombre} · ${filas} partidas` })
      onClose()
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo generar el formato'))
    } finally {
      setBusy(false)
    }
  }

  // El mismo formato en PDF: una fila por partida, cabecera Residente / Supervisor / Inspector
  const [busyPdf, setBusyPdf] = React.useState(false)
  const descargarPdf = async () => {
    if (!cuadrilla) { toast.error('Elige la cuadrilla'); return }
    setBusyPdf(true)
    try {
      const monday = new Date(lunes + 'T12:00:00')
      const domingo = new Date(monday.getTime() + 6 * 86400000).toISOString().slice(0, 10)
      const { data, error } = await sb.from('v_plan_items').select('*').eq('service_id', service.id).eq('crew_id', cuadrilla)
        .gte('scheduled_on', lunes).lte('scheduled_on', domingo).not('status', 'in', '(cancelado)').order('scheduled_on')
      if (error) throw error
      const { lineas } = agruparSemana((data ?? []) as any[], monday)
      const c = cuadrillas.find((x) => x.id === cuadrilla)
      // Semana del contrato (desde el 01/10/2026); antes de esa fecha, la semana del año
      const iso = (() => { const d = new Date(Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())); const n = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - n); return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7) })()
      const semana = cab.semana_contrato || String(semanaDelContrato(lunes) >= 1 ? semanaDelContrato(lunes) : iso).padStart(2, '0')
      const planCab = { ...plan, residente: cab.residente, supervisor: cab.supervisor, inspector: cab.inspector, semana_contrato: cab.semana_contrato || null, emitido_on: cab.emitido_on || null }
      const t = tablaSemana(lineas, monday, metaSemana({ semana, cuadrilla: c?.name, fecha: monday, contrato }), semana,
        datosSemana({ plan: planCab, cuadrilla: c?.name, subtramos: lineas.map((l) => l.st), fecha: monday, semana, contrato }), contrato)
      await tablaPdf(`${contrato.noOperativo ? 'PRUEBA-NO-OPERATIVO_' : ''}Programacion_semanal_${semana}_${(c?.code ?? 'cuadrilla').replace(/\W+/g, '_')}`, [t])
      toast.success('Programación en PDF descargada', { description: `${lineas.length} partidas` })
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo generar el PDF'))
    } finally {
      setBusyPdf(false)
    }
  }

  const campo = (clave: keyof typeof cab, etiqueta: string, tipo = 'text') => (
    <Field label={etiqueta}>
      <Input type={tipo} value={cab[clave]} disabled={!can.manage}
        onChange={(e) => setCab((c) => ({ ...c, [clave]: e.target.value }))} />
    </Field>
  )

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileSpreadsheet className="size-4" />Programación en formato COVINCA</DialogTitle>
          <DialogDescription>«PROGRAMACION SEMANAL» (PS-ST04), una cuadrilla por archivo, con el nombre de la estructura documental.</DialogDescription>
          {contrato.noOperativo && (
            <p role="note" className="border-warning-border bg-warning-bg text-warning-ink rounded-md border px-2.5 py-1.5 text-xs">
              Contrato de prueba: los archivos salen rotulados «{contrato.marca}».
            </p>
          )}
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Cuadrilla">
              <Select value={cuadrilla} onValueChange={setCuadrilla}>
                <SelectTrigger><SelectValue placeholder="Elige la cuadrilla" /></SelectTrigger>
                <SelectContent>
                  {cuadrillas.map((c) => <SelectItem key={c.id} value={c.id}>{c.code} · {c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {campo('residente', 'Residente')}
          {campo('supervisor', 'Supervisor')}
          {campo('inspector', 'Visor COVINCA')}
          {campo('semana_contrato', 'N.º de semana del contrato', 'number')}
          {campo('emitido_on', 'Fecha de emisión', 'date')}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="outline" onClick={descargarF7} loading={busyF7} title="Requerimiento de recursos (F7) de la semana">
            <FileSpreadsheet className="size-4" />F7 · Recursos
          </Button>
          <Button variant="outline" onClick={descargarPdf} loading={busyPdf}><FileDown className="size-4" />PDF</Button>
          <Button onClick={descargar} loading={busy}><FileSpreadsheet className="size-4" />Descargar Excel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
