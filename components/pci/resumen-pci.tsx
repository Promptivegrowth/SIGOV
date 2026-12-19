'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowUpDown, CalendarRange, CircleCheck } from 'lucide-react'
import { observadoPor } from '@/lib/constants'
import { cn, fmtDate, fmtNumber, fmtProgresiva, fmtRelative, truncate } from '@/lib/utils'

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
        <section className="bg-card rounded-xl border border-border p-4 sm:p-5" aria-labelledby="pci-avance">
          <h2 id="pci-avance" className="text-[15px] font-semibold">Avance</h2>
          <div className="mt-3 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <Dona segmentos={segmentos} total={total} centro={fmtNumber(done)} pie={`de ${fmtNumber(total)} ${plural(total, 'ítem atendido', 'ítems atendidos')}`} />
            <ul className="w-full min-w-0 flex-1 space-y-0.5">
              {segmentos.map((s) => (
                <li key={s.clave}>
                  <button
                    type="button"
                    onClick={() => alFiltrarEstado(s.clave)}
                    disabled={s.n === 0}
                    className="hover:bg-secondary/60 flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] disabled:cursor-default disabled:hover:bg-transparent sm:min-h-9"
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
          <p className="text-muted-foreground mt-3 border-t border-border pt-3 text-[12.5px]">
            <CircleCheck className="text-success mr-1.5 inline size-4 align-[-3px]" />
            {fmtNumber(datos.conTresFotos)} de {fmtNumber(total)} con sus 3 fotos (Antes, Durante y Después)
          </p>
        </section>

        {/* ═══ Observados ══════════════════════════════════════════ */}
        <section className="bg-card rounded-xl border border-border p-4 sm:p-5" aria-labelledby="pci-observados">
          <div className="flex items-center justify-between gap-3">
            <h2 id="pci-observados" className="text-[15px] font-semibold">Observados · {fmtNumber(datos.observados.length)}</h2>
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
                  <button type="button" onClick={() => alAbrirItem(r)} className="hover:bg-secondary/50 -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold">Ítem {r.item_number}<span className="text-muted-foreground font-normal"> · {truncate(r.description ?? '', 70)}</span></span>
                      {r.observacion && <span className="block text-[13px] leading-snug">«{truncate(r.observacion, 140)}»</span>}
                      <span className="text-muted-foreground block text-[12px]">
                        {r.observado_por_nombre
                          ? `${r.observado_por_nombre}${r.observado_entidad ? ` (${r.observado_entidad})` : ''}`
                          : observadoPor(r.observado_entidad)}
                        {r.observado_at ? ` · ${fmtRelative(r.observado_at)}` : ''}
                      </span>
                    </span>
                    <span className="bg-observado/12 text-observado shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold">Por corregir</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {datos.observados.length > 4 && (
            <p className="text-muted-foreground pt-2 text-[12px]">y {fmtNumber(datos.observados.length - 4)} más en «Ítems».</p>
          )}
        </section>

        {/* ═══ Por plazo ═══════════════════════════════════════════ */}
        <section className="bg-card rounded-xl border border-border p-4 sm:p-5" aria-labelledby="pci-plazo">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="pci-plazo" className="text-[15px] font-semibold">Por plazo</h2>
            <span className="text-muted-foreground flex items-center gap-3 text-[12px]">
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
                  <span className="bg-secondary h-2.5 flex-1 overflow-hidden rounded-full" role="img" aria-label={`${g.hechos} de ${g.total} atendidos`}>
                    <span className="bg-success block h-full rounded-full" style={{ width: `${g.total ? (100 * g.hechos) / g.total : 0}%` }} />
                  </span>
                  <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{fmtNumber(g.hechos)} / {fmtNumber(g.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ═══ Datos del PCI ═══════════════════════════════════════ */}
        <section className="bg-card rounded-xl border border-border p-4 sm:p-5" aria-labelledby="pci-datos">
          <h2 id="pci-datos" className="text-[15px] font-semibold">Datos del PCI</h2>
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
      <section className="bg-card flex flex-col gap-3 rounded-xl border border-border p-4 sm:p-5 lg:flex-row lg:items-center" aria-labelledby="pci-vence">
        <div className="shrink-0 lg:w-52">
          <h2 id="pci-vence" className="text-[15px] font-semibold">Próximos vencimientos</h2>
          <p className="text-muted-foreground text-[12.5px]">Ítems aún sin atender</p>
        </div>
        <ul className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {[
            { k: 'vencidos', n: datos.vencidos, t: 'Vencidos', c: 'text-destructive' },
            { k: 'hoy', n: datos.hoy, t: 'Hoy', c: 'text-destructive' },
            ...datos.visibles.map(([f, n]) => ({ k: f, n, t: etiquetaFecha(f), c: 'text-warning' })),
            ...(datos.restoSemana ? [{ k: 'resto', n: datos.restoSemana, t: 'Resto de la semana', c: 'text-foreground' }] : []),
            { k: 'despues', n: datos.despues, t: 'Después de 7 días', c: 'text-foreground' },
          ].map((x) => (
            <li key={x.k} className="flex min-h-12 items-center gap-2 rounded-lg border border-border px-3 py-2">
              <span className={cn('text-[20px] leading-none font-bold tabular-nums', x.n > 0 ? x.c : 'text-muted-foreground')}>{fmtNumber(x.n)}</span>
              <span className="text-muted-foreground min-w-0 text-[12.5px] leading-tight first-letter:uppercase">{x.t}</span>
            </li>
          ))}
        </ul>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" onClick={alOrdenarPorVencimiento}
            className="hover:border-primary/40 text-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-semibold">
            <ArrowUpDown className="size-4" />Ver por vencimiento
          </button>
          {mostrarProgramacion && (
            <Link href="/programacion" className="hover:border-primary/40 text-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-semibold">
              <CalendarRange className="size-4" />Ir a Programación
            </Link>
          )}
        </div>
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
      <svg viewBox="0 0 128 128" className="size-40 -rotate-90" aria-hidden>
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
        <span className="text-[30px] leading-none font-bold tabular-nums">{centro}</span>
        <span className="text-muted-foreground mt-1 max-w-24 text-[12px] leading-tight">{pie}</span>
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
            'inline-flex h-6 min-w-6 items-center justify-center rounded-md border px-1 text-[12px] font-bold',
            n > 0 ? 'border-success/30 bg-success/12 text-success' : 'text-muted-foreground/70 border-dashed border-border',
          )}
        >
          {k}
        </span>
      ))}
    </span>
  )
}
