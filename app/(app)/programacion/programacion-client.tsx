'use client'

import { FormatoCovinca } from '@/components/programacion/formato-covinca'
import * as React from 'react'
import { DialogoConflicto, esConflictoDeVersion, type CampoEnConflicto } from '@/components/shared/dialogo-conflicto'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarRange, ChevronLeft, ChevronRight, Plus, Upload, Send,
  Zap, CircleCheck, Users, LayoutGrid, List, TriangleAlert,
  Pencil, Trash2, Search, X, CalendarDays, CopyPlus, Undo2, FileSpreadsheet,
  Image as ImageIcon, MessageSquareReply, Hourglass, ChevronDown,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useSession } from '@/lib/hooks/use-session'
import { useCuadrillasDelAlcance } from '@/lib/hooks/use-cuadrillas-alcance'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { GrillaSemanal, metaSemana } from '@/components/programacion/grilla-semanal'
import { InsumosSemana } from '@/components/programacion/insumos-semana'
import { SeguimientoMateriales } from '@/components/programacion/seguimiento-materiales'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { SkeletonTable } from '@/components/ui/skeleton'
import { EmptyState, Progresiva, ProgressBar } from '@/components/shared/misc'
import { Tip, Tabs, TabsList, TabsTrigger } from '@/components/ui/primitives'
import { StatCard, StatStrip } from '@/components/shared/stat-card'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { FormDialog, ConfirmDialog, type FormField } from '@/components/forms/form-dialog'
import { PLAN_ITEM_STATUS } from '@/lib/constants'
import { cn, fmtDate, fmtNumber, startOfWeek, toISODate, addDays, isoWeek, parseProgresiva, fmtProgresiva, fmtMetrado } from '@/lib/utils'
import { semanaDelContrato } from '@/lib/covinca'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import { LADOS, codigoDeLado } from '@/lib/lados'
import { FotoReferencial } from '@/components/shared/foto-referencial'
import { cabeceraContrato } from '@/lib/contrato'
import { useEstadoDeSesion } from '@/lib/hooks/use-estado-sesion'
import { ObservacionesPorProgramar } from '@/components/observaciones/observaciones-por-programar'

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export function ProgramacionClient() {
  const { service, can, crew, role, profile } = useSession()
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])
  // Ronda 7 (R7-MR-05): la semana elegida se conserva al ir a otra pantalla y volver
  // (por contrato, mientras dure la sesión); vacío = la semana de hoy.
  const [lunesSel, setLunesSel] = useEstadoDeSesion<string>(`programacion:lunes:${service.id}`, '')
  const offset = React.useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lunesSel)) return 0
    return Math.round((startOfWeek(new Date(lunesSel + 'T12:00:00')).getTime() - startOfWeek().getTime()) / (7 * 86_400_000))
  }, [lunesSel])
  const setOffset = (n: number | ((v: number) => number)) => {
    const v = typeof n === 'function' ? n(offset) : n
    setLunesSel(v === 0 ? '' : toISODate(addDays(startOfWeek(), v * 7)))
  }
  // Abierta desde el Inicio, Mi Jornada o el Centro de reportes con ?fecha=: la semana
  // de esa fecha, también si la página ya estaba abierta y solo cambia el enlace
  const fechaDeEnlace = useSearchParams().get('fecha')
  React.useEffect(() => {
    if (!fechaDeEnlace || !/^\d{4}-\d{2}-\d{2}$/.test(fechaDeEnlace)) return
    setLunesSel(toISODate(startOfWeek(new Date(fechaDeEnlace + 'T12:00:00'))))
  }, [fechaDeEnlace, setLunesSel])
  const [view, setView] = React.useState<'grilla' | 'tablero' | 'calendario' | 'lista'>('grilla')
  // Programación MR + PCI (MRPCI_01–03): Semana · Insumos · Seguimiento, con los mismos filtros
  const [seccion, setSeccion] = React.useState<'semana' | 'insumos' | 'seguimiento'>('semana')
  const [guardandoBorrador, setGuardandoBorrador] = React.useState(false)
  const [pagina, setPagina] = React.useState(0)
  const [duplicando, setDuplicando] = React.useState(false)
  const [formato, setFormato] = React.useState(false)
  const [itemForm, setItemForm] = React.useState<{ open: boolean; row?: any }>({ open: false })
  // CP-13: otro guardó la misma partida mientras se editaba
  const [conflicto, setConflicto] = React.useState<{ actual: any; borrador: any; campos: CampoEnConflicto[] } | null>(null)
  const [confirm, setConfirm] = React.useState<any>(null)
  const [q, setQ] = React.useState('')
  // CP-04: desde la ficha de «Mis cuadrillas» llega ?crew= ya elegido
  const crewDeEnlace = useSearchParams().get('crew')
  // Ronda 7 (R7-MR-05): cuadrilla y filtros también se conservan al volver
  const [crewFilter, setCrewFilter] = useEstadoDeSesion<string>(`programacion:crew:${service.id}`, crewDeEnlace || 'todas')
  React.useEffect(() => { if (crewDeEnlace) setCrewFilter(crewDeEnlace) }, [crewDeEnlace, setCrewFilter])
  // MRPCI_01: Subtramo, Sector y Origen
  const [subtramoF, setSubtramoF] = useEstadoDeSesion<string>(`programacion:subtramo:${service.id}`, 'todos')
  const [sectorF, setSectorF] = useEstadoDeSesion<string>(`programacion:sector:${service.id}`, 'todos')
  const [origenF, setOrigenF] = useEstadoDeSesion<string>(`programacion:origen:${service.id}`, 'todos')
  const [statusFilter, setStatusFilter] = useEstadoDeSesion<string>(`programacion:estado:${service.id}`, 'todos')

  const monday = React.useMemo(() => addDays(startOfWeek(), offset * 7), [offset])
  const sunday = React.useMemo(() => addDays(monday, 6), [monday])
  const weekNo = isoWeek(monday)
  // Lo que se muestra es la semana del contrato (la 01 empezó el 01/10/2026; P41)
  const semanaContrato = semanaDelContrato(toISODate(monday))
  const semanaVisible = String(semanaContrato >= 1 ? semanaContrato : weekNo).padStart(2, '0')

  const plan = useQuery({
    queryKey: ['weekly-plan', service.id, toISODate(monday)],
    queryFn: async () => {
      const { data } = await sb
        .from('weekly_plans')
        .select('*')
        .eq('service_id', service.id)
        .eq('starts_on', toISODate(monday))
        .is('deleted_at', null)
        .maybeSingle()
      return data
    },
  })

  const items = useQuery({
    queryKey: ['plan-items', service.id, toISODate(monday)],
    queryFn: async () => {
      const { data } = await sb
        .from('v_plan_items')
        .select('*')
        .eq('service_id', service.id)
        .gte('scheduled_on', toISODate(monday))
        .lte('scheduled_on', toISODate(sunday))
        .order('scheduled_on')
        .order('sort_order')
      return data ?? []
    },
  })

  // Solo las cuadrillas del alcance del rol (SUP-02): el Supervisor, las suyas
  const crews = useCuadrillasDelAlcance('id, code, name, color')

  // El jefe de cuadrilla solo ve lo suyo
  const visibleCrews = React.useMemo(() => {
    const all = crews.data ?? []
    if (role === 'jefe_cuadrilla' && crew) return all.filter((c: any) => c.id === crew.id)
    return all
  }, [crews.data, role, crew])

  const rows = React.useMemo(() => {
    let all = items.data ?? []
    if (role === 'jefe_cuadrilla' && crew) all = all.filter((r: any) => r.crew_id === crew.id)
    if (crewFilter !== 'todas') all = all.filter((r: any) => r.crew_id === crewFilter)
    if (statusFilter !== 'todos') all = all.filter((r: any) => r.status === statusFilter)
    if (subtramoF !== 'todos') all = all.filter((r: any) => r.section_code === subtramoF)
    if (sectorF !== 'todos') all = all.filter((r: any) => r.sector_code === sectorF)
    if (origenF !== 'todos') all = all.filter((r: any) => (r.origen ?? 'MR') === origenF)
    if (q) {
      const t = q.toLowerCase()
      all = all.filter((r: any) =>
        r.activity_name?.toLowerCase().includes(t) ||
        r.section_name?.toLowerCase().includes(t) ||
        r.crew_name?.toLowerCase().includes(t) ||
        r.prog_start_txt?.includes(t)
      )
    }
    return all
  }, [items.data, role, crew, crewFilter, statusFilter, q, subtramoF, sectorF, origenF])

  const catalogs = useQuery({
    queryKey: ['prog-catalogs', service.id],
    queryFn: async () => {
      const [acts, secs] = await Promise.all([
        sb.from('activities_catalog').select('id, code, name, category, color, unit_id, units(symbol)')
          .eq('service_id', service.id).eq('is_active', true).is('deleted_at', null).order('code'),
        sb.from('road_sections').select('id, code, name, prog_start_m, prog_end_m')
          .eq('service_id', service.id).is('deleted_at', null).order('code'),
      ])
      return { activities: acts.data ?? [], sections: secs.data ?? [] }
    },
    staleTime: 5 * 60_000,
  })

  const itemFields: FormField[] = [
    {
      name: 'activity_id', label: 'Actividad', type: 'select', required: true, span: 2,
      options: [
        // La actividad de la partida aunque ya no esté activa en el catálogo:
        // si no, el selector sale vacío al editarla
        ...(itemForm.row?.activity_id && !(catalogs.data?.activities ?? []).some((a: any) => a.id === itemForm.row.activity_id)
          ? [{
              value: itemForm.row.activity_id,
              label: `${itemForm.row.activity_code ?? ''} · ${itemForm.row.activity_name ?? 'Actividad'} (inactiva)`,
              color: itemForm.row.activity_color,
            }]
          : []),
        ...(catalogs.data?.activities ?? []).map((a: any) => ({
          value: a.id, label: `${a.code} · ${a.name}`, color: a.color,
        })),
      ],
    },
    {
      name: 'section_id', label: 'Tramo', type: 'select', required: true, span: 2,
      options: (catalogs.data?.sections ?? []).map((sx: any) => ({ value: sx.id, label: `${sx.code} · ${sx.name}` })),
    },
    { name: 'prog_start', label: 'Progresiva inicio', type: 'progresiva', required: true, placeholder: '12+450' },
    { name: 'prog_end', label: 'Progresiva fin', type: 'progresiva', required: true, placeholder: '15+200' },
    // El capataz necesita saber de qué lado trabaja (Elvis, video del 13/10)
    {
      name: 'lado', label: 'Lado', type: 'select', span: 2,
      options: LADOS.map((l) => ({ value: l.codigo, label: l.etiqueta })),
    },
    {
      name: 'crew_id', label: 'Cuadrilla', type: 'select',
      options: (crews.data ?? []).map((c: any) => ({ value: c.id, label: c.name, color: c.color })),
    },
    { name: 'scheduled_on', label: 'Fecha programada', type: 'date', required: true },
    // Ronda 6 (MR-01): la unidad del catálogo de la actividad elegida, junto a la Meta
    {
      name: 'target_qty', label: 'Meta', type: 'number', required: true, step: 0.01, placeholder: '3800',
      unidad: (v) => (catalogs.data?.activities ?? []).find((a: any) => a.id === v.activity_id)?.units?.symbol
        ?? (v.activity_id && v.activity_id === itemForm.row?.activity_id ? itemForm.row?.unit_symbol : null),
      hint: 'En la unidad de la actividad del catálogo.',
    },
    {
      name: 'status', label: 'Estado', type: 'select', defaultValue: 'programado',
      options: Object.entries(PLAN_ITEM_STATUS).map(([k, v]) => ({ value: k, label: v.label })),
    },
    { name: 'notes', label: 'Nota', type: 'textarea', span: 2, placeholder: 'Indicaciones para la cuadrilla…' },
  ]

  const ensurePlan = async () => {
    if (p?.id) return p.id
    const { data, error } = await sb.from('weekly_plans').insert({
      service_id: service.id,
      year: monday.getFullYear(),
      week: weekNo,
      starts_on: toISODate(monday),
      ends_on: toISODate(sunday),
      status: 'borrador',
      created_by: profile.id,
    }).select('id').single()
    // Se relanza el error tal cual —con su código— para que el aviso lo
    // pueda traducir; un Error nuevo solo con el texto lo perdía.
    if (error) throw error
    return data.id
  }

  const saveItem = async (v: any, versionBase?: number): Promise<boolean> => {
    const start = parseProgresiva(String(v.prog_start))
    const end = parseProgresiva(String(v.prog_end))
    if (start == null || end == null) { toast.error('Progresivas no válidas. Usa el formato 12+450'); return false }
    if (end <= start) { toast.error('La progresiva final debe ser mayor que la inicial'); return false }

    const act = catalogs.data?.activities.find((a: any) => a.id === v.activity_id)
    try {
      const planId = await ensurePlan()
      const payload = {
        plan_id: planId,
        service_id: service.id,
        activity_id: v.activity_id,
        section_id: v.section_id,
        crew_id: v.crew_id || null,
        scheduled_on: v.scheduled_on,
        prog_start_m: start,
        prog_end_m: end,
        target_qty: Number(v.target_qty) || 0,
        unit_id: act?.unit_id ?? null,
        status: v.status || 'programado',
        notes: v.notes || null,
        lado: v.lado || null,
      }
      const { error } = itemForm.row
        ? await sb.from('plan_items').update({ ...payload, version: versionBase ?? itemForm.row.version } as any).eq('id', itemForm.row.id)
        : await sb.from('plan_items').insert({ ...payload, created_by: profile.id })
      if (error) {
        if (itemForm.row && esConflictoDeVersion(error)) {
          // Se compara lo guardado por el otro con el borrador; el formulario sigue abierto
          const { data: actual } = await sb.from('plan_items').select('*').eq('id', itemForm.row.id).maybeSingle()
          if (actual) {
            const acts = catalogs.data?.activities ?? [], secs = catalogs.data?.sections ?? [], cs = crews.data ?? []
            const nom = (l: any[], id: any) => { const x = l.find((y: any) => y.id === id); return x ? `${x.code ?? ''} ${x.name ?? ''}`.trim() : '' }
            const a: any = actual
            setConflicto({ actual: a, borrador: v, campos: [
              { etiqueta: 'Actividad', actual: nom(acts, a.activity_id), mio: nom(acts, payload.activity_id) },
              { etiqueta: 'Tramo', actual: nom(secs, a.section_id), mio: nom(secs, payload.section_id) },
              { etiqueta: 'Cuadrilla', actual: nom(cs, a.crew_id), mio: nom(cs, payload.crew_id) },
              { etiqueta: 'Fecha', actual: a.scheduled_on ? fmtDate(a.scheduled_on) : '', mio: payload.scheduled_on ? fmtDate(payload.scheduled_on) : '' },
              { etiqueta: 'Progresiva inicial', actual: fmtProgresiva(a.prog_start_m), mio: fmtProgresiva(payload.prog_start_m) },
              { etiqueta: 'Progresiva final', actual: fmtProgresiva(a.prog_end_m), mio: fmtProgresiva(payload.prog_end_m) },
              { etiqueta: 'Meta', actual: String(Number(a.target_qty ?? 0)), mio: String(payload.target_qty) },
              { etiqueta: 'Lado', actual: a.lado ?? '', mio: payload.lado ?? '' },
              { etiqueta: 'Notas', actual: a.notes ?? '', mio: payload.notes ?? '' },
            ] })
            return false
          }
        }
        toast.error(mensajeAmigable(error)); return false
      }
      toast.success(itemForm.row ? 'Actividad actualizada' : 'Actividad programada')
      qc.invalidateQueries()
      return true
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo guardar'))
      return false
    }
  }

  const deleteItem = async (row: any) => {
    const { error } = await sb.from('plan_items')
      .update({ deleted_at: new Date().toISOString() }).eq('id', row.id)
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success('Actividad retirada de la programación')
    qc.invalidateQueries()
  }

  /**
   * El visto bueno del supervisor.
   *
   * La cuadrilla cierra la partida y ésta queda «por validar»; aceptarla o
   * devolverla es trabajo de quien no la ejecutó. La regla la impone la
   * base de datos, no esta pantalla: aquí solo se pulsa el botón.
   */
  const validar = async (row: any, aceptar: boolean, nota?: string) => {
    const { data, error } = await sb.rpc('partida_validar', {
      p_item: row.id,
      p_aceptar: aceptar,
      p_nota: nota ?? undefined,
    })
    if (error) { toast.error(mensajeAmigable(error)); return }
    toast.success(
      aceptar ? 'Partida validada' : 'Partida devuelta a campo',
      {
        description: aceptar
          ? `${row.activity_name} queda culminada y entra a la valorización.`
          : `${row.activity_name} vuelve a estar en ejecución para la cuadrilla.`,
      }
    )
    void data
    qc.invalidateQueries()
  }

  const publish = async () => {
    try {
      const planId = await ensurePlan()
      // Cada publicación es una versión; desde la segunda se pide el motivo (queda en el historial)
      let motivo: string | null = null
      if (Number((p as any)?.version_publicada ?? 0) > 0) {
        motivo = prompt(`Motivo de la versión v${Number((p as any).version_publicada) + 1} (obligatorio):`)?.trim() || null
        if (!motivo) return
      }
      const { data, error } = await sb.rpc('semana_publicar' as any, { p_plan: planId, p_motivo: motivo } as any)
      if (error) { toast.error(mensajeAmigable(error)); return }
      toast.success(`Semana publicada · versión v${(data as any).version}`, { description: 'Las cuadrillas ya la ven en sus celulares.' })
      qc.invalidateQueries()
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo publicar'))
    }
  }

  /**
   * Visto bueno del Residente (W3, cambio aprobado el 19/12/2026). El
   * Supervisor envía la semana; el Residente la aprueba, y con eso se publica,
   * o la devuelve con un comentario. Si el contrato no tiene Residente, el
   * Supervisor publica directo, como antes. La regla la impone la base.
   */
  const conResidente = useQuery({
    queryKey: ['contrato-tiene-residente', service.id],
    queryFn: async () => {
      const { data, error } = await sb.rpc('contrato_tiene_residente' as any, { p_service: service.id } as any)
      if (error) return false
      return data === true
    },
    staleTime: 5 * 60_000,
  })
  const requiereVistoBueno = role === 'supervisor' && conResidente.data === true
  const enviar = async () => {
    try {
      const planId = await ensurePlan()
      let motivo: string | null = null
      if (Number((p as any)?.version_publicada ?? 0) > 0) {
        motivo = prompt(`Motivo de la versión v${Number((p as any).version_publicada) + 1} (obligatorio):`)?.trim() || null
        if (!motivo) return
      }
      const { error } = await sb.rpc('semana_enviar' as any, { p_plan: planId, p_motivo: motivo } as any)
      if (error) { toast.error(mensajeAmigable(error)); return }
      toast.success('Enviada al Residente', { description: 'Se publica a las cuadrillas cuando dé el visto bueno.' })
      qc.invalidateQueries()
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo enviar'))
    }
  }
  const [decidiendo, setDecidiendo] = React.useState(false)
  const aprobar = async () => {
    if (!p) return
    setDecidiendo(true)
    try {
      const { data, error } = await sb.rpc('semana_aprobar' as any, { p_plan: (p as any).id } as any)
      if (error) { toast.error(mensajeAmigable(error)); return }
      toast.success(`Visto bueno dado · publicada v${(data as any)?.version ?? ''}`, { description: 'Las cuadrillas ya la ven en sus celulares.' })
      qc.invalidateQueries()
    } finally { setDecidiendo(false) }
  }
  const devolver = async () => {
    if (!p) return
    const comentario = prompt('¿Qué debe corregir el Supervisor? (obligatorio)')?.trim()
    if (!comentario) return
    setDecidiendo(true)
    try {
      const { error } = await sb.rpc('semana_devolver' as any, { p_plan: (p as any).id, p_comentario: comentario } as any)
      if (error) { toast.error(mensajeAmigable(error)); return }
      toast.success('Programación devuelta', { description: 'El Supervisor recibe tu comentario.' })
      qc.invalidateQueries()
    } finally { setDecidiendo(false) }
  }

  /**
   * Copia la semana que se está viendo a la siguiente.
   *
   * La conservación rutinaria se repite tal cual, y volver a teclear las
   * veinticuatro partidas cada lunes es donde se cuelan los errores. El
   * servidor decide qué se copia y qué no; aquí solo se cuenta el resultado.
   */
  const duplicar = async () => {
    const destino = addDays(monday, 7)
    setDuplicando(true)
    try {
      const { data, error } = await sb.rpc('duplicar_semana', {
        p_service_id: service.id,
        p_origen: toISODate(monday),
        p_destino: toISODate(destino),
      })
      if (error) { toast.error(mensajeAmigable(error)); return }
      const r = data as any
      if (r?.existentes > 0) {
        toast.warning('La semana siguiente ya tiene programación', { description: r.mensaje })
        return
      }
      toast.success(`Semana copiada al ${fmtDate(destino)}`, {
        description: r?.omitidas > 0
          ? `${r.copiadas} partidas copiadas. Se omitieron ${r.omitidas} canceladas o nacidas de un PCI.`
          : `${r.copiadas} partidas copiadas, en borrador y sin avance.`,
      })
      qc.invalidateQueries()
      setOffset((v) => v + 1)
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo duplicar la semana'))
    } finally {
      setDuplicando(false)
    }
  }

  const guardarBorrador = async () => {
    setGuardandoBorrador(true)
    try {
      const planId = await ensurePlan()
      const { data, error } = await sb.rpc('semana_guardar_borrador' as any, { p_plan: planId, p_nota: null } as any)
      if (error) { toast.error(mensajeAmigable(error)); return }
      toast.success('Borrador guardado', { description: `${(data as any).filas} actividades. No se publica a las cuadrillas hasta «Publicar semana».` })
      qc.invalidateQueries({ queryKey: ['semana-historial'] })
    } catch (e: any) {
      toast.error(mensajeAmigable(e, 'No se pudo guardar'))
    } finally { setGuardandoBorrador(false) }
  }

  const stats = React.useMemo(() => {
    // Nada de metrado total: la semana mezcla metros, metros cuadrados y
    // unidades, y sumarlos da una cifra que no significa nada. Lo que sí
    // se puede promediar es el avance de cada partida contra su propia meta.
    const avanceMedio = rows.length
      ? rows.reduce((s: number, r: any) => s + Math.min(Number(r.progress_pct ?? 0), 100), 0) / rows.length
      : 0
    return {
      items: rows.length,
      avanceMedio,
      enCurso: rows.filter((r: any) => r.status === 'en_curso').length,
      suspendidos: rows.filter((r: any) => r.status === 'suspendido').length,
      ejecutados: rows.filter((r: any) => r.status === 'ejecutado').length,
    }
  }, [rows])

  const p = plan.data
  // Insumos y Seguimiento son por cuadrilla: la del filtro (o la del jefe)
  const crewSel = role === 'jefe_cuadrilla' ? (crew?.id ?? '') : crewFilter !== 'todas' ? crewFilter : ''
  // Visor y jefe de cuadrilla solo ven «Semana»: sin pestañas de una sola opción
  const soloSemana = ['visor', 'jefe_cuadrilla'].includes(role)
  const crewNombre = (crews.data ?? []).find((c: any) => c.id === (crewSel || crewFilter))?.name ?? ''

  return (
    <>
      <PageHeader
        icon={CalendarRange}
        title="Programación MR + PCI"
        description={seccion === 'insumos' ? `Derivado de la programación semanal · Semana ${semanaVisible}`
          : seccion === 'seguimiento' ? `Seguimiento de materiales · Semana ${semanaVisible}`
          : `Semana ${semanaVisible} · operativa lun. ${fmtDate(monday)} al sáb. ${fmtDate(addDays(monday, 5))} (el calendario llega al dom. ${fmtDate(addDays(monday, 6))})${crewFilter !== 'todas' ? ' · ' + ((crews.data ?? []).find((c: any) => c.id === crewFilter)?.name ?? '') : ''}`}
        actions={
          can.manage && seccion === 'semana' && (
            <>
              {view !== 'grilla' && <ObservacionesPorProgramar lunes={toISODate(monday)} />}
              {/* Una primaria + «Guardar borrador»; lo demás en «Más acciones» */}
              <MasAcciones
                opciones={[
                  { t: 'Importar', icono: Upload, href: '/importar?kind=programacion' },
                  { t: 'Formato COVINCA', icono: FileSpreadsheet, onClick: () => setFormato(true), disabled: !rows.length },
                  { t: duplicando ? 'Duplicando semana…' : 'Duplicar semana', icono: CopyPlus, onClick: duplicar, disabled: !rows.length || duplicando },
                ]}
              />
              <Button variant="outline" onClick={guardarBorrador} loading={guardandoBorrador} disabled={!rows.length}>
                Guardar borrador
              </Button>
              {p?.status !== 'cerrado' && (p?.status !== 'publicado' || (p as any)?.cambios_sin_publicar) && (
                (p as any)?.aprobacion === 'enviada' && ['residente', 'admin'].includes(role) ? (
                  <>
                    <Button variant="outline" onClick={devolver} loading={decidiendo}>
                      <MessageSquareReply className="size-4" />
                      Devolver con comentario
                    </Button>
                    <Button variant="success" onClick={aprobar} loading={decidiendo}>
                      <CircleCheck className="size-4" />
                      Dar visto bueno
                    </Button>
                  </>
                ) : requiereVistoBueno ? (
                  (p as any)?.aprobacion === 'enviada' ? (
                    <Button variant="outline" disabled>
                      <Hourglass className="size-4" />
                      Esperando visto bueno
                    </Button>
                  ) : (
                    <Button onClick={enviar} disabled={!rows.length}>
                      <Send className="size-4" />
                      Enviar al Residente
                    </Button>
                  )
                ) : (
                  <Button onClick={publish} disabled={!rows.length}>
                    <Send className="size-4" />
                    Publicar semana
                  </Button>
                )
              )}
            </>
          )
        }
      >
        <div className={cn('flex flex-wrap items-center gap-2', soloSemana && 'pb-3 lg:pb-4')}>
          {/* Navegador de semanas */}
          <div className="bg-card border-border-strong flex h-9 items-center rounded-md border max-lg:h-11 max-sm:w-full">
            <Button variant="ghost" size="icon-sm" onClick={() => setOffset((v) => v - 1)} aria-label="Semana anterior" className="max-lg:size-11">
              <ChevronLeft className="size-4" />
            </Button>
            <div className="border-border flex h-full flex-1 items-center justify-center gap-2 border-x px-3 text-[13px] leading-4 whitespace-nowrap">
              <span className="font-semibold">Semana {semanaVisible}</span>
              <span className="text-muted-foreground tabular-nums">{fmtDate(monday)} – {fmtDate(sunday)}</span>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setOffset((v) => v + 1)} aria-label="Semana siguiente" className="max-lg:size-11">
              <ChevronRight className="size-4" />
            </Button>
          </div>

          {offset !== 0 && (
            <Button variant="ghost" size="sm" onClick={() => setOffset(0)}>
              Hoy
            </Button>
          )}

          {p && (
            <Badge variant={p.status === 'publicado' ? 'success' : p.status === 'suspendido' ? 'danger' : 'neutral'}>
              {p.status === 'suspendido' && <Zap />}
              {p.status === 'publicado' ? `Publicada v${(p as any).version_publicada ?? 1}` : p.status === 'suspendido' ? 'Suspendido por PCI' : p.status === 'cerrado' ? 'Cerrado' : 'Borrador'}
            </Badge>
          )}
          {(p as any)?.cambios_sin_publicar && <Badge variant="warning">Cambios sin publicar</Badge>}
          {(p as any)?.aprobacion === 'enviada' && <Badge variant="info"><Hourglass />Espera visto bueno del Residente</Badge>}
          {(p as any)?.aprobacion === 'devuelta' && <Badge variant="danger">Devuelta por el Residente</Badge>}
        </div>

        {/* Secciones al pie de la cabecera (el filete lo pone la cabecera) */}
        <Tabs value={seccion} onValueChange={(v) => setSeccion(v as typeof seccion)} className={cn('mt-2', soloSemana && 'hidden')}>
          <TabsList variant="underline" aria-label="Sección" className="shadow-none">
            {([['semana', 'Semana'], ['insumos', 'Insumos'], ['seguimiento', 'Seguimiento']] as const).filter(([k]) => k === 'semana' || !['visor', 'jefe_cuadrilla'].includes(role)).map(([k, t]) => (
              <TabsTrigger key={k} value={k}>{t}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </PageHeader>

      <PageBody className="space-y-4">
        {seccion === 'semana' && (p as any)?.aprobacion === 'devuelta' && (
          <div role="status" className="border-danger-border bg-danger-bg flex items-start gap-3 rounded-md border border-l-[3px] border-l-sem-rojo px-4 py-3">
            <div className="min-w-0 text-sm">
              <p className="font-semibold">El Residente devolvió la programación{(p as any).devuelta_at ? ` el ${fmtDate((p as any).devuelta_at)}` : ''}</p>
              <p className="text-text-secondary break-words">«{(p as any).devolucion_nota}»</p>
              {can.manage && <p className="text-muted-foreground mt-1 text-xs">Corrige la semana y vuelve a enviarla.</p>}
            </div>
          </div>
        )}
        {seccion === 'semana' && (p as any)?.aprobacion === 'enviada' && (
          <div role="status" className="border-info-border bg-info-bg flex items-start gap-3 rounded-md border border-l-[3px] border-l-primary px-4 py-3">
            <div className="min-w-0 text-sm">
              <p className="font-semibold">
                {['residente', 'admin'].includes(role) ? 'Esta semana espera tu visto bueno' : 'Enviada al Residente'}
                {(p as any).enviada_at ? ` · ${fmtDate((p as any).enviada_at)}` : ''}
              </p>
              <p className="text-text-secondary">
                {['residente', 'admin'].includes(role)
                  ? 'Revísala en la grilla o en el calendario. Con «Dar visto bueno» se publica a las cuadrillas; con «Devolver» el Supervisor recibe tu comentario.'
                  : 'Las cuadrillas la verán cuando el Residente dé el visto bueno.'}
                {(p as any).envio_motivo ? ` Motivo: «${(p as any).envio_motivo}».` : ''}
              </p>
            </div>
          </div>
        )}
        {/* Filtros y busqueda */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-52 sm:max-w-xs sm:flex-1">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              placeholder="Buscar actividad, tramo o progresiva..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="h-11 pl-9 lg:h-9"
            />
            {q && (
              <button
                onClick={() => setQ('')}
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center lg:size-9"
                aria-label="Limpiar busqueda"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          {role !== 'jefe_cuadrilla' && (
            <Select value={crewFilter} onValueChange={setCrewFilter}>
              <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-auto lg:min-w-44"><SelectValue placeholder="Cuadrilla" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas las cuadrillas</SelectItem>
                {(crews.data ?? []).map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {([['Subtramo', subtramoF, setSubtramoF, 'section_code', 'Todos los subtramos'], ['Sector', sectorF, setSectorF, 'sector_code', 'Todos los sectores'],
            ['Origen', origenF, setOrigenF, 'origen', 'MR + PCI']] as const).map(([et, v, fijar, campo, todos]) => (
            <Select key={et} value={v} onValueChange={fijar}>
              <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-auto lg:min-w-40" aria-label={et}><SelectValue placeholder={et} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">{todos}</SelectItem>
                {[...new Set((items.data ?? []).map((r: any) => (campo === 'origen' ? r.origen ?? 'MR' : r[campo])).filter(Boolean))].sort().map((x: any) => (
                  <SelectItem key={x} value={x}>{et === 'Sector' ? `Sector ${x}` : x}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-11 w-[calc(50%-0.25rem)] lg:h-9 lg:w-auto lg:min-w-40" aria-label="Estado"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los estados</SelectItem>
              {Object.entries(PLAN_ITEM_STATUS).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Vista de la semana: selector segmentado + conteo */}
        <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', seccion !== 'semana' && 'hidden')}>
          <Tabs value={view} onValueChange={(v) => setView(v as typeof view)} className="max-lg:w-full">
            <TabsList variant="segmented" aria-label="Vista de la semana" className="max-lg:grid max-lg:w-full max-lg:grid-cols-4">
              {[
                { k: 'grilla' as const, icon: List, label: 'Grilla semanal' },
                { k: 'tablero' as const, icon: LayoutGrid, label: 'Por cuadrilla' },
                { k: 'calendario' as const, icon: CalendarDays, label: 'Calendario' },
                { k: 'lista' as const, icon: List, label: 'Lista' },
              ].map((v) => (
                <TabsTrigger key={v.k} value={v.k} className="max-lg:px-1.5 max-lg:text-xs">
                  <v.icon className="hidden size-3.5 shrink-0 sm:block" />
                  {v.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <span className="text-muted-foreground text-xs tabular-nums lg:ml-auto">
            {fmtNumber(rows.length)} de {fmtNumber(items.data?.length ?? 0)} actividades programadas (cada día cuenta)
          </span>
        </div>

        {/* Resumen de la semana */}
        <StatStrip movil={2} className={cn((seccion !== 'semana' || view === 'grilla') && 'hidden')}>
          <StatCard label="Actividades programadas" value={fmtNumber(stats.items)} hint={`${stats.ejecutados} ejecutadas`} />
          <StatCard label="Avance medio" value={`${stats.avanceMedio.toFixed(1)}%`} hint="promedio por partida" />
          <StatCard label="En ejecución" value={fmtNumber(stats.enCurso)} hint={stats.enCurso ? 'empezadas y sin cerrar' : 'ninguna empezada'} />
          <StatCard label="No ejecutadas" value={fmtNumber(stats.suspendidos)} hint={stats.suspendidos ? 'por impedimento o por un PCI' : 'ninguna'} tone={stats.suspendidos > 0 ? 'danger' : 'default'} />
        </StatStrip>

        {seccion === 'insumos' ? (
          <InsumosSemana plan={p} crewId={crewSel} crewNombre={crewNombre} semana={semanaVisible} rows={items.data ?? []} canEdit={can.manage} />
        ) : seccion === 'seguimiento' ? (
          <SeguimientoMateriales serviceId={service.id} crewId={crewSel} crewNombre={crewNombre} desde={monday} hasta={sunday}
            semana={semanaVisible} canEdit={['admin', 'supervisor', 'residente'].includes(role)} />
        ) : items.isLoading ? (
          <SkeletonTable rows={8} cols={6} />
        ) : view === 'grilla' ? (
          <GrillaSemanal rows={rows} monday={monday} semana={semanaVisible} plan={p} cuadrilla={crewNombre}
            canEdit={can.manage} onEdit={(row) => setItemForm({ open: true, row })} onAgregar={() => setItemForm({ open: true })}
            onInsumos={() => setSeccion('insumos')}
            meta={metaSemana({ semana: semanaVisible, cuadrilla: crewNombre, fecha: monday, subtramo: subtramoF !== 'todos' ? subtramoF : undefined, contrato: cabeceraContrato(service) })} />
        ) : !rows.length ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState
                icon={CalendarRange}
                title="Sin programación para esta semana"
                description={can.manage ? 'Importa el Excel de programación o crea las actividades manualmente.' : 'El supervisor aún no ha publicado la programación de esta semana.'}
                action={can.manage && <Button asChild><Link href="/importar?kind=programacion"><Upload className="size-4" />Importar programación</Link></Button>}
              />
            </CardContent>
          </Card>
        ) : view === 'tablero' ? (
          <BoardView
            rows={rows}
            crews={visibleCrews}
            monday={monday}
            canEdit={can.manage}
            onEdit={(row) => setItemForm({ open: true, row })}
          />
        ) : view === 'calendario' ? (
          <CalendarView
            rows={rows}
            monday={monday}
            canEdit={can.manage}
            onEdit={(row) => setItemForm({ open: true, row })}
          />
        ) : (
          <ListView
            rows={rows}
            pagina={pagina}
            onPagina={setPagina}
            canEdit={can.manage}
            onValidar={can.manage ? validar : undefined}
            onEdit={(row) => setItemForm({ open: true, row })}
            onDelete={(row) => setConfirm({
              title: 'Retirar ' + row.activity_name + ' de la programacion?',
              description: row.section_name + ' - ' + row.prog_start_txt + ' - ' + fmtDate(row.scheduled_on) + '. El avance ya registrado en campo se conserva.',
              action: () => deleteItem(row),
            })}
          />
        )}
      </PageBody>

      <DialogoConflicto
        abierto={!!conflicto}
        campos={conflicto?.campos ?? []}
        version={conflicto?.actual?.version}
        alCerrar={() => setConflicto(null)}
        alRecargar={() => { setConflicto(null); setItemForm({ open: false }); qc.invalidateQueries({ queryKey: ['plan-items'] }); toast.info('Se recargó la versión guardada; tu borrador se descartó.') }}
        alSobrescribir={async () => {
          if (!conflicto) return
          const ok = await saveItem(conflicto.borrador, conflicto.actual.version)
          setConflicto(null)
          if (ok) setItemForm({ open: false })
        }}
      />
      <FormDialog
        open={itemForm.open}
        onOpenChange={(v) => setItemForm({ open: v, row: v ? itemForm.row : undefined })}
        title={itemForm.row ? 'Editar actividad programada' : 'Programar actividad'}
        description={'Semana ' + semanaVisible + ' - del ' + fmtDate(monday) + ' al ' + fmtDate(sunday) + '. La cuadrilla la vera en su celular al publicar.'}
        fields={itemFields}
        initial={itemForm.row ? {
          ...itemForm.row,
          prog_start: fmtProgresiva(itemForm.row.prog_start_m),
          prog_end: fmtProgresiva(itemForm.row.prog_end_m),
        } : { scheduled_on: toISODate(monday) }}
        submitLabel={itemForm.row ? 'Guardar cambios' : 'Programar'}
        onSubmit={(v) => saveItem(v)}
        footerNote={itemForm.row ? (
          <div className="space-y-3">
            <AvanceDiario itemId={itemForm.row.id} unidad={itemForm.row.unit_symbol} meta={Number(itemForm.row.target_qty) || 0} />
            <FotoReferencial
              tabla="plan_items"
              id={itemForm.row.id}
              ruta={itemForm.row.foto_referencia_path}
              puedeEditar={can.manage}
            />
          </div>
        ) : 'Al guardar la partida podrás cargar su foto referencial (Editar).'}
      />

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={() => setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.description}
        confirmLabel="Si, retirar"
        onConfirm={async () => { await confirm?.action?.() }}
      />
      <FormatoCovinca
        open={formato}
        onClose={() => setFormato(false)}
        plan={p}
        lunes={toISODate(monday)}
        cuadrillas={visibleCrews}
        asegurarPlan={ensurePlan}
      />
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function BoardView({
  rows, crews, monday, canEdit, onEdit,
}: {
  rows: any[]; crews: any[]; monday: Date
  canEdit?: boolean; onEdit?: (row: any) => void
}) {
  const days = Array.from({ length: 6 }, (_, i) => addDays(monday, i))
  const today = toISODate(new Date())

  return (
    <>
    <AgendaMovil rows={rows} days={days} canEdit={canEdit} onEdit={onEdit} porCuadrilla={crews} />
    <div className="hidden overflow-x-auto pb-2 lg:block">
      <div className="min-w-[900px]">
        {/* Cabecera de días */}
        <div className="grid gap-2" style={{ gridTemplateColumns: `160px repeat(${days.length}, minmax(0,1fr))` }}>
          <div />
          {days.map((d) => {
            const iso = toISODate(d)
            const isToday = iso === today
            return (
              <div
                key={iso}
                className={cn(
                  'rounded-md border px-2 py-2 text-center',
                  isToday ? 'border-info-border bg-info-bg' : 'border-border bg-surface-subtle'
                )}
              >
                <div className={cn('text-[13px] font-semibold', isToday && 'text-primary')}>
                  {DIAS[d.getDay() === 0 ? 6 : d.getDay() - 1].slice(0, 3)}
                </div>
                <div className={cn('text-muted-foreground text-xs tabular-nums', isToday && 'text-primary font-semibold')}>
                  {d.getDate()}/{String(d.getMonth() + 1).padStart(2, '0')}
                </div>
              </div>
            )
          })}
        </div>

        {/* Filas por cuadrilla */}
        <div className="mt-2 space-y-2">
          {crews.map((c: any) => (
            <div
              key={c.id}
              className="grid gap-2"
              style={{ gridTemplateColumns: `160px repeat(${days.length}, minmax(0,1fr))` }}
            >
              <div className="bg-card flex items-center gap-2 rounded-md border border-border px-3 py-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold leading-tight">{c.code}</span>
                  <span className="text-muted-foreground block truncate text-xs leading-tight">
                    {c.name.replace(/^Cuadrilla \w+ · /, '')}
                  </span>
                </span>
              </div>

              {days.map((d) => {
                const iso = toISODate(d)
                const cell = rows.filter((r) => r.crew_id === c.id && r.scheduled_on === iso)
                return (
                  <div key={iso} className="bg-surface-subtle min-h-[76px] space-y-1.5 rounded-md p-1.5">
                    {cell.map((r) => (
                      <PlanChip key={r.id} item={r} canEdit={canEdit} onEdit={onEdit} />
                    ))}
                  </div>
                )
              })}
            </div>
          ))}

          {/* Sin cuadrilla asignada */}
          {rows.some((r) => !r.crew_id) && (
            <div className="grid gap-2" style={{ gridTemplateColumns: `160px repeat(${days.length}, minmax(0,1fr))` }}>
              <div className="bg-card flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2">
                <Users className="text-muted-foreground size-3.5" />
                <span className="text-muted-foreground text-xs">Sin asignar</span>
              </div>
              {days.map((d) => {
                const iso = toISODate(d)
                const cell = rows.filter((r) => !r.crew_id && r.scheduled_on === iso)
                return (
                  <div key={iso} className="bg-surface-subtle min-h-[76px] space-y-1.5 rounded-md p-1.5">
                    {cell.map((r) => <PlanChip key={r.id} item={r} canEdit={canEdit} onEdit={onEdit} />)}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  )
}

/**
 * Celular y tableta: la semana como agenda, un día debajo del otro (lunes a
 * sábado; el domingo solo si tiene partidas). Mismas partidas y misma acción
 * de editar que la grilla de escritorio.
 */
function AgendaMovil({ rows, days, canEdit, onEdit, porCuadrilla }: {
  rows: any[]; days: Date[]; canEdit?: boolean; onEdit?: (row: any) => void; porCuadrilla?: any[]
}) {
  const today = toISODate(new Date())
  const crewDe = (id: string | null) => (porCuadrilla ?? []).find((c: any) => c.id === id)
  return (
    <div className="space-y-3 lg:hidden">
      {days.map((d, i) => {
        const iso = toISODate(d)
        const delDia = rows.filter((r) => r.scheduled_on === iso && (!porCuadrilla || !r.crew_id || crewDe(r.crew_id)))
        if (i === 6 && !delDia.length) return null
        const esHoy = iso === today
        const grupos = porCuadrilla
          ? [...porCuadrilla.map((c: any) => ({ c, filas: delDia.filter((r) => r.crew_id === c.id) })), { c: null, filas: delDia.filter((r) => !r.crew_id) }].filter((g) => g.filas.length)
          : [{ c: null, filas: delDia }]
        return (
          <section key={iso} aria-label={`${DIAS[i]} ${fmtDate(d)}`} className={cn('bg-card overflow-hidden rounded-lg border', esHoy ? 'border-info-border' : 'border-border')}>
            <header className={cn('flex items-center gap-3 px-3.5 py-2.5', esHoy ? 'bg-info-bg' : 'bg-surface-subtle', 'border-border border-b')}>
              <span className={cn('flex size-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border', esHoy ? 'border-primary bg-card text-primary' : 'bg-card border-border')}>
                <span className="text-xs leading-none font-medium">{DIAS[i].slice(0, 3)}</span>
                <span className="text-base leading-none font-semibold tabular-nums">{d.getDate()}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{DIAS[i]}{esHoy ? ' · hoy' : ''}</span>
                <span className="text-muted-foreground block text-xs">
                  {delDia.length === 0 ? 'Sin partidas' : `${delDia.length} ${delDia.length === 1 ? 'partida' : 'partidas'}`}
                </span>
              </span>
            </header>
            {delDia.length > 0 && (
              <div className="space-y-2.5 p-2.5">
                {grupos.map((g, k) => (
                  <div key={g.c?.id ?? 'sin-' + k} className="space-y-1.5">
                    {porCuadrilla && (
                      <p className="text-muted-foreground flex items-center gap-1.5 px-1 text-xs font-semibold">
                        {g.c ? <span className="size-2 rounded-full" style={{ background: g.c.color }} /> : <Users className="size-3.5" />}
                        {g.c ? g.c.code : 'Sin asignar'}
                      </p>
                    )}
                    {g.filas.map((r: any) => <PlanChip key={r.id} item={r} canEdit={canEdit} onEdit={onEdit} />)}
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

function PlanChip({ item, canEdit, onEdit }: { item: any; canEdit?: boolean; onEdit?: (row: any) => void }) {
  const st = PLAN_ITEM_STATUS[item.status as keyof typeof PLAN_ITEM_STATUS]
  const pct = Number(item.progress_pct ?? 0)
  const suspended = item.status === 'suspendido'
  const fromPci = !!item.pci_code && !suspended

  return (
    <Tip
      label={
        <span className="block max-w-56">
          <span className="block font-semibold">{item.activity_name}</span>
          <span className="block">{item.section_name}</span>
          <span className="block">{item.prog_start_txt} → {item.prog_end_txt} · {item.lado ? 'lado ' + codigoDeLado(item.lado) : 'lado sin indicar'}</span>
          <span className="block">
            Meta {fmtMetrado(item.target_qty)} {item.unit_symbol} · Avance {fmtMetrado(item.executed_qty)}
            {' · '}Saldo {fmtMetrado(Math.max(Number(item.target_qty ?? 0) - Number(item.executed_qty ?? 0), 0))}
          </span>
          {item.pci_code && <span className="block">Origen: <span className="font-mono">{item.pci_code}</span></span>}
        </span>
      }
    >
      <div
        onClick={() => canEdit && onEdit?.(item)}
        role={canEdit ? 'button' : undefined}
        tabIndex={canEdit ? 0 : undefined}
        onKeyDown={(e) => { if (canEdit && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onEdit?.(item) } }}
        className={cn(
          'group min-h-11 rounded-md border border-l-[3px] border-border bg-card px-2.5 py-2 transition-colors duration-150',
          canEdit ? 'hover:bg-surface-subtle hover:border-border-strong cursor-pointer' : 'cursor-default',
          suspended && 'opacity-70'
        )}
        style={{ borderLeftColor: item.activity_color ?? 'var(--primary)' }}
      >
        <p className="line-clamp-2 text-xs leading-4 font-medium">
          {item.activity_name}
        </p>
        <p className="text-muted-foreground truncate text-xs leading-tight">
          {item.section_code} · {item.prog_start_txt}{item.crew_name ? <span className="lg:hidden"> · {String(item.crew_name).replace(/^Cuadrilla /, '')}</span> : null}
        </p>
        <div className="mt-1 flex items-center gap-1">
          {suspended ? (
            <Badge variant="danger">
              <Zap />
              Suspendida
            </Badge>
          ) : fromPci ? (
            <Badge variant="outline" className="max-w-full truncate font-mono">{item.pci_code}</Badge>
          ) : (
            <span className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
              <span
                className={cn('block h-full rounded-full', pct >= 100 ? 'bg-success' : 'bg-primary')}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </span>
          )}
          {!suspended && !fromPci && (
            <span className="text-muted-foreground text-xs tabular-nums">{pct.toFixed(0)}%</span>
          )}
        </div>
      </div>
    </Tip>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
const POR_PAGINA = 50

/** Estado de la partida → tono del Badge (solo estados reales llevan color) */
const VARIANTE_PLAN: Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  programado: 'neutral', en_curso: 'info', por_validar: 'info', ejecutado: 'success',
  suspendido: 'danger', reprogramado: 'warning', cancelado: 'neutral',
}

function ListView({
  rows, pagina, onPagina, canEdit, onEdit, onDelete, onValidar,
}: {
  rows: any[]
  pagina: number
  onPagina: (n: number) => void
  canEdit?: boolean
  onEdit?: (row: any) => void
  onDelete?: (row: any) => void
  onValidar?: (row: any, aceptar: boolean) => void
}) {
  // Una semana suele caber de sobra, pero al reprogramar un PCI entran
  // doscientas partidas de golpe y la tabla se vuelve un rollo de papel
  const paginas = Math.max(1, Math.ceil(rows.length / POR_PAGINA))
  const actual = Math.min(pagina, paginas - 1)
  const visibles = rows.slice(actual * POR_PAGINA, actual * POR_PAGINA + POR_PAGINA)

  return (
    <Card className="overflow-hidden">
      {/* Celular y tableta: una tarjeta por partida, con las mismas acciones */}
      <ul className="divide-y divide-border lg:hidden">
        {visibles.map((r) => {
          const st = PLAN_ITEM_STATUS[r.status as keyof typeof PLAN_ITEM_STATUS]
          return (
            <li key={r.id} className="space-y-1.5 px-3.5 py-3 text-[13px]">
              <div className="flex items-start gap-2">
                <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: r.activity_color }} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{r.activity_name}</p>
                  <p className="text-muted-foreground text-xs">{fmtDate(r.scheduled_on)} · {r.crew_name ? r.crew_name.replace(/^Cuadrilla /, '') : 'Sin asignar'}</p>
                </div>
                <Badge variant={VARIANTE_PLAN[r.status] ?? 'neutral'} className={cn('shrink-0', r.status === 'cancelado' && 'line-through')}>
                  {r.status === 'suspendido' && <Zap />}
                  {st.label}
                </Badge>
              </div>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                <span>{r.section_name}</span>
                <Progresiva from={r.prog_start_m} to={r.prog_end_m} className="text-xs" />
                <span>{r.lado ? 'Lado ' + codigoDeLado(r.lado) : 'Lado sin indicar'}</span>
                {r.pci_code && <span className="font-mono">· {r.pci_code}</span>}
              </p>
              {r.impedimento && <p className="text-observado-ink text-xs">{r.impedimento}</p>}
              <div className="flex items-center gap-3">
                <span className="shrink-0 text-xs tabular-nums">Meta {fmtMetrado(r.target_qty)} <span className="text-muted-foreground">{r.unit_symbol}</span></span>
                <ProgressBar value={Number(r.progress_pct ?? 0)} showValue className="min-w-0 flex-1" />
              </div>
              {canEdit && (
                <div className="flex flex-wrap justify-end gap-1">
                  {r.status === 'por_validar' && onValidar && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => onValidar(r, true)}><CircleCheck className="text-success size-4" />Validar</Button>
                      <Button variant="ghost" size="sm" onClick={() => onValidar(r, false)}><Undo2 className="text-warning size-4" />Devolver</Button>
                    </>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label="Editar" onClick={() => onEdit?.(r)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Retirar de la programacion" onClick={() => onDelete?.(r)}><Trash2 className="text-destructive size-4" /></Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <Table className="text-[13px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {['Fecha', 'Actividad', 'Tramo / progresiva', 'Cuadrilla', 'Meta', 'Avance', 'Estado', ''].map((h) => (
                <TableHead key={h} className={cn(h === 'Meta' && 'text-right')}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.map((r) => {
              const st = PLAN_ITEM_STATUS[r.status as keyof typeof PLAN_ITEM_STATUS]
              return (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap tabular-nums">{fmtDate(r.scheduled_on)}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: r.activity_color }} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.activity_name}</span>
                        <span className="text-muted-foreground block text-xs">{r.activity_category}</span>
                      </span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="block">{r.section_name}</span>
                    <Progresiva from={r.prog_start_m} to={r.prog_end_m} className="text-xs text-muted-foreground" />
                    <span className="text-muted-foreground flex items-center gap-1 text-xs">
                      {r.lado ? 'Lado ' + codigoDeLado(r.lado) : 'Lado sin indicar'}
                      {r.foto_referencia_path && (
                        <Tip label="Tiene foto referencial"><ImageIcon className="size-3" /></Tip>
                      )}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {r.crew_name ? (
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full" style={{ background: r.crew_color }} />
                        {r.crew_name.replace(/^Cuadrilla /, '')}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Sin asignar</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {fmtMetrado(r.target_qty)} <span className="text-muted-foreground">{r.unit_symbol}</span>
                  </TableCell>
                  <TableCell className="w-32">
                    <ProgressBar value={Number(r.progress_pct ?? 0)} showValue />
                  </TableCell>
                  <TableCell>
                    <Badge variant={VARIANTE_PLAN[r.status] ?? 'neutral'} className={cn(r.status === 'cancelado' && 'line-through')}>
                      {r.status === 'suspendido' && <Zap />}
                      {st.label}
                    </Badge>
                    {r.pci_code && (
                      <span className="text-muted-foreground mt-0.5 block font-mono text-xs">{r.pci_code}</span>
                    )}
                    {/* Una partida observada sin decir por qué obliga a
                        llamar por radio para enterarse */}
                    {r.impedimento && (
                      <span className="text-muted-foreground mt-0.5 block max-w-[220px] truncate text-xs" title={r.impedimento}>
                        {r.impedimento}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {canEdit && (
                      <span className="flex justify-end gap-1">
                        {/* Solo aparece cuando la cuadrilla ya cerró: validar
                            antes de que termine no significaría nada */}
                        {r.status === 'por_validar' && onValidar && (
                          <>
                            <Tip label="Validar: la doy por culminada">
                              <Button variant="ghost" size="icon-sm" onClick={() => onValidar(r, true)}>
                                <CircleCheck className="text-success size-3.5" />
                              </Button>
                            </Tip>
                            <Tip label="Devolver a campo">
                              <Button variant="ghost" size="icon-sm" onClick={() => onValidar(r, false)}>
                                <Undo2 className="text-warning size-3.5" />
                              </Button>
                            </Tip>
                          </>
                        )}
                        <Tip label="Editar">
                          <Button variant="ghost" size="icon-sm" onClick={() => onEdit?.(r)}>
                            <Pencil className="size-3.5" />
                          </Button>
                        </Tip>
                        <Tip label="Retirar de la programacion">
                          <Button variant="ghost" size="icon-sm" onClick={() => onDelete?.(r)}>
                            <Trash2 className="text-destructive size-3.5" />
                          </Button>
                        </Tip>
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {paginas > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2.5">
          <span className="text-muted-foreground text-xs tabular-nums">
            {actual * POR_PAGINA + 1}–{actual * POR_PAGINA + visibles.length} de {rows.length} partidas
          </span>
          <span className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPagina(actual - 1)}
              disabled={actual === 0}
            >
              <ChevronLeft className="size-3.5" />
              Anterior
            </Button>
            <span className="text-muted-foreground px-2 text-xs tabular-nums">
              {actual + 1} / {paginas}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPagina(actual + 1)}
              disabled={actual >= paginas - 1}
            >
              Siguiente
              <ChevronRight className="size-3.5" />
            </Button>
          </span>
        </div>
      )}
    </Card>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
/**
 * La semana como calendario: un día por columna, sin separar por cuadrilla.
 *
 * Responde a otra pregunta que el tablero: no «qué hace cada cuadrilla»
 * sino «qué carga tiene el jueves». Por eso cada columna lleva su total de
 * partidas y de metrado.
 */
function CalendarView({
  rows, monday, canEdit, onEdit,
}: {
  rows: any[]; monday: Date
  canEdit?: boolean; onEdit?: (row: any) => void
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const today = toISODate(new Date())

  return (
    <>
    <AgendaMovil rows={rows} days={days} canEdit={canEdit} onEdit={onEdit} />
    <div className="hidden overflow-x-auto pb-2 lg:block">
      <div className="grid min-w-[1000px] gap-2" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))` }}>
        {days.map((d) => {
          const iso = toISODate(d)
          const esHoy = iso === today
          const delDia = rows.filter((r) => r.scheduled_on === iso)
          // Sin metrado total del día: las partidas se miden en metros,
          // metros cuadrados y unidades, y sumarlas daría una cifra falsa
          const cuadrillas = new Set(delDia.map((r) => r.crew_id).filter(Boolean)).size

          return (
            <div key={iso} className="flex min-w-0 flex-col">
              <div
                className={cn(
                  'rounded-t-md border px-2 py-2 text-center',
                  esHoy ? 'border-info-border bg-info-bg' : 'border-border bg-surface-subtle'
                )}
              >
                <div className={cn('text-[13px] font-semibold', esHoy && 'text-primary')}>
                  {DIAS[d.getDay() === 0 ? 6 : d.getDay() - 1].slice(0, 3)}
                </div>
                <div className={cn('text-muted-foreground text-xs tabular-nums', esHoy && 'text-primary font-semibold')}>
                  {d.getDate()}/{String(d.getMonth() + 1).padStart(2, '0')}
                </div>
                <div className="text-muted-foreground mt-1 text-xs leading-tight tabular-nums">
                  {delDia.length === 0
                    ? 'Sin partidas'
                    : `${delDia.length} ${delDia.length === 1 ? 'partida' : 'partidas'}` +
                      (cuadrillas > 0 ? ` · ${cuadrillas} ${cuadrillas === 1 ? 'cuadrilla' : 'cuadrillas'}` : '')}
                </div>
              </div>

              <div className="bg-surface-subtle min-h-[220px] flex-1 space-y-1.5 rounded-b-md p-1.5">
                {delDia.map((r) => (
                  <PlanChip key={r.id} item={r} canEdit={canEdit} onEdit={onEdit} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
    </>
  )
}

/**
 * El avance día por día de una partida (CASO 12): ejecutado del día,
 * acumulado, saldo y porcentaje. Cada registro cuenta una vez.
 */
function AvanceDiario({ itemId, unidad, meta }: { itemId: string; unidad?: string | null; meta: number }) {
  const sb = React.useMemo(() => createClient(), [])
  const q = useQuery({
    queryKey: ['avance-diario', itemId],
    queryFn: async () => {
      const { data, error } = await sb.rpc('avance_diario_partida', { p_plan_item: itemId } as any)
      if (error) throw error
      return ((data ?? []) as unknown) as {
        dia: string; ejecutado: number; acumulado: number; saldo: number; exceso: number; pct: number | null
        borrador?: number; por_validar?: number; validado?: number; validado_acumulado?: number; pct_validado?: number | null
      }[]
    },
  })
  const filas = q.data ?? []
  const u = unidad ? ` ${unidad}` : ''
  return (
    <div className="text-foreground">
      {/* Ronda 7 (R7-MR-04): la meta con su precisión (0,65 m³, no 0,7) */}
      <p className="mb-1 text-xs font-semibold">Avance diario · meta {fmtMetrado(meta)}{u}</p>
      {!filas.length ? (
        <p className="text-xs">Todavía sin avance registrado.</p>
      ) : (
        <>
        {/* Ronda 7 (R7-MR-03): registrado (cualquier estado del parte) y validado, por separado */}
        <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-xs tabular-nums [&_td]:px-1 [&_th]:px-1 [&_th]:whitespace-nowrap">
          <thead className="text-muted-foreground">
            <tr><th className="text-left font-medium">Día</th><th className="text-right font-medium">Registrado</th><th className="text-left font-medium">Estado</th><th className="text-right font-medium">Validado acum.</th><th className="text-right font-medium">Saldo registrado</th><th className="text-right font-medium">% validado</th></tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.dia} className="border-border border-t">
                <td>{fmtDate(f.dia)}</td>
                <td className="text-right">{fmtMetrado(Number(f.ejecutado))}{u}</td>
                <td className="text-muted-foreground">{[
                  Number(f.borrador) > 0 && `borrador ${fmtMetrado(Number(f.borrador))}`,
                  Number(f.por_validar) > 0 && `por validar ${fmtMetrado(Number(f.por_validar))}`,
                  Number(f.validado) > 0 && `validado ${fmtMetrado(Number(f.validado))}`,
                ].filter(Boolean).join(' · ') || '—'}</td>
                <td className="text-right">{fmtMetrado(Number(f.validado_acumulado ?? 0))}{u}</td>
                <td className="text-right">{Number(f.exceso) > 0 ? `+${fmtMetrado(Number(f.exceso))}${u} exceso` : `${fmtMetrado(Number(f.saldo))}${u}`}</td>
                <td className="text-right">{f.pct_validado != null ? `${fmtNumber(Number(f.pct_validado), 1)} %` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">Registrado incluye borradores y partes por validar; el % cuenta solo lo validado. Acumulado registrado: {fmtMetrado(Number(filas[filas.length - 1].acumulado))}{u}.</p>
        </>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
/** «Más acciones»: las acciones secundarias de la cabecera en un menú */
function MasAcciones({ opciones }: {
  opciones: { t: string; icono?: React.ComponentType<{ className?: string }>; href?: string; onClick?: () => void; disabled?: boolean }[]
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button variant="outline">
          Más acciones
          <ChevronDown className="size-4" />
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="bg-popover text-popover-foreground shadow-overlay border-border z-50 min-w-52 rounded-md border p-1 text-sm">
          {opciones.map((o) => {
            const I = o.icono
            const contenido = <>{I && <I className="text-muted-foreground size-4" />}{o.t}</>
            return (
              <Menu.Item key={o.t} asChild={!!o.href && !o.disabled} disabled={o.disabled} onSelect={o.onClick}
                className="data-[highlighted]:bg-surface-subtle flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-2.5 outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 max-lg:min-h-11">
                {o.href && !o.disabled ? <Link href={o.href}>{contenido}</Link> : <span className="flex items-center gap-2">{contenido}</span>}
              </Menu.Item>
            )
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
