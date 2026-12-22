import type { LucideIcon } from 'lucide-react'
import {
  LayoutDashboard,
  Wallet, CalendarRange, TriangleAlert, HardHat, MapPinned,
  Boxes, Package, PackageCheck, CalendarClock, ShieldCheck, FileBarChart, Upload, Settings, Map, FolderOpen, Bell, FileSignature, History,
  ClipboardList, Camera, BarChart3, RefreshCw, Users, Layers, MessageSquareWarning, BellRing, ClipboardCheck, UserCheck, Handshake, Truck,
} from 'lucide-react'

export type Role = 'admin' | 'supervisor' | 'residente' | 'jefe_cuadrilla' | 'ing_seguridad' | 'visor'

export const ROLES: Record<Role, {
  label: string
  short: string
  /** Como lo llama el cliente en su operación diaria */
  alias: string
  description: string
  color: string
}> = {
  admin: {
    label: 'Administrador',
    short: 'Admin',
    alias: 'Administración del contrato',
    description: 'Control total del sistema, servicios, usuarios y configuración',
    color: 'oklch(0.47 0.19 264)',
  },
  supervisor: {
    label: 'Supervisor',
    short: 'Supervisor',
    alias: 'Supervisor de campo',
    description: 'Valida partes, programa, gestiona PCIs y emite reportes de sus cuadrillas',
    color: 'oklch(0.62 0.14 235)',
  },
  // Elvis, P17: el coordinador, jefe inmediato de los supervisores
  residente: {
    label: 'Residente',
    short: 'Residente',
    alias: 'Ing. residente · coordinador',
    description: 'Coordina a los supervisores: lo mismo que ellos, en todas las cuadrillas',
    color: 'oklch(0.5 0.16 290)',
  },
  jefe_cuadrilla: {
    label: 'Jefe de cuadrilla',
    short: 'Cuadrilla',
    alias: 'Capataz',
    description: 'Registra ejecución en campo, evidencias y SSOMA. Modo offline',
    color: 'oklch(0.72 0.16 74)',
  },
  ing_seguridad: {
    label: 'Ing. de seguridad',
    short: 'SSOMA',
    alias: 'Ingeniero SSOMA',
    description: 'Gestiona charlas, checklists, ATS/IPERC y cumplimiento SSOMA',
    color: 'oklch(0.6 0.15 152)',
  },
  visor: {
    label: 'Visor',
    short: 'Visor',
    alias: 'Visor COVINCA',
    description: 'Consulta y da conformidad u observa ítems PCI y fotos. No ve la caja',
    color: 'oklch(0.55 0.02 258)',
  },
}

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  roles: Role[]
  module?: string
  field?: boolean   // visible en la barra inferior del modo campo
  badge?: 'pci' | 'sync' | 'partes' | 'alertas'
  /** Cuando el rótulo cambia según quién mira */
  labelPorRol?: Partial<Record<Role, string>>
}

/**
 * El menú, con los nombres que usa cada rol.
 *
 * El Jefe de Cuadrilla no llama «Campo» al reporte diario ni «Caja chica» a
 * su caja: la especificación nombra sus apartados uno por uno, y esos son
 * los nombres que la cuadrilla reconoce. Cuando el rótulo cambia según
 * quién mira, se declara en `labelPorRol`.
 */
