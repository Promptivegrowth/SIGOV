'use client'

import * as React from 'react'
import {
  Folder, FolderOpen, FileArchive, FileImage, FileText, FileSpreadsheet, File as FileIcon, ChevronRight,
} from 'lucide-react'
import { cn, toISODate } from '@/lib/utils'

/**
 * Piezas de presentación de «Descargar» del Visor (rediseño UX 22/12):
 * chips, atajos de fecha y el árbol del ZIP. No consultan nada: pintan lo
 * que la página ya tiene cargado.
 */

/** Un chip seleccionable: 36 px en escritorio, 44 px en el celular. */
export function Chip({
  activo, onClick, children, className, title,
}: { activo: boolean; onClick: () => void; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors max-lg:h-11',
        activo
          ? 'border-primary bg-primary text-primary-foreground shadow-sm'
          : 'border-border bg-card text-foreground hover:border-primary/40',
        className,
      )}
    >
      {children}
    </button>
  )
}

export type Rango = { k: 'semana' | 'mes' | 'mes_pasado'; t: string; desde: string; hasta: string }

/** Esta semana (lunes a domingo), este mes y el mes pasado, completos. */
export function rangosRapidos(hoy = new Date()): Rango[] {
  const y = hoy.getFullYear(), m = hoy.getMonth(), d = hoy.getDate()
  const dia = (hoy.getDay() + 6) % 7
  return [
    { k: 'semana', t: 'Esta semana', desde: toISODate(new Date(y, m, d - dia)), hasta: toISODate(new Date(y, m, d - dia + 6)) },
    { k: 'mes', t: 'Este mes', desde: toISODate(new Date(y, m, 1)), hasta: toISODate(new Date(y, m + 1, 0)) },
    { k: 'mes_pasado', t: 'Mes pasado', desde: toISODate(new Date(y, m - 1, 1)), hasta: toISODate(new Date(y, m, 0)) },
  ]
}

/** Los atajos de fecha: solo rellenan el Desde / Hasta que ya existen. */
export function AtajosFecha({
  desde, hasta, alElegir, className,
}: { desde: string; hasta: string; alElegir: (desde: string, hasta: string) => void; className?: string }) {
  const rangos = React.useMemo(() => rangosRapidos(), [])
  return (
    <div className={cn('flex flex-wrap gap-2', className)} role="group" aria-label="Atajos de fecha">
      {rangos.map((r) => (
        <Chip key={r.k} activo={desde === r.desde && hasta === r.hasta} onClick={() => alElegir(r.desde, r.hasta)}>
          {r.t}
        </Chip>
      ))}
    </div>
  )
}

/** Título de un bloque del formulario, como en la maqueta V1. */
export function Rotulo({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn('text-foreground mb-2 text-[13px] font-semibold', className)}>{children}</p>
}

// ─── Árbol del ZIP ──────────────────────────────────────────────────────

type Nodo = { nombre: string; ruta: string; hijos: Map<string, Nodo>; esArchivo: boolean; archivos: number }

function construir(rutas: string[]): Nodo {
  const raiz: Nodo = { nombre: '', ruta: '', hijos: new Map(), esArchivo: false, archivos: 0 }
  for (const r of rutas) {
    const partes = r.split('/').filter(Boolean)
    let n = raiz
    n.archivos++
    partes.forEach((p, i) => {
      const ruta = partes.slice(0, i + 1).join('/')
      const esArchivo = i === partes.length - 1
      let h = n.hijos.get(p)
      if (!h) { h = { nombre: p, ruta, hijos: new Map(), esArchivo, archivos: 0 }; n.hijos.set(p, h) }
      if (!esArchivo) h.archivos++
      n = h
    })
  }
  return raiz
}

/** Junta las carpetas de un solo hijo («A / B / C») para que el árbol no se alargue. */
function compactar(n: Nodo): { etiqueta: string; nodo: Nodo } {
  let etiqueta = n.nombre
  let actual = n
  while (!actual.esArchivo && actual.hijos.size === 1) {
    const unico = [...actual.hijos.values()][0]
    if (unico.esArchivo) break
    etiqueta += ' / ' + unico.nombre
    actual = unico
  }
  return { etiqueta, nodo: actual }
}

