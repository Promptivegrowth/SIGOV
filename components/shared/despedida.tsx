'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { AnimatePresence, motion } from 'motion/react'
import { LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { MarcaDeTransicion, ICONO_ROL, nombreCorto, useOcultarCargas, aparece } from '@/components/shared/bienvenida'
import { RutaDeHitos } from '@/components/shared/ruta-de-hitos'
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
const MINIMO_MS = 1300
const TOPE_MS = 12000

/** Abre la confirmación de cierre de sesión. */
export function pedirCierreDeSesion(pedido: PedidoDeSalida) {
  window.dispatchEvent(new CustomEvent<PedidoDeSalida>(EVENTO, { detail: pedido }))
}

export function Despedida() {
  const pathname = usePathname()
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
      toast.error('No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.')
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
      {/* ═══ La confirmación: un diálogo sobrio, como los demás ═════════ */}
      <AlertDialog.Root open={confirmando} onOpenChange={setConfirmando}>
        <AnimatePresence>
          {confirmando && pedido && rol && Icono && (
            <AlertDialog.Portal forceMount>
              <AlertDialog.Overlay asChild forceMount>
                <motion.div
                  className="fixed inset-0 z-[150] bg-[#011D3D]/45 backdrop-blur-[3px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                />
              </AlertDialog.Overlay>
              <AlertDialog.Content asChild forceMount>
                <motion.div
                  className="bg-card text-card-foreground border-border fixed top-1/2 left-1/2 z-[151] w-[calc(100%-32px)] max-w-[420px] overflow-hidden rounded-2xl border p-6 shadow-[0_30px_80px_-24px_rgb(1_29_61/.55)] outline-none"
                  initial={{ opacity: 0, scale: 0.92, x: '-50%', y: '-46%' }}
                  animate={{ opacity: 1, scale: 1, x: '-50%', y: '-50%' }}
                  exit={{ opacity: 0, scale: 0.96, x: '-50%', y: '-48%' }}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                >
                  {/* Filete de marca y el ícono de la acción */}
                  <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#014B97,#0B8637_55%,#6BB43B)]" />
                  <span aria-hidden className="bg-danger-bg text-danger-ink mb-4 grid size-12 place-items-center rounded-2xl">
                    <motion.span initial={{ x: -6, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 300, damping: 18 }}>
                      <LogOut className="size-5" />
                    </motion.span>
                  </span>
                  <AlertDialog.Title className="text-lg leading-7 font-semibold">
                    ¿Cerrar sesión, {primerNombre}?
                  </AlertDialog.Title>
                  <AlertDialog.Description className="text-muted-foreground mt-1.5 text-sm leading-5">
                    Saldrás de {APP.name} solo en este equipo. Para volver a entrar necesitarás tu
                    usuario y contraseña.
                  </AlertDialog.Description>

                  {/* Quién sale y con qué rol */}
                  <div className="border-border bg-surface-subtle mt-4 flex items-center gap-3 rounded-xl border px-3 py-2.5">
                    <span aria-hidden className="bg-primary text-primary-foreground grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold">
                      {nombreCorto(pedido.nombre).split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-sm font-semibold">{nombreCorto(pedido.nombre)}</p>
                      <p className="text-muted-foreground flex items-center gap-1 text-xs"><Icono aria-hidden className="size-3" />{rol.label}</p>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <AlertDialog.Cancel asChild>
                      <Button type="button" variant="outline" className="min-h-11 sm:min-h-9">
                        Seguir trabajando
                      </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                      <Button
                        type="button"
                        variant="destructive"
                        className="min-h-11 sm:min-h-9"
                        onClick={(e) => { e.preventDefault(); void confirmar() }}
                      >
                        <LogOut className="size-4" />
                        Cerrar sesión
                      </Button>
                    </AlertDialog.Action>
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
            className="sigov-fondo-marca fixed inset-0 z-[200] flex items-center justify-center overflow-hidden text-white"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            <span className="sr-only">Sesión cerrada. Hasta pronto, {pedido.nombre}.</span>

            <div className="relative z-10 flex w-full max-w-md flex-col items-center px-6 text-center">
              <MarcaDeTransicion />

              <motion.p {...aparece(0.35)} className="mt-9 text-[13px] font-medium text-white/75">Hasta pronto</motion.p>
              <motion.h2 {...aparece(0.45)} aria-hidden className="mt-2 text-[32px] leading-9 font-semibold tracking-[-0.01em] text-white">
                {primerNombre}
              </motion.h2>
              <motion.p {...aparece(0.6)} className="mt-3 flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-sm text-white/90 backdrop-blur-sm">
                {/* El check se dibuja: la sesión quedó cerrada */}
                <svg aria-hidden viewBox="0 0 24 24" className="size-4">
                  <circle cx="12" cy="12" r="10" fill="none" stroke="#6BB43B" strokeWidth="2.2" pathLength={100} className="sigov-check-aro" />
                  <path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="#6BB43B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" pathLength={100} className="sigov-check-trazo" />
                </svg>
                Sesión cerrada de forma segura en este equipo
              </motion.p>

              <motion.div {...aparece(0.75)} className="mt-10 w-full max-w-[260px]">
                <RutaDeHitos />
                <p className="mt-4 text-xs text-white/75">Gracias por tu trabajo de hoy</p>
              </motion.div>
            </div>

            <p className="absolute bottom-[max(20px,env(safe-area-inset-bottom))] text-xs text-white/65">
              {APP.name} · {APP.tagline}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
