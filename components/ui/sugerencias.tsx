'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import { Search, CornerDownLeft } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * La lista desplegable de un buscador (26/12: «que me salga la lista según
 * cada buscador, así me evito tiempo en escribir»).
 *
 * La usa `Input` cuando recibe `sugerencias`: al enfocar muestra las primeras,
 * al escribir filtra (sin distinguir tildes ni mayúsculas, por cualquier parte
 * del texto) y resalta lo que coincide. Flechas para moverse, Enter o clic
 * para elegir, Escape para cerrar. Elegir escribe el texto en el buscador
 * como si se hubiera tecleado: el filtro de la pantalla reacciona igual.
 *
 * Las sugerencias salen de lo que la pantalla ya cargó (códigos, nombres,
 * cuadrillas…): no hay consultas nuevas. La lista vive en un portal para no
 * mover el diseño del buscador; dentro de un diálogo se cuelga del diálogo,
 * porque fuera de él no recibiría clics.
 */

const MAXIMO = 8

export function normalizar(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Junta, limpia y deduplica sugerencias (orden de aparición; tope de 5000) */
export function sugerir(...grupos: (string | null | undefined | false | (string | null | undefined | false)[])[]): string[] {
  const vistos = new Set<string>()
  const out: string[] = []
  for (const g of grupos.flat()) {
    if (!g) continue
    const t = String(g).trim()
    const k = normalizar(t)
    if (!k || vistos.has(k)) continue
    vistos.add(k)
    out.push(t)
    if (out.length >= 5000) break
  }
  return out
}

type Posicion = { top: number; left: number; width: number; arriba: boolean; absoluta: boolean }

export function useSugerencias({
  sugerencias,
  inputRef,
  valor,
}: {
  sugerencias: readonly string[]
  inputRef: React.RefObject<HTMLInputElement | null>
  valor: string
}) {
  const id = React.useId()
  const [abierto, setAbierto] = React.useState(false)
  const [activo, setActivo] = React.useState(-1)
  const [pos, setPos] = React.useState<Posicion | null>(null)
  const [contenedor, setContenedor] = React.useState<HTMLElement | null>(null)

  // Normalizadas una sola vez: filtrar miles de textos por tecla sigue siendo instantáneo
  const indice = React.useMemo(() => sugerencias.map((s) => [s, normalizar(s)] as const), [sugerencias])
  const opciones = React.useMemo(() => {
    const q = normalizar(valor)
    if (!q) return sugerencias.slice(0, MAXIMO)
    const empiezan: string[] = []
    const contienen: string[] = []
    for (const [s, n] of indice) {
      if (n === q) continue
      if (n.startsWith(q)) empiezan.push(s)
      else if (n.includes(q)) contienen.push(s)
      if (empiezan.length >= MAXIMO) break
    }
    return [...empiezan, ...contienen].slice(0, MAXIMO)
  }, [sugerencias, indice, valor])

  const medir = React.useCallback(() => {
    const el = inputRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const dialogo = el.closest<HTMLElement>('[role="dialog"]')
    const alto = 320
    const arriba = r.bottom + alto > window.innerHeight && r.top > alto
    if (dialogo) {
      const c = dialogo.getBoundingClientRect()
      setPos({
        top: (arriba ? r.top : r.bottom) - c.top + dialogo.scrollTop - dialogo.clientTop,
        left: r.left - c.left + dialogo.scrollLeft - dialogo.clientLeft,
        width: r.width, arriba, absoluta: true,
      })
    } else {
      setPos({ top: arriba ? r.top : r.bottom, left: r.left, width: r.width, arriba, absoluta: false })
    }
    setContenedor(dialogo ?? document.body)
  }, [inputRef])

  React.useEffect(() => {
    if (!abierto) return
    medir()
    const alMover = () => medir()
    window.addEventListener('resize', alMover)
    window.addEventListener('scroll', alMover, true)
    return () => {
      window.removeEventListener('resize', alMover)
      window.removeEventListener('scroll', alMover, true)
    }
  }, [abierto, medir])

  React.useEffect(() => setActivo(-1), [valor])

  /** Escribe el texto en el input como si se hubiera tecleado (React lo ve como onChange) */
  const elegir = React.useCallback((texto: string) => {
    const el = inputRef.current
    if (!el) return
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(el, texto)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    setAbierto(false)
    el.focus()
    // Los buscadores que se aplican con Enter (Documentos, Hallazgos…) buscan de
    // una vez: un Enter sintético cuando React ya tomó el texto nuevo. Al ser
    // sintético no envía formularios.
    setTimeout(() => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), 0)
  }, [inputRef])

  const visible = abierto && opciones.length > 0

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!abierto) setAbierto(true)
      setActivo((a) => Math.min(a + 1, opciones.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActivo((a) => Math.max(a - 1, -1))
    } else if (e.key === 'Enter' && visible && activo >= 0) {
      e.preventDefault()
      elegir(opciones[activo])
    } else if (e.key === 'Escape' && visible) {
      e.preventDefault()
      e.stopPropagation()
      setAbierto(false)
    } else if (e.key === 'Tab') {
      setAbierto(false)
    }
  }

  const propsInput = {
    role: 'combobox' as const,
    'aria-autocomplete': 'list' as const,
    'aria-expanded': visible,
    'aria-controls': `${id}-lista`,
    'aria-activedescendant': visible && activo >= 0 ? `${id}-op-${activo}` : undefined,
    autoComplete: 'off',
  }

  const lista = visible && pos && contenedor
    ? createPortal(
        <ListaDeSugerencias
          id={id}
          opciones={opciones}
          activo={activo}
          consulta={valor}
          pos={pos}
          alPasar={setActivo}
          alElegir={elegir}
        />,
        contenedor
      )
    : null

  return {
    propsInput,
    lista,
    abrir: () => setAbierto(true),
    cerrar: () => setTimeout(() => setAbierto(false), 120),
    alTeclear,
    alEscribir: () => setAbierto(true),
  }
}

