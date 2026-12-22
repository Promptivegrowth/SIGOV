'use client'

import * as React from 'react'
import maplibregl, { type Map as MLMap, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useTheme } from 'next-themes'
import { Layers, Maximize2, Crosshair } from 'lucide-react'
import { MAP_STYLES, PERU_CENTER, type MapStyleKey } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { hayWebGL } from '@/lib/webgl'
import { SinMapa } from '@/components/mapa/sin-mapa'

export interface MapCanvasHandle {
  map: MLMap | null
  fitTo: (bounds: [number, number, number, number], padding?: number) => void
  flyTo: (lng: number, lat: number, zoom?: number) => void
}

interface MapCanvasProps {
  className?: string
  initialCenter?: [number, number]
  initialZoom?: number
  styleKey?: MapStyleKey
  showStyleSwitcher?: boolean
  /** Dónde va el selector Calles/Satélite; abajo cuando arriba hay un panel propio (inventario) */
  styleSwitcherPosition?: 'top-left' | 'bottom-left'
  showFullscreen?: boolean
  interactive?: boolean
  onReady?: (map: MLMap) => void
  onStyleChange?: () => void
  children?: React.ReactNode
}

/**
 * Lienzo MapLibre GL.
 * Open source, sin API key ni costo de licencia. Capa satelital de Esri
 * (gratuita) en lugar de Google Maps, tal como se ofreció en la propuesta.
 */
export const MapCanvas = React.forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(
  {
    className,
    initialCenter = PERU_CENTER,
    initialZoom = 7,
    styleKey: initialStyle = 'calles',
    showStyleSwitcher = true,
    styleSwitcherPosition = 'top-left',
    showFullscreen = false,
    interactive = true,
    onReady,
    onStyleChange,
    children,
  },
  ref
) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mapRef = React.useRef<MLMap | null>(null)
  const [styleKey, setStyleKey] = React.useState<MapStyleKey>(initialStyle)
  const [loaded, setLoaded] = React.useState(false)
  // Se pregunta una vez, ya montado: en el servidor no hay navegador al que
  // preguntarle, y responder que no allí dejaría el aviso escrito en el HTML.
  const [puedeDibujar, setPuedeDibujar] = React.useState(true)
  const { resolvedTheme } = useTheme()

  React.useImperativeHandle(ref, () => ({
    map: mapRef.current,
    fitTo: (bounds, padding = 48) => {
      mapRef.current?.fitBounds(bounds as any, { padding, duration: 900, maxZoom: 15 })
    },
    flyTo: (lng, lat, zoom = 15) => {
      mapRef.current?.flyTo({ center: [lng, lat], zoom, duration: 1100 })
    },
  }))

  React.useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    // MapLibre lanza desde su constructor cuando no consigue contexto
    // WebGL, y esa excepción, sin nadie que la atrape, tumbaba la
    // plataforma entera con «Application error». Se pregunta antes, y aun
    // así se envuelve: entre preguntar y crear el mapa el navegador puede
    // haberse quedado sin contextos disponibles.
    if (!hayWebGL()) {
      setPuedeDibujar(false)
      return
    }

    let map: MLMap
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLES[styleKey].style as unknown as StyleSpecification,
        center: initialCenter,
        zoom: initialZoom,
        attributionControl: false,
        interactive,
        maxZoom: 19,
        dragRotate: false,
        pitchWithRotate: false,
      })
    } catch (fallo) {
      console.error('No se pudo iniciar el mapa:', fallo)
      setPuedeDibujar(false)
      return
    }

    // Y si el contexto se pierde ya en marcha —la tarjeta gráfica se
    // reinicia, el sistema lo recicla—, el mapa deja de pintar pero la
    // página sigue en pie.
    map.on('error', (e: any) => console.error('Mapa:', e?.error ?? e))

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    if (interactive) {
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
      map.addControl(
        new maplibregl.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
          trackUserLocation: true,
        }),
        'top-right'
      )
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-left')
    }

    map.on('load', () => {
      setLoaded(true)
      onReady?.(map)
    })

    mapRef.current = map
    // El contenedor puede tomar su ancho después de crear el mapa (rejilla,
    // carga diferida, panel que se abre): sin esto el lienzo quedaba con el
    // ancho inicial y el mapa se pintaba solo en la mitad (ronda 5, CP-04)
    const obs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { try { map.resize() } catch { /* ya retirado */ } }) : null
    obs?.observe(containerRef.current)
    return () => {
      obs?.disconnect()
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cambiar estilo base sin perder las capas de datos
  const changeStyle = React.useCallback(
    (key: MapStyleKey) => {
      setStyleKey(key)
      const map = mapRef.current
      if (!map) return
      map.setStyle(MAP_STYLES[key].style as unknown as StyleSpecification)
      map.once('styledata', () => {
        onStyleChange?.()
        onReady?.(map)
      })
    },
    [onReady, onStyleChange]
  )

  // Después de todos los ganchos: React exige que se llamen siempre en el
  // mismo orden, y salir antes de tiempo lo rompería.
  if (!puedeDibujar) return <SinMapa className={className} />

  return (
    <div className={cn('relative isolate overflow-hidden', className)}>
      <div ref={containerRef} className="size-full" />

      {!loaded && (
        <div className="skeleton absolute inset-0 z-10 flex items-center justify-center">
          <span className="text-muted-foreground text-xs font-medium">Cargando mapa…</span>
        </div>
      )}

      {showStyleSwitcher && (
        <div className={cn('absolute left-3 z-10', styleSwitcherPosition === 'bottom-left' ? 'bottom-8' : 'top-3')}>
          <div className="bg-card shadow-overlay flex overflow-hidden rounded-md border border-border">
            {(Object.keys(MAP_STYLES) as MapStyleKey[]).map((k) => (
              <button
                key={k}
                onClick={() => changeStyle(k)}
                className={cn(
                  'px-2.5 py-1.5 text-[12px] font-medium transition-colors max-lg:min-h-11 max-lg:px-3.5',
                  styleKey === k ? 'bg-surface-subtle text-primary font-semibold' : 'text-text-secondary hover:bg-surface-subtle hover:text-foreground'
                )}
              >
                {MAP_STYLES[k].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {children}
    </div>
  )
})
