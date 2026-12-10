'use client'

import { limpiarCacheDeConsultas } from '@/components/providers'
import * as React from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { startAutoSync } from '@/lib/offline/sync'
import { requestPersistence } from '@/lib/offline/db'
import type { Role } from '@/lib/constants'

export interface SessionProfile {
  id: string
  full_name: string
  email: string
  role: Role
  position: string | null
  avatar_url: string | null
  phone: string | null
}

export interface SessionService {
  id: string
  code: string
  name: string
  color: string
  client_name: string | null
  contract_code: string | null
  status: string
  modules: Record<string, boolean>
  created_at?: string
  role: Role
  /** Ronda 6 (VIS-07): Visor autorizado a registrar la decisión del cliente */
  revisor_cliente?: boolean
}

export interface SessionCrew {
  id: string
  code: string
  name: string
  color: string
  service_id: string
}

interface SessionValue {
  profile: SessionProfile
  services: SessionService[]
  service: SessionService
  crew: SessionCrew | null
  role: Role
  /** Rol efectivo dentro del servicio activo */
  can: {
    write: boolean
    manage: boolean
    admin: boolean
    field: boolean
  }
  hasModule: (m: string) => boolean
  switchService: (id: string) => void
  signOut: () => Promise<void>
}

const Ctx = React.createContext<SessionValue | null>(null)

const STORAGE_KEY = 'sigov.active_service'

export function SessionProvider({
  profile,
  services,
  crews,
  children,
}: {
  profile: SessionProfile
  services: SessionService[]
  crews: SessionCrew[]
  children: React.ReactNode
}) {
  const router = useRouter()
  const [activeId, setActiveId] = React.useState<string>(() => services[0]?.id ?? '')

  // Restaurar el servicio elegido en la sesión anterior
  React.useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (saved && services.some((s) => s.id === saved)) setActiveId(saved)
  }, [services])

  const service = React.useMemo(
    () => services.find((s) => s.id === activeId) ?? services[0],
    [services, activeId]
  )

  const role = (service?.role ?? profile.role) as Role

  // La cuadrilla que lidera el usuario DENTRO del servicio activo
  const crew = React.useMemo(
    () => crews.find((c) => c.service_id === service?.id) ?? null,
    [crews, service]
  )

  const switchService = React.useCallback((id: string) => {
    setActiveId(id)
    localStorage.setItem(STORAGE_KEY, id)
    router.refresh()
  }, [router])

  const signOut = React.useCallback(async () => {
    const sb = createClient()
    // Solo este equipo: la cuenta de una cuadrilla o del visor COVINCA la
    // usan varias personas a la vez, y salir no debe sacar a las demás.
    // Historial de accesos: la salida se anota antes de cerrar la sesión
    await fetch('/api/accesos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evento: 'salida', plataforma: 'web' }) }).catch(() => {})
    await sb.auth.signOut({ scope: 'local' })
    localStorage.removeItem(STORAGE_KEY)
    limpiarCacheDeConsultas()
    router.push('/login')
    router.refresh()
  }, [router])

  // Arrancar la sincronización automática para el servicio activo
  React.useEffect(() => {
    if (!service?.id) return
    void requestPersistence()
    const stop = startAutoSync(
      { serviceId: service.id, crewId: role === 'jefe_cuadrilla' ? crew?.id ?? null : null, role },
      120_000
    )
    return stop
  }, [service?.id, role, crew?.id])

  const value = React.useMemo<SessionValue | null>(() => {
    if (!service) return null
    return {
      profile,
      services,
      service,
      crew,
      role,
      can: {
        write: ['admin', 'supervisor', 'residente', 'jefe_cuadrilla', 'ing_seguridad'].includes(role),
        manage: ['admin', 'supervisor', 'residente'].includes(role),
        admin: role === 'admin',
        field: role === 'jefe_cuadrilla',
      },
      hasModule: (m: string) => service.modules?.[m] !== false,
      switchService,
      signOut,
    }
  }, [profile, services, service, crew, role, switchService, signOut])

  if (!value) {
    return (
      <div className="flex min-h-[calc(var(--vh)_*_100)] items-center justify-center p-8 text-center">
        <div>
          {/* Ronda 7 (TR-09 C02): la cuenta entra bien pero no tiene contrato; no es clave ni sesión vencida */}
          <h2 className="text-lg font-semibold">Tu cuenta no está asignada a ningún contrato</h2>
          <p className="text-muted-foreground mt-1 max-w-sm text-sm">
            Tu usuario y tu contraseña son correctos y la sesión está activa, pero todavía no perteneces a ningún
            contrato. Pide al Administrador del contrato que te vincule en Gestión › Usuarios › Crear usuario
            (con tu mismo usuario) › «Vincular la cuenta existente».
          </p>
          <button className="text-primary mt-4 text-sm font-semibold underline" onClick={() => void signOut()}>Cerrar sesión</button>
        </div>
      </div>
    )
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const ctx = React.useContext(Ctx)
  if (!ctx) throw new Error('useSession debe usarse dentro de <SessionProvider>')
  return ctx
}
