package pe.servicon.sigov.ui.componentes

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import pe.servicon.sigov.datos.Conexion
import pe.servicon.sigov.datos.sync.ColaRepositorio
import pe.servicon.sigov.ui.theme.Estado
import pe.servicon.sigov.ui.theme.Texto2
import javax.inject.Inject

/** Lo que hay que decirle a quien está trabajando: si hay señal y qué falta enviar. */
data class EstadoDeEnlace(
    val hayRed: Boolean = true,
    val pendientes: Int = 0,
)

@HiltViewModel
class ConexionViewModel @Inject constructor(
    conexion: Conexion,
    cola: ColaRepositorio,
) : ViewModel() {

    val enlace: StateFlow<EstadoDeEnlace> =
        combine(conexion.hay, cola.pendientes) { red, pendientes ->
            EstadoDeEnlace(hayRed = red, pendientes = pendientes)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), EstadoDeEnlace())
}

/**
 * La franja que avisa que se está trabajando sin señal.
 *
 * Elvis lo contó de campo: «se ha salido el aplicativo y no había
 * internet». Sin señal, el supervisor no tenía forma de distinguir «la vía
 * no tiene cobertura» de «esto se colgó». Aparece sola cuando se cae la red
 * y se va sola cuando vuelve, y dice que se puede seguir registrando.
 */
@Composable
fun AvisoDeConexion(
    modifier: Modifier = Modifier,
    // En las vistas previas y capturas no hay Hilt: se muestra «con señal»
    vm: ConexionViewModel? = if (LocalInspectionMode.current || androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner.current == null) null else hiltViewModel(),
) {
    val enlace = vm?.enlace?.collectAsState()?.value ?: EstadoDeEnlace()
    FranjaSinConexion(visible = !enlace.hayRed, pendientes = enlace.pendientes, modifier = modifier)
}

/** La franja sin estado propio (aviso ámbar con filete izquierdo de 3 px). */
@Composable
fun FranjaSinConexion(visible: Boolean, pendientes: Int, modifier: Modifier = Modifier) {
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn() + expandVertically(),
        exit = fadeOut() + shrinkVertically(),
    ) {
        val t = Estado.Ambar
        Row(
            modifier
                .fillMaxWidth()
                .background(t.fondo)
                .height(IntrinsicSize.Min),
        ) {
            Box(Modifier.width(3.dp).fillMaxHeight().background(t.punto))
            Row(
                Modifier.weight(1f).padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    if (pendientes > 0) Icons.Outlined.CloudUpload else Icons.Outlined.CloudOff,
                    contentDescription = null,
                    tint = t.texto,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Sin conexión", style = MaterialTheme.typography.titleSmall, color = t.texto)
                    Text(
                        if (pendientes > 0)
                            "Sigue registrando. Hay $pendientes por enviar; se van solos al volver la señal."
                        else
                            "Sigue registrando. Se envía solo al volver la señal.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Texto2,
                    )
                }
            }
        }
    }
}
