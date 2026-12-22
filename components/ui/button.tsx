'use client'

import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  // Rediseño sobrio (22/12/2026): plano, sin degradado, sombra, translate ni scale.
  // Solo cambian color y fondo, en 150 ms.
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active',
        // Se conserva en la API, pero se ve como el primario (el naranja no va en CTAs)
        accent:
          'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive-hover',
        outline:
          'border border-border-strong bg-card text-foreground hover:bg-surface-subtle',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-surface-subtle',
        ghost:
          'text-text-secondary hover:bg-surface-subtle hover:text-foreground',
        link:
          'text-primary underline-offset-4 hover:underline',
        // Se conserva en la API, pero se ve como el primario (el verde es solo semáforo)
        success:
          'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active',
      },
      size: {
        // En el celular y la tableta (por debajo de lg) todo objetivo mide
        // al menos 44 px: se toca con el dedo, a veces con guantes. En
        // escritorio se conservan las medidas compactas de siempre.
        default: 'h-9 px-4 py-2 max-lg:h-11',
        sm: 'h-8 px-3 text-xs max-lg:h-11 max-lg:text-[13px]',
        lg: 'h-11 px-6 text-base',
        /** Modo campo: se usa con guantes, bajo el sol */
        field: 'h-14 px-6 text-base font-semibold min-w-14',
        icon: 'size-9 max-lg:size-11',
        'icon-sm': 'size-8 max-lg:size-11',
        'icon-lg': 'size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <>
            <Loader2 className="animate-spin" />
            {children}
          </>
        ) : (
          children
        )}
      </Comp>
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
