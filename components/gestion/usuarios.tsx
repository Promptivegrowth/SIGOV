'use client'

import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Users, UserCheck, Clock, Hourglass, Search, Plus, Eye, Pencil, KeyRound, Unlock, HardHat, Briefcase, Shield, Monitor, Settings2, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sugerir } from '@/components/ui/sugerencias'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SkeletonList } from '@/components/ui/skeleton'
import { ROLES, type Role } from '@/lib/constants'
import { usuarioDeCorreo, correoDeUsuario, CLAVE_MINIMA } from '@/lib/usuario'
import { cn, fmtDateTime, fmtNumber } from '@/lib/utils'
import { mensajeAmigable } from '@/lib/errores'
import { GestionNav, Kpi } from './gestion-nav'
import { StatStrip } from '@/components/shared/stat-card'
import { LoadError, EmptyState } from '@/components/shared/misc'
import { Elegir } from '@/components/ssoma/control-ssoma'

/**
 * «Usuarios» (A02): KPIs (total, activos, inactivos, pendientes), búsqueda,
 * filtros por estado, rol y cuadrilla, y por cada cuenta: ver, editar,
 * restablecer contraseña y desbloquear. «Pendiente» = cuenta creada que aún
 * no ingresó. Las cuentas las crea el servidor (/api/usuarios).
 * ROL01 «Usuarios y acceso»: el ámbito (cobertura) de cada cuenta se ve en
 * la tabla y se edita desde aquí (cuadrillas del Supervisor, cuadrilla del
 * Jefe) con motivo; la ficha trae el historial de cambios de la bitácora.
 */
const ICONO_ROL: Record<string, any> = { supervisor: HardHat, jefe_cuadrilla: Users, residente: Briefcase, ing_seguridad: Shield, visor: Monitor, admin: Settings2 }
const ESTADO: Record<string, { t: string; c: string }> = {
  activo: { t: 'Activo', c: 'border-success-border bg-success-bg text-success-ink' }, inactivo: { t: 'Inactivo', c: 'border-warning-border bg-warning-bg text-warning-ink' },
  pendiente: { t: 'Pendiente', c: 'border-warning-border bg-warning-bg text-warning-ink' }, bloqueado: { t: 'Bloqueado', c: 'border-danger-border bg-danger-bg text-danger-ink' },
}
export const nombreRol = (r: string) => (ROLES as any)[r]?.label ?? r

