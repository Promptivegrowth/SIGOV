package pe.servicon.sigov.ui.theme

import androidx.compose.ui.graphics.Color

/**
 * Los colores de SIGOV, los mismos tokens de la web (docs/DESIGN.md).
 *
 * Base sobria e institucional: neutros fríos, tinta navy en títulos y el
 * azul #014B97 para la acción principal. La «vida» la ponen acentos medidos
 * de la marca Servicon: el lima solo sobre navy o en puntos y filetes, el
 * verde bandera para el éxito y el naranja solo para lo observado.
 */

// ─── Tokens de la web ────────────────────────────────────────────────────
val Primario = Color(0xFF014B97)
val PrimarioOscuro = Color(0xFF013266)
val PrimarioActivo = Color(0xFF01294F)
val PrimarioSuave = Color(0xFFEAF1FA)
val Titulo = Color(0xFF013266)
val Fondo = Color(0xFFF4F6F9)
val Superficie = Color(0xFFFFFFFF)
val SuperficieSutil = Color(0xFFF3F5F8)
val Borde = Color(0xFFDDE3EA)
val BordeFuerte = Color(0xFFC5CED9)
val Texto = Color(0xFF0F1B2D)
val Texto2 = Color(0xFF3D4B5F)
val Texto3 = Color(0xFF5E6B7E)
val Destructivo = Color(0xFFB42318)

// ─── Vida y color (22/12): acentos pequeños y deliberados ────────────────
/** Velo azul muy leve de la cabecera de página. */
val CabeceraFondo = Color(0xFFEAF0F8)
/** Caption de la cabecera, en verde de marca. */
val CabeceraCaption = Color(0xFF0B6B2E)
/** Píldora del ítem activo del menú inferior. */
val PildoraNav = Color(0xFFDCE8F7)
/** Lima como tinta sobre blanco (filetes, series). */
val LimaTinta = Color(0xFF4E8F24)

/** Un tono de estado: tinta para texto, fondo tenue, borde y punto. */
data class TonoDeEstado(
    val texto: Color,
    val fondo: Color,
    val borde: Color,
    val punto: Color,
)

/** El semáforo de la web, con tinta legible (AA) sobre blanco y sobre su fondo. */
object Estado {
    val Verde = TonoDeEstado(Color(0xFF0B6B2E), Color(0xFFDCEFE3), Color(0xFFB9DCC5), Color(0xFF0B8637))
    val Ambar = TonoDeEstado(Color(0xFF8A5A00), Color(0xFFFCEDC9), Color(0xFFEED7A1), Color(0xFFC98A00))
    val Rojo = TonoDeEstado(Color(0xFFB42318), Color(0xFFFBDEDA), Color(0xFFF4C1BC), Color(0xFFD92D20))
    /** Vencido: el único estado relleno (fondo sólido, texto blanco). */
    val Vencido = TonoDeEstado(Color.White, Color(0xFF7A1F1F), Color(0xFF7A1F1F), Color(0xFF7A1F1F))
    val Info = TonoDeEstado(Color(0xFF014B97), Color(0xFFDCE8F7), Color(0xFFC4D7EE), Color(0xFF014B97))
    val Observado = TonoDeEstado(Color(0xFF9F3C08), Color(0xFFFCE3D3), Color(0xFFF3CDB5), Color(0xFFE8590C))
    val Neutro = TonoDeEstado(Color(0xFF3D4B5F), Color(0xFFF1F4F7), Color(0xFFDDE3EA), Color(0xFF8592A3))
}

/**
 * Los colores del logo de Grupo Servicon y sus usos en la interfaz.
 *
 * Los nombres antiguos se conservan como alias: cada pantalla que los usa
 * toma el aspecto nuevo sin tocarla.
 */
object Marca {
    /** Azul de acción (#014B97): botones, links, ítem activo, contadores. */
    val Azul = Primario
    /** Navy del wordmark (#013266): cabecera de inicio, títulos. */
    val Navy = PrimarioOscuro
    /** Lima del símbolo: solo sobre navy o como punto/filete de acento. */
    val Verde = Color(0xFF6BB43B)
    val Lima = Verde
    /** Naranja como tinta: solo «Observado / por corregir» (AA sobre blanco). */
    val Naranja = Estado.Observado.texto
    /** El naranja original del logo: sobre fondos oscuros (cámara) y en el logo. */
    val NaranjaLogo = Color(0xFFE8590C)
    /** Verde bandera: éxito y confirmaciones (blanco encima pasa AA). */
    val VerdeBandera = Color(0xFF0B8637)
    val Blanco = Color(0xFFFFFFFF)
}

// ─── Alias de los nombres anteriores ─────────────────────────────────────
val AzulPrincipal = Primario
val AzulClaro = Primario
val AzulOscuro = PrimarioOscuro
val AzulSuave = PrimarioSuave

val VerdePrincipal = Marca.VerdeBandera
val VerdeOscuro = Estado.Verde.texto
val VerdeSuave = Estado.Verde.fondo

val NaranjaPrincipal = Estado.Observado.texto
val NaranjaOscuro = Estado.Observado.texto
val NaranjaSuave = Estado.Observado.fondo

val RojoPrincipal = Destructivo
val RojoSuave = Estado.Rojo.fondo

val Tinta = Texto
val TintaSuave = Texto3

/**
 * El semáforo de plazos de PCI, igual que en la web: verde en plazo, ámbar
 * por vencer, naranja urgente, rojo vencido. Son tintas (se leen como texto
 * sobre blanco) y sirven también para puntos y fondos al 10 %.
 */
object Semaforo {
    val EnPlazo = Marca.VerdeBandera
    val PorVencer = Color(0xFF9A6700)
    val Urgente = Estado.Observado.texto
    val Vencido = Destructivo
    val Levantado = Marca.VerdeBandera
}

/** Superficie oscura de los diálogos sobre la cámara. */
val SuperficieOscura = Color(0xFF111D2E)