export const NAV: NavItem[] = [
  { href: '/dashboard',    label: 'Dashboard',     labelPorRol: { jefe_cuadrilla: 'Inicio' },
    icon: LayoutDashboard, roles: ['admin','supervisor','residente','ing_seguridad','visor','jefe_cuadrilla'] },
  { href: '/jornada',      label: 'Mi jornada',    icon: ClipboardList,
    roles: ['jefe_cuadrilla'], module: 'campo' },
  // Matriz de funciones (Elvis, 14/11): SSOMA consulta la programación y el reporte diario
  { href: '/programacion', label: 'Programación',  icon: CalendarRange,
    roles: ['admin','supervisor','residente','jefe_cuadrilla','visor','ing_seguridad'], module: 'programacion', field: true },
  { href: '/pci',          label: 'PCIs',          icon: TriangleAlert,
    roles: ['admin','supervisor','residente','jefe_cuadrilla','visor'], module: 'pci', field: true, badge: 'pci' },
  { href: '/campo',        label: 'Campo',
    labelPorRol: { jefe_cuadrilla: 'Reporte diario', visor: 'Ejecución / Campo', admin: 'Reportes diarios' },
    icon: HardHat, roles: ['admin','supervisor','residente','jefe_cuadrilla','visor','ing_seguridad'], module: 'campo', field: true, badge: 'sync' },
  { href: '/caja',         label: 'Caja chica',    labelPorRol: { jefe_cuadrilla: 'Registro de gastos / Mi caja' },
    icon: Wallet, roles: ['admin','supervisor','residente','jefe_cuadrilla'], module: 'caja' },
  // Regla 1.2: pedir materiales no es tarea del Jefe de Cuadrilla, así que
  // el apartado no figura en su menú (la base tampoco le deja crear pedidos).
  // El Visor COVINCA no ve materiales: almacén y costos son internos (CASO 29)
  { href: '/materiales',   label: 'Materiales',
    labelPorRol: { admin: 'Materiales / Insumos' },
    icon: Package, roles: ['admin','supervisor','residente'], module: 'materiales' },
  { href: '/evidencias',   label: 'Fotos / Evidencias',
    labelPorRol: { visor: 'Fotografías', ing_seguridad: 'Evidencias SSOMA' },
    icon: Camera, roles: ['admin','supervisor','residente','ing_seguridad','jefe_cuadrilla','visor'], module: 'campo' },
  { href: '/avance',       label: 'Mi avance',     icon: BarChart3,
    roles: ['jefe_cuadrilla'], module: 'campo' },
  { href: '/sincronizacion', label: 'Sincronización', icon: RefreshCw,
    roles: ['jefe_cuadrilla', 'supervisor', 'residente', 'admin', 'ing_seguridad'], badge: 'sync' },
  { href: '/alertas',      label: 'Alertas',       icon: Bell,
    roles: ['admin','supervisor','residente','ing_seguridad'], badge: 'alertas' },
  { href: '/mapa',         label: 'Mapa',          icon: Map,
    roles: ['admin','supervisor','residente','ing_seguridad','visor'], module: 'mapa' },
  { href: '/inventario',   label: 'Inventario',    labelPorRol: { admin: 'Inventario / Vehículos' },
    icon: Boxes, roles: ['admin','supervisor','residente','visor','ing_seguridad'], module: 'inventario' },
  // SSOMA registra observaciones de seguridad (SST); el Visor solo consulta
  { href: '/observaciones', label: 'Observaciones', icon: TriangleAlert,
    roles: ['admin','supervisor','residente','visor','ing_seguridad'], module: 'inventario' },
  // SSOMA interno: no es del Visor COVINCA (CASO 29)
  { href: '/ssoma',        label: 'SSOMA',         icon: ShieldCheck,
    roles: ['admin','supervisor','residente','ing_seguridad'], module: 'ssoma', field: true },
  { href: '/vencimientos', label: 'Vencimientos',  icon: CalendarClock,
    roles: ['admin','supervisor','residente','ing_seguridad'], module: 'ssoma' },
  { href: '/auditoria',    label: 'Auditoría',     icon: History,
    roles: ['admin'] },
  { href: '/reportes',     label: 'Reportes',      icon: FileBarChart,
    roles: ['admin','supervisor','residente','ing_seguridad','visor'], module: 'reportes' },
  { href: '/formatos',     label: 'Formatos',      icon: FileSignature,
    roles: ['admin','supervisor','residente','ing_seguridad'], module: 'reportes' },
  // 12.1: el paquete lo arman el Administrador y el Visor COVINCA
  { href: '/paquetes',     label: 'Entregables',   icon: PackageCheck,
    roles: ['admin','supervisor','residente','visor'], module: 'reportes' },
  { href: '/archivo',      label: 'Archivo',       labelPorRol: { admin: 'Documentos', visor: 'Documentos', ing_seguridad: 'Documentos' },
    icon: FolderOpen, roles: ['admin','supervisor','residente','ing_seguridad','visor'] },
  { href: '/importar',     label: 'Importación',   icon: Upload,
    roles: ['admin','supervisor','residente'] },
  { href: '/configuracion',label: 'Configuración', icon: Settings,
    roles: ['admin','supervisor','residente'] },
  // Revisión visual del 18/11 (Elvis): apartados propios de cada rol
  { href: '/mis-cuadrillas', label: 'Mis cuadrillas', labelPorRol: { residente: 'Cuadrillas y recursos', admin: 'Cuadrillas y recursos' },
    icon: Users, roles: ['supervisor', 'residente', 'admin'] },
  { href: '/niveles-servicio', label: 'Niveles de servicio', icon: Layers,
    roles: ['visor', 'supervisor', 'residente', 'admin'], module: 'campo' },
  { href: '/revision', label: 'Observaciones de revisión', labelPorRol: { visor: 'Observaciones' },
    icon: MessageSquareWarning, roles: ['visor', 'supervisor', 'residente', 'admin', 'jefe_cuadrilla'] },
  { href: '/revision-reportes', label: 'Revisión de reportes', labelPorRol: { residente: 'Revisión del contrato', admin: 'Revisión del contrato' },
    icon: ClipboardCheck, roles: ['supervisor', 'residente', 'admin'] },
  { href: '/gestion/usuarios', label: 'Gestión', icon: Layers, roles: ['admin'] },
  { href: '/recursos', label: 'Recursos', icon: Truck, roles: ['admin'] },
  { href: '/ssoma/inspecciones', label: 'Inspecciones', icon: ClipboardCheck, roles: ['ing_seguridad', 'admin', 'residente', 'supervisor'], module: 'ssoma' },
  { href: '/ssoma/hallazgos', label: 'Hallazgos', icon: TriangleAlert, roles: ['ing_seguridad', 'admin', 'residente', 'supervisor', 'jefe_cuadrilla'], module: 'ssoma' },
  { href: '/ssoma/documentos', label: 'Documentos SSOMA', icon: FolderOpen, roles: ['ing_seguridad', 'admin', 'residente', 'supervisor'], module: 'ssoma' },
  { href: '/asignacion-pci', label: 'Asignar PCI completo', icon: UserCheck, roles: ['supervisor', 'residente', 'admin'] },
  { href: '/apoyo-temporal', label: 'Apoyo temporal', icon: Handshake, roles: ['supervisor', 'residente', 'admin'] },
  { href: '/notificaciones', label: 'Notificaciones', icon: BellRing,
    roles: ['visor', 'supervisor', 'residente', 'admin', 'ing_seguridad', 'jefe_cuadrilla'] },
]

