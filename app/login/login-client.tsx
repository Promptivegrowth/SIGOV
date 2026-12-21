'use client'

import { limpiarCacheDeConsultas } from '@/components/providers'
import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import { motion, AnimatePresence } from 'motion/react'
import {
  Eye, EyeOff, AlertCircle, ChevronRight, ArrowRight, ArrowLeft, User, Lock, MapPin, CheckCircle2,
  TriangleAlert, Loader2, Zap,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { ServiconLogo } from '@/components/shared/logo'
import { LogoEnMovimiento } from '@/components/shared/preloader'
import { mostrarBienvenida, ICONO_ROL } from '@/components/shared/bienvenida'
import { DEMO_USERS, DEMO_PASSWORD, ROLES, APP, type Role } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { mensajeAmigable } from '@/lib/errores'
import { correoDeUsuario } from '@/lib/usuario'

const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
const EASE = [0.22, 1, 0.36, 1] as const

/**
 * El acceso al sistema.
 *
 * Rediseño (21/12, solo estética): la pantalla cuenta qué es SIGOV sin
 * texto de más —una carretera en perspectiva con su línea central en
 * marcha, curvas de nivel y la telemetría que el sistema produce en obra—
 * y deja el formulario en una tarjeta de vidrio a la derecha. En el celular
 * la escena se reduce a una cabecera y el formulario queda al alcance del
 * pulgar.
 *
 * Mismos campos (#email, #password), mismo botón, mismo flujo y el mismo
 * registro de accesos. Lo único nuevo al entrar es la bienvenida con el
 * nombre y el rol, que cubre el salto al sistema.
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
    <div className="relative min-h-[calc(var(--vh)_*_100)] overflow-hidden bg-[#011A36] text-white lg:grid lg:h-[calc(var(--vh)_*_100)] lg:grid-cols-[1.12fr_1fr] [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-brand-lima">
      {/* ═══ Escritorio: la escena vial a la izquierda ═══════════════════ */}
      <section className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <EscenaVial />

        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}
          className="relative flex items-center gap-3"
        >
          <LogoEnMovimiento size={44} />
          <div className="leading-none">
            <span className="font-marca block text-[26px] font-bold tracking-tight">
              SIGO<span className="text-brand-lima">V</span>
            </span>
            <span className="mt-1 block text-[11px] font-medium tracking-[0.18em] text-white/55 uppercase">
              {APP.tagline}
            </span>
          </div>
        </motion.div>

        <div className="relative max-w-[540px]">
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.15, ease: EASE }}
            className="text-[12px] font-semibold tracking-[0.28em] text-brand-lima uppercase"
          >
            {APP.fullName}
          </motion.p>
          <h1 className="font-marca mt-4 text-[clamp(44px,4.6vw,68px)] leading-[0.98] font-bold tracking-tight">
            {['La vía,', 'bajo control.'].map((linea, i) => (
              <motion.span
                key={linea}
                initial={{ opacity: 0, y: 30, filter: 'blur(10px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 0.8, delay: 0.25 + i * 0.14, ease: EASE }}
                className={cn(
                  'block',
                  i === 1 && 'bg-[linear-gradient(90deg,#9BE15D_0%,#6BB43B_45%,#2FB36A_100%)] bg-clip-text text-transparent'
                )}
              >
                {linea}
              </motion.span>
            ))}
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.55, ease: EASE }}
            className="mt-5 max-w-[440px] text-[15px] leading-relaxed text-white/65"
          >
            Programación, ejecución en campo sin señal, evidencia georreferenciada y PCIs de
            OSITRAN en una sola plataforma.
          </motion.p>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.8 }}
          className="relative flex items-center gap-5"
        >
          <ServiconLogo width={140} claro />
          <span className="h-6 w-px bg-white/15" />
          <span className="text-[12px] text-white/60">Desarrollado por {APP.builtBy}</span>
        </motion.div>
      </section>

      {/* ═══ Celular: la escena como cabecera ════════════════════════════ */}
      <header className="relative flex h-[clamp(230px,36vh,300px)] flex-col items-center justify-center overflow-hidden lg:hidden">
        <EscenaVial compacta />
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}
          className="relative -mt-6 flex flex-col items-center gap-2.5"
        >
          <LogoEnMovimiento size={58} />
          <span className="font-marca text-[30px] leading-none font-bold tracking-tight">
            SIGO<span className="text-brand-lima">V</span>
          </span>
          <span className="text-[11px] font-medium tracking-[0.2em] text-white/60 uppercase">{APP.tagline}</span>
        </motion.div>
      </header>

      {/* ═══ El formulario ═══════════════════════════════════════════════ */}
      <main className="relative z-10 -mt-8 flex flex-col items-center px-4 pb-8 lg:mt-0 lg:justify-center lg:bg-[linear-gradient(180deg,#012149_0%,#011A36_100%)] lg:px-10 lg:py-12">
        {/* Borde de luz entre la escena y el formulario */}
        <span aria-hidden className="absolute inset-y-0 left-0 hidden w-px bg-[linear-gradient(180deg,transparent,rgba(107,180,59,.5),rgba(1,75,151,.6),transparent)] lg:block" />

        <TarjetaVidrio>
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: EASE }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-lima/30 bg-brand-lima/10 px-2.5 py-1 text-[11.5px] font-semibold text-[#9BE15D]">
              <span className="size-1.5 animate-pulse rounded-full bg-brand-lima" />
              Acceso seguro
            </span>
            <h2 className="font-marca mt-4 text-[26px] leading-tight font-bold tracking-tight">Ingresar al sistema</h2>
            <p className="mt-1 text-[13.5px] text-white/55">Con tu cuenta de {APP.org}.</p>
          </motion.div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void signIn(email, password)
            }}
            className="mt-7 space-y-5"
          >
            <Campo delay={0.3}>
              <Label htmlFor="email" className="text-[13px] text-white/80">Usuario o correo</Label>
              <div className="group relative">
                <User className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-white/50 transition-colors group-focus-within:text-brand-lima" />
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
                  className={CAMPO_OSCURO}
                />
              </div>
            </Campo>

            <Campo delay={0.38}>
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-[13px] text-white/80">Contraseña</Label>
                <button
                  type="button"
                  onClick={() =>
                    toast.info('Pide el restablecimiento al administrador del contrato', {
                      description: 'Por seguridad, las contraseñas solo las reasigna un Administrador.',
                    })
                  }
                  className="-my-2 inline-flex min-h-11 items-center text-[12.5px] font-medium text-[#7FB8FF] transition-colors hover:text-white lg:min-h-0"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="group relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-white/50 transition-colors group-focus-within:text-brand-lima" />
                <Input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className={cn(CAMPO_OSCURO, 'pr-12 [&::-ms-clear]:hidden [&::-ms-reveal]:hidden')}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 place-items-center rounded-md text-white/45 transition-colors hover:text-white"
                  aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Campo>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0, x: 0 }}
                  animate={{ opacity: 1, height: 'auto', x: [0, -8, 8, -5, 5, 0] }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.4 }}
                  className="flex items-start gap-2 overflow-hidden rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2.5 text-[13px] text-red-200"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <Campo delay={0.46}>
              <Button
                type="submit"
                loading={loading === 'form'}
                className="sigov-brillo group h-12 w-full rounded-xl bg-[linear-gradient(100deg,#014B97_0%,#0A5FB8_55%,#0B8637_130%)] text-[15px] font-semibold text-white shadow-[0_12px_30px_-10px_rgba(1,75,151,.9)] transition-[transform,box-shadow] hover:shadow-[0_16px_40px_-10px_rgba(11,134,55,.8)] active:scale-[0.98]"
              >
                Ingresar
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </Button>
            </Campo>
          </form>

          {/* ═══ Acceso por rol, para probar ═══════════════════════════
              Se abre encima de la tarjeta, en el mismo espacio: la tarjeta
              no cambia de alto y la pantalla no se mueve. */}
          {DEMO_MODE && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
                className="mt-6 border-t border-white/10 pt-4"
              >
                <button
                  type="button"
                  onClick={() => setRolesAbiertos(true)}
                  aria-expanded={rolesAbiertos}
                  aria-controls="roles-de-prueba"
                  className="flex min-h-11 w-full items-center justify-between text-[12.5px] font-medium text-white/60 transition-colors hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Zap className="size-3.5 text-[#F4C430]" />
                    Entrar con un rol de prueba
                  </span>
                  <ChevronRight className="size-3.5" />
                </button>
              </motion.div>

              <AnimatePresence>
                {rolesAbiertos && (
                  <motion.div
                    id="roles-de-prueba"
                    role="dialog"
                    aria-label="Entrar con un rol de prueba"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 24 }}
                    transition={{ duration: 0.28, ease: EASE }}
                    onKeyDown={(e) => e.key === 'Escape' && setRolesAbiertos(false)}
                    className="absolute -inset-6 z-20 flex flex-col overflow-y-auto bg-[#0C2649] p-6 sm:-inset-8 sm:p-8"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        autoFocus
                        onClick={() => setRolesAbiertos(false)}
                        aria-label="Volver al formulario"
                        className="-ml-2 grid size-11 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white"
                      >
                        <ArrowLeft className="size-5" />
                      </button>
                      <div>
                        <h3 className="font-marca text-[19px] leading-tight font-bold">Rol de prueba</h3>
                        <p className="text-[12.5px] text-white/60">Un clic y entras con ese perfil.</p>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-2">
                      {DEMO_USERS.map((u) => {
                        const role = ROLES[u.role]
                        const Icono = ICONO_ROL[u.role]
                        const cargando = loading === u.email
                        return (
                          <button
                            key={u.email}
                            type="button"
                            onClick={() => void signIn(u.email, DEMO_PASSWORD, u.email)}
                            disabled={!!loading}
                            className={cn(
                              'relative flex min-h-12 items-center gap-2.5 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-left transition-[background-color,border-color,opacity]',
                              'hover:border-white/25 hover:bg-white/[0.08]',
                              'disabled:pointer-events-none disabled:opacity-50',
                              cargando && 'border-white/30 bg-white/[0.1] opacity-100!'
                            )}
                          >
                            <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ background: role.color }} />
                            <span
                              className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
                              style={{ background: `color-mix(in oklch, ${role.color} 85%, black)` }}
                            >
                              {cargando ? <Loader2 className="size-4 animate-spin" /> : <Icono className="size-4" />}
                            </span>
                            <span className="min-w-0 flex-1 leading-tight">
                              <span className="block truncate text-[13px] font-semibold">{role.label}</span>
                              <span className="block truncate text-[12px] text-white/60">{u.name.split(' ')[0]} · {u.hint}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    <p className="mt-auto pt-4 text-[12px] text-white/60">
                      Contraseña de todos:{' '}
                      <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-white/80">{DEMO_PASSWORD}</code>
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </TarjetaVidrio>

        {/* Pie en el celular: la marca de la empresa */}
        <div className="mt-7 flex flex-col items-center gap-2.5 lg:hidden">
          <ServiconLogo width={124} claro />
          <p className="text-center text-[12px] text-white/60">Desarrollado por {APP.builtBy} · v{APP.version}</p>
        </div>
        <p className="absolute right-6 bottom-5 hidden text-[11px] text-white/50 lg:block">v{APP.version}</p>
      </main>
    </div>
  )
}

/*
 * Campo oscuro. El autocompletado de Chrome/Edge pinta su propio fondo claro
 * y deja el texto blanco sobre blanco: se tapa con una sombra interior del
 * color del campo y se fuerza el texto y el cursor en blanco.
 */
const CAMPO_OSCURO =
  'h-12 rounded-xl border-white/15 bg-[#0E2A4F] pl-11 text-[15px] text-white caret-white shadow-none [color-scheme:dark] placeholder:text-white/55 ' +
  'transition-[border-color,box-shadow,background-color] hover:border-white/25 ' +
  'focus-visible:border-brand-lima/70 focus-visible:bg-[#11305A] focus-visible:ring-[3px] focus-visible:ring-brand-lima/20 ' +
  '[&:-webkit-autofill]:[-webkit-text-fill-color:#fff] [&:-webkit-autofill]:[caret-color:#fff] ' +
  '[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_#0E2A4F] [&:-webkit-autofill:focus]:shadow-[inset_0_0_0_1000px_#11305A,0_0_0_3px_rgba(107,180,59,.2)] ' +
  '[&:autofill]:[-webkit-text-fill-color:#fff] [&:autofill]:shadow-[inset_0_0_0_1000px_#0E2A4F]'

function Campo({ children, delay }: { children: React.ReactNode; delay: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay, ease: EASE }}
      className="space-y-2"
    >
      {children}
    </motion.div>
  )
}

