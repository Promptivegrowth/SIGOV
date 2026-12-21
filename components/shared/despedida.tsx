'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Check, LogOut, ShieldCheck } from 'lucide-react'
import { LogoEnMovimiento } from '@/components/shared/preloader'
import { FondoDeTransicion, ICONO_ROL, nombreCorto, useOcultarCargas } from '@/components/shared/bienvenida'
import { ROLES, APP, type Role } from '@/lib/constants'

/**
 * Cerrar sesión: primero se confirma y luego se despide.
 *
 * Igual que la bienvenida, vive en el layout raíz (dentro de Providers) para
 * cubrir el salto del sistema a /login sin que asome ninguna pantalla de
 * carga. La salida en sí es la misma de siempre: quien llama pasa su
 * `signOut` y aquí solo se decide cuándo ejecutarlo y qué se ve mientras.
 */

interface PedidoDeSalida {
  nombre: string
  rol: Role
  salir: () => Promise<void>
}

const EVENTO = 'sigov:cerrar-sesion'
const MINIMO_MS = 2200
const TOPE_MS = 12000
const EASE = [0.22, 1, 0.36, 1] as const

/** Abre la confirmación de cierre de sesión. */
export function pedirCierreDeSesion(pedido: PedidoDeSalida) {
  window.dispatchEvent(new CustomEvent<PedidoDeSalida>(EVENTO, { detail: pedido }))
}

