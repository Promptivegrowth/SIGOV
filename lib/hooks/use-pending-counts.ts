'use client'

import { useQuery } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { createClient } from '@/lib/supabase/client'
import { db } from '@/lib/offline/db'
import { useSession } from './use-session'

/**
 * Contadores para los badges de navegación.
 * Los pendientes de sincronización salen de IndexedDB (instantáneo, offline).
 * Los del servidor se refrescan cada 2 minutos.
 */
/** Alcance de los pendientes de PCI (R7-SUP-01): lo propio, el contrato y lo sin cuadrilla, por separado */
export interface AlcancePci {
  rol: string
  /** true: Supervisor o Jefe (sus cuadrillas); false: el contrato entero */
  acotado: boolean
  cuadrillas: number
  mis_pendientes: number
  mis_vencidos: number
  total_contrato: number
  sin_cuadrilla: number
  en_borrador: number
}

export function usePendingCounts() {
  const { service, profile } = useSession()

  const pendingSync = useLiveQuery(
    () => db.outbox.where('status').anyOf('pendiente', 'error').count(),
    [],
    0
  )

  const { data } = useQuery({
    // El usuario va en la clave: al cambiar de cuenta en el mismo equipo no se
    // hereda el contador de la anterior (R7-SUP-01, «99+» de otro perfil)
    queryKey: ['pending-counts', service.id, profile.id],
    queryFn: async () => {
      const sb = createClient()

      const [critical, partes, unread, alertas] = await Promise.all([
        // R7-SUP-01: la insignia son «Mis pendientes» (vencidos o por vencer en 7 días,
        // solo PCI publicados): las cuadrillas del Supervisor o del Jefe; el contrato
        // para Residente y Administrador. El total del contrato viene aparte.
        sb.rpc('pci_pendientes_alcance' as any, { p_service_id: service.id } as any),
        sb
          .from('work_orders')
          .select('id', { count: 'exact', head: true })
          .eq('service_id', service.id)
          .eq('status', 'enviado')
          .is('deleted_at', null),
        sb
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .is('read_at', null)
          .is('resuelta_at', null),
        // El badge cuenta alertas abiertas, no ítems: «3» son tres frentes
        // que atender, no 324 papeles. La cifra grande vive dentro.
        sb.rpc('alertas_operativas', { p_service_id: service.id }),
      ])

      return {
        pciCritical: Number((critical.data as AlcancePci | null)?.mis_pendientes ?? 0),
        pciAlcance: (critical.data ?? null) as AlcancePci | null,
        partesPorValidar: partes.count ?? 0,
        unreadNotifications: unread.count ?? 0,
        alertasAbiertas: (alertas.data ?? []).length,
      }
    },
    refetchInterval: 120_000,
    staleTime: 60_000,
  })

  return {
    pendingSync: pendingSync ?? 0,
    pciCritical: data?.pciCritical ?? 0,
    pciAlcance: data?.pciAlcance ?? null,
    partesPorValidar: data?.partesPorValidar ?? 0,
    unreadNotifications: data?.unreadNotifications ?? 0,
    alertasAbiertas: data?.alertasAbiertas ?? 0,
  }
}