/** La tarjeta del formulario: vidrio sobre la marca, con un foco de luz que sigue al puntero. */
function TarjetaVidrio({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null)
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, delay: 0.1, ease: EASE }}
      onPointerMove={(e) => {
        const r = ref.current?.getBoundingClientRect()
        if (!r) return
        ref.current!.style.setProperty('--mx', `${e.clientX - r.left}px`)
        ref.current!.style.setProperty('--my', `${e.clientY - r.top}px`)
      }}
      className={cn(
        'relative w-full max-w-[430px] overflow-hidden rounded-[28px] border border-white/12 p-6 sm:p-8',
        // En el celular, relleno sólido: el desenfoque sobre una escena animada cuesta caro en un Android de obra
        'bg-[#0B2547] lg:bg-transparent lg:bg-[linear-gradient(160deg,rgba(255,255,255,.09)_0%,rgba(255,255,255,.035)_100%)] lg:backdrop-blur-xl',
        'shadow-[0_30px_80px_-24px_rgba(0,0,0,.7),inset_0_1px_0_rgba(255,255,255,.12)]',
        'before:pointer-events-none before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-500 hover:before:opacity-100',
        'before:bg-[radial-gradient(380px_circle_at_var(--mx,50%)_var(--my,0%),rgba(107,180,59,.12),transparent_60%)]'
      )}
    >
      <span aria-hidden className="absolute inset-x-8 top-0 h-px bg-[linear-gradient(90deg,transparent,#6BB43B,#014B97,transparent)]" />
      <div className="relative">{children}</div>
    </motion.div>
  )
}

