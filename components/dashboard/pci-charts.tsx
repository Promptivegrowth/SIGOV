'use client'

import * as React from 'react'
import { ANIMACION, ANIMACION_SEGUNDA } from '@/lib/graficos'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend,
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
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="plazo" tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" />
          <YAxis tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" />
          <Tooltip contentStyle={CAJA} cursor={{ fill: 'var(--info-bg)', opacity: 0.6 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
          <Bar {...ANIMACION} dataKey="Atendidos" stackId="a" fill="var(--success)" />
          <Bar {...ANIMACION_SEGUNDA} dataKey="Abiertos" stackId="a" fill="var(--warning)" />
          <Bar {...ANIMACION_SEGUNDA} dataKey="Vencidos" stackId="a" fill="var(--destructive)" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function PciTendencia({ data }: { data: any[] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" minTickGap={28} />
          <YAxis tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border-strong)" />
          <Tooltip contentStyle={CAJA} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
          <defs>
            <linearGradient id="sigov-agregados" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="sigov-levantados" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--tone-green)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--tone-green)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area {...ANIMACION} type="monotone" dataKey="Agregados" stroke="var(--primary)" strokeWidth={2} fill="url(#sigov-agregados)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }} />
          <Area {...ANIMACION_SEGUNDA} type="monotone" dataKey="Levantados" stroke="var(--tone-green)" strokeWidth={2} fill="url(#sigov-levantados)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
