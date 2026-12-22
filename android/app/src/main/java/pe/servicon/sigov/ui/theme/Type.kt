package pe.servicon.sigov.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import pe.servicon.sigov.R

/**
 * Inter para toda la interfaz, como la web. Saira queda solo para el
 * logotipo «SIGOV» (ver [Logotipo]). Ambas son fuentes variables: un solo
 * archivo cubre todos los pesos.
 *
 * Escala permitida (igual a la web): 12 / 13 / 14 / 15 / 16 / 20 / 24 / 28.
 */
@OptIn(ExperimentalTextApi::class)
private fun saira(peso: Int) = Font(
    R.font.saira,
    FontWeight(peso),
    variationSettings = FontVariation.Settings(FontVariation.weight(peso)),
)

@OptIn(ExperimentalTextApi::class)
private fun inter(peso: Int) = Font(
    R.font.inter,
    FontWeight(peso),
    variationSettings = FontVariation.Settings(FontVariation.weight(peso)),
)

val Cuerpo = FontFamily(
    inter(400), inter(500), inter(600), inter(700),
)

/** Se conserva el nombre; ahora también es Inter (la jerarquía la da el peso). */
val Titulos = Cuerpo

/** Saira: solo para el logotipo SIGOV. */
val Logotipo = FontFamily(
    saira(600), saira(700),
)

private fun estilo(tamano: Int, linea: Int, peso: FontWeight, tracking: Double = 0.0) = TextStyle(
    fontFamily = Cuerpo,
    fontWeight = peso,
    fontSize = tamano.sp,
    lineHeight = linea.sp,
    letterSpacing = tracking.sp,
)

val TipografiaSigov = Typography(
    displayLarge = estilo(28, 32, FontWeight.SemiBold, -0.28),
    displayMedium = estilo(28, 32, FontWeight.SemiBold, -0.28),
    displaySmall = estilo(24, 32, FontWeight.SemiBold, -0.24),
    headlineLarge = estilo(24, 32, FontWeight.SemiBold, -0.24),
    headlineMedium = estilo(24, 32, FontWeight.SemiBold, -0.24),
    headlineSmall = estilo(24, 32, FontWeight.SemiBold, -0.24),
    titleLarge = estilo(20, 28, FontWeight.SemiBold, -0.1),
    titleMedium = estilo(16, 24, FontWeight.SemiBold),
    titleSmall = estilo(14, 20, FontWeight.SemiBold),
    bodyLarge = estilo(16, 24, FontWeight.Normal),
    bodyMedium = estilo(15, 22, FontWeight.Normal),
    bodySmall = estilo(13, 18, FontWeight.Normal),
    labelLarge = estilo(14, 20, FontWeight.Medium),
    labelMedium = estilo(13, 16, FontWeight.Medium),
    labelSmall = estilo(12, 16, FontWeight.Medium),
)
