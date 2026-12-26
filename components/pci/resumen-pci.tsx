'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowUpDown, CalendarRange, CircleCheck } from 'lucide-react'
import { observadoPor } from '@/lib/constants'
import { cn, fmtDate, fmtNumber, fmtProgresiva, fmtRelative, truncate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'

/**
 * Pestaña «Resumen» del detalle del PCI (rediseño UX 22/12, maqueta W4).
 *
 * Solo presentación: todo sale de los ítems que la página ya cargó
 * (`v_pci_items`) y del PCI; no consulta nada. Las leyendas filtran la
 * pestaña «Ítems» y cada observado abre su ficha, como un clic en la tabla.
 */

export interface EstadoResumen { clave: string; label: string; color: string }

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)

export function ResumenPci({
  pci: p, items, done, estados, porEstado, esObservado, alFiltrarEstado, alAbrirItem, alOrdenarPorVencimiento, mostrarProgramacion,
}: {
  pci: any
  items: any[]
  /** Ítems atendidos (semáforo «Culminado»), la misma cifra de antes en la cabecera */
  done: number
  estados: readonly EstadoResumen[]
  porEstado: Record<string, number>
  esObservado: (r: any) => boolean
  alFiltrarEstado: (clave: string) => void
  alAbrirItem: (r: any) => void
  alOrdenarPorVencimiento: () => void
  mostrarProgramacion: boolean
}) {
  const total = items.length

  const datos = React.useMemo(() => {
    const conTresFotos = items.filter((r) => Number(r.fotos_antes) > 0 && Number(r.fotos_durante) > 0 && Number(r.fotos_despues) > 0).length
    // Por plazo: atendidos sobre total
    const plazos = new Map<number, { total: number; hechos: number }>()
    for (const r of items) {
      if (r.term_days == null) continue
      const g = plazos.get(r.term_days) ?? { total: 0, hechos: 0 }
      g.total++
      if (r.semaforo === 'ok') g.hechos++
      plazos.set(r.term_days, g)
    }
    const observados = items.filter(esObservado)
      .sort((a, b) => String(b.observado_at ?? '').localeCompare(String(a.observado_at ?? '')))
    // Vencimientos de lo que falta atender
    const pendientes = items.filter((r) => r.semaforo !== 'ok' && r.due_date)
    const vencidos = pendientes.filter((r) => Number(r.days_left) < 0).length
    const hoy = pendientes.filter((r) => Number(r.days_left) === 0).length
    const proximos = new Map<string, number>()
    let semana = 0
    let despues = 0
    for (const r of pendientes) {
      const d = Number(r.days_left)
      if (d >= 1 && d <= 7) {
        proximos.set(r.due_date, (proximos.get(r.due_date) ?? 0) + 1)
        semana++
      } else if (d > 7) despues++
    }
    const fechas = [...proximos.entries()].sort(([a], [b]) => a.localeCompare(b))
    const visibles = fechas.slice(0, 3)
    const restoSemana = fechas.slice(3).reduce((s, [, n]) => s + n, 0)
    const ultimoVence = items.reduce<string | null>((m, r) => (r.due_date && (!m || r.due_date > m) ? r.due_date : m), null)
    const inicios = items.map((r) => r.prog_start_m).filter((x) => x != null).map(Number)
    const fines = items.map((r) => r.prog_end_m ?? r.prog_start_m).filter((x) => x != null).map(Number)
    const cuadrillas = [...new Set(items.map((r) => r.crew_name).filter(Boolean))] as string[]
    const sinCuadrilla = items.filter((r) => !r.assigned_crew_id).length
    return {
      conTresFotos, plazos: [...plazos.entries()].sort(([a], [b]) => a - b), observados,
      vencidos, hoy, visibles, restoSemana, semana, despues, ultimoVence,
      desde: inicios.length ? Math.min(...inicios) : null, hasta: fines.length ? Math.max(...fines) : null,
      cuadrillas, sinCuadrilla,
    }
  }, [items, esObservado])

  const segmentos = estados.map((e) => ({ ...e, n: porEstado[e.clave] ?? 0 }))
  const etiquetaFecha = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' })

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        {/* ═══ Avance por estado ═══════════════════════════════════ */}
        <section className="bg-card rounded-lg border border-border p-4 sm:p-5" aria-labelledby="pci-avance">
          <h2 id="pci-avance" className="sigov-titulo text-sm leading-5 font-semibold">Avance</h2>
          <div className="mt-3 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <Dona segmentos={segmentos} total={total} centro={fmtNumber(done)} pie={`de ${fmtNumber(total)} ${plural(total, 'ítem atendido', 'ítems atendidos')}`} />
            <ul className="w-full min-w-0 flex-1 space-y-0.5">
              {segmentos.map((s) => (
                <li key={s.clave}>
                  <button
                    type="button"
                    onClick={() => alFiltrarEstado(s.clave)}
                    disabled={s.n === 0}
                    className="hover:bg-surface-subtle flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] disabled:cursor-default disabled:hover:bg-transparent sm:min-h-9"
                    title={s.n > 0 ? `Ver los ${s.n} en «Ítems»` : undefined}
                  >
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
                    <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    <span className="font-semibold tabular-nums">{fmtNumber(s.n)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-muted-foreground mt-3 border-t border-border pt-3 text-[13px]">
            <CircleCheck className="text-success-ink mr-1.5 inline size-4 align-[-3px]" />
            {fmtNumber(datos.conTresFotos)} de {fmtNumber(total)} con sus 3 fotos (Antes, Durante y Después)
          </p>
        </section>

        {/* ═══ Observados ══════════════════════════════════════════ */}
        <section className="bg-card rounded-lg border border-border p-4 sm:p-5" aria-labelledby="pci-observados">
          <div className="flex items-center justify-between gap-3">
            <h2 id="pci-observados" className="text-sm leading-5 font-semibold">Observados <span className="sigov-titulo text-muted-foreground font-normal tabular-nums">{fmtNumber(datos.observados.length)}</span></h2>
            {datos.observados.length > 0 && (
              <button type="button" onClick={() => alFiltrarEstado('observado')} className="text-primary min-h-11 text-[13px] font-semibold hover:underline sm:min-h-0">
                Ver en Ítems
              </button>
            )}
          </div>
          {datos.observados.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-[13px]">Ningún ítem observado en este PCI.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {datos.observados.slice(0, 4).map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => alAbrirItem(r)} className="hover:bg-surface-subtle -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">Ítem {r.item_number}<span className="text-muted-foreground font-normal"> · {truncate(r.description ?? '', 70)}</span></span>
                      {r.observacion && <span className="block text-[13px] leading-5">«{truncate(r.observacion, 140)}»</span>}
                      <span className="text-muted-foreground block text-xs">
                        {r.observado_por_nombre
                          ? `${r.observado_por_nombre}${r.observado_entidad ? ` (${r.observado_entidad})` : ''}`
                          : observadoPor(r.observado_entidad)}
                        {r.observado_at ? ` · ${fmtRelative(r.observado_at)}` : ''}
                      </span>
                    </span>
                    <Badge variant="observado">Por corregir</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {datos.observados.length > 4 && (
            <p className="text-muted-foreground pt-2 text-xs">y {fmtNumber(datos.observados.length - 4)} más en «Ítems».</p>
          )}
        </section>

        {/* ═══ Por plazo ═══════════════════════════════════════════ */}
        <section className="bg-card rounded-lg border border-border p-4 sm:p-5" aria-labelledby="pci-plazo">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="pci-plazo" className="sigov-titulo text-sm leading-5 font-semibold">Por plazo</h2>
            <span className="text-muted-foreground flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5"><span className="bg-success size-2.5 rounded-sm" />Atendidos</span>
              <span className="flex items-center gap-1.5"><span className="bg-secondary size-2.5 rounded-sm border border-border" />Pendientes</span>
            </span>
          </div>
          {datos.plazos.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-[13px]">Sin ítems.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {datos.plazos.map(([plazo, g]) => (
                <li key={plazo} className="flex items-center gap-3 text-[13px]">
                  <span className="w-16 shrink-0">{plazo} {plazo === 1 ? 'día' : 'días'}</span>
                  <span className="sigov-riel h-2 flex-1 overflow-hidden rounded-full" role="img" aria-label={`${g.hechos} de ${g.total} atendidos`}>
                    <span className="sigov-crece sigov-barra-viva sigov-barra-success block h-full rounded-full" style={{ width: `${g.total ? (100 * g.hechos) / g.total : 0}%` }} />
                  </span>
                  <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{fmtNumber(g.hechos)} / {fmtNumber(g.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ═══ Datos del PCI ═══════════════════════════════════════ */}
        <section className="bg-card rounded-lg border border-border p-4 sm:p-5" aria-labelledby="pci-datos">
          <h2 id="pci-datos" className="sigov-titulo text-sm leading-5 font-semibold">Datos del PCI</h2>
          <dl className="mt-2 divide-y divide-border text-[13px]">
            {([
              ['Estado', p.published_at ? `Publicado el ${fmtDate(p.published_at)}` : 'Borrador · sin publicar'],
              ['Notificado', fmtDate(p.notified_on)],
              ['Registrado', fmtDate(p.registered_on)],
              ['Plazo base', p.default_days != null ? `${fmtNumber(p.default_days)} días` : '—'],
              ['Último plazo vence', fmtDate(datos.ultimoVence)],
              ['Progresivas', datos.desde != null ? `km ${fmtProgresiva(datos.desde)} → ${fmtProgresiva(datos.hasta)}` : '—'],
              ['Cuadrillas', datos.cuadrillas.length ? `${datos.cuadrillas.join(', ')}${datos.sinCuadrilla ? ` · ${fmtNumber(datos.sinCuadrilla)} sin cuadrilla` : ''}` : datos.sinCuadrilla ? `${fmtNumber(datos.sinCuadrilla)} ítems sin cuadrilla` : '—'],
              ['Fuente', p.source ?? '—'],
            ] as const).map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-4 py-2">
                <dt className="text-muted-foreground shrink-0">{k}</dt>
                <dd className="min-w-0 text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* ═══ Próximos vencimientos ═══════════════════════════════════ */}
      <section className="bg-card overflow-hidden rounded-lg border border-border" aria-labelledby="pci-vence">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
          <div className="min-w-0">
            <h2 id="pci-vence" className="sigov-titulo text-sm leading-5 font-semibold">Próximos vencimientos</h2>
            <p className="text-muted-foreground text-xs leading-4">Ítems aún sin atender</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={alOrdenarPorVencimiento}
              className={buttonVariants({ variant: 'outline', size: 'sm', className: 'max-sm:min-h-11' })}>
              <ArrowUpDown className="size-4" />Ver por vencimiento
            </button>
            {mostrarProgramacion && (
              <Link href="/programacion" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'max-sm:min-h-11' })}>
                <CalendarRange className="size-4" />Ir a Programación
              </Link>
            )}
          </div>
        </div>
        <ul className="bg-border flex flex-wrap gap-px border-t border-border [&>*]:bg-card">
          {[
            { k: 'vencidos', n: datos.vencidos, t: 'Vencidos', alerta: true },
            { k: 'hoy', n: datos.hoy, t: 'Hoy', alerta: true },
            ...datos.visibles.map(([f, n]) => ({ k: f, n, t: etiquetaFecha(f), alerta: false })),
            ...(datos.restoSemana ? [{ k: 'resto', n: datos.restoSemana, t: 'Resto de la semana', alerta: false }] : []),
            { k: 'despues', n: datos.despues, t: 'Después de 7 días', alerta: false },
          ].map((x) => (
            <li key={x.k} className="min-w-[calc(50%-1px)] flex-1 px-4 py-3 sm:min-w-[calc(33.333%-1px)] sm:px-5 xl:min-w-0">
              <span className="text-text-secondary flex items-center gap-2 text-[13px] leading-4 font-medium">
                {x.alerta && x.n > 0 && <span aria-hidden className="bg-destructive size-2 shrink-0 rounded-full" />}
                <span className="inline-block first-letter:uppercase">{x.t}</span>
              </span>
              <span className={cn('mt-1 block text-xl leading-7 font-semibold tabular-nums', x.alerta && x.n > 0 ? 'text-destructive' : x.n > 0 ? 'text-foreground' : 'text-muted-foreground')}>{fmtNumber(x.n)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/** Anillo por estado: cada tramo es la parte de ese estado en el PCI. */
function Dona({ segmentos, total, centro, pie }: { segmentos: { clave: string; color: string; n: number }[]; total: number; centro: string; pie: string }) {
  const r = 50
  const c = 2 * Math.PI * r
  let acum = 0
  const suma = segmentos.reduce((s, x) => s + x.n, 0) || 1
  return (
    <div className="relative size-40 shrink-0">
      <svg viewBox="0 0 128 128" className="sigov-barrido-rot size-40 -rotate-90" aria-hidden>
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--secondary)" strokeWidth="14" />
        {total > 0 && segmentos.filter((s) => s.n > 0).map((s) => {
          const largo = (s.n / suma) * c
          const el = (
            <circle key={s.clave} cx="64" cy="64" r={r} fill="none" stroke={s.color} strokeWidth="14"
              strokeDasharray={`${largo} ${c - largo}`} strokeDashoffset={-acum} />
          )
          acum += largo
          return el
        })}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[28px] leading-none font-semibold tabular-nums">{centro}</span>
        <span className="text-muted-foreground mt-1 max-w-24 text-xs leading-tight">{pie}</span>
      </span>
    </div>
  )
}

/** Las tres fases de la foto del ítem: A (Antes), D (Durante), DP (Después). */
export function FasesFoto({ antes, durante, despues }: { antes: number; durante: number; despues: number }) {
  const fases: [string, string, number][] = [['A', 'Antes', antes], ['D', 'Durante', durante], ['DP', 'Después', despues]]
  return (
    <span className="inline-flex items-center gap-1" aria-label={fases.map(([, t, n]) => `${t}: ${n}`).join(', ')}>
      {fases.map(([k, t, n]) => (
        <span
          key={k}
          title={`${t}: ${n} ${n === 1 ? 'foto' : 'fotos'}`}
          className={cn(
            'inline-flex h-6 min-w-6 items-center justify-center rounded-sm border px-1 text-xs font-medium',
            n > 0 ? 'border-success-border bg-success-bg text-success-ink' : 'text-muted-foreground/70 border-dashed border-border',
          )}
        >
          {k}
        </span>
      ))}
    </span>
  )
}
