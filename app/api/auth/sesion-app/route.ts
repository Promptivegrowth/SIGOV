import { NextResponse, type NextRequest } from 'next/server'
import { createClient as createSupabase } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/**
 * Sesión propia para la web que corre dentro de la app. Cambio aprobado por
 * Luigi el 19/12/2026 («sesión permanente»).
 *
 * Antes, la app le pasaba a su web interna la misma llave de renovación.
 * Supabase cambia esa llave cada vez que una de las dos renueva la sesión;
 * la otra se quedaba con una llave ya usada, y el servidor podía revocar la
 * sesión de las dos, así que la app pedía ingresar de nuevo.
 *
 * Ahora la app manda solo su llave de acceso («Authorization: Bearer»). El
 * servidor comprueba que es válida y emite para el mismo usuario una sesión
 * aparte, con su propia llave de renovación. No se envía ningún correo.
 */
export async function POST(req: NextRequest) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return NextResponse.json({ error: 'Falta la sesión de la app.' }, { status: 401 })

  const admin = createAdminClient()
  const { data: quien, error: errorToken } = await admin.auth.getUser(token)
  const correo = quien?.user?.email
  if (errorToken || !correo) return NextResponse.json({ error: 'La sesión de la app no es válida.' }, { status: 401 })

  const { data: enlace, error: errorEnlace } = await admin.auth.admin.generateLink({ type: 'magiclink', email: correo })
  const hash = enlace?.properties?.hashed_token
  if (errorEnlace || !hash) return NextResponse.json({ error: 'No se pudo preparar la sesión.' }, { status: 500 })

  const anonimo = createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: verificado, error: errorVerificar } = await anonimo.auth.verifyOtp({ token_hash: hash, type: 'magiclink' })
  const sesion = verificado?.session
  if (errorVerificar || !sesion || sesion.user.id !== quien.user.id) {
    return NextResponse.json({ error: 'No se pudo preparar la sesión.' }, { status: 500 })
  }

  return NextResponse.json(
    { access_token: sesion.access_token, refresh_token: sesion.refresh_token },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
