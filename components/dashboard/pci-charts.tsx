'use client'

import * as React from 'react'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

/**
 * Los dos gráficos del tablero de PCI, aparte.
 *
 * Recharts pesa más que el resto de la pantalla junta; separarlo deja que
 * las cifras y las tablas se pinten mientras el gráfico llega.
 */

const CAJA = {
  background: 'var(--card)',
  border: '1px solid var(--border)',
  borderRadius: 6,
  boxShadow: 'var(--overlay-shadow)',
  fontSize: 12,
}

export function PciPorPlazo({ data }: { data: any[] }) {
  const filas = data.map((p) => ({
    plazo: `${p.plazo} d`,
    Atendidos: Number(p.atendidos),
    Vencidos: Number(p.vencidos),
    Abiertos: Number(p.total) - Number(p.atendidos) - Number(p.vencidos),
  }))

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={filas} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="plazo" tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" />
          <YAxis tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" />
          <Tooltip contentStyle={CAJA} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar isAnimationActive={false} dataKey="Atendidos" stackId="a" fill="var(--success)" />
          <Bar isAnimationActive={false} dataKey="Abiertos" stackId="a" fill="var(--warning)" />
          <Bar isAnimationActive={false} dataKey="Vencidos" stackId="a" fill="var(--destructive)" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function PciTendencia({ data }: { data: any[] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" minTickGap={28} />
          <YAxis tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" />
          <Tooltip contentStyle={CAJA} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line isAnimationActive={false} type="monotone" dataKey="Agregados" stroke="var(--primary)" strokeWidth={2} dot={false} />
          <Line isAnimationActive={false} type="monotone" dataKey="Levantados" stroke="var(--text-tertiary)" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
