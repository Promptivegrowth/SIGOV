'use client'

import { Check, ChevronsUpDown, Building2 } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
} from '@/components/ui/select'
import { useSession } from '@/lib/hooks/use-session'
import { ROLES } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { Tip } from '@/components/ui/primitives'

/** Las dos primeras letras del código («PRUEBA» → «PR»): el código entero no cabe en el cuadro */
const sigla = (code: string) => code.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()

export function ServiceSwitcher({ collapsed }: { collapsed?: boolean }) {
  const { services, service, switchService, role } = useSession()

  const trigger = (
    <button
      aria-label={`Contrato activo: ${service.name}. Cambiar de contrato`}
      className={cn(
        // Un campo plano sobre el navy: borde blanco al 16 %, sin relleno
        'group flex min-h-11 w-full items-center gap-2.5 rounded-md border border-white/[0.16] px-2 py-1.5 text-left transition-colors duration-150 ease-out hover:bg-white/[0.06]',
        collapsed && 'lg:justify-center lg:border-transparent lg:px-0'
      )}
    >
      <span
        className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[4px] text-[12px] leading-4 font-semibold text-white"
        style={{ background: service.color }}
        title={service.code}
      >
        {sigla(service.code)}
      </span>
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] leading-4 font-semibold text-white">
              {service.name}
            </span>
            <span className="mt-0.5 block truncate text-[12px] leading-4 text-[#9FB3CC]">
              {ROLES[role].label}
              {service.contract_code ? ` · ${service.contract_code}` : ''}
            </span>
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-[#9FB3CC] transition-colors group-hover:text-white" />
        </>
      )}
    </button>
  )

  if (services.length <= 1) {
    return collapsed ? <Tip label={service.name} side="right">{trigger}</Tip> : trigger
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {collapsed ? <Tip label={service.name} side="right">{trigger}</Tip> : trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72" sideOffset={8}>
        <DropdownMenuLabel className="flex items-center gap-1.5">
          <Building2 aria-hidden className="size-4" />
          Servicios / contratos
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {services.map((s) => (
          <DropdownMenuItem
            key={s.id}
            onSelect={() => switchService(s.id)}
            className="items-start gap-2.5 py-2.5"
          >
            <span
              className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[4px] text-[12px] leading-4 font-semibold text-white"
              style={{ background: s.color }}
              title={s.code}
            >
              {sigla(s.code)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] leading-5 font-medium">{s.name}</span>
              <span className="text-muted-foreground block truncate text-[12px] leading-4">
                {ROLES[s.role].label}
                {s.client_name ? ` · ${s.client_name}` : ''}
              </span>
              <span className="mt-1 flex flex-wrap gap-1">
                {Object.entries(s.modules)
                  .filter(([, v]) => v)
                  .slice(0, 4)
                  .map(([k]) => (
                    <span key={k} className="border-border text-text-secondary rounded-[4px] border px-1 text-[12px] leading-4 capitalize">
                      {k}
                    </span>
                  ))}
              </span>
            </span>
            {s.id === service.id && <Check className="text-primary mt-0.5 size-4 shrink-0" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <div className="text-muted-foreground px-2 py-1.5 text-[12px] leading-4">
          Cada servicio mantiene su información completamente separada.
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
