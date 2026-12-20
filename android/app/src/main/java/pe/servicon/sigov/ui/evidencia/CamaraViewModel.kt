package pe.servicon.sigov.ui.evidencia

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.datos.EvidenciaRepositorio
import pe.servicon.sigov.datos.AjustesDelServicio
import pe.servicon.sigov.datos.CampoRepositorio
import pe.servicon.sigov.datos.Configuracion
import pe.servicon.sigov.datos.FechaEditada
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.Sello
import java.time.LocalDateTime
import pe.servicon.sigov.datos.Fase
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.Punto
import pe.servicon.sigov.datos.Ubicacion
import pe.servicon.sigov.datos.local.EvidenciaLocal
import pe.servicon.sigov.datos.local.ParteDao
import pe.servicon.sigov.datos.local.RegistroLocal
import java.io.File
import javax.inject.Inject

data class EstadoCamara(
    val registro: RegistroLocal? = null,
    val evidencias: List<EvidenciaLocal> = emptyList(),
    val fase: Fase = Fase.DURANTE,
    val conMarcaDeAgua: Boolean = true,
    val ajustes: AjustesDelServicio = AjustesDelServicio(),
    /** Lo que se imprime: el contrato, o lo elegido en la configuración del equipo. */
    val sello: Sello = Sello(),
    /** La fecha y hora editadas del sello, si las hay. */
    val fechaEditada: FechaEditada? = null,
    val cuadrilla: String? = null,
    val punto: Punto? = null,
    val buscandoGps: Boolean = true,
    val guardando: Boolean = false,
    val aviso: String? = null,
    val error: String? = null,
) {
    /**
     * Las fases que se ofrecen. En un ítem PCI no hay «General»: COVINCA
     * pide antes, durante y después. En una partida programada sí, como
     * evidencia complementaria (REV3-OBS-08: Antes | Durante | Después | General).
     */
    val fases: List<Fase>
        get() = if (registro?.pciItemId != null) listOf(Fase.ANTES, Fase.DURANTE, Fase.DESPUES)
                else Fase.entries
}

/**
 * La cámara de evidencias.
 *
 * Mientras el capataz encuadra, la app ya está buscando la posición: cuando
 * dispara, el sello sale completo sin hacerlo esperar.
 */
