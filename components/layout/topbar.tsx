'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import { ChevronRight, ChevronDown, Home, Menu, Moon, Sun, Search, LogOut, User, Settings, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/primitives'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
} from '@/components/ui/select'
import { NotificationsBell } from './notifications-bell'
import { CommandPalette } from './command-palette'
import { useSession } from '@/lib/hooks/use-session'
import { NAV, ROLES, rotuloDeNav } from '@/lib/constants'
import { cn, initials } from '@/lib/utils'
import { MarcaServicon } from '@/components/shared/logo-animado'
import { pedirCierreDeSesion } from '@/components/shared/despedida'
import { SyncPill } from './sync-pill'
import { grupoDeRuta } from './menu-grupos'

/** Un identificador (uuid o número) en la ruta: se nombra «Detalle». */
function esId(seg: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(seg) || /^\d+$/.test(seg)
}

const SEGMENTOS: Record<string, string> = {
  item: 'Ítem',
  estado: 'Estado situacional',
  tablero: 'Tablero',
  expediente: 'Expediente',
  nuevo: 'Nuevo',
  editar: 'Editar',
}

function rotuloDeSegmento(seg: string): string {
  if (esId(seg)) return 'Detalle'
  const s = decodeURIComponent(seg)
  return SEGMENTOS[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')
}


export function Topbar({ onMenuClick }: { onMenuClick: () => void }) {
  const pathname = usePathname()
  const { profile, role, signOut, service } = useSession()
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = React.useState(false)
  const [cmdOpen, setCmdOpen] = React.useState(false)

  React.useEffect(() => setMounted(true), [])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const current = NAV.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]
  const titulo = current ? rotuloDeNav(current, role) : 'SIGOV'
  // Migas: grupo del menú › apartado › subpágina (detalle, ítem, estado…)
  const grupo = current ? grupoDeRuta(current.href) : undefined
  // Un id tras una palabra («item/<id>») ya está nombrado por ella: no se repite
  const segmentos = current && pathname !== current.href
    ? pathname.slice(current.href.length).split('/').filter(Boolean)
    : []
  const subpaginas = segmentos
    .filter((seg, i) => !(esId(seg) && i > 0 && !esId(segmentos[i - 1])))
    .map(rotuloDeSegmento)

  return (
    <>
      {/* Superficie sólida de 56 px con filete inferior de 1 px: sin vidrio ni hilo de color */}
      <header className="bg-card/85 supports-[backdrop-filter]:bg-card/70 border-border sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b px-2 backdrop-blur-md sm:px-4 lg:gap-3 lg:px-8">
        <Button variant="ghost" size="icon" onClick={onMenuClick} className="lg:hidden" aria-label="Abrir menú">
          <Menu className="size-5" />
        </Button>

        {/* Celular: el isotipo y el apartado, en una sola línea compacta
            (la banda de marca de 62 px ya no encabeza la pantalla) */}
        <div className="flex min-w-0 flex-1 items-center gap-2 lg:hidden">
          <MarcaServicon size={30} modo="entrada" className="shadow-[0_0_0_1px_var(--border)]" />
          <div className="min-w-0">
            <p className="text-heading truncate text-[16px] leading-5 font-semibold">{titulo}</p>
            {subpaginas.length > 0 && (
              <p className="text-muted-foreground truncate text-[12px] leading-4">{subpaginas.join(' › ')}</p>
            )}
          </div>
        </div>

        {/* Escritorio: migas claras y el contrato siempre a la vista */}
        <div className="hidden min-w-0 items-center gap-3 lg:flex">
          <nav aria-label="Ubicación" className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[13px] leading-5">
            <Link href="/dashboard" aria-label="Inicio" className="hover:text-foreground hover:bg-surface-subtle grid size-7 shrink-0 place-items-center rounded-md transition-colors">
              <Home aria-hidden className="size-4" />
            </Link>
            <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden />
            {grupo && <span className="shrink-0">{grupo.label}</span>}
            {grupo && <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden />}
            {subpaginas.length > 0 && current ? (
              <Link href={current.href} className="hover:text-primary shrink-0 underline-offset-2 hover:underline">{titulo}</Link>
            ) : (
              <span className="text-foreground truncate font-medium" aria-current="page">{titulo}</span>
            )}
            {subpaginas.map((sp, i) => (
              <React.Fragment key={`${sp}-${i}`}>
                <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden />
                <span className={cn('truncate', i === subpaginas.length - 1 && 'text-foreground font-medium')} aria-current={i === subpaginas.length - 1 ? 'page' : undefined}>{sp}</span>
              </React.Fragment>
            ))}
          </nav>
          {/* El contrato, siempre a la vista: quien lleva dos servicios a la
              vez necesita saber en cuál está antes de tocar nada */}
          <span
            title={`${service.name}${service.client_name ? ` · ${service.client_name}` : ''}`}
            className="border-border bg-surface-subtle text-text-secondary inline-flex max-w-[280px] min-w-0 shrink items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] leading-4 font-medium"
          >
            <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: service.color ?? 'var(--primary)' }} />
            <span className="shrink-0 font-mono">{service.contract_code ?? service.code}</span>
            <span className="hidden truncate font-normal xl:inline">· {service.name}</span>
          </span>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <button
            onClick={() => setCmdOpen(true)}
            className={cn(
              // Buscador global: campo de relleno sutil que se aclara al pasar
              'text-muted-foreground hover:bg-card hover:border-border-strong border-border bg-surface-subtle hidden h-9 min-w-[240px] items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors duration-150 ease-out md:flex xl:min-w-[300px]'
            )}
          >
            <Search aria-hidden className="size-4" />
            <span>Buscar módulos…</span>
            <kbd className="text-muted-foreground border-border ml-auto rounded-[4px] border px-1.5 font-mono text-[12px] leading-4">
              ⌘K
            </kbd>
          </button>

          <Button variant="ghost" size="icon" onClick={() => setCmdOpen(true)} className="md:hidden" aria-label="Buscar">
            <Search className="size-4.5" />
          </Button>

          {/* La sincronización solo tiene sentido para quien registra en campo */}
          {(role === 'jefe_cuadrilla' || role === 'ing_seguridad') && <SyncPill />}

          <NotificationsBell />

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            // En el celular el tema queda en el menú de la cuenta (Apariencia): la barra se aligera
            className="hidden sm:inline-flex"
            aria-label="Cambiar tema"
          >
            {mounted && theme === 'dark' ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label="Mi cuenta" className="hover:bg-surface-subtle lg:border-border ml-0.5 flex min-h-11 items-center gap-2 rounded-lg p-1 transition-colors lg:min-h-0 lg:border lg:pr-2">
                <Avatar className="size-8">
                  {profile.avatar_url && <AvatarImage src={profile.avatar_url} alt={profile.full_name} />}
                  {/* Iniciales navy sobre azul muy claro (en oscuro, claras sobre azul noche) */}
                  <AvatarFallback className="bg-[#E6EDF5] font-semibold text-[#013266] dark:bg-[#1C2E47] dark:text-[#E6ECF3]">
                    {initials(profile.full_name)}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden text-left lg:block">
                  <span className="block max-w-[130px] truncate text-[13px] leading-4 font-medium">
                    {profile.full_name}
                  </span>
                  <span className="text-muted-foreground block text-[12px] leading-4">
                    {ROLES[role].label}
                  </span>
                </span>
                <ChevronDown aria-hidden className="text-muted-foreground hidden size-3.5 lg:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>
                <div className="text-foreground text-[13px] font-semibold">{profile.full_name}</div>
                <div className="text-muted-foreground text-[12px] font-normal">{profile.email}</div>
                <div className="border-border text-text-secondary mt-1.5 inline-flex rounded-[4px] border px-1.5 text-[12px] leading-5 font-medium">
                  {ROLES[role].label}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/perfil">
                  <User className="size-4" />
                  Mi perfil
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/configuracion">
                  <Settings className="size-4" />
                  Configuración
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Apariencia</DropdownMenuLabel>
              <div className="grid grid-cols-3 gap-1 px-1 pb-1">
                {[
                  { v: 'light', icon: Sun, label: 'Claro' },
                  { v: 'dark', icon: Moon, label: 'Oscuro' },
                  { v: 'system', icon: Monitor, label: 'Auto' },
                ].map((t) => (
                  <button
                    key={t.v}
                    onClick={() => setTheme(t.v)}
                    className={cn(
                      'flex min-h-11 flex-col items-center justify-center gap-1 rounded-md px-2 py-2 text-[12px] transition-colors',
                      mounted && theme === t.v ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/60'
                    )}
                  >
                    <t.icon aria-hidden className="size-4" />
                    {t.label}
                  </button>
                ))}
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                // Tras cerrarse el menú: si no, el menú devuelve el foco y pisa al diálogo
                onSelect={() => setTimeout(() => pedirCierreDeSesion({ nombre: profile.full_name, rol: role, salir: signOut }), 0)}
              >
                <LogOut className="size-4" />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />
    </>
  )
}
