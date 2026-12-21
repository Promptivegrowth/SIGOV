'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ClipboardCheck, Eye, HardHat, ShieldCheck, Settings2, Users, type LucideIcon,
} from 'lucide-react'
import { LogoEnMovimiento } from '@/components/shared/preloader'
import { ROLES, APP, type Role } from '@/lib/constants'

/**
 * La bienvenida al entrar.
 *
 * Vive en el layout raíz (dentro de Providers) y no en el login: así cubre
 * el salto de /login al sistema sin que se vea el corte, y se retira recién
 * cuando la ruta ya cambió y pasó el tiempo mínimo para leerla. Es solo
 * presentación: el ingreso y la navegación siguen igual.
 */

export interface DatosBienvenida {
  nombre: string
  rol: Role
}

const EVENTO = 'sigov:bienvenida'
const MINIMO_MS = 2600
// Tope por si algo falla; holgado porque en desarrollo la primera carga de una ruta compila
const TOPE_MS = 15000

export const ICONO_ROL: Record<Role, LucideIcon> = {
  admin: Settings2,
  supervisor: ClipboardCheck,
  residente: Users,
  jefe_cuadrilla: HardHat,
  ing_seguridad: ShieldCheck,
  visor: Eye,
}

const PASOS = ['Sesión iniciada', 'Cargando tu contrato', 'Preparando tu espacio de trabajo']

export function mostrarBienvenida(datos: DatosBienvenida) {
  window.dispatchEvent(new CustomEvent<DatosBienvenida>(EVENTO, { detail: datos }))
}

/** "Luis Bravo Camus" → "Luis Bravo": nombre y primer apellido */
export function nombreCorto(nombre: string) {
  return nombre.trim().split(/\s+/).slice(0, 2).join(' ')
}

/**
 * Mientras dura una transición de entrada o salida, las pantallas de carga
 * antiguas (rutas y arranque) quedan ocultas por CSS: html[data-transicion].
 */
export function useOcultarCargas(activa: boolean) {
  React.useEffect(() => {
    if (!activa) return
    document.documentElement.setAttribute('data-transicion', '')
    return () => document.documentElement.removeAttribute('data-transicion')
  }, [activa])
}

/** El fondo de las transiciones: halo del color del rol, retícula vial y el carril que avanza. */
export function FondoDeTransicion({ color }: { color: string }) {
  return (
    <>
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background: `radial-gradient(60% 55% at 50% 42%, color-mix(in oklch, ${color} 38%, transparent) 0%, transparent 70%), radial-gradient(90% 70% at 50% 110%, rgba(11,134,55,.35) 0%, transparent 60%), linear-gradient(180deg,#011A36 0%,#013266 100%)`,
        }}
      />
      <div aria-hidden className="sigov-reticula absolute inset-0 opacity-[0.10]" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[22%] overflow-hidden opacity-70 [perspective:420px] [mask-image:linear-gradient(to_top,#000_35%,transparent)]">
        <div className="sigov-carril absolute left-1/2 h-[220%] w-[40%] -translate-x-1/2 [transform:rotateX(62deg)] [transform-origin:50%_0%]" />
      </div>
    </>
  )
}

