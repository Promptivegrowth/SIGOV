'use client'

/**
 * «Panel JPG» del Centro de reportes (ADMIN_Reportes_V2; guía, función 15).
 *
 * Una lámina JPEG real (no un PNG con la extensión cambiada) con las fotos
 * oficiales de cada registro, un bloque por ítem o intervención: Antes,
 * Durante y Después. Lo que falta se dice («Falta Durante»); no se rellena
 * con otra foto. Si los registros no caben en una lámina, salen varias
 * páginas dentro de un ZIP: nunca se recorta el lote.
 *
 * Ronda 6 (REP-02): cada bloque lleva su rótulo completo (cuadrilla,
 * actividad, fecha, progresiva y lado; PCI, plazo e ítem cuando aplica), en
 * renglones que se parten en vez de cortarse. Cada foto lleva encima su fase
 * en una franja propia (el rótulo es de la lámina: la foto no se toca), y dos
 * Después se distinguen como «Después 1 de 2» y «Después 2 de 2» sin crear
 * una fase nueva.
 */

export type FasePanel = 'antes' | 'durante' | 'despues'

export interface FilaPanel {
  titulo: string
  detalle?: string
  /** Rótulo del bloque, un dato por renglón («Cuadrilla: …», «Lado: LD»…). */
  lineas?: string[]
  fotos: { fase: FasePanel; url: string | null; nombre?: string; captura?: string }[]
}

const AZUL = '#072D70'
const W = 1800
const POR_PAGINA = 4
const FILA_H = 430
const CAB_H = 190
const COL_TEXTO = 500
const FASES: FasePanel[] = ['antes', 'durante', 'despues']
const NOMBRE: Record<FasePanel, string> = { antes: 'ANTES', durante: 'DURANTE', despues: 'DESPUÉS' }
const COLOR: Record<FasePanel, string> = { antes: '#B45309', durante: '#1D4ED8', despues: '#047857' }

async function cargarImagen(url: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(url)
    if (!r.ok) return null
    return await createImageBitmap(await r.blob())
  } catch {
    return null
  }
}

function encajar(ctx: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, w: number, h: number) {
  const k = Math.min(w / img.width, h / img.height)
  const iw = img.width * k
  const ih = img.height * k
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
}

/** Parte un texto en renglones que caben en `ancho` (sin cortar palabras salvo que una sola no quepa). */
function renglones(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const out: string[] = []
  let linea = ''
  for (const p of texto.split(/\s+/).filter(Boolean)) {
    const prueba = linea ? `${linea} ${p}` : p
    if (ctx.measureText(prueba).width <= ancho) { linea = prueba; continue }
    if (linea) out.push(linea)
    linea = p
    while (ctx.measureText(linea).width > ancho && linea.length > 1) {
      let corte = linea.length - 1
      while (corte > 1 && ctx.measureText(linea.slice(0, corte)).width > ancho) corte--
      out.push(linea.slice(0, corte))
      linea = linea.slice(corte)
    }
  }
  if (linea) out.push(linea)
  return out
}

/** Las casillas de un bloque: cada fase con sus fotos (o una casilla «Falta»), en orden Antes → Durante → Después. */
export function casillasDe(f: FilaPanel) {
  const out: { fase: FasePanel; foto: FilaPanel['fotos'][number] | null; rotulo: string }[] = []
  for (const fase of FASES) {
    const deFase = f.fotos.filter((o) => o.fase === fase)
    if (!deFase.length) { out.push({ fase, foto: null, rotulo: NOMBRE[fase] }); continue }
    deFase.forEach((foto, i) => out.push({ fase, foto, rotulo: deFase.length > 1 ? `${NOMBRE[fase]} ${i + 1} de ${deFase.length}` : NOMBRE[fase] }))
  }
  return out
}

