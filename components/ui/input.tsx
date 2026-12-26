'use client'

import * as React from 'react'
import * as LabelPrimitive from '@radix-ui/react-label'
import { cn } from '@/lib/utils'
import { useSugerencias } from '@/components/ui/sugerencias'

const CLASES_INPUT = ['border-border-strong bg-card flex h-9 w-full min-w-0 rounded-[8px] border px-3 py-1 text-sm max-lg:h-11 max-lg:text-base transition-[color,box-shadow,border-color] duration-200 outline-none',
        'file:text-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium',
        'placeholder:text-text-tertiary',
        // Foco (26/12): borde en el primario y un halo suave de 4 px a su alrededor
        'hover:border-text-tertiary focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_1px_2px_rgb(15_27_45/.06)]',
        'aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive',
        'disabled:cursor-not-allowed disabled:opacity-50']

export type InputProps = React.ComponentProps<'input'> & {
  /**
   * Lista desplegable del buscador (26/12): textos que se ofrecen al enfocar y
   * se filtran al escribir. Salen de los datos que la pantalla ya cargó.
   */
  sugerencias?: readonly string[]
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, sugerencias, ...props }, ref) =>
    sugerencias ? (
      <InputConSugerencias ref={ref} className={className} type={type} sugerencias={sugerencias} {...props} />
    ) : (
      <input ref={ref} type={type} data-slot="input" className={cn(...CLASES_INPUT, className)} {...props} />
    )
)
Input.displayName = 'Input'

const InputConSugerencias = React.forwardRef<HTMLInputElement, InputProps & { sugerencias: readonly string[] }>(
  ({ className, sugerencias, onFocus, onBlur, onKeyDown, onChange, value, defaultValue, ...props }, ref) => {
    const interno = React.useRef<HTMLInputElement | null>(null)
    // El texto actual: el controlado si lo hay; si no, lo que se va tecleando
    const [libre, setLibre] = React.useState(String(defaultValue ?? ''))
    const valor = value != null ? String(value) : libre
    const s = useSugerencias({ sugerencias, inputRef: interno, valor })
    return (
      <>
        <input
          ref={(el) => {
            interno.current = el
            if (typeof ref === 'function') ref(el)
            else if (ref) ref.current = el
          }}
          data-slot="input"
          className={cn(...CLASES_INPUT, className)}
          value={value}
          defaultValue={defaultValue}
          {...s.propsInput}
          {...props}
          onFocus={(e) => { s.abrir(); onFocus?.(e) }}
          onBlur={(e) => { s.cerrar(); onBlur?.(e) }}
          onKeyDown={(e) => { s.alTeclear(e); if (!e.defaultPrevented) onKeyDown?.(e) }}
          onChange={(e) => { setLibre(e.target.value); s.alEscribir(); onChange?.(e) }}
        />
        {s.lista}
      </>
    )
  }
)
InputConSugerencias.displayName = 'InputConSugerencias'

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      data-slot="textarea"
      className={cn(
        'border-border-strong bg-card flex min-h-16 w-full rounded-[8px] border px-3 py-2 text-sm max-lg:text-base transition-[color,box-shadow,border-color] duration-200 outline-none',
        'placeholder:text-text-tertiary',
        // Foco (26/12): borde en el primario y un halo suave de 4 px a su alrededor
        'hover:border-text-tertiary focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_1px_2px_rgb(15_27_45/.06)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
)
Textarea.displayName = 'Textarea'

function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        'flex items-center gap-2 text-sm font-medium leading-none select-none',
        'peer-disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}

/** Campo con etiqueta, ayuda y error — para no repetir el markup 200 veces */
/**
 * Etiqueta, campo y ayuda, atados entre sí.
 *
 * La etiqueta lleva `htmlFor` y el campo su `id`: sin eso el lector de
 * pantalla no dice de qué campo se trata y tocar el texto no lleva el foco al
 * recuadro, que en un celular con guantes es la diferencia entre acertar y
 * no acertar.
 */
function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: string
  hint?: string
  error?: string
  required?: boolean
  children: React.ReactNode
  className?: string
}) {
  const propio = React.useId()
  const soloUno = React.isValidElement(children)
  const hijo = soloUno ? (children as React.ReactElement<Record<string, unknown>>) : null

  // Se respeta el id que el campo ya traiga
  const idCampo = (hijo?.props?.id as string | undefined) ?? propio
  const idAyuda = `${idCampo}-ayuda`

  const campo = hijo
    ? React.cloneElement(hijo, {
        id: idCampo,
        'aria-describedby': (error || hint) ? idAyuda : hijo.props['aria-describedby'],
        'aria-invalid': error ? true : hijo.props['aria-invalid'],
      })
    : children

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <Label htmlFor={idCampo}>
          {label}
          {required && <span className="text-destructive">*</span>}
        </Label>
      )}
      {campo}
      {error ? (
        <p id={idAyuda} className="text-destructive text-xs">{error}</p>
      ) : hint ? (
        <p id={idAyuda} className="text-muted-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  )
}

export { Input, Textarea, Label, Field }
