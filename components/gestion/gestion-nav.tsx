'use client'

import Link from 'next/link'
import { Users, ShieldCheck, HardHat, Database, Clock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { StatCard } from '@/components/shared/stat-card'

/**
 * Submenú de «Gestión» del Administrador (00_ESTRUCTURA_GENERAL y A01–A06):
 * Usuarios · Roles y permisos · Cuadrillas · Catálogos, más el Historial de
 * accesos dentro de Usuarios.
 */
export const RUTAS_GESTION = [
  { href: '/gestion/usuarios', t: 'Usuarios', i: Users },
  { href: '/gestion/roles', t: 'Roles y permisos', i: ShieldCheck },
  { href: '/gestion/cuadrillas', t: 'Cuadrillas', i: HardHat },
  { href: '/gestion/accesos', t: 'Historial de accesos', i: Clock },
  { href: '/gestion/catalogos', t: 'Catálogos', i: Database },
] as const

/**
 * Dirección sobria (22/12): pestañas subrayadas (2 px primario en la activa)
 * que van en la ranura `tabs` de la PageHeader (sobre su velo de marca),
 * cerradas por un filete de 1 px. En el celular corre en una fila que se
 * desliza, con táctiles de 44 px.
 */
export function GestionNav({ activo }: { activo: string }) {
  return (
    <nav aria-label="Secciones de Gestión" className="no-scrollbar flex max-w-full gap-4 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)]">
      {RUTAS_GESTION.map((r) => (
        <Link key={r.href} href={r.href} aria-current={activo === r.href ? 'page' : undefined}
          className={cn('sigov-pestana flex min-h-11 shrink-0 items-center border-b-2 px-0.5 text-sm whitespace-nowrap transition-colors duration-150 lg:min-h-10',
            activo === r.href ? 'border-primary text-primary font-semibold' : 'text-text-secondary hover:text-foreground border-transparent font-medium')}>
          {r.t}
        </Link>
      ))}
    </nav>
  )
}

/**
 * Celda de indicador de Gestión: delega en StatCard (va dentro de un
 * StatStrip). Mismas props; el rojo solo si el valor es un incumplimiento (> 0).
 */
export function Kpi({ icono, valor, etiqueta, tono }: { icono?: any; valor: any; etiqueta: string; tono: 'azul' | 'verde' | 'ambar' | 'rojo' }) {
  const n = typeof valor === 'number' ? valor : Number(String(valor ?? '').replace(/[^0-9.-]/g, ''))
  // Azul (o rojo/ámbar en cero) toma el tono de su posición en la franja
  const tone = tono === 'rojo' ? (n > 0 ? 'danger' : 'alerta') : tono === 'verde' ? 'success' : tono === 'ambar' ? 'warning' : 'primary'
  return <StatCard label={etiqueta} icon={icono} value={valor ?? '—'} tone={tone} />
}

/** Sub-pestañas de una página de Gestión: grupo segmentado con borde, activo en blanco con borde. */
export function SubPestanas<K extends string>({ valor, cambiar, opciones }: { valor: K; cambiar: (k: K) => void; opciones: readonly (readonly [K, string, any])[] }) {
  return (
    <div role="tablist" className="bg-surface-subtle no-scrollbar flex max-w-full gap-0.5 overflow-x-auto rounded-md border border-border p-0.5 sm:inline-flex sm:flex-wrap">
      {opciones.map(([k, t]) => (
        <button key={k} type="button" role="tab" aria-selected={valor === k} onClick={() => cambiar(k)}
          className={cn('flex min-h-11 shrink-0 items-center rounded-sm border px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 lg:min-h-8',
            valor === k ? 'bg-card text-foreground border-border-strong' : 'text-text-secondary hover:text-foreground border-transparent')}>
          {t}
        </button>
      ))}
    </div>
  )
}