async function lamina(filas: FilaPanel[], cab: { titulo: string; lineas: string[]; pagina: string }) {
  const H = CAB_H + filas.length * FILA_H + 60
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  // Cabecera: marca, título, alcance y corte
  ctx.fillStyle = AZUL
  ctx.fillRect(0, 0, W, 96)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 40px Arial, sans-serif'
  ctx.fillText('SIGOV', 40, 62)
  ctx.font = '600 28px Arial, sans-serif'
  ctx.fillText(cab.titulo, 210, 60)
  ctx.font = '22px Arial, sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(cab.pagina, W - 40, 60)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#334155'
  ctx.font = '21px Arial, sans-serif'
  cab.lineas.filter(Boolean).slice(0, 3).forEach((l, i) => ctx.fillText(renglones(ctx, l, W - 80)[0] ?? '', 40, 132 + i * 26))

  for (let r = 0; r < filas.length; r++) {
    const f = filas[r]
    const y = CAB_H + r * FILA_H
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 2
    ctx.strokeRect(30, y, W - 60, FILA_H - 16)

    // Rótulo del bloque: título (hasta 2 renglones) y un dato por renglón
    let ty = y + 44
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 27px Arial, sans-serif'
    for (const l of renglones(ctx, f.titulo, COL_TEXTO - 50).slice(0, 2)) { ctx.fillText(l, 50, ty); ty += 33 }
    ty += 4
    ctx.font = '20px Arial, sans-serif'
    const datos = f.lineas?.length ? f.lineas : (f.detalle ? [f.detalle] : [])
    const tope = y + FILA_H - 30
    for (const d of datos) {
      const [et, ...resto] = d.split(': ')
      for (const [i, l] of renglones(ctx, d, COL_TEXTO - 50).entries()) {
        if (ty > tope) break
        if (i === 0 && resto.length) {
          // La etiqueta en negrita, el dato normal
          ctx.font = 'bold 20px Arial, sans-serif'
          ctx.fillStyle = '#334155'
          ctx.fillText(`${et}:`, 50, ty)
          const w = ctx.measureText(`${et}: `).width
          ctx.font = '20px Arial, sans-serif'
          ctx.fillStyle = '#0f172a'
          ctx.fillText(l.slice(et.length + 2), 50 + w, ty)
        } else {
          ctx.fillStyle = '#0f172a'
          ctx.fillText(l, 50, ty)
        }
        ty += 26
      }
    }

    // Las fotos: una casilla por foto oficial, con su fase encima
    const casillas = casillasDe(f)
    const zona = W - 60 - COL_TEXTO - 20
    const gap = 16
    const ancho = (zona - gap * (casillas.length - 1)) / casillas.length
    const bandaH = 36
    const fy = y + 16
    const fh = FILA_H - 16 - 16 - bandaH - 58
    for (let k = 0; k < casillas.length; k++) {
      const c = casillas[k]
      const x = 30 + COL_TEXTO + k * (ancho + gap)
      // Franja de fase (fuera de la foto)
      ctx.fillStyle = COLOR[c.fase]
      ctx.fillRect(x, fy, ancho, bandaH)
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 21px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(c.rotulo, x + ancho / 2, fy + 25)
      ctx.textAlign = 'left'
      const iy = fy + bandaH
      ctx.fillStyle = '#f1f5f9'
      ctx.fillRect(x, iy, ancho, fh)
      const img = c.foto?.url ? await cargarImagen(c.foto.url) : null
      if (img) {
        encajar(ctx, img, x, iy, ancho, fh)
        img.close?.()
      } else {
        ctx.fillStyle = '#b91c1c'
        ctx.font = '600 23px Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(c.foto ? 'Foto no disponible' : `Falta ${c.fase === 'antes' ? 'Antes' : c.fase === 'durante' ? 'Durante' : 'Después'}`, x + ancho / 2, iy + fh / 2)
        ctx.textAlign = 'left'
      }
      ctx.strokeStyle = COLOR[c.fase]
      ctx.lineWidth = 2
      ctx.strokeRect(x, fy, ancho, bandaH + fh)
      // Pie: archivo y hora de captura, cada uno en su renglón
      ctx.fillStyle = '#0f172a'
      ctx.font = '600 18px Arial, sans-serif'
      if (c.foto?.nombre) ctx.fillText(renglones(ctx, c.foto.nombre, ancho)[0] ?? '', x, iy + fh + 24)
      if (c.foto?.captura) {
        ctx.fillStyle = '#475569'
        ctx.font = '17px Arial, sans-serif'
        ctx.fillText(`Captura ${c.foto.captura}`, x, iy + fh + (c.foto?.nombre ? 47 : 24))
      }
    }
  }
  ctx.fillStyle = '#64748b'
  ctx.font = '18px Arial, sans-serif'
  ctx.fillText('Fotos oficiales sin alterar: la franja de fase es un rótulo de la lámina, no de la foto. Lo que falta se indica; no se reemplaza con otra foto.', 40, H - 22)

  return await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo generar el JPG'))), 'image/jpeg', 0.9))
}

/** Una lámina JPG, o un ZIP con varias si el lote no cabe en una. */
export async function panelJpg(nombre: string, titulo: string, lineas: string[], filas: FilaPanel[]) {
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA))
  if (paginas === 1) {
    return { blob: await lamina(filas, { titulo, lineas, pagina: '1 / 1' }), archivo: `${nombre}.jpg`, tipo: 'image/jpeg' }
  }
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  for (let p = 0; p < paginas; p++) {
    const b = await lamina(filas.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA), { titulo, lineas, pagina: `${p + 1} / ${paginas}` })
    zip.file(`${nombre}_${String(p + 1).padStart(2, '0')}.jpg`, b)
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), archivo: `${nombre}.zip`, tipo: 'application/zip' }
}
