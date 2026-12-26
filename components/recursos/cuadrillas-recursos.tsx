'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { HardHat, Truck, Wrench, Users, Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { StatCard, StatStrip } from '@/components/shared/stat-card'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate, toISODate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Persona, CodigoChip, tonoDe } from '@/components/shared/celdas'
import { aptitud } from './vehiculos'
import { SupervisorDashboard } from '@/app/(app)/dashboard/supervisor-dashboard'

/** Dirección sobria (22/12): el tinte del estado → la variante del Badge */
const tonoBadge = (c?: string): 'default' | 'success' | 'warning' | 'danger' | 'info' | 'observado' =>
  !c ? 'default' : c.includes('success') ? 'success' : c.includes('warning') ? 'warning' : c.includes('danger') || c.includes('destructive') ? 'danger'
    : c.includes('observado') ? 'observado' : c.includes('info') || c.includes('primary') ? 'info' : 'default'

/**
 * «Cuadrillas y recursos» del Residente (guía 6.2.1): todo el contrato en
 * consulta — cada cuadrilla con su jefe, supervisor, sectores, integrantes
 * vigentes y los vehículos y equipos asignados hoy, con su aptitud. La
 * asignación se gestiona en Recursos (Administrador); aquí no se edita.
 */
export function CuadrillasYRecursos() {
  const { role } = useSession()
  if (role !== 'residente' && role !== 'admin') return <SupervisorDashboard />
  return <VistaContrato />
}

