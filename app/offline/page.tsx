import { WifiOff, RefreshCw } from 'lucide-react'
import { MarcaServicon } from '@/components/shared/logo-animado'

export const metadata = { title: 'Sin conexión' }

export default function OfflinePage() {
  return (
    <div className="flex min-h-[calc(var(--vh)_*_100)] flex-col items-center justify-center px-6 text-center">
      <MarcaServicon size={64} modo="entrada" className="shadow-[0_0_0_1px_var(--border),0_10px_24px_-10px_rgb(1_50_102/.35)]" />
      <h1 className="text-heading mt-6 flex items-center gap-2 text-xl leading-7 font-semibold">
        <WifiOff aria-hidden className="text-muted-foreground size-5" />
        Sin conexión
      </h1>
      <p className="text-muted-foreground mt-2 max-w-sm text-sm leading-relaxed">
        Esta pantalla aún no está guardada en el dispositivo. Lo que ya visitaste sigue disponible
        sin conexión, y todo lo que registres en campo se guardará localmente y se enviará al
        recuperar señal.
      </p>
      <a
        href="/dashboard"
        className="bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:ring-ring mt-6 inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <RefreshCw className="size-4" />
        Reintentar
      </a>
    </div>
  )
}
