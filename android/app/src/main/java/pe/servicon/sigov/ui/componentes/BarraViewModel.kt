package pe.servicon.sigov.ui.componentes

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.Flow
import pe.servicon.sigov.datos.sync.ColaRepositorio
import javax.inject.Inject

/**
 * Lo único que la barra inferior necesita saber: cuánto quedó por enviar.
 *
 * Vive fuera de las pantallas porque la insignia tiene que verse desde
 * cualquiera de las cuatro secciones, no solo desde la jornada.
 */
@HiltViewModel
class BarraViewModel @Inject constructor(
    cola: ColaRepositorio,
    private val sesion: pe.servicon.sigov.datos.SesionRepositorio,
) : ViewModel() {
    val pendientes: Flow<Int> = cola.pendientes

    /** Ronda 6 (TR-09): la sesión venció (el servidor la rechazó): hay que volver a entrar. */
    val sesionVencida = sesion.vencida

    init {
        // Cuando la librería deja de tener sesión, se confirma contra el
        // servidor (con señal): si la rechazó, queda marcada como vencida
        viewModelScope.launch {
            sesion.estado.collect { st ->
                if (st is io.github.jan.supabase.gotrue.SessionStatus.NotAuthenticated) runCatching { sesion.usuarioId() }
            }
        }
    }

    /** El rol de quien entró: decide qué secciones lleva la barra. */
    suspend fun rol(): String? = runCatching { sesion.perfil()?.role }.getOrNull()
}
