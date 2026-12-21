'use client'

import * as React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { Toaster } from 'sonner'
import { MotionConfig } from 'motion/react'
import { TooltipProvider } from '@/components/ui/primitives'
import { instalarPuenteArchivos } from '@/lib/app-nativa'
import { Bienvenida } from '@/components/shared/bienvenida'
import { Despedida } from '@/components/shared/despedida'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // El campo trabaja con datos que cambian por hora, no por segundo
        staleTime: 60_000,
        gcTime: 30 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error: any) => {
          if (error?.status === 401 || error?.status === 403) return false
          return failureCount < 2
        },
        networkMode: 'offlineFirst',
      },
      mutations: { networkMode: 'offlineFirst', retry: 1 },
    },
  })
}

let browserQueryClient: QueryClient | undefined

/**
 * Ronda 7 (R7-JEF-04): al salir o entrar con otra cuenta en la misma pestaña no debe quedar en
 * memoria nada de la cuenta anterior (p. ej., PCI en borrador visibles para Residente que
 * aparecían un instante a un Jefe mientras se recargaba la lista).
 */
export function limpiarCacheDeConsultas() {
  browserQueryClient?.cancelQueries()
  browserQueryClient?.clear()
}

function getQueryClient() {
  if (typeof window === 'undefined') return makeQueryClient()
  return (browserQueryClient ??= makeQueryClient())
}

export function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient()
  // En el celular los avisos bajan al centro, donde se ven; en escritorio, a la derecha
  const [movil, setMovil] = React.useState(false)
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023.98px)')
    const alCambiar = () => setMovil(mq.matches)
    alCambiar()
    mq.addEventListener('change', alCambiar)
    return () => mq.removeEventListener('change', alCambiar)
  }, [])

  React.useEffect(() => {
    // Avisa al preloader que la app ya está viva
    window.dispatchEvent(new Event('sigov:ready'))
    // Dentro de la app Android, las descargas van a Descargas/SIGOV por el puente nativo
    instalarPuenteArchivos()
  }, [])

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {/* Quien pidió menos movimiento en su sistema no ve desplazamientos ni giros */}
      <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={250} skipDelayDuration={400}>
          {children}
          <Bienvenida />
          <Despedida />
          <Toaster
            position={movil ? 'top-center' : 'top-right'}
            richColors
            closeButton
            expand={false}
            toastOptions={{
              classNames: {
                toast: 'rounded-xl border border-border shadow-[0_18px_40px_-18px_rgb(1_50_102/0.45)]',
                title: 'font-semibold text-sm',
                description: 'text-[13px]',
              },
            }}
          />
        </TooltipProvider>
      </QueryClientProvider>
      </MotionConfig>
    </ThemeProvider>
  )
}
