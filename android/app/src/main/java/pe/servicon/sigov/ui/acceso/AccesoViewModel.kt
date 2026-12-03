package pe.servicon.sigov.ui.acceso

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.enCristiano
import javax.inject.Inject

data class EstadoAcceso(
    val correo: String = "",
    val contrasena: String = "",
    val cargando: Boolean = false,
    val error: String? = null,
    val entro: Boolean = false,
)

@HiltViewModel
class AccesoViewModel @Inject constructor(
    private val sesion: SesionRepositorio,
) : ViewModel() {

    // El correo de la última vez ya viene escrito: si la aplicación pide la
    // contraseña es porque algo pasó, y en ese momento no se le añade a
    // nadie el trabajo de teclear su correo entero con guantes.
    private val _estado = MutableStateFlow(
        EstadoAcceso(
            correo = sesion.correoRecordado.orEmpty(),
            // Ronda 6 (TR-09): se dice por qué se pide la contraseña otra vez
            error = if (sesion.vencida.value) "Tu sesión venció. Vuelve a entrar con tu usuario: lo guardado en el teléfono sigue ahí y se retoma tu contrato." else null,
        )
    )
    val estado: StateFlow<EstadoAcceso> = _estado.asStateFlow()

    fun correoCambio(v: String) = _estado.update { it.copy(correo = v, error = null) }
    fun contrasenaCambio(v: String) = _estado.update { it.copy(contrasena = v, error = null) }

    fun entrar() {
        val s = _estado.value
        if (s.cargando) return
        _estado.update { it.copy(cargando = true, error = null) }

        viewModelScope.launch {
            runCatching {
                // El Visor COVINCA también entra (Elvis, 17/11): consulta fotos,
                // PCI e inventario y da su conformidad, sin registrar nada
                sesion.entrar(s.correo, s.contrasena)
            }
                .onSuccess { _estado.update { e -> e.copy(cargando = false, entro = true) } }
                .onFailure { fallo ->
                    // El mensaje que devuelve el servidor viene en inglés y no
                    // le dice nada a un capataz a las seis de la mañana.
                    val mensaje = when {
                        fallo.message == "VISOR" ->
                            "Esta aplicación es para el personal de campo de SERVICON. Revisa y descarga la información desde la plataforma web."
                        fallo.message?.contains("Invalid login", true) == true ||
                        fallo.message?.contains("credentials", true) == true ->
                            "El usuario o la contraseña no coinciden."
                        fallo.message?.contains("network", true) == true ||
                        fallo.message?.contains("resolve", true) == true ||
                        fallo.message?.contains("timeout", true) == true ->
                            "Sin conexión. Revisa la señal e inténtalo de nuevo."
                        else -> fallo.enCristiano()
                    }
                    _estado.update { e -> e.copy(cargando = false, error = mensaje) }
                }
        }
    }
}