export function GestionUsuarios() {
  const { service, profile } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const qc = useQueryClient()
  const [f, setF] = React.useState({ q: '', estado: '', rol: '', cuadrilla: '' })
  const [ver, setVer] = React.useState<any | null>(null)
  const [editar, setEditar] = React.useState<any | null>(null)
  const [crear, setCrear] = React.useState(false)
  const [ambito, setAmbito] = React.useState<any | null>(null)
  const q = useQuery({
    queryKey: ['gestion-usuarios', service.id],
    queryFn: async () => { const { data, error } = await sb.rpc('usuarios_contrato' as any, { p_service: service.id } as any); if (error) throw error; return (data ?? []) as any[] },
  })
  const todos = q.data ?? []
  // Lista del buscador: nombre, usuario y correo de cada persona
  const sugerencias = React.useMemo(() => {
    const us = (q.data ?? []) as any[]
    return sugerir(us.map((u) => u.nombre), us.map((u) => usuarioDeCorreo(u.email)), us.map((u) => u.email))
  }, [q.data])
  const cuadrillas = [...new Set(todos.flatMap((u) => String(u.cuadrilla ?? '').split(', ').filter(Boolean)))]
  const filas = todos.filter((u) => (!f.estado || u.estado === f.estado) && (!f.rol || u.rol === f.rol)
    && (!f.cuadrilla || String(u.cuadrilla ?? '').includes(f.cuadrilla))
    && (!f.q || `${u.nombre} ${usuarioDeCorreo(u.email)} ${u.email}`.toLowerCase().includes(f.q.toLowerCase())))
  const llamar = async (cuerpo: any, ok: string) => {
    const r = await fetch('/api/usuarios', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service_id: service.id, ...cuerpo }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return toast.error(j.error ?? 'No se pudo guardar')
    toast.success(ok); qc.invalidateQueries({ queryKey: ['gestion-usuarios'] })
  }
  const restablecer = (u: any) => {
    const nueva = prompt(`Nueva contraseña para ${u.nombre} (mínimo ${CLAVE_MINIMA} caracteres):`)
    if (!nueva) return
    void llamar({ id: u.id, new_password: nueva }, 'Contraseña restablecida; queda en el historial de accesos')
  }

  return (
    <>
      <PageHeader title="Usuarios" description="Gestión de usuarios y roles del sistema" tabs={<GestionNav activo="/gestion/usuarios" />} />
      <PageBody className="space-y-4">
        <StatStrip movil={2}>
          <Kpi icono={Users} valor={todos.length} etiqueta="Total usuarios" tono="azul" />
          <Kpi icono={UserCheck} valor={todos.filter((u) => u.estado === 'activo').length} etiqueta="Activos" tono="verde" />
          <Kpi icono={Clock} valor={todos.filter((u) => u.estado === 'inactivo' || u.estado === 'bloqueado').length} etiqueta="Inactivos o bloqueados" tono="ambar" />
          <Kpi icono={Hourglass} valor={todos.filter((u) => u.estado === 'pendiente').length} etiqueta="Pendientes (sin primer ingreso)" tono="rojo" />
        </StatStrip>
        <Card>
          <CardContent className="grid grid-cols-2 items-end gap-3 p-4 lg:flex lg:flex-wrap">
            <div className="relative col-span-2 min-w-0 flex-1 lg:min-w-64"><Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Buscar por nombre, usuario o correo..." className="pl-8" sugerencias={sugerencias} /></div>
            <Elegir etiqueta="Estado:" valor={f.estado} cambiar={(v) => setF({ ...f, estado: v })} todos="Todos" opciones={Object.entries(ESTADO).map(([k, v]) => [k, v.t])} />
            <Elegir etiqueta="Rol:" valor={f.rol} cambiar={(v) => setF({ ...f, rol: v })} todos="Todos" opciones={Object.keys(ICONO_ROL).map((r) => [r, nombreRol(r)])} />
            <Elegir etiqueta="Cuadrilla/Área:" valor={f.cuadrilla} cambiar={(v) => setF({ ...f, cuadrilla: v })} todos="Todas" opciones={cuadrillas.map((c) => [c, c])} />
            <Button onClick={() => setCrear(true)} className="max-lg:self-end"><Plus className="size-4" />Crear usuario</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm">Usuarios registrados</CardTitle>
            <span className="text-muted-foreground text-[12px]">{fmtNumber(filas.length)} usuarios</span></CardHeader>
          <CardContent className="p-0">
            {/* Rediseño UX (22/12): carga, error y vacío se distinguen; cada cuenta es una tarjeta en el celular */}
            {q.isLoading ? <div className="p-4"><SkeletonList rows={6} /></div> : q.isError ? (
              <LoadError message={mensajeAmigable(q.error)} onRetry={() => q.refetch()} />
            ) : !filas.length ? (
              <EmptyState icon={Users} title={todos.length ? 'Nadie coincide con el filtro' : 'Aún no hay usuarios en este contrato'}
                description={todos.length ? 'Cambia la búsqueda o quita filtros.' : 'Crea la primera cuenta con «Crear usuario».'} className="py-10" />
            ) : (
              <ul className="divide-y divide-border">
                {filas.map((u) => {
                  const I = ICONO_ROL[u.rol] ?? Users
                  return (
                    <li key={u.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 text-[13px] lg:grid-cols-[auto_minmax(0,1.3fr)_10rem_minmax(0,1fr)_6.5rem_auto_7rem] lg:py-2.5">
                      <span className="bg-surface-subtle text-heading border border-border grid size-10 place-items-center rounded-full text-[13px] font-semibold lg:size-9">{u.nombre.split(' ').map((x: string) => x[0]).slice(0, 2).join('')}</span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{u.nombre}</p>
                        <p className="text-muted-foreground truncate text-[13px]">{usuarioDeCorreo(u.email)}</p>
                        {/* En el celular, rol y estado van bajo el nombre */}
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 lg:hidden">
                          <span className="bg-secondary inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-medium"><I className="size-3.5" />{nombreRol(u.rol)}</span>
                          <span className={cn('rounded-sm border px-1.5 py-0.5 text-xs font-medium', ESTADO[u.estado]?.c)}>{ESTADO[u.estado]?.t}</span>
                        </p>
                      </div>
                      <p className="hidden items-center gap-1.5 font-semibold lg:flex"><I className="text-muted-foreground size-3.5 shrink-0" />{nombreRol(u.rol)}</p>
                      <p className="text-muted-foreground col-span-2 flex min-w-0 items-center gap-1.5 text-[13px] lg:col-span-1" title="Ámbito de la cuenta"><MapPin className="size-3.5 shrink-0" /><span className="truncate">{u.ambito || u.cuadrilla || '—'}</span></p>
                      <span className={cn('hidden w-fit rounded-sm border px-1.5 py-0.5 text-xs font-medium lg:inline-block', ESTADO[u.estado]?.c)}>{ESTADO[u.estado]?.t}</span>
                      <span className="col-span-2 flex flex-wrap items-center gap-1 lg:col-span-1">
                        <Button size="icon-sm" variant="outline" aria-label="Ver" onClick={() => setVer(u)}><Eye className="size-4 lg:size-3.5" /></Button>
                        <Button size="icon-sm" variant="outline" aria-label="Editar" onClick={() => setEditar(u)} disabled={u.id === profile.id}><Pencil className="size-4 lg:size-3.5" /></Button>
                        <Button size="icon-sm" variant="outline" aria-label="Restablecer contraseña" onClick={() => restablecer(u)} disabled={u.id === profile.id}><KeyRound className="size-4 lg:size-3.5" /></Button>
                        {u.estado === 'bloqueado' && <Button size="sm" variant="outline" onClick={() => llamar({ id: u.id, desbloquear: true }, 'Usuario desbloqueado')}><Unlock className="size-3.5" />Desbloquear</Button>}
                        <span className="ml-auto lg:hidden">
                          {['supervisor', 'jefe_cuadrilla'].includes(u.rol)
                            ? <Button size="sm" variant="ghost" className="text-primary" onClick={() => setAmbito(u)}>Editar ámbito ›</Button>
                            : <Button size="sm" variant="ghost" className="text-primary" onClick={() => setVer(u)}>Ver perfil ›</Button>}
                        </span>
                      </span>
                      <span className="hidden lg:block">
                        {['supervisor', 'jefe_cuadrilla'].includes(u.rol)
                          ? <button className="text-primary text-[13px] font-semibold hover:underline" onClick={() => setAmbito(u)}>Editar ámbito ›</button>
                          : <button className="text-primary text-[13px] font-semibold hover:underline" onClick={() => setVer(u)}>Ver perfil ›</button>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </PageBody>
      {ver && <VerUsuario u={ver} cerrar={() => setVer(null)} />}
      {ambito && <EditarAmbito u={ambito} cerrar={() => setAmbito(null)} alGuardar={() => { setAmbito(null); qc.invalidateQueries({ queryKey: ['gestion-usuarios'] }) }} />}
      {editar && <EditarUsuario u={editar} cerrar={() => setEditar(null)} guardar={async ({ revisor_cliente, ...c }: any) => {
        // Ronda 6 (VIS-07): la marca de Revisor COVINCA se guarda con la sesión del Administrador (queda en la bitácora)
        if (c.role === 'visor' && !!revisor_cliente !== !!editar.revisor_cliente) {
          const { error } = await sb.rpc('usuario_revisor_cliente' as any, { p_service: service.id, p_profile: editar.id, p_valor: !!revisor_cliente } as any)
          if (error) { toast.error(mensajeAmigable(error)); return }
        }
        await llamar({ id: editar.id, ...c }, 'Usuario actualizado'); setEditar(null)
      }} />}
      {crear && <CrearUsuario cerrar={() => setCrear(false)} alCrear={() => { setCrear(false); qc.invalidateQueries({ queryKey: ['gestion-usuarios'] }) }} />}
    </>
  )
}

function VerUsuario({ u, cerrar }: { u: any; cerrar: () => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const hist = useQuery({
    queryKey: ['usuario-historial', u.id],
    queryFn: async () => ((await sb.rpc('usuario_historial' as any, { p_service: service.id, p_profile: u.id } as any)).data ?? []) as any[],
  })
  const conRoles = (t: string) => t.replace(/\b(admin|supervisor|residente|jefe_cuadrilla|ing_seguridad|visor)\b/g, (r) => nombreRol(r))
  const acc = useQuery({
    queryKey: ['accesos-de', u.id],
    queryFn: async () => {
      const { data, error } = await sb.from('accesos' as any).select('*').eq('profile_id', u.id).order('cuando', { ascending: false }).limit(8)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{u.nombre}</DialogTitle><DialogDescription>{usuarioDeCorreo(u.email)} · {nombreRol(u.rol)}</DialogDescription></DialogHeader>
        <div className="space-y-1 text-[13px]">
          {[['Estado', ESTADO[u.estado]?.t], ['Ámbito', u.ambito || '—'], ['Cuadrilla/Área', u.cuadrilla || '—'], ['Cargo', u.cargo || '—'], ['DNI', u.dni || '—'], ['Teléfono', u.telefono || '—'],
            ['Creado', u.creado ? fmtDateTime(u.creado) : '—'], ['Último ingreso', u.ultimo_ingreso ? fmtDateTime(u.ultimo_ingreso) : 'Nunca']].map(([k, v]) => (
            <p key={k} className="flex justify-between gap-3"><span className="text-muted-foreground">{k}</span><span>{v}</span></p>
          ))}
          <p className="pt-2 font-semibold">Últimos accesos</p>
          {/* Ronda 7 (R7-ADM-02): en carga, error y vacío real se distinguen; el evento dice usuario, estado y hora de Perú */}
          {acc.isLoading && <p className="text-muted-foreground">Consultando los accesos…</p>}
          {acc.isError && <p className="text-destructive">No se pudieron consultar los accesos. <button className="underline" onClick={() => acc.refetch()}>Reintentar</button></p>}
          {acc.isSuccess && acc.data.length === 0 && <p className="text-muted-foreground">Sin accesos registrados.</p>}
          {(acc.data ?? []).map((a) => (
            <p key={a.id} className="text-muted-foreground text-[12px]">
              {fmtDateTime(a.cuando)} · {usuarioDeCorreo(u.email)} · {({ ingreso: 'Ingreso', salida: 'Salida', fallido: 'Intento fallido', bloqueado: 'Bloqueo', desbloqueo: 'Desbloqueo', restablecimiento: 'Restablecimiento', cambio_dispositivo: 'Cambio de dispositivo', denegado: 'Acceso denegado' } as Record<string, string>)[a.evento] ?? a.evento} · {a.resultado === 'exitoso' ? 'Exitoso' : a.resultado === 'fallido' ? 'Fallido' : a.resultado === 'bloqueado' ? 'Bloqueado' : a.resultado ?? ''}{a.dispositivo ? ` · ${a.dispositivo}` : ''}
            </p>
          ))}
          {acc.isSuccess && u.ultimo_ingreso && <p className="text-muted-foreground text-[12px]">El «Último ingreso» es el del inicio de sesión; cada ingreso queda una sola vez en Usuarios › Historial de accesos (fechas en hora de Perú).</p>}
          <p className="pt-2 font-semibold">Historial de cambios</p>
          {hist.isLoading && <p className="text-muted-foreground">Cargando…</p>}
          {!hist.isLoading && (hist.data ?? []).length === 0 && <p className="text-muted-foreground">Sin cambios registrados.</p>}
          <ul className="max-h-56 space-y-1 overflow-y-auto border-l-2 border-border pl-3">
            {(hist.data ?? []).map((h) => (
              <li key={h.id} className="text-[12px]"><p><strong>{conRoles(h.accion)}</strong></p>
                <p className="text-muted-foreground">{fmtDateTime(h.at)} · por {h.actor}{h.motivo ? ` · ${h.motivo}` : ''} · <Link href={`/auditoria?evento=${h.id}`} className="text-primary underline">{h.codigo}</Link></p></li>
            ))}
          </ul>
          <p className="text-muted-foreground text-[12px]">Solo lectura · sale de la bitácora, que no se edita ni se borra.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function EditarUsuario({ u, cerrar, guardar }: { u: any; cerrar: () => void; guardar: (c: any) => void }) {
  const [v, setV] = React.useState({ full_name: u.nombre, position: u.cargo ?? '', phone: u.telefono ?? '', dni: u.dni ?? '', role: u.rol as Role, is_active: u.activo, revisor_cliente: !!u.revisor_cliente })
  return (
    <Dialog open onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Editar usuario</DialogTitle><DialogDescription>{usuarioDeCorreo(u.email)}. Desactivar corta el acceso; la historia de la persona se conserva.</DialogDescription></DialogHeader>
        <div className="space-y-2 text-[13px]">
          <Input value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} placeholder="Nombre completo" />
          <Input value={v.position} onChange={(e) => setV({ ...v, position: e.target.value })} placeholder="Cargo" />
          <div className="grid grid-cols-2 gap-2"><Input value={v.dni} onChange={(e) => setV({ ...v, dni: e.target.value })} placeholder="DNI" />
            <Input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} placeholder="Teléfono" /></div>
          <Elegir etiqueta="Rol" valor={v.role} cambiar={(x) => setV({ ...v, role: (x || v.role) as Role })} opciones={Object.keys(ICONO_ROL).filter((r) => r !== 'admin').map((r) => [r, nombreRol(r)])} />
          {/* Ronda 6 (VIS-07): el Visor consulta y descarga; decidir es una autorización aparte y auditada */}
          {v.role === 'visor' && (
            <label className="bg-secondary flex items-start gap-2 rounded-md px-3 py-2">
              <input type="checkbox" className="mt-0.5" checked={v.revisor_cliente} onChange={(e) => setV({ ...v, revisor_cliente: e.target.checked })} />
              <span><strong>Revisor COVINCA</strong>: puede Aceptar u Observar los ítems publicados (queda con su nombre y fecha). Sin esta marca, el Visor solo consulta y descarga.</span>
            </label>
          )}
          <label className="flex items-center gap-2"><input type="checkbox" checked={v.is_active} onChange={(e) => setV({ ...v, is_active: e.target.checked })} />Cuenta activa</label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={cerrar}>Cancelar</Button><Button onClick={() => guardar(v)}>Guardar cambios</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CrearUsuario({ cerrar, alCrear }: { cerrar: () => void; alCrear: () => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const [v, setV] = React.useState({ usuario: '', full_name: '', role: 'jefe_cuadrilla', crew_id: '', password: '', dni: '', position: '' })
  const [cred, setCred] = React.useState<any>(null)
  const [existe, setExiste] = React.useState(false)
  const crews = useQuery({ queryKey: ['crews-sel', service.id], queryFn: async () => ((await sb.from('crews').select('id, name').eq('service_id', service.id).is('deleted_at', null).order('code')).data ?? []) as any[] })
  const crear = async () => {
    const r = await fetch('/api/usuarios', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service_id: service.id, email: correoDeUsuario(v.usuario), full_name: v.full_name, role: v.role, crew_id: v.crew_id || null, password: v.password || undefined, dni: v.dni || null, position: v.position || null }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { if (j.existe) setExiste(true); return toast.error(j.error ?? 'No se pudo crear') }
    setCred(j); toast.success('Usuario creado: queda «Pendiente» hasta su primer ingreso')
  }
  // Ronda 7 (TR-09 C03): la misma cuenta vuelve al contrato con su usuario y contraseña
  const vincular = async () => {
    const r = await fetch('/api/usuarios', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vincular: true, service_id: service.id, email: correoDeUsuario(v.usuario), role: v.role, crew_id: v.crew_id || null }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return toast.error(j.error ?? 'No se pudo vincular')
    toast.success(`Cuenta ${usuarioDeCorreo(j.email)} vinculada como ${nombreRol(v.role)}`, { description: 'Conserva su usuario y su contraseña. Su ámbito (cuadrillas) se ajusta en «Editar ámbito».' })
    cerrar(); alCrear()
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) { cerrar(); if (cred) alCrear() } }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Crear usuario</DialogTitle><DialogDescription>La cuenta queda pendiente hasta su primer ingreso.</DialogDescription></DialogHeader>
        {cred ? (
          <div className="space-y-2 text-[13px]">
            <p>Comparte estas credenciales una sola vez:</p>
            <p className="bg-secondary rounded-md px-3 py-2 font-mono">Usuario: {usuarioDeCorreo(cred.email)}<br />Contraseña: {cred.password}</p>
            <Button className="w-full" onClick={() => { cerrar(); alCrear() }}>Listo</Button>
          </div>
        ) : (
          <div className="space-y-2 text-[13px]">
            <Input value={v.usuario} onChange={(e) => { setV({ ...v, usuario: e.target.value.trim().toLowerCase() }); setExiste(false) }} placeholder="Usuario (p. ej. jramos)" />
            {existe && (
              <div className="border-info-border bg-info-bg space-y-2 rounded-md border p-2.5">
                <p>La cuenta <b>{v.usuario}</b> ya existe. Si es la misma persona, vincúlala a este contrato con el rol elegido: conserva su usuario y su contraseña.</p>
                <Button size="sm" onClick={vincular}>Vincular la cuenta existente</Button>
              </div>
            )}
            <Input value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} placeholder="Nombre completo" />
            <div className="grid grid-cols-2 gap-2"><Input value={v.dni} onChange={(e) => setV({ ...v, dni: e.target.value })} placeholder="DNI" />
              <Input value={v.position} onChange={(e) => setV({ ...v, position: e.target.value })} placeholder="Cargo" /></div>
            <Elegir etiqueta="Rol" valor={v.role} cambiar={(x) => setV({ ...v, role: x || v.role })} opciones={Object.keys(ICONO_ROL).filter((r) => r !== 'admin').map((r) => [r, nombreRol(r)])} />
            {v.role === 'jefe_cuadrilla' && <Elegir etiqueta="Cuadrilla" valor={v.crew_id} cambiar={(x) => setV({ ...v, crew_id: x })} todos="Sin cuadrilla" opciones={(crews.data ?? []).map((c) => [c.id, c.name])} />}
            <Input value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} placeholder={`Contraseña (opcional, mín. ${CLAVE_MINIMA}; si no, se genera)`} />
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={cerrar}>Cancelar</Button>
              <Button onClick={crear} disabled={!v.usuario || !v.full_name}><Plus className="size-4" />Crear usuario</Button></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** «Editar ámbito ›» (ROL01): cuadrillas del Supervisor o cuadrilla del Jefe, con motivo y bitácora. */
function EditarAmbito({ u, cerrar, alGuardar }: { u: any; cerrar: () => void; alGuardar: () => void }) {
  const { service } = useSession()
  const sb = React.useMemo(() => createClient(), [])
  const crews = useQuery({
    queryKey: ['crews-ambito', service.id],
    queryFn: async () => ((await sb.from('crews').select('id, code, name, leader_id, supervisor_id').eq('service_id', service.id).is('deleted_at', null).order('code')).data ?? []) as any[],
  })
  const esSup = u.rol === 'supervisor'
  const [sel, setSel] = React.useState<string[]>(esSup ? (u.crews_supervisa ?? []) : u.crew_lider ? [u.crew_lider] : [])
  const [motivo, setMotivo] = React.useState('')
  const [guardando, setGuardando] = React.useState(false)
  const lista = crews.data ?? []
  const codigo = (id: string) => lista.find((c) => c.id === id)?.code ?? id
  const ocupada = (c: any) => (esSup ? c.supervisor_id && c.supervisor_id !== u.id : c.leader_id && c.leader_id !== u.id)
  const guardar = async () => {
    setGuardando(true)
    const { error } = esSup
      ? await sb.rpc('alcance_supervisor_guardar' as any, { p_service: service.id, p_supervisor: u.id, p_crews: sel, p_motivo: motivo } as any)
      : await sb.rpc('jefe_cuadrilla_asignar' as any, { p_service: service.id, p_jefe: u.id, p_crew: sel[0] ?? null, p_motivo: motivo } as any)
    setGuardando(false)
    if (error) return toast.error(mensajeAmigable(error))
    toast.success('Ámbito actualizado', { description: 'Queda en el historial de la cuenta y en la bitácora.' })
    alGuardar()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Editar ámbito · {u.nombre}</DialogTitle>
          <DialogDescription>{nombreRol(u.rol)} · hoy: {u.ambito || '—'}. {esSup ? 'Una cuadrilla tiene un solo supervisor: al agregarla deja de estar con el anterior.' : 'Una cuadrilla tiene un solo jefe: al asignarla, su jefe anterior queda sin ella.'}</DialogDescription></DialogHeader>
        <div className="space-y-3 text-[13px]">
          {esSup ? (
            <div className="flex flex-wrap gap-1.5 rounded-md border border-border p-2">
              {sel.map((id) => (
                <span key={id} className="border-info-border bg-info-bg text-info-ink flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-medium">{codigo(id)}
                  <button aria-label={`Quitar ${codigo(id)}`} onClick={() => setSel(sel.filter((x) => x !== id))}>×</button></span>
              ))}
              <select value="" onChange={(e) => e.target.value && setSel([...sel, e.target.value])} className="min-w-28 flex-1 bg-transparent text-[12px] outline-none">
                <option value="">+ Agregar cuadrilla</option>
                {lista.filter((c) => !sel.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}{ocupada(c) ? ' (tiene otro supervisor)' : ''}</option>)}
              </select>
            </div>
          ) : (
            <select value={sel[0] ?? ''} onChange={(e) => setSel(e.target.value ? [e.target.value] : [])} className="bg-card h-9 w-full rounded-md border border-border px-2">
              <option value="">Sin cuadrilla</option>
              {lista.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}{ocupada(c) ? ' (tiene otro jefe)' : ''}</option>)}
            </select>
          )}
          <label className="block space-y-1"><span className="font-medium">Motivo del cambio <span className="text-destructive">*</span></span>
            <Input maxLength={250} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por qué cambia la cobertura de la cuenta" /></label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={cerrar}>Cancelar</Button>
            <Button onClick={guardar} loading={guardando} disabled={!motivo.trim()}>Guardar ámbito</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