/**
 * El menú principal de cada rol, en el orden y con los nombres de sus
 * maquetas (revisión visual del 18/11). Lo demás que el rol puede abrir va
 * en «Más»: el menú no quita módulos, los ordena.
 */
export const MENU_POR_ROL: Partial<Record<Role, { href: string; label: string }[]>> = {
  visor: [
    { href: '/dashboard', label: 'Inicio' },
    { href: '/pci', label: 'PCI' },
    { href: '/niveles-servicio', label: 'Niveles de servicio' },
    { href: '/programacion', label: 'Programación' },
    { href: '/revision', label: 'Observaciones' },
    { href: '/reportes', label: 'Reportes' },
    { href: '/notificaciones', label: 'Notificaciones' },
  ],
  supervisor: [
    { href: '/dashboard', label: 'Inicio' },
    { href: '/mis-cuadrillas', label: 'Mis cuadrillas' },
    { href: '/programacion', label: 'Programación' },
    { href: '/pci', label: 'PCI' },
    { href: '/campo', label: 'Reportes diarios' },
    { href: '/observaciones', label: 'Observaciones' },
    { href: '/inventario', label: 'Inventario vial' },
    { href: '/reportes', label: 'Reportes' },
    { href: '/caja', label: 'Caja consulta' },
    { href: '/sincronizacion', label: 'Sincronización' },
  ],
  admin: [
    { href: '/dashboard', label: 'Inicio' },
    { href: '/gestion/usuarios', label: 'Gestión' },
    { href: '/programacion', label: 'Programación' },
    { href: '/pci', label: 'PCI' },
    { href: '/recursos', label: 'Recursos' },
    { href: '/caja', label: 'Caja' },
    { href: '/reportes', label: 'Reportes' },
    { href: '/auditoria', label: 'Auditoría' },
    { href: '/sincronizacion', label: 'Sincronización' },
    { href: '/configuracion', label: 'Configuración' },
  ],
  ing_seguridad: [
    { href: '/dashboard', label: 'Inicio' },
    { href: '/ssoma/inspecciones', label: 'Inspecciones' },
    { href: '/ssoma/hallazgos', label: 'Hallazgos' },
    { href: '/reportes', label: 'Reportes' },
    { href: '/sincronizacion', label: 'Sincronización' },
  ],
  residente: [
    { href: '/dashboard', label: 'Inicio' },
    { href: '/programacion', label: 'Programación' },
    { href: '/pci', label: 'PCI' },
    { href: '/mis-cuadrillas', label: 'Cuadrillas y recursos' },
    { href: '/observaciones', label: 'Observaciones' },
    { href: '/reportes', label: 'Reportes' },
    { href: '/ssoma', label: 'SSOMA' },
    { href: '/caja', label: 'Caja interna' },
    { href: '/sincronizacion', label: 'Sincronización' },
  ],
}

