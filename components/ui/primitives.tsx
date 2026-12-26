'use client'

import * as React from 'react'
import { motion } from 'motion/react'
import * as AvatarPrimitive from '@radix-ui/react-avatar'
import * as SeparatorPrimitive from '@radix-ui/react-separator'
import * as ProgressPrimitive from '@radix-ui/react-progress'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Check, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

// ─── Avatar ───────────────────────────────────────────────────────────────
function Avatar({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Root>) {
  return (
    <AvatarPrimitive.Root
      className={cn('relative flex size-9 shrink-0 overflow-hidden rounded-full', className)}
      {...props}
    />
  )
}
function AvatarImage({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  return <AvatarPrimitive.Image className={cn('aspect-square size-full object-cover', className)} {...props} />
}
function AvatarFallback({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      className={cn('bg-secondary text-secondary-foreground flex size-full items-center justify-center rounded-full text-xs font-semibold', className)}
      {...props}
    />
  )
}

// ─── Separator ────────────────────────────────────────────────────────────
function Separator({
  className,
  orientation = 'horizontal',
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      decorative
      orientation={orientation}
      className={cn(
        'bg-border shrink-0',
        orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px',
        className
      )}
      {...props}
    />
  )
}

// ─── Progress ─────────────────────────────────────────────────────────────
function Progress({
  className,
  value,
  indicatorClassName,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { indicatorClassName?: string }) {
  return (
    <ProgressPrimitive.Root
      className={cn('bg-secondary relative h-2 w-full overflow-hidden rounded-full', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={cn('bg-primary h-full w-full flex-1 rounded-full transition-transform duration-500 ease-out', indicatorClassName)}
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

// ─── Switch ───────────────────────────────────────────────────────────────
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer data-[state=checked]:bg-primary data-[state=unchecked]:bg-input inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors',
        // Área táctil de 44 px en el celular sin agrandar el interruptor
        'tactil',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="bg-background pointer-events-none block size-4 rounded-full shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  )
}

// ─── Checkbox ─────────────────────────────────────────────────────────────
function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'peer border-input data-[state=checked]:bg-primary data-[state=checked]:border-primary data-[state=checked]:text-primary-foreground',
        'size-4 shrink-0 rounded-[4px] border border-border-strong transition-colors duration-150 outline-none max-lg:size-5',
        // Área táctil de 44 px en el celular sin agrandar la casilla
        'tactil',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        {props.checked === 'indeterminate' ? <Minus className="size-3" /> : <Check className="size-3.5" strokeWidth={3} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

// ─── Tooltip ──────────────────────────────────────────────────────────────
const TooltipProvider = TooltipPrimitive.Provider
const TooltipRoot = TooltipPrimitive.Root
const TooltipTrigger = TooltipPrimitive.Trigger

function TooltipContent({ className, sideOffset = 6, ...props }: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'bg-foreground text-background z-50 overflow-hidden rounded-sm px-2 py-1 text-xs font-medium shadow-overlay',
          'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          className
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
}

/** Atajo: <Tip label="...">{trigger}</Tip> */
function Tip({ label, children, side = 'top' }: { label: React.ReactNode; children: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <TooltipRoot>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </TooltipRoot>
  )
}

// ─── Tabs ─────────────────────────────────────────────────────────────────
const Tabs = TabsPrimitive.Root

/**
 * Dos formas: `underline` (por defecto) para las secciones de una pantalla,
 * con subrayado de 2 px en la activa; `segmented` para los selectores de
 * vista, un grupo con borde de 32 px. Las pestañas leen la forma del grupo.
 */
function TabsList({
  className,
  variant = 'underline',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  /** `pildoras` (26/12): muchas secciones (Configuración); cada una es un botón
   *  con borde y la activa en azul de marca, para que se lea como clicable */
  variant?: 'underline' | 'segmented' | 'pildoras'
}) {
  return (
    <TabsPrimitive.List
      data-variant={variant}
      className={cn(
        'group/tabs max-w-full items-center',
        variant === 'underline'
          // El filete inferior va como sombra interior: no se corta al deslizar
          ? 'flex w-full gap-5 shadow-[inset_0_-1px_0_var(--border)]'
          : variant === 'pildoras'
          ? 'flex w-full flex-wrap gap-2 py-1'
          : 'border-border-strong bg-surface-subtle inline-flex h-8 gap-0.5 rounded-md border p-0.5 max-lg:h-auto',
        // En el celular las pestañas no se apilan ni se montan sobre el
        // contenido: corren en una sola fila que se desliza de lado
        'no-scrollbar max-lg:flex-nowrap max-lg:justify-start max-lg:overflow-x-auto',
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'ring-offset-background text-text-secondary hover:text-foreground inline-flex shrink-0 items-center justify-center gap-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
        // Subrayado: 14/500 secundario; activa 14/600 primario con barra de 2 px
        'group-data-[variant=underline]/tabs:h-10 group-data-[variant=underline]/tabs:border-b-2 group-data-[variant=underline]/tabs:border-transparent group-data-[variant=underline]/tabs:px-0.5 max-lg:group-data-[variant=underline]/tabs:h-11',
        'group-data-[variant=underline]/tabs:data-[state=active]:border-primary group-data-[variant=underline]/tabs:data-[state=active]:text-primary group-data-[variant=underline]/tabs:data-[state=active]:font-semibold',
        // Segmentado: activa en blanco con borde
        'group-data-[variant=segmented]/tabs:h-full group-data-[variant=segmented]/tabs:rounded-sm group-data-[variant=segmented]/tabs:border group-data-[variant=segmented]/tabs:border-transparent group-data-[variant=segmented]/tabs:px-3 group-data-[variant=segmented]/tabs:text-[13px] max-lg:group-data-[variant=segmented]/tabs:min-h-11',
        'group-data-[variant=segmented]/tabs:data-[state=active]:bg-card group-data-[variant=segmented]/tabs:data-[state=active]:border-border group-data-[variant=segmented]/tabs:data-[state=active]:text-foreground',
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn('ring-offset-background focus-visible:outline-none data-[state=active]:animate-in data-[state=active]:fade-in-50', className)}
      {...props}
    />
  )
}

// ─── ScrollArea ───────────────────────────────────────────────────────────
function ScrollArea({ className, children, ...props }: React.ComponentProps<typeof ScrollAreaPrimitive.Root>) {
  return (
    <ScrollAreaPrimitive.Root className={cn('relative overflow-hidden', className)} {...props}>
      <ScrollAreaPrimitive.Viewport className="size-full rounded-[inherit]">{children}</ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className="flex touch-none p-0.5 transition-colors select-none w-2.5"
      >
        <ScrollAreaPrimitive.Thumb className="bg-border relative flex-1 rounded-full" />
      </ScrollAreaPrimitive.Scrollbar>
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

// ─── Popover ──────────────────────────────────────────────────────────────
const Popover = PopoverPrimitive.Root
const PopoverTrigger = PopoverPrimitive.Trigger
const PopoverAnchor = PopoverPrimitive.Anchor

function PopoverContent({ className, align = 'center', sideOffset = 6, ...props }: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'bg-popover text-popover-foreground z-50 w-72 rounded-xl border border-border p-4 shadow-overlay outline-none',
          'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-200 ease-[cubic-bezier(.2,.8,.2,1)]',
          'data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2',
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

// ─── Control segmentado ───────────────────────────────────────────────────
export interface SegmentedOption<T extends string> {
  value: T
  label: React.ReactNode
  icon?: React.ComponentType<{ className?: string }>
  /** Cifra al lado del texto (tabular, terciaria) */
  count?: React.ReactNode
  /** Algo más tras el texto (p. ej. un punto de estado) */
  extra?: React.ReactNode
  disabled?: boolean
  title?: string
}

/**
 * Selector de vista o filtro (DESIGN.md · Tabs): grupo con borde, 32 px en
 * escritorio y 44 en el celular; la opción activa en blanco con borde. Nunca
 * parte el texto («30 días» va en una línea): si no cabe, el grupo se desliza.
 *
 * - `mode="pressed"` (por defecto): botones con `aria-pressed` (filtros).
 * - `mode="tabs"`: `role="tablist"` + `aria-selected` (cambia de sección).
 * - `fill`: en el celular ocupa todo el ancho con opciones iguales.
 * - `size="sm"`: 32 px también en el celular (barras densas, paneles).
 * - `value={null}` deja todas sin marcar; `onChange` recibe la opción tocada.
 */
function SegmentedControl<T extends string>({
  options, value, onChange, ariaLabel, size = 'md', mode = 'pressed', fill = false, className, optionClassName,
}: {
  options: readonly SegmentedOption<T>[]
  value: T | null
  onChange: (v: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  mode?: 'pressed' | 'tabs'
  fill?: boolean
  className?: string
  optionClassName?: string
}) {
  const tabs = mode === 'tabs'
  // La píldora de la opción activa se desliza a la nueva (26/12); una por control
  const pildora = React.useId()
  return (
    <div
      role={tabs ? 'tablist' : 'group'}
      aria-label={ariaLabel}
      className={cn(
        'border-border bg-surface-subtle no-scrollbar max-w-full items-stretch gap-0.5 overflow-x-auto rounded-md border p-0.5',
        size === 'md' ? 'h-11 lg:h-8' : 'h-8',
        fill ? 'flex w-full sm:inline-flex sm:w-auto' : 'inline-flex',
        className
      )}
    >
      {options.map((o) => {
        const on = value === o.value
        const Icono = o.icon
        return (
          <button
            key={o.value}
            type="button"
            role={tabs ? 'tab' : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            disabled={o.disabled}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative isolate inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm border border-transparent px-3 text-[13px] leading-4 font-medium whitespace-nowrap transition-colors duration-200 ease-out',
              'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
              fill && 'flex-1 sm:flex-none',
              on ? 'text-primary font-semibold' : 'text-text-secondary hover:text-foreground',
              optionClassName
            )}
          >
            {on && (
              <motion.span
                layoutId={pildora}
                aria-hidden
                className="bg-card border-border-strong absolute inset-0 -z-10 rounded-[5px] border shadow-[0_1px_3px_rgb(15_27_45/.12)]"
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
            {Icono && <Icono className="size-3.5 shrink-0" />}
            {o.label}
            {o.count != null && <span className="text-muted-foreground tabular-nums">{o.count}</span>}
            {o.extra}
          </button>
        )
      })}
    </div>
  )
}

export {
  SegmentedControl,
  Avatar, AvatarImage, AvatarFallback,
  Separator, Progress, Switch, Checkbox,
  TooltipProvider, TooltipRoot, TooltipTrigger, TooltipContent, Tip,
  Tabs, TabsList, TabsTrigger, TabsContent,
  ScrollArea,
  Popover, PopoverTrigger, PopoverContent, PopoverAnchor,
}
