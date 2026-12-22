package pe.servicon.sigov.ui.componentes

import androidx.compose.foundation.layout.*
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.TintaSuave

/**
 * El armazón de un apartado.
 *
 * Todas las pantallas del documento tienen la misma estructura: cabecera de
 * marca, título con su número de sección, una línea de ayuda y el contenido.
 * Tenerlo en un solo sitio evita que cada pantalla lo repita distinto —que es
 * justo lo que había pasado— y deja los ajustes de margen en un único lugar.
 */
@Composable
fun ArmazonDeApartado(
    titulo: String,
    seccion: String,
    alVolver: (() -> Unit)? = null,
    persona: String? = null,
    cuadrilla: String? = null,
    ayuda: String? = null,
    avisos: SnackbarHostState? = null,
    botonFlotante: @Composable () -> Unit = {},
    acciones: @Composable RowScope.() -> Unit = {},
    contenido: @Composable (PaddingValues) -> Unit,
) {
    // Rediseño UX (12/2026): la línea de ayuda ya no ocupa alto en cada
    // visita; está a un toque en la «i» del encabezado.
    var verAyuda by rememberSaveable { mutableStateOf(false) }
    Surface(color = Fondo, modifier = Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            CabeceraDeMarca()
            EncabezadoDeApartado(
                titulo = titulo,
                seccion = seccion,
                persona = persona,
                cuadrilla = cuadrilla,
                alVolver = alVolver,
                acciones = {
                    acciones()
                    if (ayuda != null) {
                        IconButton(onClick = { verAyuda = !verAyuda }) {
                            Icon(Icons.Outlined.Info, contentDescription = "Ayuda", tint = TintaSuave)
                        }
                    }
                },
            )

            Scaffold(
                containerColor = Fondo,
                snackbarHost = { avisos?.let { SnackbarHost(it) } },
                floatingActionButton = botonFlotante,
                // Los bordes del sistema ya los reservó el armazón general:
                // volver a reservarlos aquí deja franjas vacías.
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
            ) { relleno ->
                // El teclado no tapa los campos: el contenido se acorta sobre él.
                Column(Modifier.fillMaxSize().padding(relleno).imePadding()) {
                    ayuda?.takeIf { verAyuda }?.let {
                        AvisoInformativo(
                            it,
                            Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                        )
                    }
                    contenido(PaddingValues(0.dp))
                }
            }
        }
    }
}
