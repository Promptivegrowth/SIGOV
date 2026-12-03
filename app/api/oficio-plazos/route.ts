import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { leerPlazosDelOficio } from '@/lib/oficio-plazos'

/**
 * Ronda 5 (pedido de Elvis, 30/11): el oficio del PCI en PDF se lee y sus
 * plazos de vencimiento llenan las fechas oficiales. Solo lee: no guarda el
 * archivo (el oficio se adjunta al PCI al confirmar la importación).
 */
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  const form = await req.formData().catch(() => null)
  const archivo = form?.get('archivo')
  if (!(archivo instanceof Blob)) return NextResponse.json({ error: 'Adjunta el oficio (PDF o texto)' }, { status: 400 })
  if (archivo.size > 15 * 1024 * 1024) return NextResponse.json({ error: 'El archivo supera 15 MB' }, { status: 400 })
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  let texto = ''
  const esPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 // %PDF
  try {
    if (esPdf) {
      const { extractText, getDocumentProxy } = await import('unpdf')
      const pdf = await getDocumentProxy(bytes)
      const r = await extractText(pdf, { mergePages: true })
      texto = Array.isArray(r.text) ? r.text.join('\n') : r.text
    } else {
      texto = new TextDecoder('utf-8').decode(bytes)
      if (texto.includes('�')) texto = new TextDecoder('latin1').decode(bytes)
    }
  } catch {
    if (esPdf) return NextResponse.json({ codigo: 'sin_texto', error: 'No se pudo leer el texto del PDF (¿escaneado como imagen?). Escribe las fechas a mano.' }, { status: 422 })
    return NextResponse.json({ error: 'No se pudo leer el texto del archivo (¿es un PDF escaneado como imagen?)' }, { status: 422 })
  }
  // Ronda 6 (PCI-01): un PDF escaneado (sin capa de texto) no propone fechas
  if (esPdf && texto.replace(/\s+/g, '').length < 15) {
    return NextResponse.json({ codigo: 'sin_texto', error: 'El PDF no tiene texto legible (parece escaneado). Escribe las fechas a mano.' }, { status: 422 })
  }
  const r = leerPlazosDelOficio(texto)
  if (!Object.keys(r.fechas).length) {
    return NextResponse.json({ error: 'El oficio no trae fechas reconocibles («Día 7 : miércoles, 2 de diciembre de 2026»). Si es un escaneo, escribe las fechas a mano.', ...r }, { status: 422 })
  }
  return NextResponse.json(r)
}
