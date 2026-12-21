import { cn } from '@/lib/utils'

/**
 * La cabecera de cada apartado.
 *
 * Rediseño 21/12 (solo presentación): la banda azul de la marca, la misma
 * noche del ingreso, con retícula, curvas de nivel, el filete azul-verde-lima
 * y el ícono del apartado en marca de agua. La banda trae su propio tema
 * (`.sigov-banda` en globals.css), así que las acciones, pestañas y filtros
 * que cada pantalla pone aquí se adaptan sin tocarlas. Mismas props.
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
    <div className={cn('sigov-banda', className)}>
      {Icon && (
        <span aria-hidden className="sigov-marca-agua pointer-events-none absolute top-1/2 right-6 -z-10 hidden -translate-y-1/2 text-white/[0.06] md:block lg:right-12">
          <Icon className="size-40 stroke-[1.25]" />
        </span>
      )}
      <div className="px-4 pt-5 pb-6 lg:px-8 lg:pt-7 lg:pb-8">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            {Icon && (
              <span className="sigov-sello hidden size-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_10px_24px_-12px_rgba(0,0,0,.6)] ring-1 ring-white/20 backdrop-blur-sm sm:flex">
                <Icon className="size-6" />
              </span>
            )}
            <div className="sigov-titulo min-w-0">
              <h1 className="font-marca truncate text-[24px] leading-tight font-bold tracking-tight lg:text-[30px]">{title}</h1>
              <span aria-hidden className="sigov-filete mt-2 block h-[3px] w-16 rounded-full bg-[linear-gradient(90deg,#6BB43B_0%,#9BE15D_100%)] shadow-[0_0_12px_rgba(107,180,59,.6)]" />
              {description && (
                <p className="mt-2.5 max-w-2xl text-[13.5px] leading-snug text-white/75">
                  {description}
                </p>
              )}
            </div>
          </div>
          {/* max-w-full: con muchas acciones el grupo baja de línea y se
              reparte en filas, en vez de salirse de la pantalla por la derecha */}
          {actions && <div className="sigov-titulo flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-full sm:justify-end">{actions}</div>}
        </div>
        {children && <div className="mt-5">{children}</div>}
      </div>
    </div>
  )
}

export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('sigov-entrada px-4 py-5 lg:px-8 lg:py-6', className)}>{children}</div>
}