function VistaContrato() {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [q, setQ] = React.useState('')
  const hoy = toISODate(new Date())
  const datos = useQuery({
    queryKey: ['cuadrillas-recursos', service.id],
    queryFn: async () => {
      const [{ data: c }, { data: va }, { data: ea }, { data: m }] = await Promise.all([
        sb.from('crews').select('id, code, name, sectores, is_active, leader:profiles!crews_leader_id_fkey(full_name), sup:profiles!crews_supervisor_id_fkey(full_name)')
          .eq('service_id', service.id).is('deleted_at', null).order('code'),
        sb.from('crew_vehicle_assignments').select('crew_id, start_on, end_on, kind, vehicles(id, plate, code, status, soat_expires_on, inspection_expires_on)')
          .eq('service_id', service.id).lte('start_on', hoy).or(`end_on.is.null,end_on.gt.${hoy}`),
        sb.from('equipo_asignaciones').select('crew_id, desde, hasta, horas, equipos(codigo, nombre)').eq('service_id', service.id).lte('desde', hoy).or(`hasta.is.null,hasta.gte.${hoy}`),
        sb.from('crew_members').select('crew_id, is_active, hasta'),
      ])
      return { crews: (c ?? []) as any[], vehs: (va ?? []) as any[], eqs: (ea ?? []) as any[], miembros: (m ?? []) as any[] }
    },
  })
  const d = datos.data
  // Lista desplegable del buscador: códigos y nombres de cuadrilla, jefes y supervisores
  const sugerencias = React.useMemo(() => {
    const cs = d?.crews ?? []
    return sugerir(cs.map((c) => c.code), cs.map((c) => c.name), cs.map((c) => c.leader?.full_name), cs.map((c) => c.sup?.full_name))
  }, [d])
  const filas = (d?.crews ?? []).filter((c) => !q || `${c.code} ${c.name} ${c.leader?.full_name ?? ''} ${c.sup?.full_name ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  const total = (k: 'vehs' | 'eqs') => (d?.[k] ?? []).length
  return (
    <>
      <PageHeader title="Cuadrillas y recursos" description="Todo el contrato: jefes, supervisores, sectores, integrantes y los vehículos y equipos asignados hoy." />
      <PageBody className="space-y-4">
        <StatStrip movil={2}>
          {[[HardHat, 'Cuadrillas', d?.crews.length], [Users, 'Integrantes vigentes', (d?.miembros ?? []).filter((x) => x.is_active && (!x.hasta || x.hasta >= hoy)).length],
            [Truck, 'Vehículos asignados', total('vehs')], [Wrench, 'Equipos asignados', total('eqs')]].map(([I, t, v]: any) => (
            <StatCard key={t} label={t} value={v ?? '—'} />
          ))}
        </StatStrip>
        <div className="relative max-w-md"><Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cuadrilla, jefe o supervisor" sugerencias={sugerencias} aria-label="Buscar cuadrilla, jefe o supervisor" className="h-11 pl-9 lg:h-9" /></div>
        {/* Celular y tableta: una tarjeta compacta por cuadrilla */}
        {!datos.isLoading && (
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:hidden">
            {filas.map((c) => {
              const vehs = (d?.vehs ?? []).filter((x) => x.crew_id === c.id)
              const eqs = (d?.eqs ?? []).filter((x) => x.crew_id === c.id)
              const integ = (d?.miembros ?? []).filter((x) => x.crew_id === c.id && x.is_active && (!x.hasta || x.hasta >= hoy)).length
              return (
                <li key={c.id} className="bg-card rounded-lg border border-border p-3.5 text-[13px]">
                  <p className="truncate text-sm font-semibold">{c.code} <span className="text-muted-foreground font-normal">· {c.name}</span></p>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
                    <dt className="text-muted-foreground">Jefe</dt><dd className="min-w-0 truncate">{c.leader?.full_name ?? <span className="text-warning-ink">Sin jefe</span>}</dd>
                    <dt className="text-muted-foreground">Supervisor</dt><dd className="min-w-0 truncate">{c.sup?.full_name ?? <span className="text-warning-ink">Sin supervisor</span>}</dd>
                    <dt className="text-muted-foreground">Sectores</dt><dd className="min-w-0">{(c.sectores ?? []).join(', ') || '—'}</dd>
                    <dt className="text-muted-foreground">Integrantes</dt><dd>{integ}</dd>
                  </dl>
                  {(vehs.length > 0 || eqs.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border pt-2 text-[12px]">
                      {vehs.map((x, i) => {
                        const a = aptitud(x.vehicles ?? {})
                        return (
                          <span key={'v' + i} className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-1">
                            <Truck className="size-3.5" />{x.vehicles?.plate ?? x.vehicles?.code}
                            <Badge variant={tonoBadge(a.apto ? 'bg-success-bg text-success-ink' : 'bg-danger-bg text-danger-ink')}>{a.apto ? 'Apto' : a.motivo}</Badge>
                          </span>
                        )
                      })}
                      {eqs.map((x, i) => (
                        <span key={'e' + i} className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-1"><Wrench className="size-3.5" />{x.equipos?.codigo} · {x.equipos?.nombre}</span>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <Card className={cn(!datos.isLoading && 'hidden lg:block')}><CardContent className="overflow-x-auto p-0">
          {datos.isLoading ? <div className="p-4"><SkeletonList rows={5} /></div> : (
            // 26/12 (5.ª ronda): cada cuadrilla con su color (sale del código), personas con
            // avatar, sectores como chips, integrantes en cápsula y vehículos en tarjetas cortas
            <table className="sigov-tabla w-full text-[13px]">
              <thead className="text-text-secondary text-xs"><tr>
                {['Cuadrilla', 'Jefe', 'Supervisor', 'Sectores', 'Integrantes', 'Vehículos asignados', 'Equipos asignados'].map((t) => <th key={t} className={cn('h-11 px-3 text-left leading-4 font-semibold', t === 'Integrantes' && 'text-center')}>{t}</th>)}
              </tr></thead>
              <tbody>
                {filas.map((c) => {
                  const vehs = (d?.vehs ?? []).filter((x) => x.crew_id === c.id)
                  const eqs = (d?.eqs ?? []).filter((x) => x.crew_id === c.id)
                  const integ = (d?.miembros ?? []).filter((x) => x.crew_id === c.id && x.is_active && (!x.hasta || x.hasta >= hoy)).length
                  return (
                    <tr key={c.id} className="border-t border-border align-middle">
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-3">
                          <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-xl border', tonoDe(c.code).fondo, tonoDe(c.code).texto, tonoDe(c.code).borde)}><HardHat className="size-[18px]" /></span>
                          <span className="min-w-0"><span className="text-heading block font-mono text-[13px] font-bold">{c.code}</span><span className="text-muted-foreground block max-w-48 truncate text-xs" title={c.name}>{c.name}</span></span>
                        </span>
                      </td>
                      <td className="max-w-52 px-3 py-3"><Persona nombre={c.leader?.full_name} meta="Jefe de cuadrilla" vacio="Sin jefe" className="max-w-full" /></td>
                      <td className="max-w-52 px-3 py-3"><Persona nombre={c.sup?.full_name} meta="Supervisor" vacio="Sin supervisor" className="max-w-full" /></td>
                      <td className="px-3 py-3">{(c.sectores ?? []).length === 0 ? <span className="text-muted-foreground">—</span> : (
                        <span className="flex max-w-40 flex-wrap gap-1">{(c.sectores ?? []).map((sx: string) => <span key={sx} className="bg-surface-subtle text-text-secondary border-border rounded-md border px-1.5 py-0.5 text-[12px] leading-4 font-medium tabular-nums">{sx}</span>)}</span>
                      )}</td>
                      <td className="px-3 py-3 text-center">
                        <span className={cn('inline-flex min-w-12 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums', integ > 0 ? 'bg-info-bg text-info-ink' : 'bg-warning-bg text-warning-ink')}>
                          <Users aria-hidden className="size-3.5" />{integ}
                        </span>
                      </td>
                      <td className="px-3 py-3">{vehs.length === 0 ? <span className="text-muted-foreground">—</span> : (
                        <span className="flex flex-col gap-1.5">{vehs.map((x, i) => {
                          const a = aptitud(x.vehicles ?? {})
                          return (
                            <span key={i} className="flex flex-wrap items-center gap-1.5">
                              <Truck aria-hidden className={cn('size-4 shrink-0', a.apto ? 'text-success' : 'text-destructive')} />
                              <CodigoChip>{x.vehicles?.plate ?? x.vehicles?.code ?? '—'}</CodigoChip>
                              <Badge variant={tonoBadge(a.apto ? 'bg-success-bg text-success-ink' : 'bg-danger-bg text-danger-ink')}>{a.apto ? 'Apto' : a.motivo}</Badge>
                              <span className="text-muted-foreground text-xs whitespace-nowrap">desde {fmtDate(x.start_on)}{x.end_on ? ` hasta ${fmtDate(x.end_on)}` : ''}</span>
                            </span>
                          )
                        })}</span>
                      )}</td>
                      <td className="px-3 py-3">{eqs.length === 0 ? <span className="text-muted-foreground">—</span> : (
                        <span className="flex flex-col gap-1.5">{eqs.map((x, i) => (
                          <span key={i} className="flex flex-wrap items-center gap-1.5">
                            <Wrench aria-hidden className="text-tone-navy size-4 shrink-0" />
                            <CodigoChip>{x.equipos?.codigo ?? '—'}</CodigoChip>
                            <span className="truncate">{x.equipos?.nombre}</span>
                            <span className="text-muted-foreground text-xs whitespace-nowrap">{fmtDate(x.desde)}{x.hasta ? `–${fmtDate(x.hasta)}` : ''}</span>
                          </span>
                        ))}</span>
                      )}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </CardContent></Card>
        <p className="text-muted-foreground text-[12px]">Consulta. Las asignaciones de vehículos y equipos las registra el Administrador en <Link href="/recursos" className="text-primary underline">Recursos</Link>; la programación y el avance de cada cuadrilla están en Inicio y Programación.</p>
      </PageBody>
    </>
  )
}
