'use client'

import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogPortal = DialogPrimitive.Portal
const DialogClose = DialogPrimitive.Close

function DialogOverlay({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        'fixed inset-0 z-50 bg-black/45',
        'data-[state=open]:animate-in data-[state=closed]:animate-out',
        'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showClose = true,
  size = 'md',
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showClose?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
}) {
  const sizes = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-5xl',
    full: 'max-w-[96vw] h-[calc(var(--vh)_*_92)]',
  }
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          // [&>*]:min-w-0: las filas largas (truncate) no ensanchan el cuadro en el celular
          'bg-card fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 [&>*]:min-w-0',
          'gap-4 rounded-lg border border-border p-6 shadow-overlay duration-200',
          'data-[state=open]:animate-in data-[state=closed]:animate-out',
          'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          'data-[state=closed]:zoom-out-98 data-[state=open]:zoom-in-98',
          'max-h-[calc(var(--vh)_*_92)] overflow-y-auto',
          sizes[size],
          // Celular: hoja que sube desde abajo, a todo el ancho y al alcance del pulgar
          'max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:w-full max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0',
          'max-lg:rounded-b-none max-lg:rounded-t-xl max-lg:border-x-0 max-lg:border-b-0 max-lg:pt-7 max-lg:pb-[max(1.5rem,env(safe-area-inset-bottom))]',
          'max-lg:data-[state=open]:zoom-in-100 max-lg:data-[state=open]:slide-in-from-bottom-1/4 max-lg:data-[state=closed]:zoom-out-100 max-lg:data-[state=closed]:slide-out-to-bottom-1/4',
          className
        )}
        {...props}
      >
        <span aria-hidden className="bg-muted-foreground/30 absolute top-2.5 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full lg:hidden" />
        {children}
        {showClose && (
          // 44 px en el celular (guantes); 32 px en escritorio
          <DialogPrimitive.Close className="ring-offset-background focus-visible:ring-ring text-text-secondary hover:bg-surface-subtle hover:text-foreground absolute top-2.5 right-2.5 grid size-11 place-items-center rounded-md transition-colors duration-150 focus:outline-none focus-visible:ring-2 lg:top-3 lg:right-3 lg:size-8">
            <X className="size-5 lg:size-4" />
            <span className="sr-only">Cerrar</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

/** Panel lateral — mismo primitivo, otra animación */
function SheetContent({
  className,
  children,
  side = 'right',
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  side?: 'left' | 'right' | 'bottom'
}) {
  const sides = {
    right:
      'inset-y-0 right-0 h-full w-full max-w-md border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right',
    left:
      'inset-y-0 left-0 h-full w-full max-w-md border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left',
    bottom:
      'inset-x-0 bottom-0 h-auto max-h-[calc(var(--vh)_*_88)] rounded-t-xl border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
  }
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          'bg-card fixed z-50 flex flex-col gap-4 border-border shadow-overlay transition ease-out',
          'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-150 data-[state=open]:duration-200',
          'overflow-y-auto p-6',
          sides[side],
          className
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="ring-offset-background focus-visible:ring-ring text-text-secondary hover:bg-surface-subtle hover:text-foreground absolute top-2.5 right-2.5 grid size-11 place-items-center rounded-md transition-colors duration-150 focus:outline-none focus-visible:ring-2 lg:top-3 lg:right-3 lg:size-8">
          <X className="size-5 lg:size-4" />
          <span className="sr-only">Cerrar</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1.5 pr-10 text-left', className)} {...props} />
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  // En la hoja del celular, Guardar/Cancelar quedan pegados abajo aunque el formulario sea largo
  return <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end max-lg:sticky max-lg:-bottom-6 max-lg:z-10 max-lg:-mx-6 max-lg:-mb-6 max-lg:border-t max-lg:border-border max-lg:bg-card max-lg:px-6 max-lg:pt-3 max-lg:pb-[max(1.5rem,env(safe-area-inset-bottom))]', className)} {...props} />
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('text-base leading-6 font-semibold text-foreground', className)} {...props} />
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-text-secondary text-sm', className)} {...props} />
}

export {
  Dialog, DialogPortal, DialogOverlay, DialogTrigger, DialogClose,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
  SheetContent,
}
