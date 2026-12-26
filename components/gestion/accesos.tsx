'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Users, CheckCircle2, XCircle, ShieldAlert, Search, Download, LogIn, LogOut, KeyRound, Smartphone, Unlock, Laptop, Layers, MapPin } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { SkeletonList } from '@/components/ui/skeleton'
import { cn, fmtDate, fmtDateTime, fmtNumber, toISODate, addDays } from '@/lib/utils'
import { descargarExcel } from '@/lib/reports'
import { usuarioDeCorreo } from '@/lib/usuario'
import { GestionNav, Kpi } from './gestion-nav'
import { StatStrip } from '@/components/shared/stat-card'
import { LoadError } from '@/components/shared/misc'
import { nombreRol } from './usuarios'
import { Elegir } from '@/components/ssoma/control-ssoma'

/**
 * «Historial de accesos» (A05): ingresos, salidas, intentos fallidos,
 * bloqueos, restablecimientos y cambios de dispositivo, con IP, dispositivo
 * y plataforma. Lo anota el servidor; nadie lo edita.
 */
const EVENTO: Record<string, { t: string; i: any; c: string }> = {
  ingreso: { t: 'Ingreso', i: LogIn, c: 'border-success-border bg-success-bg text-success-ink' }, salida: { t: 'Salida', i: LogOut, c: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  fallido: { t: 'Intento fallido', i: XCircle, c: 'border-danger-border bg-danger-bg text-danger-ink' }, bloqueado: { t: 'Bloqueo', i: ShieldAlert, c: 'border-warning-border bg-warning-bg text-warning-ink' },
  desbloqueo: { t: 'Desbloqueo', i: Unlock, c: 'border-info-border bg-info-bg text-info-ink' }, restablecimiento: { t: 'Restablecimiento de contraseña', i: KeyRound, c: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  cambio_dispositivo: { t: 'Cambio de dispositivo', i: Smartphone, c: 'border-info-border bg-info-bg text-info-ink' },
  denegado: { t: 'Acceso denegado (ruta sin permiso)', i: ShieldAlert, c: 'border-danger-border bg-danger-bg text-danger-ink' },
}
const RES: Record<string, string> = { exitoso: 'border-success-border bg-success-bg text-success-ink', fallido: 'border-danger-border bg-danger-bg text-danger-ink', bloqueado: 'border-warning-border bg-warning-bg text-warning-ink' }

export function HistorialAccesos() {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [sel, setSel] = React.useState<any | null>(null)
  const [f, setF] = React.useState({ q: '', desde: toISODate(addDays(new Date(), -30)), hasta: toISODate(new Date()), usuario: '', rol: '', dispositivo: '', estado: '' })
  const miembros = useQuery({
    queryKey: ['acc-miembros', service.id],
    queryFn: async () => ((await sb.from('service_members').select('profile_id, role').eq('service_id', service.id)).data ?? []) as any[],
  })
  const q = useQuery({
    queryKey: ['accesos', service.id, f.desde, f.hasta],
    // Ronda 7 (R7-ADM-02): el rango es de días de Perú (UTC−5). Antes se cortaba en UTC y un ingreso
    // después de las 7 p. m. quedaba fuera del día consultado. Un error ya no se presenta como «sin registros».
    queryFn: async () => {
      const { data, error } = await sb.from('accesos' as any).select('*, profiles(full_name, email)')
        .gte('cuando', `${f.desde}T00:00:00-05:00`).lte('cuando', `${f.hasta}T23:59:59.999-05:00`)
        .order('cuando', { ascending: false }).limit(1000)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const rolDe = new Map((miembros.data ?? []).map((m) => [m.profile_id, m.role]))
  const todos = (q.data ?? []).filter((a) => !a.profile_id || rolDe.has(a.profile_id))
  const filas = todos.filter((a) => (!f.usuario || a.profile_id === f.usuario) && (!f.rol || rolDe.get(a.profile_id) === f.rol)
    && (!f.dispositivo || a.dispositivo === f.dispositivo) && (!f.estado || a.resultado === f.estado)
    && (!f.q || `${a.profiles?.full_name ?? ''} ${a.usuario ?? ''} ${a.ip ?? ''} ${a.ciudad ?? ''} ${a.dispositivo ?? ''}`.toLowerCase().includes(f.q.toLowerCase())))
  // Lista del buscador: personas, usuarios, IP, ciudades y dispositivos del historial
  const sugerencias = React.useMemo(() => {
    const ts = (q.data ?? []) as any[]
    return sugerir(ts.map((a) => a.profiles?.full_name), ts.map((a) => a.usuario), ts.map((a) => a.ip), ts.map((a) => a.ciudad), ts.map((a) => a.dispositivo))
  }, [q.data])
  const usuarios = [...new Map(todos.filter((a) => a.profile_id).map((a) => [a.profile_id, a.profiles?.full_name ?? a.usuario])).entries()]
  const exportar = () => descargarExcel('Historial_de_accesos', { titulo: 'Historial de accesos', servicio: service.name, periodo: `${f.desde} – ${f.hasta}`, generadoPor: profile.full_name },
    [{ name: 'Accesos', columns: [
      { header: 'Fecha/hora', key: 'fecha', width: 18 }, { header: 'Usuario', key: 'u', width: 26 }, { header: 'Rol', key: 'rol', width: 18 }, { header: 'Evento', key: 'ev', width: 24 },
      { header: 'Dispositivo', key: 'dispositivo', width: 16 }, { header: 'IP', key: 'ip', width: 16 }, { header: 'Ciudad', key: 'ciudad', width: 18 }, { header: 'Estado', key: 'resultado', width: 12 }, { header: 'Detalle', key: 'detalle', width: 30 },
    ], rows: filas.map((a) => ({ ...a, fecha: fmtDateTime(a.cuando), u: a.profiles?.full_name ?? a.usuario, rol: nombreRol(rolDe.get(a.profile_id) ?? ''), ev: EVENTO[a.evento]?.t ?? a.evento })) }])

  // En el celular el detalle va arriba de la lista: al elegir un registro se lleva a la vista
  const refDetalle = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (sel && window.matchMedia('(max-width: 1279px)').matches) refDetalle.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [sel?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title="Usuarios" description="Gestión de usuarios y roles del sistema" tabs={<GestionNav activo="/gestion/accesos" />} />
      <PageBody className="space-y-4">
        <StatStrip movil={2}>
          <Kpi icono={Users} valor={fmtNumber(todos.length)} etiqueta="Total de accesos" tono="azul" />
          <Kpi icono={CheckCircle2} valor={fmtNumber(todos.filter((a) => a.resultado === 'exitoso').length)} etiqueta="Exitosos" tono="verde" />
          <Kpi icono={XCircle} valor={fmtNumber(todos.filter((a) => a.resultado === 'fallido').length)} etiqueta="Fallidos" tono="rojo" />
          <Kpi icono={ShieldAlert} valor={fmtNumber(todos.filter((a) => a.resultado === 'bloqueado').length)} etiqueta="Bloqueados" tono="ambar" />
        </StatStrip>
        <Card>
          <CardContent className="grid grid-cols-2 items-end gap-3 p-4 lg:flex lg:flex-wrap">
            <div className="relative col-span-2 min-w-0 flex-1 lg:min-w-64"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar en el historial (usuario, IP, dispositivo...)" className="pl-8" sugerencias={sugerencias} /></div>
            <label className="min-w-0 text-[12px]"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Desde</span><Input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} className="h-9" /></label>
            <label className="min-w-0 text-[12px]"><span className="text-text-secondary mb-1 block text-[13px] font-medium">Hasta</span><Input type="date" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} className="h-9" /></label>
            <Elegir etiqueta="Usuario" valor={f.usuario} cambiar={(v) => setF({ ...f, usuario: v })} todos="Todos" opciones={usuarios as any} />
            <Elegir etiqueta="Rol" valor={f.rol} cambiar={(v) => setF({ ...f, rol: v })} todos="Todos" opciones={['admin', 'supervisor', 'residente', 'jefe_cuadrilla', 'ing_seguridad', 'visor'].map((r) => [r, nombreRol(r)])} />
            <Elegir etiqueta="Dispositivo" valor={f.dispositivo} cambiar={(v) => setF({ ...f, dispositivo: v })} todos="Todos" opciones={[...new Set(todos.map((a) => a.dispositivo).filter(Boolean))].map((d) => [d, d])} />
            <Elegir etiqueta="Estado" valor={f.estado} cambiar={(v) => setF({ ...f, estado: v })} todos="Todos" opciones={[['exitoso', 'Exitoso'], ['fallido', 'Fallido'], ['bloqueado', 'Bloqueado']]} />
            <Button onClick={exportar} disabled={!filas.length} className="col-span-2 lg:col-span-1"><Download className="size-4" />Exportar historial</Button>
          </CardContent>
        </Card>
        <div className={cn('grid gap-4', sel && 'xl:grid-cols-[minmax(0,1fr)_340px]')}>
        <Card className="min-w-0">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm">Registros de accesos (recientes)</CardTitle>
            <span className="text-muted-foreground text-[12px]">{q.isFetching && !q.isLoading ? 'Actualizando… · ' : ''}Mostrando {fmtNumber(Math.min(filas.length, 200))} de {fmtNumber(filas.length)} registros · hora de Perú</span></CardHeader>
          <CardContent className="p-0">
            {q.isLoading || miembros.isLoading ? <div className="p-4"><p className="text-muted-foreground pb-2 text-[13px]">Consultando el historial…</p><SkeletonList rows={6} /></div>
            : q.isError ? (
              <LoadError message="No se pudo consultar el historial." onRetry={() => q.refetch()} />
            ) : filas.length === 0 ? (
              <p className="text-muted-foreground px-4 pb-6 text-[13px]">Sin registros del {fmtDate(f.desde)} al {fmtDate(f.hasta)} (hora de Perú){todos.length ? ' con los filtros elegidos' : ''}.</p>
            ) : (
              <ul className="divide-y divide-border">
                {filas.slice(0, 200).map((a) => {
                  const e = EVENTO[a.evento] ?? EVENTO.ingreso
                  const D = /android|bluestacks/i.test(a.dispositivo ?? '') ? (/bluestacks/i.test(a.dispositivo) ? Layers : Smartphone) : Laptop
                  return (
                    <li key={a.id} onClick={() => setSel(a)} className={cn('grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-4 py-3 text-[13px] lg:flex lg:flex-wrap lg:gap-3 lg:py-2.5', sel?.id === a.id ? 'bg-primary/[0.06]' : 'hover:bg-surface-subtle')}>
                      <span className="text-muted-foreground grid size-5 place-items-center max-lg:row-span-2 max-lg:self-start"><e.i className="size-4" /></span>
                      <p className="font-semibold lg:min-w-36">{fmtDateTime(a.cuando)}</p>
                      <div className="min-w-0 max-lg:col-start-2 lg:min-w-48 lg:flex-1"><p className="font-semibold">{a.profiles?.full_name ?? a.usuario ?? '—'}</p>
                        <p className="text-muted-foreground">{a.profile_id ? nombreRol(rolDe.get(a.profile_id) ?? '') : 'Usuario no registrado'} · {e.t}</p></div>
                      <p className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[13px] max-lg:col-start-2 lg:min-w-32"><D className="size-3.5 shrink-0" /><span className="truncate">{a.dispositivo ?? '—'}</span></p>
                      <p className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[13px] max-lg:col-start-2 lg:min-w-32"><MapPin className="size-3.5 shrink-0" /><span className="truncate">{a.ciudad ?? a.ip ?? '—'}</span></p>
                      <span className={cn('w-fit rounded-sm border px-1.5 py-0.5 text-xs font-medium max-lg:col-start-2', RES[a.resultado])}>{a.resultado === 'exitoso' ? 'Exitoso' : a.resultado === 'fallido' ? 'Fallido' : 'Bloqueado'}
                        {a.detalle && <span className="text-muted-foreground ml-1 font-normal">— {a.detalle}</span>}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        {sel && (
          <Card ref={refDetalle} className="h-fit scroll-mt-20 max-xl:order-first">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm">Detalle del acceso</CardTitle>
              <button onClick={() => setSel(null)} aria-label="Cerrar" className="text-muted-foreground hover:bg-secondary flex size-9 items-center justify-center rounded-md text-xl max-lg:size-11">×</button></CardHeader>
            <CardContent className="space-y-1 text-[13px]">
              {[['Fecha y hora', fmtDateTime(sel.cuando)], ['Usuario', sel.profiles?.full_name ?? sel.usuario ?? '—'], ['Cuenta', sel.profiles?.email ?? sel.usuario ?? '—'],
                ['Rol', sel.profile_id ? nombreRol(rolDe.get(sel.profile_id) ?? '') : 'No registrado'], ['Evento', EVENTO[sel.evento]?.t ?? sel.evento],
                ['Resultado', sel.resultado === 'exitoso' ? 'Exitoso' : sel.resultado === 'fallido' ? 'Fallido' : 'Bloqueado'], ['Detalle', sel.detalle ?? '—'],
                ['Dispositivo', sel.dispositivo ?? '—'], ['Plataforma', sel.plataforma ?? '—'], ['IP', sel.ip ?? '—'], ['Ciudad', sel.ciudad ?? 'Sin dato (registro anterior)'],
                ['Navegador', sel.user_agent ?? '—']].map(([k, v]) => (
                <p key={k} className="flex justify-between gap-3"><span className="text-muted-foreground shrink-0">{k}</span><span className="text-right break-all">{v}</span></p>
              ))}
              <p className="text-muted-foreground pt-1 text-[12px]">Solo lectura · el historial de accesos no se edita ni se borra.</p>
            </CardContent>
          </Card>
        )}
        </div>
        <p className="text-muted-foreground text-[12px]">Cinco intentos fallidos en 15 minutos bloquean la cuenta 30 minutos y avisan al Administrador, que puede desbloquearla desde Usuarios.</p>
      </PageBody>
    </>
  )
}