export function Despedida() {
  const pathname = usePathname()
  const reducir = useReducedMotion()
  const [pedido, setPedido] = React.useState<PedidoDeSalida | null>(null)
  const [confirmando, setConfirmando] = React.useState(false)
  const [saliendo, setSaliendo] = React.useState(false)
  const [minimoCumplido, setMinimoCumplido] = React.useState(false)

  React.useEffect(() => {
    const alPedir = (e: Event) => {
      setPedido((e as CustomEvent<PedidoDeSalida>).detail)
      setConfirmando(true)
    }
    window.addEventListener(EVENTO, alPedir)
    return () => window.removeEventListener(EVENTO, alPedir)
  }, [])

  const confirmar = React.useCallback(async () => {
    if (!pedido) return
    setConfirmando(false)
    setSaliendo(true)
    setMinimoCumplido(false)
    try {
      await pedido.salir()
    } catch {
      setSaliendo(false) // si la salida falla, no se queda la pantalla encima
    }
  }, [pedido])

  React.useEffect(() => {
    if (!saliendo) return
    const minimo = setTimeout(() => setMinimoCumplido(true), MINIMO_MS)
    const tope = setTimeout(() => setSaliendo(false), TOPE_MS)
    return () => { clearTimeout(minimo); clearTimeout(tope) }
  }, [saliendo])

  // Se retira cuando el ingreso ya está en pantalla
  React.useEffect(() => {
    if (saliendo && minimoCumplido && pathname === '/login') setSaliendo(false)
  }, [saliendo, minimoCumplido, pathname])

  useOcultarCargas(saliendo)

  const rol = pedido ? ROLES[pedido.rol] : null
  const Icono = pedido ? ICONO_ROL[pedido.rol] : null
  const primerNombre = pedido ? nombreCorto(pedido.nombre).split(' ')[0] : ''

  return (
    <>
      {/* ═══ La confirmación ═══════════════════════════════════════════ */}
      <AlertDialog.Root open={confirmando} onOpenChange={setConfirmando}>
        <AnimatePresence>
          {confirmando && pedido && rol && Icono && (
            <AlertDialog.Portal forceMount>
              <AlertDialog.Overlay asChild forceMount>
                <motion.div
                  className="fixed inset-0 z-[150] bg-[#011A36]/60 backdrop-blur-[3px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                />
              </AlertDialog.Overlay>
              <AlertDialog.Content asChild forceMount>
                <motion.div
                  className="fixed top-1/2 left-1/2 z-[151] w-[calc(100%-32px)] max-w-[400px] overflow-hidden rounded-[24px] border border-border bg-card text-card-foreground shadow-[0_30px_80px_-20px_rgba(1,26,54,.55)] outline-none"
                  initial={{ opacity: 0, scale: 0.94, x: '-50%', y: '-46%' }}
                  animate={{ opacity: 1, scale: 1, x: '-50%', y: '-50%' }}
                  exit={{ opacity: 0, scale: 0.96, x: '-50%', y: '-48%' }}
                  transition={{ duration: 0.28, ease: EASE }}
                >
                  {/* Cabecera con la marca: quién sale y con qué rol */}
                  <div className="relative overflow-hidden bg-[linear-gradient(135deg,#013266_0%,#014B97_100%)] px-6 pt-6 pb-12 text-white">
                    <div aria-hidden className="sigov-reticula absolute inset-0 opacity-[0.12]" />
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-[linear-gradient(90deg,#014B97_0%,#0B8637_60%,#6BB43B_100%)]" />
                    <div className="relative flex items-center gap-3">
                      <span className="grid size-10 place-items-center rounded-xl text-white shadow-lg" style={{ background: rol.color }}>
                        <Icono className="size-5" />
                      </span>
                      <div className="min-w-0 leading-tight">
                        <p className="truncate text-[15px] font-semibold">{nombreCorto(pedido.nombre)}</p>
                        <p className="text-[12.5px] text-white/70">{rol.label}</p>
                      </div>
                    </div>
                  </div>

                  <div className="relative px-6 pb-6">
                    <span className="-mt-8 grid size-16 place-items-center rounded-2xl border-4 border-card bg-[linear-gradient(135deg,#E8590C,#C2410C)] text-white shadow-lg">
                      <LogOut className="size-7" />
                    </span>
                    <AlertDialog.Title className="font-marca mt-4 text-[22px] leading-tight font-bold tracking-tight">
                      ¿Cerrar sesión, {primerNombre}?
                    </AlertDialog.Title>
                    <AlertDialog.Description className="text-muted-foreground mt-2 text-[14px] leading-relaxed">
                      Saldrás de {APP.name} solo en este equipo. Para volver a entrar necesitarás tu
                      usuario y contraseña.
                    </AlertDialog.Description>

                    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <AlertDialog.Cancel asChild>
                        <button
                          type="button"
                          className="border-border hover:bg-secondary inline-flex min-h-11 items-center justify-center rounded-xl border px-5 text-[14px] font-semibold transition-colors"
                        >
                          Seguir trabajando
                        </button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); void confirmar() }}
                          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-5 text-[14px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(194,65,12,.9)] transition-[background-color,transform] hover:bg-[#A8370A] active:scale-[0.98]"
                        >
                          <LogOut className="size-4" />
                          Cerrar sesión
                        </button>
                      </AlertDialog.Action>
                    </div>
                  </div>
                </motion.div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          )}
        </AnimatePresence>
      </AlertDialog.Root>

      {/* ═══ La despedida ══════════════════════════════════════════════ */}
      <AnimatePresence>
        {saliendo && pedido && rol && (
          <motion.div
            key="despedida"
            role="status"
            aria-live="polite"
            className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-[#011A36] text-white"
            initial={reducir ? { opacity: 0 } : { clipPath: 'circle(0% at 50% 50%)' }}
            animate={reducir ? { opacity: 1 } : { clipPath: 'circle(150% at 50% 50%)' }}
            exit={{ opacity: 0, transition: { duration: 0.4, ease: EASE } }}
            transition={{ duration: 0.6, ease: [0.65, 0, 0.35, 1] }}
          >
            <span className="sr-only">Sesión cerrada. Hasta pronto, {pedido.nombre}.</span>
            <FondoDeTransicion color={rol.color} />

            <div className="relative z-10 flex w-full max-w-md flex-col items-center px-6 text-center">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 170, damping: 18, delay: 0.2 }}
                className="relative"
              >
                <span aria-hidden className="sigov-pulso absolute inset-[-22px] rounded-full" style={{ ['--pulso' as string]: '#6BB43B' }} />
                <LogoEnMovimiento size={84} quieto={!!reducir} />
              </motion.div>

              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45, duration: 0.5 }}
                className="mt-8 text-[12px] font-semibold tracking-[0.32em] text-white/65 uppercase"
              >
                Hasta pronto
              </motion.p>
              <motion.h2
                aria-hidden
                initial={{ opacity: 0, y: 22 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.6, duration: 0.55, ease: EASE }}
                className="font-marca mt-3 text-[clamp(34px,8vw,52px)] leading-[1.02] font-bold tracking-tight"
              >
                {primerNombre}
              </motion.h2>

              <motion.div
                initial={{ opacity: 0, scale: 0.85, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ delay: 0.95, type: 'spring', stiffness: 220, damping: 20 }}
                className="mt-5 inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.07] py-1.5 pr-4 pl-1.5"
              >
                <span className="grid size-8 place-items-center rounded-full bg-[#0B8637] text-white shadow-lg">
                  <motion.span
                    initial={{ scale: 0, rotate: -45 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ delay: 1.25, type: 'spring', stiffness: 300, damping: 15 }}
                  >
                    <Check className="size-4" strokeWidth={3} />
                  </motion.span>
                </span>
                <span className="text-left leading-tight">
                  <span className="block text-[14px] font-semibold">Sesión cerrada</span>
                  <span className="block text-[12px] text-white/65">De forma segura en este equipo</span>
                </span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.2 }}
                className="mt-10 w-full max-w-[260px]"
              >
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/12">
                  <motion.div
                    className="ml-auto h-full rounded-full bg-[linear-gradient(90deg,#6BB43B,#0B8637,#014B97)]"
                    initial={{ width: '100%' }}
                    animate={{ width: '0%' }}
                    transition={{ duration: MINIMO_MS / 1000 - 0.2, ease: [0.4, 0, 0.2, 1], delay: 0.2 }}
                  />
                </div>
                <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-white/75">
                  <ShieldCheck className="size-3.5 text-brand-lima" />
                  Gracias por tu trabajo de hoy
                </p>
              </motion.div>
            </div>

            <p className="absolute bottom-[max(20px,env(safe-area-inset-bottom))] text-[11px] tracking-[0.18em] text-white/60 uppercase">
              {APP.name} · {APP.tagline}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
