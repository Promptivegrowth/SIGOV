import { Skeleton, SkeletonList } from '@/components/ui/skeleton'

/**
 * Rediseño UX (22/12): lo que se ve mientras carga una bandeja SSOMA.
 *
 * Las páginas envuelven su contenido en <Suspense> porque leen los filtros
 * de la URL (useSearchParams). Sin «fallback», el servidor entregaba esa
 * parte vacía y, hasta que el navegador terminaba de cargar el JavaScript,
 * la página se veía en blanco bajo la cabecera (así salió «Hallazgos» en
 * una captura de escritorio). Ahora se ve el esqueleto de la bandeja.
 */
export function CargandoSsoma({ titulo, conKpis = true }: { titulo: string; conKpis?: boolean }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="border-b border-border px-4 py-4 lg:px-6 lg:py-6">
        <h1 className="text-xl font-bold tracking-tight lg:text-2xl">{titulo}</h1>
        <Skeleton className="mt-2 h-4 w-56" />
      </div>
      <div className="space-y-4 px-4 py-5 lg:px-6 lg:py-6">
        <Skeleton className="h-11 w-full rounded-xl sm:w-96" />
        {conKpis && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[74px] rounded-xl" />)}
          </div>
        )}
        <SkeletonList rows={5} />
        <span className="sr-only">Cargando…</span>
      </div>
    </div>
  )
}
