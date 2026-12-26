'use client'

import * as React from 'react'
import { ANIMACION, ANIMACION_SEGUNDA } from '@/lib/graficos'
import {
  Area, ComposedChart, CartesianGrid, Line, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { Table2, ChartArea, Info } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardAction } from '@/components/ui/card'
import { fmtDate, fmtMetrado, toISODate, addDays, cn } from '@/lib/utils'
import { totalesPorUnidad, estadoDelRegistrado, cant, pct, type FilaAvanceUnidad, type TotalesUnidad, CAMPOS_AVANCE } from '@/lib/avance-unidad'

export type { FilaAvanceUnidad }

/**
 * Avance diario por unidad (ronda 7, R7-MR-06).
 *
 * Antes se sumaban metros, m², m³, juegos y unidades en una sola cifra y se
 * comparaban con la suma de metas de otras unidades: «5392,9 % de
 * cumplimiento» y un «22,0» sin unidad. Ahora cada unidad va por separado y
 * cada indicador dice qué mide:
 *   · Avance físico = metrado VALIDADO de partidas programadas ÷ meta de esas
 *     partidas, en la misma unidad. Sin meta en esa unidad: «Sin meta comparable».
 *   · Registrado = todo lo cargado en partes (borrador, por validar, observado
 *     y validado), con su estado; un borrador no cuenta como validado.
 *   · Ejecutado sin meta en el período: aparte, no infla el avance.
 */