export function Bienvenida() {
  const pathname = usePathname()
  const reducir = useReducedMotion()
  const [datos, setDatos] = React.useState<DatosBienvenida | null>(null)
  const [minimoCumplido, setMinimoCumplido] = React.useState(false)
  const [paso, setPaso] = React.useState(0)

  React.useEffect(() => {
    const alRecibir = (e: Event) => {
      setDatos((e as CustomEvent<DatosBienvenida>).detail)
      setMinimoCumplido(false)
      setPaso(0)
    }
    window.addEventListener(EVENTO, alRecibir)
    return () => window.removeEventListener(EVENTO, alRecibir)
  }, [])

  // Tiempo mínimo para leerla, rotación de mensajes y un tope por si la ruta no llega
  React.useEffect(() => {
    if (!datos) return
    const minimo = setTimeout(() => setMinimoCumplido(true), MINIMO_MS)
    const tope = setTimeout(() => setDatos(null), TOPE_MS)
    const rotar = setInterval(() => setPaso((p) => Math.min(p + 1, PASOS.length - 1)), 900)
    return () => { clearTimeout(minimo); clearTimeout(tope); clearInterval(rotar) }
  }, [datos])

  // Mientras está la bienvenida, las pantallas de carga de las rutas se ocultan:
  // así no asoma «Abriendo SIGOV» ni «Cargando tu contrato» encima o detrás de ella.
  useOcultarCargas(!!datos)

  // Se retira cuando el sistema ya pintó: la ruta salió de /login y no queda
  // ninguna pantalla de carga montada (la ruta cambia antes de que cargue la página).
  React.useEffect(() => {
    if (!datos || !minimoCumplido || pathname === '/login') return
    const listo = () => !document.querySelector('.sigov-pantalla-carga')
    if (listo()) { setDatos(null); return }
    const vigilar = setInterval(() => { if (listo()) setDatos(null) }, 120)
    return () => clearInterval(vigilar)
  }, [datos, minimoCumplido, pathname])

  const rol = datos ? ROLES[datos.rol] : null
  const Icono = datos ? ICONO_ROL[datos.rol] : null

  return (
    <AnimatePresence>
      {datos && rol && Icono && (
        <motion.div
          key="bienvenida"
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-[#011A36] text-white"
          initial={reducir ? { opacity: 0 } : { clipPath: 'circle(0% at 50% 60%)' }}
          animate={reducir ? { opacity: 1 } : { clipPath: 'circle(150% at 50% 60%)' }}
          exit={{ opacity: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
          transition={{ duration: 0.6, ease: [0.65, 0, 0.35, 1] }}
        >
          <span className="sr-only">Bienvenida, {datos.nombre}, {rol.label}</span>
          <FondoDeTransicion color={rol.color} />
          <div className="relative z-10 flex w-full max-w-md flex-col items-center px-6 text-center">
            <motion.div
              initial={{ scale: 0.4, opacity: 0, rotate: -40 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 160, damping: 16, delay: 0.25 }}
              className="relative"
            >
              <span aria-hidden className="sigov-pulso absolute inset-[-22px] rounded-full" style={{ ['--pulso' as string]: rol.color }} />
              <LogoEnMovimiento size={92} quieto={!!reducir} />
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.5 }}
              className="mt-8 text-[12px] font-semibold tracking-[0.32em] text-white/60 uppercase"
            >
              Te damos la bienvenida
            </motion.p>

            {/* Palabra por palabra y sin filtros: en un Android de obra, desenfocar letra por letra se traba */}
            <h2 aria-hidden className="font-marca mt-3 text-[clamp(34px,8vw,52px)] leading-[1.02] font-bold tracking-tight">
              {nombreCorto(datos.nombre).split(' ').map((palabra, i) => (
                <motion.span
                  key={i}
                  className="mx-[0.12em] inline-block"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.6 + i * 0.12, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                >
                  {palabra}
                </motion.span>
              ))}
            </h2>

            <motion.div
              initial={{ opacity: 0, scale: 0.85, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: 1.05, type: 'spring', stiffness: 220, damping: 20 }}
              className="mt-5 inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.07] py-1.5 pr-4 pl-1.5 backdrop-blur-md"
            >
              <span className="grid size-8 place-items-center rounded-full text-white shadow-lg" style={{ background: rol.color }}>
                <Icono className="size-4" />
              </span>
              <span className="text-left leading-tight">
                <span className="block text-[14px] font-semibold">{rol.label}</span>
                <span className="block text-[12px] text-white/60">{rol.alias}</span>
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.3 }}
              className="mt-10 w-full max-w-[260px]"
            >
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/12">
                <motion.div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#014B97,#0B8637,#6BB43B)]"
                  initial={{ width: '4%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: MINIMO_MS / 1000 - 0.3, ease: [0.4, 0, 0.2, 1], delay: 0.2 }}
                />
              </div>
              <div className="relative mt-3 h-5">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={paso}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                    aria-hidden
                    className="text-[12.5px] text-white/75"
                  >
                    {PASOS[paso]}…
                  </motion.p>
                </AnimatePresence>
              </div>
            </motion.div>
          </div>

          <p className="absolute bottom-[max(20px,env(safe-area-inset-bottom))] text-[11px] tracking-[0.18em] text-white/60 uppercase">
            {APP.name} · {APP.tagline}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
