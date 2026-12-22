'use client'

import { limpiarCacheDeConsultas } from '@/components/providers'
import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import { motion, AnimatePresence } from 'motion/react'
import {
  Eye, EyeOff, ChevronRight, ArrowLeft, User, Lock, Loader2,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { ServiconLogo, ServiconMark } from '@/components/shared/logo'
import { mostrarBienvenida, ICONO_ROL } from '@/components/shared/bienvenida'
import { DEMO_USERS, DEMO_PASSWORD, ROLES, APP, type Role } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import { correoDeUsuario } from '@/lib/usuario'

const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'

/**
 * El acceso al sistema.
 *
 * Dirección sobria (22/12, docs/DESIGN.md): a la izquierda la foto de la vía,
 * quieta y bajo un velo navy plano, con la marca y una frase; a la derecha,
 * sobre el fondo de la página, una tarjeta plana (radio 6, filete de 1 px)
 * con el formulario y el botón primario sólido. Sin vidrio, grano, acercamiento
 * ni telemetría flotante. En el celular la foto queda como cabecera corta.
 *
 * Mismos campos (#email, #password), mismo botón, mismo flujo, el mismo
 * registro de accesos y el mismo acceso por rol de prueba.
 */
export function LoginClient() {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next') || '/dashboard'
  const supabase = createClient()

  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [showPass, setShowPass] = React.useState(false)
  const [loading, setLoading] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [rolesAbiertos, setRolesAbiertos] = React.useState(false)

  const signIn = React.useCallback(
    async (mail: string, pass: string, tag = 'form') => {
      setLoading(tag)
      setError(null)
      const { data, error } = await supabase.auth.signInWithPassword({ email: correoDeUsuario(mail), password: pass })
      if (error) {
        // Historial de accesos: el servidor verifica y anota el intento; 5 fallos bloquean 30 minutos
        const r = await fetch('/api/accesos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ evento: 'fallido', usuario: mail, password: pass, plataforma: 'web' }) }).then((x) => x.json()).catch(() => ({}))
        setError(
          r?.bloqueado || /banned/i.test(error.message)
            ? 'La cuenta está bloqueada por intentos fallidos. Espera 30 minutos o pide al Administrador que la desbloquee.'
            : error.message === 'Invalid login credentials'
            ? 'Credenciales incorrectas. Verifica el usuario y la contraseña.'
            : mensajeAmigable(error, 'No se pudo iniciar sesión. Inténtalo de nuevo.')
        )
        setLoading(null)
        return
      }
      void fetch('/api/accesos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evento: 'ingreso', plataforma: 'web' }) }).catch(() => {})

      // La bienvenida: nombre y rol del perfil (solo lectura). Si no llega, se entra igual.
      const { data: perfil } = await supabase
        .from('profiles')
        .select('full_name, role')
        .eq('id', data.user?.id ?? '')
        .maybeSingle()
        .then((r) => r, () => ({ data: null }))
      if (perfil?.role && perfil.role in ROLES) {
        mostrarBienvenida({ nombre: perfil.full_name || mail, rol: perfil.role as Role })
      } else {
        toast.success('Bienvenido a SIGOV')
      }

      limpiarCacheDeConsultas() // nada de una cuenta anterior en esta pestaña (R7-JEF-04)
      router.push(next)
      router.refresh()
    },
    [supabase, router, next]
  )


  return (
    <div className="bg-background text-foreground relative min-h-[calc(var(--vh)_*_100)] lg:grid lg:h-[calc(var(--vh)_*_100)] lg:grid-cols-[1.12fr_1fr]">
      {/* ═══ Escritorio: la foto de la vía, quieta, bajo el velo navy ═══ */}
      <section className="sigov-sidebar relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <FotoVia />

        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-sm bg-white">
            <ServiconMark size={28} />
          </span>
          <div className="leading-none">
            <span className="font-marca block text-2xl font-bold text-white">
              SIGO<span className="text-brand-lima">V</span>
            </span>
            <span className="mt-1 block text-[13px] text-white/75">{APP.tagline}</span>
          </div>
        </div>

        <div className="relative max-w-[520px]">
          <p className="text-[13px] font-medium text-white/80">{APP.fullName}</p>
          <h1 className="mt-3 text-[28px] leading-8 font-semibold tracking-[-0.01em] text-white">
            La vía, bajo control.
          </h1>
          <p className="mt-4 max-w-[440px] text-base leading-6 text-white/80">
            Programación, ejecución en campo sin señal, evidencia georreferenciada y PCIs de
            OSITRAN en una sola plataforma.
          </p>
        </div>

        <div className="relative flex items-center gap-5">
          <ServiconLogo width={140} claro />
          <span className="h-6 w-px bg-white/20" />
          <span className="text-xs text-white/75">Desarrollado por {APP.builtBy}</span>
        </div>
      </section>

      {/* ═══ Celular: la foto como cabecera corta ════════════════════════ */}
      <header className="sigov-sidebar relative flex h-40 items-end overflow-hidden px-4 pb-4 text-white lg:hidden">
        <FotoVia compacta />
        <div className="relative flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-sm bg-white">
            <ServiconMark size={24} />
          </span>
          <div className="leading-none">
            <span className="font-marca block text-xl font-bold text-white">
              SIGO<span className="text-brand-lima">V</span>
            </span>
            <span className="mt-1 block text-xs text-white/80">{APP.tagline}</span>
          </div>
        </div>
      </header>

      {/* ═══ El formulario ═══════════════════════════════════════════════ */}
      <main className="relative flex flex-col items-center px-4 py-6 lg:justify-center lg:px-10 lg:py-12">
        <div className="bg-card border-border relative w-full max-w-[420px] overflow-hidden rounded-md border p-6 sm:p-8">
          <h2 className="text-heading text-xl leading-7 font-semibold">Ingresar al sistema</h2>
          <p className="text-muted-foreground mt-1 text-[13px]">Con tu cuenta de {APP.org}.</p>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void signIn(email, password)
            }}
            className="mt-6 space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-[13px]">Usuario o correo</Label>
              <div className="relative">
                <User className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                  id="email"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="jramos o tu correo"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  className="h-11 pl-9 lg:h-10"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-[13px]">Contraseña</Label>
                <button
                  type="button"
                  onClick={() =>
                    toast.info('Pide el restablecimiento al administrador del contrato', {
                      description: 'Por seguridad, las contraseñas solo las reasigna un Administrador.',
                    })
                  }
                  className="text-primary -my-2 inline-flex min-h-11 items-center text-[13px] font-medium hover:underline lg:min-h-0"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="relative">
                <Lock className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-11 pr-11 pl-9 lg:h-10 [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-0 grid size-11 -translate-y-1/2 place-items-center rounded-md transition-colors lg:size-10"
                  aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="border-l-destructive bg-danger-bg text-foreground rounded-md border-l-[3px] px-3 py-2.5 text-[13px]">
                {error}
              </div>
            )}

            <Button type="submit" loading={loading === 'form'} className="h-11 w-full lg:h-10">
              Ingresar
            </Button>
          </form>

          {/* ═══ Acceso por rol, para probar ═══════════════════════════
              Se abre encima de la tarjeta, en el mismo espacio: la tarjeta
              no cambia de alto y la pantalla no se mueve. */}
          {DEMO_MODE && (
            <>
              <div className="border-border mt-6 border-t pt-3">
                <button
                  type="button"
                  onClick={() => setRolesAbiertos(true)}
                  aria-expanded={rolesAbiertos}
                  aria-controls="roles-de-prueba"
                  className="text-text-secondary hover:text-foreground flex min-h-11 w-full items-center justify-between text-[13px] font-medium transition-colors"
                >
                  Entrar con un rol de prueba
                  <ChevronRight className="size-4" />
                </button>
              </div>

              <AnimatePresence>
                {rolesAbiertos && (
                  <motion.div
                    id="roles-de-prueba"
                    role="dialog"
                    aria-label="Entrar con un rol de prueba"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    onKeyDown={(e) => e.key === 'Escape' && setRolesAbiertos(false)}
                    className="bg-card absolute inset-0 z-20 flex flex-col overflow-y-auto p-6 sm:p-8"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        autoFocus
                        onClick={() => setRolesAbiertos(false)}
                        aria-label="Volver al formulario"
                        className="text-text-secondary hover:bg-surface-subtle hover:text-foreground -ml-2 grid size-10 place-items-center rounded-md transition-colors"
                      >
                        <ArrowLeft className="size-4" />
                      </button>
                      <div>
                        <h3 className="text-base leading-6 font-semibold">Rol de prueba</h3>
                        <p className="text-muted-foreground text-xs">Un clic y entras con ese perfil.</p>
                      </div>
                    </div>

                    <ul className="border-border mt-4 divide-y divide-border overflow-hidden rounded-md border">
                      {DEMO_USERS.map((u) => {
                        const role = ROLES[u.role]
                        const Icono = ICONO_ROL[u.role]
                        const cargando = loading === u.email
                        return (
                          <li key={u.email}>
                            <button
                              type="button"
                              onClick={() => void signIn(u.email, DEMO_PASSWORD, u.email)}
                              disabled={!!loading}
                              className={cn(
                                'hover:bg-surface-subtle flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition-colors',
                                'disabled:pointer-events-none disabled:opacity-50',
                                cargando && 'bg-surface-subtle opacity-100!'
                              )}
                            >
                              {cargando
                                ? <Loader2 className="text-muted-foreground size-4 shrink-0 animate-spin" />
                                : <Icono className="text-muted-foreground size-4 shrink-0" />}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm leading-5 font-semibold">{role.label}</span>
                                <span className="text-muted-foreground block truncate text-xs leading-4">{u.name.split(' ')[0]} · {u.hint}</span>
                              </span>
                              <ChevronRight className="text-muted-foreground size-4 shrink-0" />
                            </button>
                          </li>
                        )
                      })}
                    </ul>

                    <p className="text-muted-foreground mt-auto pt-4 text-xs">
                      Contraseña de todos:{' '}
                      <code className="bg-surface-subtle text-foreground rounded-sm px-1.5 py-0.5 font-mono text-xs">{DEMO_PASSWORD}</code>
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>

        {/* Pie en el celular: la marca de la empresa */}
        <div className="mt-6 flex flex-col items-center gap-2 lg:hidden">
          <ServiconLogo width={120} />
          <p className="text-muted-foreground text-center text-xs">Desarrollado por {APP.builtBy} · v{APP.version}</p>
        </div>
        <p className="text-muted-foreground absolute right-6 bottom-5 hidden text-xs lg:block">v{APP.version}</p>
      </main>
    </div>
  )
}

/**
 * La foto: una carretera andina real bajo un velo navy plano (sin degradado,
 * sin acercamiento ni grano). Para el corredor del contrato conviene
 * cambiarla por una foto propia: basta con reemplazar /public/marca/via-login.webp.
 */
function FotoVia({ compacta = false }: { compacta?: boolean }) {
  return (
    <div aria-hidden className="bg-brand-deep pointer-events-none absolute inset-0 overflow-hidden">
      <Image
        src="/marca/via-login.webp"
        alt=""
        fill
        priority
        sizes={compacta ? '100vw' : '56vw'}
        className={cn('object-cover', compacta ? 'object-[50%_88%]' : 'object-[40%_82%]')}
      />
      <div className={cn('bg-brand-deep absolute inset-0', compacta ? 'opacity-80' : 'opacity-75')} />
    </div>
  )
}
