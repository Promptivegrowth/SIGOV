'use client'

import * as React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Download, X, Share, SquarePlus, Smartphone, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ServiconMark } from '@/components/shared/logo'
import { isIOS, isStandalone } from '@/lib/push'

const DISMISS_KEY = 'sigov.install_dismissed'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function InstallPrompt() {
  const [deferred, setDeferred] = React.useState<BeforeInstallPromptEvent | null>(null)
  const [show, setShow] = React.useState(false)
  const [iosGuide, setIosGuide] = React.useState(false)
  const reducir = useReducedMotion()

  React.useEffect(() => {
    if (isStandalone()) return
    const dismissed = localStorage.getItem(DISMISS_KEY)
    if (dismissed && Date.now() - Number(dismissed) < 7 * 86400000) return

    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
      setTimeout(() => setShow(true), 4000)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)

    // iOS no dispara beforeinstallprompt: mostramos la guía manual
    if (isIOS()) {
      setIosGuide(true)
      setTimeout(() => setShow(true), 5000)
    }

    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
    setShow(false)
  }

  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    if (outcome === 'accepted') setShow(false)
    else dismiss()
  }

  // Sobrio (DESIGN.md): panel con borde, sombra solo de overlay, sin cinta
  // de peligro ni íconos en cuadro; aparece con opacidad (instantáneo si se
  // pidió menos movimiento).
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={reducir ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducir ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 8 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="fixed right-4 bottom-20 left-4 z-50 mx-auto max-w-md lg:right-6 lg:bottom-6 lg:left-auto"
        >
          <div className="bg-card shadow-overlay relative rounded-md border border-border" role="dialog" aria-labelledby="instalar-titulo">
            <button
              onClick={dismiss}
              className="text-muted-foreground hover:text-foreground hover:bg-surface-subtle focus-visible:ring-ring absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none max-lg:size-11"
              aria-label="Cerrar"
            >
              <X className="size-4" />
            </button>

            <div className="p-4">
              <div className="flex items-start gap-3">
                <ServiconMark size={32} />
                <div className="min-w-0 flex-1 pr-8">
                  <h3 id="instalar-titulo" className="text-sm leading-5 font-semibold">Instala SIGOV</h3>
                  <p className="text-muted-foreground mt-0.5 text-[13px] leading-5">
                    {iosGuide
                      ? 'En iPhone debes instalarla para trabajar sin conexión y recibir notificaciones.'
                      : 'Trabaja sin conexión, recibe notificaciones y ábrela como una app.'}
                  </p>
                </div>
              </div>

              {iosGuide ? (
                <ol className="mt-3 space-y-2">
                  {[
                    { icon: Share, text: 'Toca el botón Compartir en la barra de Safari' },
                    { icon: SquarePlus, text: 'Elige «Añadir a pantalla de inicio»' },
                    { icon: Smartphone, text: 'Confirma con «Añadir»' },
                  ].map((s, i) => (
                    <li key={i} className="flex items-center gap-2.5 text-[13px] leading-5">
                      <s.icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                      <span>{s.text}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <>
                  <p className="text-muted-foreground mt-3 flex items-center gap-3 text-xs leading-4">
                    <span className="flex items-center gap-1.5"><Smartphone aria-hidden className="size-3.5" />Celular</span>
                    <span className="flex items-center gap-1.5"><Monitor aria-hidden className="size-3.5" />Escritorio</span>
                  </p>
                  <Button onClick={install} className="mt-3 w-full">
                    <Download className="size-4" />
                    Instalar aplicación
                  </Button>
                </>
              )}

              <Button variant="ghost" onClick={dismiss} className="mt-1 w-full">
                Ahora no
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
