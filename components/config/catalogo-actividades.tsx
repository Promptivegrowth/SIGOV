'use client'

/**
 * Rediseño UX (22/12) — pestaña «Actividades» de Configuración.
 *
 * Solo presentación: recibe las partidas que ya trae la consulta de la
 * página y devuelve las mismas acciones (nueva, editar, eliminar) por
 * callbacks. La edición sigue en el diálogo de siempre. Antes era una tabla
 * de ~200 filas (18 pantallas en el celular); ahora se agrupa por categoría
 * en secciones plegables, con búsqueda y filtro por categoría.
 */

import * as React from 'react'
import { ChevronRight, ListChecks, Pencil, Plus, Search, Trash2, X, Camera, ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Tip } from '@/components/ui/primitives'
import { SkeletonList } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/shared/misc'
import { cn, fmtNumber } from '@/lib/utils'

type Actividad = {
  id: string
  code?: string | null
  name?: string | null
  category?: string | null
  color?: string | null
  yield_per_day?: number | null
  requires_photo?: boolean | null
  min_photos?: number | null
  is_active?: boolean | null
  units?: { symbol?: string | null; name?: string | null } | null
}

const SIN_CATEGORIA = 'Sin categoría'

/** Quita tildes y pasa a minúsculas para buscar sin importar cómo se escriba */
const normal = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function CatalogoActividades({
  actividades,
  cargando,
  editable,
  onNueva,
  onEditar,
  onEliminar,
}: {
  actividades: Actividad[] | undefined
  cargando: boolean
  editable: boolean
  onNueva: () => void
  onEditar: (a: any) => void
  onEliminar: (a: any) => void
}) {
  const [q, setQ] = React.useState('')
  const [cat, setCat] = React.useState<string | null>(null)
  const [abiertas, setAbiertas] = React.useState<Set<string>>(new Set())

  const lista = React.useMemo(() => actividades ?? [], [actividades])

  // Categorías en el orden en que aparecen (la consulta ya ordena por código)
  const categorias = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const a of lista) {
      const c = a.category?.trim() || SIN_CATEGORIA
      m.set(c, (m.get(c) ?? 0) + 1)
    }
    return [...m.entries()].map(([nombre, total]) => ({ nombre, total }))
  }, [lista])

  // Lista del buscador: códigos, nombres y unidades del catálogo
  const sugerencias = React.useMemo(() => sugerir(lista.map((a) => a.code), lista.map((a) => a.name), lista.map((a) => a.units?.name)), [lista])

  const buscando = q.trim().length > 0
  const filtradas = React.useMemo(() => {
    const t = normal(q.trim())
    return lista.filter((a) => {
      const c = a.category?.trim() || SIN_CATEGORIA
      if (cat && c !== cat) return false
      if (!t) return true
      return [a.code, a.name, a.category, a.units?.symbol, a.units?.name].some((v) => normal(v).includes(t))
    })
  }, [lista, q, cat])

  const grupos = React.useMemo(() => {
    const m = new Map<string, Actividad[]>()
    for (const a of filtradas) {
      const c = a.category?.trim() || SIN_CATEGORIA
      if (!m.has(c)) m.set(c, [])
      m.get(c)!.push(a)
    }
    return [...m.entries()]
  }, [filtradas])

  // Con búsqueda, con una sola categoría elegida o con un solo grupo, todo se
  // muestra desplegado: no tiene sentido obligar a abrir para ver el resultado.
  const todoAbierto = buscando || !!cat || grupos.length === 1
  const estaAbierta = (c: string) => todoAbierto || abiertas.has(c)
  const alternar = (c: string) =>
    setAbiertas((prev) => {
      const s = new Set(prev)
      if (s.has(c)) s.delete(c)
      else s.add(c)
      return s
    })
  const todasAbiertas = grupos.length > 0 && grupos.every(([c]) => abiertas.has(c))

  const conFotos = lista.filter((a) => a.requires_photo).length

  return (
    <div className="space-y-4">
      {/* Encabezado: qué es, cuántas hay y la acción principal */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="sigov-titulo text-base font-semibold">Catálogo de actividades</h2>
          <p className="text-muted-foreground text-[13px]">
            {lista.length} partidas en {categorias.length} categoría{categorias.length === 1 ? '' : 's'}
            {lista.length > 0 && <> · {conFotos} exigen fotos</>}
          </p>
        </div>
        {editable && (
          <Button onClick={onNueva} className="max-sm:w-full">
            <Plus className="size-4" />
            Nueva actividad
          </Button>
        )}
      </div>

      {cargando ? (
        <SkeletonList rows={6} />
      ) : !lista.length ? (
        <Card>
          <EmptyState
            icon={ListChecks}
            title="El catálogo está vacío"
            description="Las partidas del catálogo son lo que las cuadrillas eligen al registrar su trabajo."
            action={editable && <Button onClick={onNueva}><Plus className="size-4" />Nueva actividad</Button>}
          />
        </Card>
      ) : (
        <>
          {/* Búsqueda + plegar/desplegar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-64">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar por código, nombre o unidad"
                sugerencias={sugerencias}
                aria-label="Buscar actividad"
                className="pr-10 pl-9"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Limpiar búsqueda"
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md max-lg:size-11"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            {!todoAbierto && grupos.length > 1 && (
              <Button
                variant="outline"
                onClick={() => setAbiertas(todasAbiertas ? new Set() : new Set(grupos.map(([c]) => c)))}
              >
                {todasAbiertas ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
                {todasAbiertas ? 'Plegar todo' : 'Desplegar todo'}
              </Button>
            )}
          </div>

          {/* Filtro por categoría: chips que se deslizan en el celular */}
          {categorias.length > 1 && (
            <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0" role="group" aria-label="Filtrar por categoría">
              <div className="flex w-max gap-2 lg:w-auto lg:flex-wrap">
                <Chip activo={!cat} onClick={() => setCat(null)}>
                  Todas <span className="tabular-nums opacity-70">{lista.length}</span>
                </Chip>
                {categorias.map((c) => (
                  <Chip key={c.nombre} activo={cat === c.nombre} onClick={() => setCat(cat === c.nombre ? null : c.nombre)}>
                    {c.nombre} <span className="tabular-nums opacity-70">{c.total}</span>
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {buscando && (
            <p className="text-muted-foreground text-[13px]" aria-live="polite">
              {filtradas.length} resultado{filtradas.length === 1 ? '' : 's'} para «{q.trim()}»
            </p>
          )}

          {!grupos.length ? (
            <Card>
              <EmptyState
                icon={Search}
                title="Sin coincidencias"
                description="Prueba con otro código o nombre, o quita el filtro de categoría."
                action={<Button variant="outline" onClick={() => { setQ(''); setCat(null) }}>Ver todo el catálogo</Button>}
              />
            </Card>
          ) : (
            <div className="space-y-2.5">
              {grupos.map(([categoria, items]) => {
                const abierta = estaAbierta(categoria)
                const exigen = items.filter((a) => a.requires_photo).length
                const idCuerpo = `cat-act-${normal(categoria).replace(/[^a-z0-9]+/g, '-')}`
                return (
                  <Card key={categoria} className="overflow-hidden">
                    {(() => {
                      const cabecera = (
                        <>
                          {!todoAbierto && (
                            <ChevronRight className={cn('text-muted-foreground size-4 shrink-0 transition-transform', abierta && 'rotate-90')} />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{categoria}</span>
                            <span className="text-muted-foreground block text-[12px]">
                              {items.length} partida{items.length === 1 ? '' : 's'}
                              {exigen > 0 && <> · {exigen} con fotos obligatorias</>}
                            </span>
                          </span>
                          <Badge variant="secondary" className="text-[12px] tabular-nums">{items.length}</Badge>
                        </>
                      )
                      const clases = cn('flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left', abierta && 'border-border border-b')
                      return todoAbierto ? (
                        <div className={clases}>{cabecera}</div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => alternar(categoria)}
                          aria-expanded={abierta}
                          aria-controls={idCuerpo}
                          className={cn(clases, 'hover:bg-surface-subtle transition-colors')}
                        >
                          {cabecera}
                        </button>
                      )
                    })()}

                    {abierta && (
                      <div id={idCuerpo}>
                        {/* Encabezado de columnas solo en escritorio */}
                        <div className="text-muted-foreground bg-surface-subtle hidden grid-cols-[5.5rem_minmax(0,1fr)_4.5rem_6.5rem_8rem_5rem] gap-3 px-4 py-2 text-[12px] font-medium lg:grid">
                          <span>Código</span>
                          <span>Actividad</span>
                          <span>Unidad</span>
                          <span className="text-right">Rend./día</span>
                          <span>Evidencia</span>
                          <span className="sr-only">Acciones</span>
                        </div>
                        <ul className="divide-border divide-y">
                          {items.map((a) => (
                            <FilaActividad
                              key={a.id}
                              a={a}
                              editable={editable}
                              onEditar={() => onEditar(a)}
                              onEliminar={() => onEliminar(a)}
                            />
                          ))}
                        </ul>
                      </div>
                    )}
                  </Card>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={cn(
        'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors max-lg:min-h-11',
        activo
          ? 'border-primary bg-info-bg text-primary'
          : 'border-border bg-card hover:border-primary/40 hover:bg-secondary',
      )}
    >
      {children}
    </button>
  )
}

function Evidencia({ a }: { a: Actividad }) {
  return a.requires_photo ? (
    <Badge variant="warning" className="text-[12px]">
      <Camera />mín. {a.min_photos} foto{a.min_photos === 1 ? '' : 's'}
    </Badge>
  ) : (
    <span className="text-muted-foreground text-[12px]">Foto opcional</span>
  )
}

function FilaActividad({
  a, editable, onEditar, onEliminar,
}: {
  a: Actividad
  editable: boolean
  onEditar: () => void
  onEliminar: () => void
}) {
  const inactiva = a.is_active === false
  const acciones = editable && (
    <span className="flex shrink-0 justify-end gap-1">
      <Tip label="Editar actividad">
        <Button variant="ghost" size="icon-sm" onClick={onEditar} aria-label={`Editar ${a.name ?? 'actividad'}`}>
          <Pencil className="size-4 lg:size-3.5" />
        </Button>
      </Tip>
      <Tip label="Eliminar actividad">
        <Button variant="ghost" size="icon-sm" onClick={onEliminar} aria-label={`Eliminar ${a.name ?? 'actividad'}`}>
          <Trash2 className="text-destructive size-4 lg:size-3.5" />
        </Button>
      </Tip>
    </span>
  )

  return (
    <li className={cn('hover:bg-surface-subtle transition-colors', inactiva && 'opacity-70')}>
      {/* Celular y tableta: dos líneas, acciones a la derecha */}
      <div className="flex items-start gap-3 px-4 py-3 lg:hidden">
        <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: a.color ?? undefined }} />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium">
            <span className="text-muted-foreground mr-1.5 font-mono text-[12px]">{a.code}</span>
            {a.name}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            {a.units?.symbol && <span className="text-muted-foreground">Unidad: <b className="text-foreground font-medium">{a.units.symbol}</b></span>}
            {a.yield_per_day != null && <span className="text-muted-foreground">Rend./día: <b className="text-foreground font-medium tabular-nums">{fmtNumber(a.yield_per_day)}</b></span>}
            <Evidencia a={a} />
            {inactiva && <Badge variant="outline" className="text-[12px]">Inactiva</Badge>}
          </div>
        </div>
        {acciones}
      </div>

      {/* Escritorio: fila compacta en columnas */}
      <div className="hidden grid-cols-[5.5rem_minmax(0,1fr)_4.5rem_6.5rem_8rem_5rem] items-center gap-3 px-4 py-2 text-[13px] lg:grid">
        <span className="font-mono text-[12px]">{a.code}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{ background: a.color ?? undefined }} />
          <span className="truncate font-medium" title={a.name ?? undefined}>{a.name}</span>
          {inactiva && <Badge variant="outline" className="text-[12px]">Inactiva</Badge>}
        </span>
        <span title={a.units?.name ?? undefined}>{a.units?.symbol ?? '—'}</span>
        <span className="text-right tabular-nums">{a.yield_per_day != null ? fmtNumber(a.yield_per_day) : '—'}</span>
        <span><Evidencia a={a} /></span>
        {acciones || <span />}
      </div>
    </li>
  )
}
