'use client'

import { ServiconLogo } from '@/components/shared/logo'
import { APP } from '@/lib/constants'
import { cn } from '@/lib/utils'

/**
 * La banda de marca de los primeros mockups.
 *
 * Dirección sobria (22/12, docs/DESIGN.md): la marca vive en la barra
 * lateral, así que ninguna pantalla la usa ya. Se conserva por si algún
 * entregable la pide, pero plana: el logotipo, SIGOV con la uve en verde y
 * nada más (sin la franja de campaña en degradado ni la retícula).
 */
export function BandaDeMarca({ className }: { className?: string }) {
  return (
    <div className={cn('bg-card border-border flex h-14 shrink-0 items-center gap-4 border-b px-4 lg:px-6', className)}>
      <ServiconLogo width={140} />
      <span className="bg-border h-6 w-px" aria-hidden />
      <div className="min-w-0">
        <p className="font-marca text-heading text-[20px] leading-5 font-bold">
          SIGO<span className="text-brand-green">V</span>
        </p>
        <p className="text-muted-foreground mt-0.5 hidden truncate text-[12px] leading-4 sm:block">
          {APP.fullName.replace('Sistema Integral de ', 'Sistema de ')}
        </p>
      </div>
    </div>
  )
}

/**
 * El pie con el lema de la campaña. Ya no cierra la pantalla (era
 * decoración en degradado); si un entregable lo pide, es una franja navy
 * plana con el lema en 12/500.
 */
export function PieDeCampana({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-9 shrink-0 items-center bg-[#013266] px-4 text-[12px] leading-4 font-medium text-white/80 lg:px-8 dark:bg-[#0A1A30]', className)}>
      <p>Trabajando por vías más seguras</p>
      <p className="ml-auto text-[#9FB3CC]">{APP.org}</p>
    </div>
  )
}