function ListaDeSugerencias({ id, opciones, activo, consulta, pos, alPasar, alElegir }: {
  id: string
  opciones: string[]
  activo: number
  consulta: string
  pos: Posicion
  alPasar: (i: number) => void
  alElegir: (t: string) => void
}) {
  return (
    <div
      className={cn(
        'sigov-sugerencias bg-popover text-popover-foreground border-border z-[120] overflow-hidden rounded-xl border shadow-overlay',
        pos.absoluta ? 'absolute' : 'fixed',
        pos.arriba ? 'sigov-sugerencias-arriba' : ''
      )}
      style={{
        top: pos.arriba ? undefined : pos.top + 6,
        bottom: pos.arriba ? (pos.absoluta ? undefined : window.innerHeight - pos.top + 6) : undefined,
        ...(pos.arriba && pos.absoluta ? { top: pos.top - 6, transform: 'translateY(-100%)' } : {}),
        left: pos.left,
        width: Math.max(pos.width, 240),
      }}
      // Que el clic no le quite el foco al buscador antes de elegir
      onMouseDown={(e) => e.preventDefault()}
    >
      <p className="text-muted-foreground border-border flex items-center justify-between border-b px-3 py-1.5 text-[12px] font-medium">
        <span>{consulta ? 'Coincidencias' : 'Sugerencias'}</span>
        <span className="hidden items-center gap-1 lg:flex">
          <kbd className="bg-surface-subtle rounded border border-border px-1 font-mono text-[11px]">↑↓</kbd>
          <kbd className="bg-surface-subtle inline-flex items-center rounded border border-border px-1"><CornerDownLeft className="size-3" /></kbd>
        </span>
      </p>
      <ul id={`${id}-lista`} role="listbox" className="max-h-72 overflow-y-auto p-1.5">
        {opciones.map((o, i) => (
          <li
            key={o}
            id={`${id}-op-${i}`}
            role="option"
            aria-selected={i === activo}
            onMouseEnter={() => alPasar(i)}
            onClick={() => alElegir(o)}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors lg:min-h-9',
              i === activo ? 'bg-info-bg text-primary' : 'hover:bg-surface-subtle'
            )}
          >
            <Search aria-hidden className={cn('size-3.5 shrink-0', i === activo ? 'text-primary' : 'text-muted-foreground')} />
            <span className="min-w-0 flex-1 truncate">
              <Resaltado texto={o} consulta={consulta} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Pone en negrita azul la parte que coincide con lo escrito (ignorando tildes) */
function Resaltado({ texto, consulta }: { texto: string; consulta: string }) {
  const q = normalizar(consulta)
  if (!q) return <>{texto}</>
  // normalizar() conserva la longitud letra a letra (solo quita marcas combinadas)
  const base = texto.normalize('NFD')
  const mapa: number[] = []
  let plano = ''
  for (let i = 0; i < base.length; i++) {
    if (/[̀-ͯ]/.test(base[i])) continue
    mapa.push(i)
    plano += base[i].toLowerCase()
  }
  const k = plano.indexOf(q)
  if (k < 0) return <>{texto}</>
  const ini = mapa[k]
  const fin = (mapa[k + q.length] ?? base.length)
  return (
    <>
      {base.slice(0, ini).normalize('NFC')}
      <mark className="text-primary bg-transparent font-semibold">{base.slice(ini, fin).normalize('NFC')}</mark>
      {base.slice(fin).normalize('NFC')}
    </>
  )
}