/**
 * La escena: una carretera andina real —asfalto, línea central, señal de
 * curva y cuneta, lo que la cuadrilla mantiene cada día— bajo el velo azul de
 * la marca, con un acercamiento lento y la telemetría que produce el campo.
 *
 * Foto: «Cielos de atardecer en Cusco», Pexels (licencia libre de uso
 * comercial). Para el corredor del contrato conviene cambiarla por una foto
 * propia: basta con reemplazar /public/marca/via-login.webp.
 */
function EscenaVial({ compacta = false }: { compacta?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-[#011A36]">
      <div className="sigov-acercar absolute inset-0">
        <Image
          src="/marca/via-login.webp"
          alt=""
          fill
          priority
          sizes={compacta ? '100vw' : '56vw'}
          className={cn('object-cover', compacta ? 'object-[50%_88%]' : 'object-[40%_82%]')}
        />
      </div>

      {/* El velo de la marca: tiñe la foto de azul sin apagarla, y la oscurece solo donde va el texto */}
      <div className="absolute inset-0 bg-[#0A3B7A] opacity-45 mix-blend-multiply" />
      <div
        className={cn(
          'absolute inset-0',
          compacta
            ? 'bg-[linear-gradient(180deg,rgba(1,26,54,.45)_0%,rgba(1,26,54,.1)_40%,rgba(1,26,54,.55)_75%,#011A36_100%)]'
            : 'bg-[linear-gradient(90deg,rgba(1,26,54,.88)_0%,rgba(1,26,54,.5)_42%,rgba(1,26,54,0)_75%),linear-gradient(180deg,rgba(1,26,54,.6)_0%,transparent_25%,transparent_72%,rgba(1,26,54,.8)_100%)]'
        )}
      />
      {/* Grano fino: que se lea como fotografía y no como imagen plana */}
      <div className="sigov-grano absolute inset-0 opacity-[0.06] mix-blend-overlay" />

      {/* Telemetría que flota sobre la escena */}
      {!compacta && (
        <>
          <Telemetria className="top-[15%] right-[10%]" delay={0.9} flotar="0s">
            <MapPin className="size-4 text-brand-lima" />
            <span>
              <b className="block text-[13px] font-semibold text-white">Progresiva 12+450</b>
              <span className="text-[12px] text-white/65">GPS ± 4 m · Tramo II</span>
            </span>
          </Telemetria>
          <Telemetria className="top-[40%] right-[5%]" delay={1.1} flotar="-2s">
            <TriangleAlert className="size-4 text-[#F4C430]" />
            <span>
              <b className="block text-[13px] font-semibold text-white">PCI por vencer</b>
              <span className="text-[12px] text-white/65">3 ítems · 48 h</span>
            </span>
          </Telemetria>
          <Telemetria className="right-[4%] bottom-[16%]" delay={1.3} flotar="-4s">
            <CheckCircle2 className="size-4 text-[#2FB36A]" />
            <span>
              <b className="block text-[13px] font-semibold text-white">Parte diario validado</b>
              <span className="text-[12px] text-white/65">Cuadrilla A · 06:42</span>
            </span>
          </Telemetria>
        </>
      )}
    </div>
  )
}


function Telemetria({
  children, className, delay, flotar,
}: { children: React.ReactNode; className: string; delay: number; flotar: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, delay, ease: EASE }}
      className={cn('absolute z-[1]', className)}
    >
      <div
        className="sigov-flotar flex items-center gap-2.5 rounded-2xl border border-white/12 bg-[#011A36]/60 px-3.5 py-2.5 shadow-[0_18px_40px_-16px_rgba(0,0,0,.7)] backdrop-blur-md"
        style={{ animationDelay: flotar }}
      >
        {children}
      </div>
    </motion.div>
  )
}
