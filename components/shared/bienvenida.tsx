'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import {
  ClipboardCheck, Eye, HardHat, ShieldCheck, Settings2, Users, type LucideIcon,
} from 'lucide-react'
import { MarcaServicon } from '@/components/shared/logo-animado'
import { RutaDeHitos } from '@/components/shared/ruta-de-hitos'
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
// Breve: se lee el nombre y el rol, y el sistema ya está detrás
const MINIMO_MS = 1500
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
// Las mismas etapas, en corto, para los hitos de la ruta
const HITOS = ['Sesión', 'Contrato', 'Tu espacio']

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

/**
 * El fondo de las transiciones: navy plano de la marca (DESIGN.md: sin halo,
 * retícula ni carril). Se conserva la firma; el color del rol ya no tiñe.
 */
export function FondoDeTransicion(_props: { color: string }) {
  return <div aria-hidden className="sigov-fondo-marca absolute inset-0" />
}

/** La marca de las transiciones: el isotipo Servicon en ciclo, con su aro, y «SIGOV» con la V lima */
export function MarcaDeTransicion() {
  return (
    <div className="flex flex-col items-center gap-4">
      <MarcaServicon size={72} modo="ciclo" anillo titulo="" className="shadow-[0_14px_36px_-12px_rgb(0_0_0/.6)]" />
      <span className="sigov-logo-palabra font-marca text-2xl leading-none font-bold tracking-[0.04em] text-white">
        SIGO<span className="text-brand-lima">V</span>
      </span>
    </div>
  )
}

/** Entrada de cada línea de la transición: sube y aparece, en cascada */
export function aparece(retraso: number) {
  return {
    initial: { opacity: 0, y: 10, filter: 'blur(4px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 0.5, delay: retraso, ease: [0.2, 0.7, 0.2, 1] as const },
  }
}

export function Bienvenida() {
  const pathname = usePathname()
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
    const rotar = setInterval(() => setPaso((p) => Math.min(p + 1, PASOS.length - 1)), 600)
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
          className="sigov-fondo-marca fixed inset-0 z-[200] flex items-center justify-center overflow-hidden text-white"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
        >
          <span className="sr-only">Bienvenida, {datos.nombre}, {rol.label}</span>
          <div className="relative z-10 flex w-full max-w-md flex-col items-center px-6 text-center">
            <MarcaDeTransicion />

            <motion.p {...aparece(0.35)} className="mt-9 text-[13px] font-medium text-white/75">Te damos la bienvenida</motion.p>
            <h2 aria-hidden className="mt-2 text-[32px] leading-9 font-semibold tracking-[-0.01em] text-white">
              {nombreCorto(datos.nombre).split(' ').map((palabra, i) => (
                <motion.span key={i} {...aparece(0.45 + i * 0.1)} className="inline-block not-last:mr-[0.25em]">
                  {palabra}
                </motion.span>
              ))}
            </h2>
            <motion.p {...aparece(0.7)} className="mt-3 flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-sm text-white/90 backdrop-blur-sm">
              <Icono aria-hidden className="size-4 text-white/70" />
              {rol.label}
              <span className="text-white/60">· {rol.alias}</span>
            </motion.p>

            <motion.div {...aparece(0.85)} className="mt-10 w-full max-w-[300px]">
              <RutaDeHitos pasos={HITOS} actual={paso} />
              <p aria-hidden className="mt-4 text-xs text-white/75">{PASOS[paso]}…</p>
            </motion.div>
          </div>

          <p className="absolute bottom-[max(20px,env(safe-area-inset-bottom))] text-xs text-white/65">
            {APP.name} · {APP.tagline}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
