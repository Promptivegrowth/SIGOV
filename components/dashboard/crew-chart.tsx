'use client'

import * as React from 'react'
import { ANIMACION } from '@/lib/graficos'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { SkeletonChart } from '@/components/ui/skeleton'
import { EmptyState, ProgressBar } from '@/components/shared/misc'
import { fmtNumber } from '@/lib/utils'

/**
 * Producción por cuadrilla.
 * El color viene de la ENTIDAD (cada cuadrilla tiene el suyo en la BD),
 * nunca del ranking: reordenar la lista no repinta las barras.
 */
export function CrewChart({
  serviceId,
  from,
  to,
}: {
  serviceId: string
  from: string
  to: string
}) {
  const sb = React.useMemo(() => createClient(), [])

  const { data, isLoading } = useQuery({
    queryKey: ['crew-production', serviceId, from, to],
    queryFn: async () => {
      const { data, error } = await sb.rpc('dashboard_crew_production', {
        p_service_id: serviceId,
        p_from: from,
        p_to: to,
      })
      if (error) throw error
      return (data ?? []) as any[]
    },
  })

  if (isLoading) return <SkeletonChart className="h-full" />

  const rows = (data ?? []).map((r) => ({
    ...r,
    metrado: Number(r.metrado) || 0,
    registros: Number(r.registros) || 0,
    evidencias: Number(r.evidencias) || 0,
    dias: Number(r.dias_trabajados) || 0,
    cumplimiento: Number(r.cumplimiento) || 0,
  }))

  if (!rows.length) {
    return (
      <Card className="h-full">
        <CardContent className="p-0">
          <EmptyState icon={Users} title="Sin cuadrillas activas" description="Registra cuadrillas en Configuración para ver su producción." />
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Producción por cuadrilla</CardTitle>
        <CardDescription className="text-xs">
          Metrado acumulado y cumplimiento del plan en el periodo
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[200px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap="26%">
              <defs>
                <linearGradient id="sigov-barra-cuadrilla" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={1} />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.55} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
              <XAxis
                dataKey="crew_name"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickFormatter={(v: string) => v.replace('Cuadrilla ', '').split(' · ')[0]}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                width={56}
                tickFormatter={(v) => new Intl.NumberFormat('es-PE', { notation: 'compact' }).format(v)}
              />
              <Tooltip cursor={{ fill: 'var(--info-bg)', opacity: 0.6, radius: 4 } as any} content={<CrewTooltip />} />
              {/* Una sola serie: el primario; la cuadrilla se nombra en el eje y en la lista */}
              <Bar {...ANIMACION} dataKey="metrado" name="Metrado" fill="url(#sigov-barra-cuadrilla)" radius={[5, 5, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Detalle por cuadrilla: identidad por nombre + color, nunca solo color */}
        <ul className="sigov-escalonado mt-4 divide-y divide-border">
          {rows.map((r) => (
            <li key={r.crew_id} className="flex items-center gap-2.5 py-2">
              <span className="min-w-0 flex-1 truncate text-xs font-medium sm:w-40 sm:flex-none">
                {r.crew_name}
              </span>
              {/* La barra solo cabe a partir de tablet; en celular manda la cifra */}
              <ProgressBar value={r.cumplimiento} className="hidden flex-1 sm:block" showValue={false} tone="primary" />
              <span className="w-11 shrink-0 text-right text-xs font-semibold tabular-nums">
                {r.cumplimiento.toFixed(0)}%
              </span>
              <span className="text-muted-foreground hidden w-24 shrink-0 text-right text-xs tabular-nums sm:block">
                {fmtNumber(r.registros)} reg · {r.dias}d
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function CrewTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="bg-popover shadow-overlay rounded-md border border-border px-3 py-2">
      <p className="flex items-center gap-1.5 text-xs font-semibold">
        {r.crew_name}
      </p>
      <dl className="mt-1.5 space-y-0.5 text-xs">
        {[
          ['Metrado', fmtNumber(r.metrado, 1)],
          ['Registros', fmtNumber(r.registros)],
          ['Evidencias', fmtNumber(r.evidencias)],
          ['Días trabajados', fmtNumber(r.dias)],
          ['Cumplimiento', `${r.cumplimiento.toFixed(1)}%`],
        ].map(([k, v]) => (
          <div key={k} className="flex gap-6">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="ml-auto font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
