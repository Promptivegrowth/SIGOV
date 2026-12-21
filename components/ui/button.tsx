'use client'

import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98]",
  {
    variants: {
      variant: {
        // Rediseño 21/12: un brillo de arriba hacia abajo y una sombra del
        // mismo tono que se levanta al pasar el puntero
        default:
          'bg-primary text-primary-foreground bg-[linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,0)_60%)] shadow-[0_1px_2px_rgb(1_50_102/.2),inset_0_1px_0_rgba(255,255,255,.12)] hover:-translate-y-px hover:bg-primary/92 hover:shadow-[0_8px_18px_-8px_color-mix(in_oklch,var(--primary)_70%,transparent)] font-semibold',
        accent:
          'bg-accent text-accent-foreground bg-[linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0)_60%)] shadow-[0_1px_2px_rgb(1_50_102/.2),inset_0_1px_0_rgba(255,255,255,.14)] hover:-translate-y-px hover:bg-accent/92 hover:shadow-[0_8px_18px_-8px_color-mix(in_oklch,var(--accent)_75%,transparent)] font-semibold',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline:
          'border border-border bg-card shadow-[0_1px_2px_rgb(1_50_102/.05)] hover:bg-secondary hover:border-primary/35',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/70',
        ghost:
          'hover:bg-secondary hover:text-secondary-foreground',
        link:
          'text-primary underline-offset-4 hover:underline',
        success:
          'bg-success text-white shadow-sm hover:bg-success/90',
      },
      size: {
        // En el celular y la tableta (por debajo de lg) todo objetivo mide
        // al menos 44 px: se toca con el dedo, a veces con guantes. En
        // escritorio se conservan las medidas compactas de siempre.
        default: 'h-9 px-4 py-2 max-lg:h-11',
        sm: 'h-8 rounded-md px-3 text-xs max-lg:h-11 max-lg:text-[13px]',
        lg: 'h-11 rounded-lg px-6 text-base',
        /** Modo campo: se usa con guantes, bajo el sol */
        field: 'h-14 rounded-xl px-6 text-base font-semibold min-w-14',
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
