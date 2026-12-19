'use client'

import Link from 'next/link'
import { Users, ShieldCheck, HardHat, Database, Clock } from 'lucide-react'
import { cn } from '@/lib/utils'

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

export function GestionNav({ activo }: { activo: string }) {
  // Rediseño UX (22/12): en el celular corre en una fila que se desliza, con táctiles de 44 px
  return (
    <nav aria-label="Secciones de Gestión" className="bg-secondary no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-xl p-1 sm:flex-wrap">
      {RUTAS_GESTION.map((r) => (
        <Link key={r.href} href={r.href} aria-current={activo === r.href ? 'page' : undefined}
          className={cn('flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors lg:min-h-9',
            activo === r.href ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-card hover:text-foreground')}>
          <r.i className="size-4 shrink-0" />{r.t}
        </Link>
      ))}
    </nav>
  )
}

export function Kpi({ icono: I, valor, etiqueta, tono }: { icono: any; valor: any; etiqueta: string; tono: 'azul' | 'verde' | 'ambar' | 'rojo' }) {
  const c = { azul: 'border-l-info text-info', verde: 'border-l-success text-success', ambar: 'border-l-warning text-warning', rojo: 'border-l-destructive text-destructive' }[tono]
  return (
    <div className={cn('bg-card flex min-w-0 items-center gap-3 rounded-xl border border-l-4 border-border px-3.5 py-3', c)}>
      <I className="size-5 shrink-0" />
      <div className="min-w-0"><p className="text-2xl leading-tight font-bold tabular-nums">{valor ?? '—'}</p><p className="text-foreground text-[12.5px] leading-snug">{etiqueta}</p></div>
    </div>
  )
}

/** Rediseño UX (22/12): sub-pestañas de una página de Gestión (mismo aspecto que GestionNav, en pequeño). */
export function SubPestanas<K extends string>({ valor, cambiar, opciones }: { valor: K; cambiar: (k: K) => void; opciones: readonly (readonly [K, string, any])[] }) {
  return (
    <div role="tablist" className="bg-muted no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-xl p-1 sm:inline-flex sm:flex-wrap">
      {opciones.map(([k, t, I]) => (
        <button key={k} type="button" role="tab" aria-selected={valor === k} onClick={() => cambiar(k)}
          className={cn('flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold whitespace-nowrap lg:min-h-9',
            valor === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {I && <I className="size-4 shrink-0" />}{t}
        </button>
      ))}
    </div>
  )
}
