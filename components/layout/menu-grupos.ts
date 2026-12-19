import { MENU_POR_ROL, type NavItem, type Role } from '@/lib/constants'

/**
 * El menú agrupado por tarea (rediseño UX, 22/12).
 *
 * Solo ordena y rotula: qué destinos ve cada rol lo sigue decidiendo `NAV`
 * con sus roles, módulos y «Ver» por módulo. Este archivo no quita ni añade
 * nada: recibe la lista ya filtrada y la reparte en grupos. Lo que no esté
 * en ningún grupo cae en «Otros», para que ningún destino se pierda.
 */
export interface GrupoMenu {
  id: string
  label: string
  hrefs: string[]
}

export const GRUPOS_MENU: GrupoMenu[] = [
  { id: 'hoy', label: 'Hoy', hrefs: ['/dashboard', '/jornada', '/mis-cuadrillas', '/notificaciones', '/alertas', '/avance'] },
  { id: 'trabajo', label: 'Trabajo', hrefs: ['/pci', '/programacion', '/campo', '/observaciones', '/asignacion-pci', '/apoyo-temporal', '/evidencias', '/niveles-servicio'] },
  { id: 'revision', label: 'Revisión', hrefs: ['/revision', '/revision-reportes'] },
  { id: 'ssoma', label: 'Seguridad (SSOMA)', hrefs: ['/ssoma', '/ssoma/inspecciones', '/ssoma/hallazgos', '/ssoma/documentos', '/vencimientos'] },
  { id: 'control', label: 'Control', hrefs: ['/caja', '/materiales', '/recursos', '/inventario', '/mapa', '/sincronizacion'] },
  { id: 'documentos', label: 'Documentos', hrefs: ['/reportes', '/paquetes', '/archivo', '/formatos', '/importar'] },
  { id: 'admin', label: 'Administración', hrefs: ['/gestion/usuarios', '/configuracion', '/auditoria'] },
]

export interface GrupoArmado {
  id: string
  label: string
  /** Lo que el rol tiene en su menú principal (MENU_POR_ROL): siempre a la vista */
  principales: NavItem[]
  /** El resto de lo que el rol puede abrir en este grupo: se despliega */
  secundarios: NavItem[]
}

/** Reparte los destinos ya permitidos para el rol en sus grupos. */
export function armarGrupos(permitidos: NavItem[], role: Role): GrupoArmado[] {
  const menu = MENU_POR_ROL[role]
  const esPrincipal = (href: string) => (menu ? menu.some((m) => m.href === href) : true)
  const ordenMenu = (href: string) => menu?.findIndex((m) => m.href === href) ?? -1
  const usados = new Set<string>()

  const grupos: GrupoArmado[] = GRUPOS_MENU.map((g) => {
    const items = g.hrefs
      .map((h) => permitidos.find((n) => n.href === h))
      .filter(Boolean) as NavItem[]
    items.forEach((n) => usados.add(n.href))
    const principales = items
      .filter((n) => esPrincipal(n.href))
      .sort((a, b) => ordenMenu(a.href) - ordenMenu(b.href))
    const secundarios = items.filter((n) => !esPrincipal(n.href))
    return { id: g.id, label: g.label, principales, secundarios }
  })

  const sueltos = permitidos.filter((n) => !usados.has(n.href))
  if (sueltos.length) {
    grupos.push({
      id: 'otros',
      label: 'Otros',
      principales: sueltos.filter((n) => esPrincipal(n.href)),
      secundarios: sueltos.filter((n) => !esPrincipal(n.href)),
    })
  }
  return grupos.filter((g) => g.principales.length + g.secundarios.length > 0)
}

/** El grupo al que pertenece una ruta (para las migas del encabezado). */
export function grupoDeRuta(href: string): GrupoMenu | undefined {
  return GRUPOS_MENU.find((g) => g.hrefs.includes(href))
}