const iconoDe = (nombre: string) => {
  const ext = nombre.toLowerCase().split('.').pop() ?? ''
  if (['jpg', 'jpeg', 'png'].includes(ext)) return FileImage
  if (ext === 'pdf') return FileText
  if (['xlsx', 'csv'].includes(ext)) return FileSpreadsheet
  return FileIcon
}

/**
 * La vista previa del ZIP, armada con las mismas rutas que el ZIP escribe.
 * `conteos` muestra cuántos archivos lleva cada carpeta: solo cuando las
 * rutas son las reales (no marcadores).
 */
export function ArbolZip({
  nombreZip, rutas, conteos = false, porCarpeta = 4, className,
}: { nombreZip: string; rutas: string[]; conteos?: boolean; porCarpeta?: number; className?: string }) {
  const arbol = React.useMemo(() => construir(rutas), [rutas])
  // Abiertas de entrada: los dos primeros niveles y la primera rama hasta el fondo
  const primeraRama = React.useMemo(() => {
    const s = new Set<string>()
    let n: Nodo | undefined = [...arbol.hijos.values()].find((h) => !h.esArchivo)
    while (n && !n.esArchivo) { s.add(n.ruta); n = [...n.hijos.values()].find((h) => !h.esArchivo) }
    return s
  }, [arbol])
  const [abiertas, setAbiertas] = React.useState<Record<string, boolean>>({})
  const [completas, setCompletas] = React.useState<Set<string>>(new Set())

  const pintar = (padre: Nodo, nivel: number): React.ReactNode => {
    const hijos = [...padre.hijos.values()].sort((a, b) =>
      a.esArchivo === b.esArchivo ? a.nombre.localeCompare(b.nombre, 'es', { numeric: true }) : a.esArchivo ? 1 : -1)
    const todos = completas.has(padre.ruta)
    const vistos = todos ? hijos : hijos.slice(0, porCarpeta)
    const resto = hijos.length - vistos.length
    return (
      <ul className={cn(nivel > 0 && 'border-border/70 ml-3 border-l pl-2')}>
        {vistos.map((h) => {
          if (h.esArchivo) {
            const Icono = iconoDe(h.nombre)
            return (
              <li key={h.ruta} className="flex min-h-7 items-center gap-2 py-0.5 text-[12.5px]">
                <Icono className="text-info size-4 shrink-0" />
                <span className="min-w-0 truncate font-mono text-[12px]" title={h.nombre}>{h.nombre}</span>
              </li>
            )
          }
          const { etiqueta, nodo } = compactar(h)
          const abierta = abiertas[nodo.ruta] ?? (nivel < 2 || primeraRama.has(nodo.ruta))
          const Icono = abierta ? FolderOpen : Folder
          return (
            <li key={h.ruta}>
              <button
                type="button"
                aria-expanded={abierta}
                onClick={() => setAbiertas((x) => ({ ...x, [nodo.ruta]: !abierta }))}
                className="hover:bg-secondary/70 flex min-h-8 w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-[13px] max-lg:min-h-11"
              >
                <ChevronRight className={cn('text-muted-foreground size-3.5 shrink-0 transition-transform', abierta && 'rotate-90')} />
                <Icono className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="min-w-0 flex-1 truncate font-medium" title={etiqueta}>{etiqueta}</span>
                {conteos && (
                  <span className="text-muted-foreground shrink-0 text-[12px] tabular-nums">
                    {nodo.archivos} {nodo.archivos === 1 ? 'archivo' : 'archivos'}
                  </span>
                )}
              </button>
              {abierta && pintar(nodo, nivel + 1)}
            </li>
          )
        })}
        {resto > 0 && (
          <li>
            <button
              type="button"
              onClick={() => setCompletas((x) => new Set(x).add(padre.ruta))}
              className="text-primary min-h-8 px-1 text-[12.5px] font-medium hover:underline max-lg:min-h-11"
            >
              … y {resto} más
            </button>
          </li>
        )}
      </ul>
    )
  }

  return (
    <div className={cn('bg-secondary/40 rounded-xl border border-border p-3', className)}>
      <p className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
        <FileArchive className="text-primary size-4 shrink-0" />
        <span className="min-w-0 truncate font-mono text-[12.5px]" title={nombreZip}>{nombreZip}</span>
      </p>
      {rutas.length === 0
        ? <p className="text-muted-foreground px-1 py-2 text-[12.5px]">Nada que descargar con esta selección.</p>
        : pintar(arbol, 0)}
    </div>
  )
}
