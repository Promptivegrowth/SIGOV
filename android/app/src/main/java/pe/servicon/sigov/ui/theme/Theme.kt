package pe.servicon.sigov.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * El tema de SIGOV, con los mismos tokens que la web.
 *
 * No se usa el color dinámico de Android 12: la aplicación se entrega a un
 * cliente y tiene que verse igual en todos los equipos de la obra. Siempre
 * claro: en obra, a pleno sol, se lee mejor (video de Elvis, 12/10).
 *
 * Las barras del sistema las maneja `enableEdgeToEdge` en MainActivity.
 */
private val EsquemaClaro = lightColorScheme(
    primary = Primario,
    onPrimary = Color.White,
    primaryContainer = PrimarioSuave,
    onPrimaryContainer = PrimarioOscuro,

    secondary = Marca.VerdeBandera,
    onSecondary = Color.White,
    secondaryContainer = Estado.Verde.fondo,
    onSecondaryContainer = Estado.Verde.texto,

    tertiary = Estado.Observado.texto,
    onTertiary = Color.White,
    tertiaryContainer = Estado.Observado.fondo,
    onTertiaryContainer = Estado.Observado.texto,

    error = Destructivo,
    onError = Color.White,
    errorContainer = Estado.Rojo.fondo,
    onErrorContainer = Estado.Rojo.texto,

    background = Fondo,
    onBackground = Texto,
    surface = Superficie,
    onSurface = Texto,
    surfaceVariant = SuperficieSutil,
    onSurfaceVariant = Texto2,
    surfaceContainerLowest = Superficie,
    surfaceContainerLow = Superficie,
    surfaceContainer = Superficie,
    surfaceContainerHigh = Superficie,
    surfaceContainerHighest = SuperficieSutil,
    surfaceTint = Color.Transparent,
    outline = BordeFuerte,
    outlineVariant = Borde,
)

/** Radios de la web: 6 px en paneles, inputs y botones; 4 px en insignias. */
val FormasSigov = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(12.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

@Composable
fun SigovTheme(
    @Suppress("UNUSED_PARAMETER") oscuro: Boolean = false,
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = EsquemaClaro,
        typography = TipografiaSigov,
        shapes = FormasSigov,
        content = content,
    )
}