/** El rótulo que le toca a este rol. */
export function rotuloDeNav(item: NavItem, role: Role): string {
  return MENU_POR_ROL[role]?.find((m) => m.href === item.href)?.label ?? item.labelPorRol?.[role] ?? item.label
}


export const SEMAFORO = {
  verde:   { label: 'En plazo',    className: 'bg-sem-verde',   text: 'text-sem-verde',   ring: 'ring-sem-verde/30' },
  ambar:   { label: 'Por vencer',  className: 'bg-sem-ambar',   text: 'text-sem-ambar',   ring: 'ring-sem-ambar/30' },
  rojo:    { label: 'Crítico',     className: 'bg-sem-rojo',    text: 'text-sem-rojo',    ring: 'ring-sem-rojo/30' },
  vencido: { label: 'Vencido',     className: 'bg-sem-vencido', text: 'text-sem-vencido', ring: 'ring-sem-vencido/30' },
  ok:      { label: 'Culminado',   className: 'bg-sem-ok',      text: 'text-sem-ok',      ring: 'ring-sem-ok/30' },
} as const

export type Semaforo = keyof typeof SEMAFORO

/**
 * Variantes de `<Badge>` (components/ui/badge.tsx) para los mapas de estado.
 * Cada mapa trae `variant` (lo preferido: `<Badge variant={x.variant}>`) y
 * `className` con las mismas clases de token, para los que aún la pasan.
 */
export type TonoEstado = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'observado' | 'vencido'

export const TONO_CLASE: Record<TonoEstado, string> = {
  neutral:   'border-neutral-border bg-neutral-bg text-neutral-ink',
  success:   'border-success-border bg-success-bg text-success-ink',
  warning:   'border-warning-border bg-warning-bg text-warning-ink',
  danger:    'border-danger-border bg-danger-bg text-danger-ink',
  info:      'border-info-border bg-info-bg text-info-ink',
  observado: 'border-observado-border bg-observado-bg text-observado-ink',
  vencido:   'border-transparent bg-sem-vencido text-sem-vencido-foreground',
}

/**
 * Prioridad: siempre neutra (DESIGN.md). Alta y Crítica llevan `punto`: quien
 * la pinte suma un punto rojo de 6 px delante del texto.
 */
