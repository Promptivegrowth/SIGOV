package pe.servicon.sigov.ui.componentes

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pe.servicon.sigov.R
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.CabeceraCaption
import pe.servicon.sigov.ui.theme.CabeceraFondo
import pe.servicon.sigov.ui.theme.Logotipo
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Texto3
import pe.servicon.sigov.ui.theme.Titulo

/**
 * Debajo de cada encabezado cuelga la franja de «sin conexión»: la señal se
 * cae en cualquier pantalla y el aviso tiene que salir donde se esté mirando.
 */
@Composable
fun CabeceraDeMarca(modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth()) {
        AvisoDeConexion()
    }
}

/** El logotipo «SIGOV» en Saira, con la V en lima (sobre navy) o en verde bandera (sobre claro). */
@Composable
fun LogotipoSigov(
    sobreNavy: Boolean,
    modifier: Modifier = Modifier,
    tamano: TextUnit = 28.sp,
) {
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(color = if (sobreNavy) Color.White else Titulo)) { append("SIGO") }
            withStyle(SpanStyle(color = if (sobreNavy) Marca.Lima else Marca.VerdeBandera)) { append("V") }
        },
        fontFamily = Logotipo,
        fontWeight = FontWeight.Bold,
        fontSize = tamano,
        letterSpacing = 0.5.sp,
        modifier = modifier,
    )
}

/**
 * El encabezado de cada apartado: barra blanca de 56 dp con filete de 1 px,
 * título 20/600 en tinta navy y una línea de contexto. Sin flecha de volver
 * en las secciones de la barra inferior (ahí va el símbolo de la marca).
 */
@Composable
fun EncabezadoDeApartado(
    titulo: String,
    seccion: String,
    persona: String? = null,
    cuadrilla: String? = null,
    alVolver: (() -> Unit)? = null,
    acciones: @Composable RowScope.() -> Unit = {},
) {
    val subtitulo = listOfNotNull(
        sinApartado(seccion).takeIf { it.isNotBlank() },
        cuadrilla?.takeIf { it.isNotBlank() },
    ).joinToString(" · ")
    // Vida y color: velo azul muy leve, caption en verde de marca
    Surface(color = CabeceraFondo) {
        Column {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .padding(start = 4.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (alVolver != null) {
                    IconButton(onClick = alVolver, modifier = Modifier.size(48.dp)) {
                        Icon(
                            Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Volver",
                            tint = Titulo,
                        )
                    }
                    Spacer(Modifier.width(4.dp))
                } else {
                    SimboloDeMarca(Modifier.padding(start = 12.dp, end = 12.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text(
                        titulo,
                        style = MaterialTheme.typography.titleLarge,
                        color = Titulo,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (subtitulo.isNotBlank()) {
                        Text(
                            subtitulo,
                            style = MaterialTheme.typography.labelMedium,
                            color = CabeceraCaption,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                acciones()
            }
            HorizontalDivider(color = Borde)
        }
    }
}

/** «Apartado 4.3 · Buenas tardes» → «Buenas tardes»; «Apartado 4.5» → «». */
fun sinApartado(texto: String): String =
    texto.replace(Regex("""(?i)apartado\s+\d+(\.\d+)*\s*(·\s*)?"""), "").trim().trim('·').trim()

/** El símbolo de Servicon en una placa blanca: la marca, sin robar alto. */
@Composable
fun SimboloDeMarca(modifier: Modifier = Modifier, tamano: androidx.compose.ui.unit.Dp = 36.dp) {
    Surface(
        color = Color.White,
        shape = MaterialTheme.shapes.small,
        border = BorderStroke(1.dp, Borde),
        modifier = modifier.size(tamano),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Image(
                painter = painterResource(R.drawable.simbolo_servicon),
                contentDescription = "Grupo Servicon",
                modifier = Modifier.size(tamano * 0.72f),
            )
        }
    }
}

/** La línea de ayuda de un apartado: un aviso informativo. */
@Composable
fun AvisoInformativo(texto: String, modifier: Modifier = Modifier) {
    Banner(texto = texto, tono = TonoBanner.Info, modifier = modifier)
}
