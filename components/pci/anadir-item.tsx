'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { FormDialog } from '@/components/forms/form-dialog'
import { LADOS } from '@/lib/lados'
import { etiquetaPlazo } from '@/lib/hooks/use-plazos-pci'
import { parseProgresiva } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'

/**
 * Ronda 6 (PCI-05): dar de alta un ítem a mano, en un PCI en borrador o ya
 * publicado. Lo hace quien puede gestionar el PCI (la misma regla que el
 * Excel: can_manage + permiso «crear» de PCI). El ítem queda sin publicar a
 * COVINCA y el vencimiento lo pone la base (registro del PCI + plazo).
 */
export function AnadirItemPci({ open, onOpenChange, pci, siguiente, plazos, crews }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  pci: { id: string; code: string; published_at: string | null; default_days: number | null }
  siguiente: number
  plazos: number[]
  crews: { id: string; code?: string | null; name: string }[]
}) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()

  const catalogos = useQuery({
    queryKey: ['anadir-item-catalogos', service.id],
    enabled: open,
    queryFn: async () => {
      const [acts, secs] = await Promise.all([
        sb.from('activities_catalog').select('id, code, name').eq('service_id', service.id).eq('is_active', true).is('deleted_at', null).order('code'),
        sb.from('road_sections').select('id, code, name').eq('service_id', service.id).is('deleted_at', null).order('code'),
      ])
      return { actividades: (acts.data ?? []) as any[], tramos: (secs.data ?? []) as any[] }
    },
  })

  const publicado = !!pci.published_at
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={`Añadir ítem · ${pci.code}`}
      description={publicado
        ? 'El PCI ya está publicado a las cuadrillas: si le asignas cuadrilla, su jefe lo verá. A COVINCA no llega hasta que SERVICON lo valide y lo publique.'
        : 'El PCI está en borrador: el ítem queda sin publicar. Las cuadrillas lo verán cuando publiques el PCI.'}
      initial={{ item_number: siguiente, term_days: String(pci.default_days ?? plazos[0] ?? 7), requires_evidence: true }}
      fields={[
        { name: 'item_number', label: 'N.º de ítem', type: 'number', required: true, min: 1, step: 1 },
        { name: 'term_days', label: 'Plazo', type: 'select', required: true, options: plazos.map((p) => ({ value: String(p), label: etiquetaPlazo(p) })) },
        { name: 'description', label: 'Descripción', type: 'textarea', required: true, span: 2 },
        { name: 'activity_id', label: 'Actividad', type: 'select', options: (catalogos.data?.actividades ?? []).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })) },
        { name: 'section_id', label: 'Tramo', type: 'select', options: (catalogos.data?.tramos ?? []).map((t) => ({ value: t.id, label: `${t.code} · ${t.name}` })) },
        { name: 'prog_start', label: 'Progresiva inicio', type: 'progresiva', placeholder: '852+335' },
        { name: 'prog_end', label: 'Progresiva fin', type: 'progresiva', placeholder: 'vacío si es un punto' },
        { name: 'side', label: 'Lado', type: 'select', options: LADOS.map((l) => ({ value: l.valor, label: l.etiqueta })) },
        { name: 'quantity', label: 'Cantidad por ejecutar', type: 'number', min: 0, step: 0.01 },
        { name: 'assigned_crew_id', label: 'Cuadrilla (opcional)', type: 'select', options: crews.map((c) => ({ value: c.id, label: c.code ? `${c.code} · ${c.name}` : c.name })) },
        { name: 'requires_evidence', label: 'Exige fotos (antes, durante y después)', type: 'switch' },
      ]}
      submitLabel="Añadir ítem"
      footerNote={<span>Destino: <strong>{pci.code}</strong> · {publicado ? 'PCI publicado' : 'PCI en borrador'} · el ítem queda <strong>sin publicar a COVINCA</strong>.</span>}
      onSubmit={async (v) => {
        const numero = Number(v.item_number)
        if (!Number.isInteger(numero) || numero < 1) { toast.error('El n.º de ítem debe ser un entero mayor que 0.'); return false }
        const ini = v.prog_start ? parseProgresiva(String(v.prog_start)) : null
        const fin = v.prog_end ? parseProgresiva(String(v.prog_end)) : null
        if (v.prog_start && ini == null) { toast.error('La progresiva de inicio no se entiende. Escríbela como 852+335.'); return false }
        if (v.prog_end && fin == null) { toast.error('La progresiva de fin no se entiende. Escríbela como 852+400.'); return false }
        if (ini != null && fin != null && fin < ini) { toast.error('La progresiva de fin es menor que la de inicio.'); return false }
        const { error } = await sb.from('pci_items').insert({
          service_id: service.id, pci_id: pci.id, item_number: numero, description: String(v.description).trim(),
          activity_id: v.activity_id || null, section_id: v.section_id || null,
          prog_start_m: ini, prog_end_m: fin, side: v.side || null,
          quantity: v.quantity === '' || v.quantity == null ? null : Number(v.quantity),
          term_days: Number(v.term_days), requires_evidence: v.requires_evidence !== false,
          assigned_crew_id: v.assigned_crew_id || null, status: 'pendiente',
        } as any)
        if (error) {
          toast.error((error as any).code === '23505' ? `Ya existe el ítem ${numero} en ${pci.code}. Usa otro número.` : mensajeAmigable(error))
          return false
        }
        toast.success(`Ítem ${numero} añadido a ${pci.code}`, { description: publicado ? 'Queda sin publicar a COVINCA.' : 'El PCI sigue en borrador: publícalo para que lo vean las cuadrillas.' })
        qc.invalidateQueries({ queryKey: ['pci-items', pci.id] })
        qc.invalidateQueries({ predicate: (q) => JSON.stringify(q.queryKey).includes(pci.id) })
      }}
    />
  )
}