export function ProductionChart({ data, desde, hasta }: { data: FilaAvanceUnidad[]; desde: string; hasta: string }) {
  const [view, setView] = React.useState<'chart' | 'table'>('chart')
  const filas = React.useMemo(() => data.map((d) => ({
    ...d, ...Object.fromEntries(CAMPOS_AVANCE.map((c) => [c, Number(d[c] ?? 0)])),
  }) as FilaAvanceUnidad), [data])
  const totales = React.useMemo(() => totalesPorUnidad(filas), [filas])
  const [elegida, setElegida] = React.useState('')
  const unidad = totales.some((t) => t.unidad === elegida) ? elegida : (totales[0]?.unidad ?? '')
  const t = totales.find((x) => x.unidad === unidad)

  // Serie diaria de la unidad elegida, con los días sin datos en cero
  const serie = React.useMemo(() => {
    const out: { dia: string; label: string; meta: number; validado: number; registrado: number }[] = []
    if (!unidad || !desde || !hasta) return out
    const porDia = new Map(filas.filter((f) => f.unidad === unidad).map((f) => [f.dia, f]))
    for (let d = new Date(desde + 'T12:00:00'), n = 0; toISODate(d) <= hasta && n < 400; d = addDays(d, 1), n++) {
      const k = toISODate(d)
      const f = porDia.get(k)
      out.push({
        dia: k, label: d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }),
        meta: f?.meta ?? 0, validado: f?.validado ?? 0, registrado: f?.registrado ?? 0,
      })
    }
    return out
  }, [filas, unidad, desde, hasta])

  const conDatos = filas.filter((f) => f.meta > 0 || f.registrado > 0)

  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between">
        <div className="min-w-0">
          <CardTitle className="text-sm">Avance diario por unidad</CardTitle>
          <CardDescription className="text-xs">
            Meta programada contra metrado validado, una unidad a la vez: no se suman m, m², m³, jgo ni und.
          </CardDescription>
        </div>
        <CardAction>
          <div className="border-border-strong bg-muted inline-flex rounded-md border p-0.5">
            {[
              { k: 'chart' as const, icon: ChartArea, label: 'Gráfico' },
              { k: 'table' as const, icon: Table2, label: 'Tabla' },
            ].map((v) => (
              <button
                key={v.k}
                onClick={() => setView(v.k)}
                aria-label={v.label}
                aria-pressed={view === v.k}
                className={cn(
                  'rounded-sm border px-2 py-1 transition-colors',
                  view === v.k ? 'border-border-strong bg-card text-foreground' : 'text-text-secondary border-transparent hover:text-foreground'
                )}
              >
                <v.icon className="size-3.5" />
              </button>
            ))}
          </div>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-3">
        {!totales.length ? (
          <p className="text-muted-foreground py-10 text-center text-xs">Sin metas ni registros de campo en el período.</p>
        ) : (
          <>
            {/* Una unidad a la vez */}
            <div role="tablist" aria-label="Unidad" className="flex flex-wrap gap-1.5">
              {totales.map((x) => (
                <button key={x.unidad} role="tab" aria-selected={x.unidad === unidad} onClick={() => setElegida(x.unidad)}
                  className={cn('rounded-sm border px-2 py-1 text-xs font-medium transition-colors',
                    x.unidad === unidad ? 'border-primary bg-info-bg text-primary font-semibold' : 'border-border-strong bg-card text-text-secondary hover:bg-surface-subtle')}>
                  {x.unidad}{x.meta > 0 ? '' : ' · sin meta'}
                </button>
              ))}
            </div>

            {t && <ResumenUnidad t={t} />}

            {view === 'chart' ? (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={serie} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="sigov-validado" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                      interval="preserveStartEnd" minTickGap={22} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} width={56}
                      tickFormatter={(v) => new Intl.NumberFormat('es-PE', { notation: 'compact' }).format(v)} />
                    <Tooltip cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={<ChartTooltip unidad={unidad} />} />
                    {/* Serie principal en el primario con un velo que cae (26/12); el resto en línea */}
                    <Area {...ANIMACION} type="monotone" dataKey="validado" name="Validado" stroke="var(--primary)" strokeWidth={2.25}
                      fill="url(#sigov-validado)" dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--card)' }} />
                    <Line {...ANIMACION_SEGUNDA} type="monotone" dataKey="registrado" name="Registrado (todos los estados)" stroke="var(--tone-lima)" strokeWidth={1.5}
                      dot={false} activeDot={{ r: 3 }} />
                    <Line {...ANIMACION_SEGUNDA} type="monotone" dataKey="meta" name="Meta programada" stroke="var(--text-secondary)" strokeWidth={1.5}
                      strokeDasharray="5 4" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="max-h-[300px] overflow-auto rounded-md border border-border">
                <table className="w-full min-w-[640px] text-xs tabular-nums">
                  <thead className="bg-surface-subtle sticky top-0">
                    <tr>
                      {['Fecha', 'Unidad', 'Meta', 'Registrado', 'Estado del registrado', 'Avance validado', 'Registros', 'Fotos'].map((h, i) => (
                        <th key={h} className={cn('text-text-secondary px-2.5 py-2 font-semibold whitespace-nowrap', i < 2 || i === 4 ? 'text-left' : 'text-right')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {conDatos.map((f) => (
                      <tr key={f.dia + f.unidad} className={cn('hover:bg-surface-subtle', f.unidad === unidad && 'bg-info-bg/50')}>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">{fmtDate(f.dia)}</td>
                        <td className="px-2.5 py-1.5">{f.unidad}</td>
                        <td className="text-muted-foreground px-2.5 py-1.5 text-right whitespace-nowrap">{f.meta > 0 ? cant(f.meta, f.unidad) : '—'}</td>
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{f.registrado > 0 ? cant(f.registrado, f.unidad) : '—'}</td>
                        <td className="text-muted-foreground px-2.5 py-1.5 text-xs">{estadoDelRegistrado(f, f.unidad)}</td>
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                          {f.meta > 0 ? `${cant(f.validado_programado, f.unidad)} de ${cant(f.meta, f.unidad)}` : <span className="text-muted-foreground">Sin meta comparable</span>}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{f.registros}</td>
                        <td className="px-2.5 py-1.5 text-right">{f.fotos}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Totales del período, cada unidad en su fila */}
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[560px] text-xs tabular-nums">
                <thead className="bg-surface-subtle">
                  <tr>
                    {['Unidad', 'Meta (partidas)', 'Validado de lo programado', 'Avance físico', 'Registrado', 'Sin meta en el período'].map((h, i) => (
                      <th key={h} className={cn('text-text-secondary px-2.5 py-2 font-semibold whitespace-nowrap', i === 0 ? 'text-left' : 'text-right')}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {totales.map((x) => (
                    <tr key={x.unidad}>
                      <td className="px-2.5 py-1.5 font-semibold">{x.unidad}</td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{x.meta > 0 ? `${cant(x.meta, x.unidad)} (${x.partidas})` : '—'}</td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{x.meta > 0 ? cant(x.validado_programado, x.unidad) : '—'}</td>
                      <td className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap">{x.meta > 0 ? pct(x.validado_programado, x.meta) : <span className="text-muted-foreground font-normal">Sin meta comparable</span>}</td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{cant(x.registrado, x.unidad)}</td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{x.registrado_sin_meta > 0 ? cant(x.registrado_sin_meta, x.unidad) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-muted-foreground flex items-start gap-1.5 text-xs leading-snug">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              Avance físico = metrado validado de las partidas programadas en el período ÷ su meta, en la misma unidad. Registrado
              incluye borradores, partes por validar y observados; lo ejecutado sin partida programada se informa aparte y no entra en el avance.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function ResumenUnidad({ t }: { t: TotalesUnidad }) {
  const u = t.unidad
  return (
    <div className="border-border space-y-1 rounded-md border px-3 py-2.5 text-xs">
      {t.meta > 0 ? (
        <p>
          <span className="text-muted-foreground">Avance físico validado: </span>
          <strong>{cant(t.validado_programado, u)} de {cant(t.meta, u)}</strong>
          <span className="font-semibold"> · {pct(t.validado_programado, t.meta)}</span>
          <span className="text-muted-foreground"> ({t.partidas} {t.partidas === 1 ? 'partida programada' : 'partidas programadas'})</span>
        </p>
      ) : (
        <p><strong>Sin meta comparable</strong><span className="text-muted-foreground"> en {u}: no hay partidas programadas en esta unidad en el período.</span></p>
      )}
      {t.meta > 0 && t.registrado_programado !== t.validado_programado && (
        <p className="text-muted-foreground">Registrado contra la meta, aún sin validar todo: {cant(t.registrado_programado, u)} (no cuenta en el avance hasta su validación).</p>
      )}
      <p className="text-muted-foreground">Registrado en el período: <span className="text-foreground font-medium">{cant(t.registrado, u)}</span> · {estadoDelRegistrado(t, u)}</p>
      {t.registrado_sin_meta > 0 && (
        <p className="text-muted-foreground">Ejecutado sin meta en el período (aparte, no entra en el avance): <span className="text-foreground font-medium">{cant(t.registrado_sin_meta, u)}</span></p>
      )}
    </div>
  )
}

export function ChartTooltip({ active, payload, label, unidad }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-popover shadow-overlay rounded-md border border-border px-3 py-2">
      <p className="mb-1.5 text-xs font-semibold">{label}</p>
      <div className="space-y-1">
        {payload.map((p: any) => (
          <div key={p.dataKey} className="flex items-center gap-2 text-xs">
            <span className="size-2 rounded-full" style={{ background: p.color ?? p.stroke }} />
            <span className="text-muted-foreground">{p.name}</span>
            <span className="ml-auto font-semibold tabular-nums">{fmtMetrado(p.value)}{unidad ? ` ${unidad}` : ''}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