export const PCI_PRIORITY = {
  baja:    { label: 'Baja',    variant: 'neutral', punto: false, className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  media:   { label: 'Media',   variant: 'neutral', punto: false, className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  alta:    { label: 'Alta',    variant: 'neutral', punto: true,  className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  critica: { label: 'Crítica', variant: 'neutral', punto: true,  className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
} as const

/**
 * Estados del PCI (el documento) que siguen abiertos. «Vencido» también: un
 * PCI vencido es el que más urge cerrar, no uno que ya salió de la lista.
 * Solo se da por cerrado cuando sus ítems se levantaron (o se cerró a mano).
 */
export const PCI_ABIERTO: readonly string[] = ['abierto', 'en_atencion', 'vencido']

/**
 * El ciclo del ítem PCI (OBS-10/14/15): la cuadrilla lo levanta, COVINCA
 * le da conformidad o lo observa, y lo observado se subsana y vuelve a
 * revisarse. «rechazado» queda solo por compatibilidad: ya no se usa.
 */
export const PCI_ITEM_STATUS = {
  pendiente:   { label: 'Por atender',            variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  en_atencion: { label: 'En ejecución',           variant: 'info', className: 'border-info-border bg-info-bg text-info-ink' },
  // REV3-OBS-03: con sus tres fotos queda «Por validar»; «Conforme» es lo que aprobó COVINCA
  levantado:   { label: 'Por validar',            variant: 'info', className: 'border-info-border bg-info-bg text-info-ink' },
  observado:   { label: 'Observado',              variant: 'observado', className: 'border-observado-border bg-observado-bg text-observado-ink' },
  subsanado:   { label: 'Subsanado · por validar', variant: 'info', className: 'border-info-border bg-info-bg text-info-ink' },
  validado:    { label: 'Conforme',               variant: 'success', className: 'border-success-border bg-success-bg text-success-ink' },
} as const

/**
 * El estado que se muestra, con las dos revisiones (Elvis, 4.º entregable):
 * un ítem por validar que SERVICON ya validó espera la conformidad de
 * COVINCA, y lo observado dice quién lo observó.
 */
export function estadoPci(i: { status: string; validado_servicon_at?: string | null; observado_entidad?: string | null; publicacion_version?: number | null; publicacion_pendiente?: boolean | null }) {
  if (['levantado', 'subsanado'].includes(i.status) && i.validado_servicon_at) {
    // Ronda 6 (PCI-03): validado sin publicar ≠ publicado (vN) esperando la decisión de COVINCA
    if (publicadoPci(i)) return { clave: 'validado_servicon', label: `Publicado v${i.publicacion_version} · pendiente de decisión COVINCA`, variant: 'info' as TonoEstado, className: TONO_CLASE.info }
    return { clave: 'validado_servicon', label: 'Validado SERVICON · sin publicar', variant: 'info' as TonoEstado, className: TONO_CLASE.info }
  }
  if (i.status === 'validado') return { clave: 'validado', label: 'Conforme COVINCA', variant: PCI_ITEM_STATUS.validado.variant as TonoEstado, className: PCI_ITEM_STATUS.validado.className }
  if (i.status === 'observado' && i.observado_entidad) {
    return { clave: 'observado', label: `Observado por ${i.observado_entidad === 'COVINCA' ? 'COVINCA' : 'SERVICON'}`, variant: PCI_ITEM_STATUS.observado.variant as TonoEstado, className: PCI_ITEM_STATUS.observado.className }
  }
  const st = PCI_ITEM_STATUS[i.status as keyof typeof PCI_ITEM_STATUS] ?? PCI_ITEM_STATUS.pendiente
  return { clave: i.status, label: st.label, variant: st.variant as TonoEstado, className: st.className }
}

/** Ronda 6 (PCI-03): publicado a COVINCA y sin una nueva versión pendiente. */
export function publicadoPci(i: { publicacion_version?: number | null; publicacion_pendiente?: boolean | null }) {
  return Number(i.publicacion_version ?? 0) > 0 && !i.publicacion_pendiente
}

/** Quién observó, como lo pide el CASO 40. */
export function observadoPor(entidad: string | null | undefined): string {
  return entidad === 'COVINCA' ? 'Visor COVINCA' : entidad === 'SERVICON' ? 'Supervisor SERVICON' : 'Revisión'
}

/** Los estados en que el ítem ya salió de la cuadrilla. */
export const PCI_ITEM_LEVANTADO: readonly string[] = ['levantado', 'subsanado', 'validado']

/**
 * Los cinco estados de una partida, como los nombra la obra.
 *
 * «Por validar» es el que faltaba: la cuadrilla dio por terminado el
 * trabajo y espera el visto bueno del supervisor. Antes la partida saltaba
 * sola a ejecutada al alcanzar el metrado, sin que nadie la mirara.
 */
export const PLAN_ITEM_STATUS = {
  programado:   { label: 'Pendiente',    variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  en_curso:     { label: 'En ejecución', variant: 'info', className: 'border-info-border bg-info-bg text-info-ink' },
  por_validar:  { label: 'Por validar',  variant: 'info', className: 'border-info-border bg-info-bg text-info-ink' },
  ejecutado:    { label: 'Culminada',    variant: 'success', className: 'border-success-border bg-success-bg text-success-ink' },
  // REV3-OBS-11: la reprograma el supervisor (al cambiarle la fecha vuelve a programada)
  suspendido:   { label: 'No ejecutada · por reprogramar', variant: 'danger', className: 'border-danger-border bg-danger-bg text-danger-ink' },
  reprogramado: { label: 'Reprogramada', variant: 'warning', className: 'border-warning-border bg-warning-bg text-warning-ink' },
  cancelado:    { label: 'Anulada',      variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink line-through' },
} as const

export const WORK_ORDER_STATUS = {
  borrador:  { label: 'Borrador',  variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  enviado:   { label: 'Por validar', variant: 'info', className: 'border-info-border bg-info-bg text-info-ink' },
  validado:  { label: 'Validado',  variant: 'success', className: 'border-success-border bg-success-bg text-success-ink' },
  observado: { label: 'Observado', variant: 'observado', className: 'border-observado-border bg-observado-bg text-observado-ink' },
} as const

export const ASSET_CONDITION = {
  bueno:       { label: 'Bueno',        variant: 'success', className: 'border-success-border bg-success-bg text-success-ink', dot: 'oklch(0.62 0.16 150)' },
  regular:     { label: 'Regular',      variant: 'warning', className: 'border-warning-border bg-warning-bg text-warning-ink', dot: 'oklch(0.79 0.16 76)' },
  malo:        { label: 'Malo',         variant: 'danger', className: 'border-danger-border bg-danger-bg text-danger-ink',dot: 'oklch(0.6 0.22 27)' },
  critico:     { label: 'Crítico',      variant: 'danger', className: 'border-danger-border bg-danger-bg text-danger-ink',dot: 'oklch(0.45 0.2 22)' },
  no_evaluado: { label: 'No evaluado',  variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink', dot: 'oklch(0.6 0.02 258)' },
} as const

export const EVIDENCE_PHASE = {
  // La fase es una categoría, no un estado: neutra (el texto la distingue)
  antes:   { label: 'Antes',   variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  durante: { label: 'Durante', variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  despues: { label: 'Después', variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
  general: { label: 'General', variant: 'neutral', className: 'border-neutral-border bg-neutral-bg text-neutral-ink' },
} as const

/** Usuarios demo del acceso rápido en login */
export const DEMO_USERS = [
  { email: 'admin@sigov.dev',      name: 'Luis Bravo Camus',     role: 'admin' as Role,          hint: 'Todo el sistema' },
  { email: 'supervisor@sigov.dev', name: 'Elvis Dueñas Cabrera', role: 'supervisor' as Role,     hint: 'Control y validación' },
  { email: 'cuadrilla1@sigov.dev', name: 'Marco Quispe Ramos',   role: 'jefe_cuadrilla' as Role, hint: 'Cuadrilla A · Calzada' },
  { email: 'cuadrilla2@sigov.dev', name: 'Rosa Huamán Ticona',   role: 'jefe_cuadrilla' as Role, hint: 'Cuadrilla B · Señalización' },
  { email: 'ssoma@sigov.dev',      name: 'Paola Ríos Mendoza',   role: 'ing_seguridad' as Role,  hint: 'Seguridad y salud' },
  { email: 'visor@sigov.dev',      name: 'Supervisión OSITRAN',  role: 'visor' as Role,          hint: 'Solo lectura' },
]

export const DEMO_PASSWORD = 'Sigov2026!'

export const MAP_STYLES = {
  calles: {
    label: 'Calles',
    style: {
      version: 8 as const,
      glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
      sources: {
        osm: {
          type: 'raster' as const,
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          attribution: '© OpenStreetMap',
        },
      },
      layers: [{ id: 'osm', type: 'raster' as const, source: 'osm' }],
    },
  },
  satelite: {
    label: 'Satélite',
    style: {
      version: 8 as const,
      glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
      sources: {
        esri: {
          type: 'raster' as const,
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: '© Esri World Imagery',
        },
      },
      layers: [{ id: 'esri', type: 'raster' as const, source: 'esri' }],
    },
  },
  topografico: {
    label: 'Relieve',
    style: {
      version: 8 as const,
      glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
      sources: {
        topo: {
          type: 'raster' as const,
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: '© Esri Topo',
        },
      },
      layers: [{ id: 'topo', type: 'raster' as const, source: 'topo' }],
    },
  },
} as const

export type MapStyleKey = keyof typeof MAP_STYLES

export const PERU_CENTER: [number, number] = [-78.45, -9.4]

export const CHART_COLORS = [
  'var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)',
]

export const APP = {
  name: 'SIGOV',
  fullName: 'Sistema Integral de Gestión Operativa Vial',
  tagline: 'Gestión Operativa Vial 4.0',
  org: 'Grupo Servicon V&D EIRL',
  builtBy: 'Promptive',
  version: '1.25.0',
}
