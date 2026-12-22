import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  // Rediseño sobrio (22/12/2026): rectángulo de 4 px con filete de 1 px,
  // neutro por defecto. El tono solo para estados reales; el texto usa la
  // «tinta» de cada estado, que pasa AA sobre su fondo tenue.
  'inline-flex items-center justify-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs leading-4 font-medium w-fit whitespace-nowrap shrink-0 tabular-nums [&>svg]:size-3 transition-colors',
  {
    variants: {
      variant: {
        default: 'border-neutral-border bg-neutral-bg text-neutral-ink',
        neutral: 'border-neutral-border bg-neutral-bg text-neutral-ink',
        secondary: 'border-neutral-border bg-neutral-bg text-neutral-ink',
        outline: 'border-border-strong bg-transparent text-text-secondary',
        success: 'border-success-border bg-success-bg text-success-ink',
        warning: 'border-warning-border bg-warning-bg text-warning-ink',
        danger: 'border-danger-border bg-danger-bg text-danger-ink',
        destructive: 'border-danger-border bg-danger-bg text-danger-ink',
        info: 'border-info-border bg-info-bg text-info-ink',
        observado: 'border-observado-border bg-observado-bg text-observado-ink',
        accent: 'border-observado-border bg-observado-bg text-observado-ink',
        // El único estado con relleno sólido
        vencido: 'border-transparent bg-sem-vencido text-sem-vencido-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  }
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'span'
  return <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}

/** Las variantes de `<Badge>`; los mapas de estado de lib/constants.ts usan las tonales */
type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>

export { Badge, badgeVariants, type BadgeVariant }
