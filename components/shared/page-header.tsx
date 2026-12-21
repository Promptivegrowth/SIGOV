import { cn } from '@/lib/utils'

/**
 * La cabecera de cada apartado.
 *
 * Rediseño 21/12 (solo presentación): título en la tipografía de la marca
 * con su filete azul-verde-lima debajo, el ícono en un sello azul de la
 * marca y una veladura muy tenue que separa la cabecera del cuerpo sin la
 * línea dura de antes. Mismas props en todas las pantallas.
 */
export function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
  className,
  children,
}: {
  title: string
  description?: string
  icon?: React.ComponentType<{ className?: string }>
  actions?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'border-b border-border/60 bg-[linear-gradient(180deg,color-mix(in_oklch,var(--primary)_5%,var(--card))_0%,var(--background)_100%)]',
        className
      )}
    >
      <div className="px-4 py-4 lg:px-8 lg:py-6">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            {Icon && (
              <span className="hidden size-11 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#013266_0%,#014B97_100%)] text-white shadow-[0_8px_18px_-10px_rgb(1_50_102/0.8)] ring-1 ring-white/10 sm:flex">
                <Icon className="size-5" />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="font-marca truncate text-[22px] leading-tight font-bold tracking-tight lg:text-[28px]">{title}</h1>
              <span aria-hidden className="mt-2 block h-[3px] w-14 rounded-full bg-[linear-gradient(90deg,#014B97_0%,#0B8637_60%,#6BB43B_100%)]" />
              {description && (
                <p className="text-muted-foreground mt-2.5 max-w-2xl text-[13.5px] leading-snug">
                  {description}
                </p>
              )}
            </div>
          </div>
          {/* max-w-full: con muchas acciones el grupo baja de línea y se
              reparte en filas, en vez de salirse de la pantalla por la derecha */}
          {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-full sm:justify-end">{actions}</div>}
        </div>
        {children && <div className="mt-5">{children}</div>}
      </div>
    </div>
  )
}

export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('px-4 py-5 lg:px-8 lg:py-6', className)}>{children}</div>
}