@HiltViewModel
class CamaraViewModel @Inject constructor(
    private val evidencias: EvidenciaRepositorio,
    private val partes: ParteDao,
    private val ubicacion: Ubicacion,
    private val campo: CampoRepositorio,
    private val sesion: SesionRepositorio,
    private val configuracion: Configuracion,
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoCamara())
    val estado: StateFlow<EstadoCamara> = _estado.asStateFlow()

    init {
        viewModelScope.launch {
            configuracion.sello.collectLatest { _ ->
                _estado.update { it.copy(sello = configuracion.selloEfectivo(it.ajustes.sello)) }
            }
        }
        viewModelScope.launch {
            configuracion.fechaDelSello.collectLatest { f -> _estado.update { it.copy(fechaEditada = f) } }
        }
    }

    /**
     * Edita la fecha y hora del sello. No se admite el futuro ni más de 30
     * días atrás: la edición es para cerrar el día de ayer, no para fabricar
     * fechas.
     */
    fun editarFecha(momento: LocalDateTime) {
        val ahora = Peru.ahora()
        when {
            momento.isAfter(ahora.plusMinutes(1)) ->
                _estado.update { it.copy(error = "El sello no puede llevar una fecha futura.") }
            momento.isBefore(ahora.minusDays(30)) ->
                _estado.update { it.copy(error = "Solo se puede retroceder hasta 30 días.") }
            else -> configuracion.editarFechaDelSello(momento)
        }
    }

    fun usarHoraReal() = configuracion.usarHoraReal()

    fun abrir(registroClientId: String, faseInicial: Fase? = null) {
        viewModelScope.launch {
            // Un ítem PCI sin fotos todavía no tiene registro: la cámara trabaja con su
            // muestra y el registro se crea con la primera foto (cambio aprobado el 19/12/2026)
            val registro = partes.registro(registroClientId) ?: campo.muestraDeCamaraSinFoto(registroClientId)
            if (registro == null) {
                _estado.update { it.copy(error = "No se encontró la actividad.") }
                return@launch
            }
            // El contrato fija el sello por omisión; el equipo puede prender o
            // apagar lo demás en Configuración
            val ajustes = campo.ajustes(registro.servicioId)
            _estado.update {
                it.copy(
                    // En un ítem PCI se empieza por el «antes»
                    fase = faseInicial ?: if (registro.pciItemId != null) Fase.ANTES else it.fase,
                    registro = registro,
                    ajustes = ajustes,
                    sello = configuracion.selloEfectivo(ajustes.sello),
                    cuadrilla = runCatching { sesion.cuadrilla()?.name }.getOrNull(),
                )
            }
            evidencias.evidenciasDe(registroClientId).collectLatest { fotos ->
                _estado.update { it.copy(evidencias = fotos) }
            }
        }
        buscarPosicion()
    }

    /** Se adelanta a la toma: engancha el GPS mientras el capataz encuadra. */
    fun buscarPosicion() {
        _estado.update { it.copy(buscandoGps = true) }
        viewModelScope.launch {
            val punto = runCatching { ubicacion.actual() }.getOrNull()
            _estado.update { it.copy(punto = punto, buscandoGps = false) }
        }
    }

    fun cambiarFase(fase: Fase) = _estado.update { it.copy(fase = fase) }

    fun alternarMarca() = _estado.update { it.copy(conMarcaDeAgua = !it.conMarcaDeAgua) }

    fun archivoTemporal(): File = evidencias.archivoTemporal()

    /** Que dos tomas seguidas no creen el registro del ítem dos veces. */
    private val primeraFoto = kotlinx.coroutines.sync.Mutex()

    fun sellar(toma: File, leyenda: String? = null) {
        if (_estado.value.registro == null) return
        _estado.update { it.copy(guardando = true) }
        viewModelScope.launch {
            runCatching {
                // La primera foto de un ítem PCI crea su registro: inicia la atención
                // y abre el reporte del día con la actividad
                val registro = primeraFoto.withLock {
                    val actual = _estado.value.registro ?: error("No se encontró la actividad.")
                    campo.crearRegistroConLaPrimeraFoto(actual.clientId)
                        ?.also { real -> _estado.update { it.copy(registro = real) } }
                        ?: actual
                }
                evidencias.guardar(
                    registro = registro,
                    original = toma,
                    fase = _estado.value.fase,
                    leyenda = leyenda,
                    conMarcaDeAgua = _estado.value.conMarcaDeAgua,
                    sello = _estado.value.sello,
                    momentoDelSello = configuracion.momentoDelSello(),
                    cuadrilla = _estado.value.cuadrilla,
                    pciCodigo = _estado.value.registro?.pciCodigo,
                )
            }.onSuccess {
                _estado.update {
                    it.copy(guardando = false, aviso = "Foto sellada. Se enviará al haber señal.")
                }
            }.onFailure { fallo ->
                _estado.update { it.copy(guardando = false, error = fallo.enCristiano()) }
            }
        }
    }

    /** Quita una foto mal tomada (OBS-21). */
    fun eliminar(foto: EvidenciaLocal) {
        viewModelScope.launch {
            runCatching { evidencias.eliminar(foto) }
                .onSuccess { _estado.update { it.copy(aviso = "Foto eliminada.") } }
                .onFailure { fallo -> _estado.update { it.copy(error = fallo.enCristiano()) } }
        }
    }

    fun fallo(mensaje: String) = _estado.update { it.copy(error = mensaje, guardando = false) }

    fun avisoVisto() = _estado.update { it.copy(aviso = null, error = null) }
}
