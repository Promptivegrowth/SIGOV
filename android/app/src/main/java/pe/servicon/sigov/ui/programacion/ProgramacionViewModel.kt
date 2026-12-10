package pe.servicon.sigov.ui.programacion

import pe.servicon.sigov.datos.local.ParteDao
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.datos.CampoRepositorio
import pe.servicon.sigov.datos.ItemProgramado
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.SesionRepositorio
import java.time.LocalDate
import javax.inject.Inject

data class EstadoProgramacion(
    val cargando: Boolean = true,
    val fecha: LocalDate = Peru.hoy(),
    val items: List<ItemProgramado> = emptyList(),
    /** Fotos por etapa de cada partida (A · D · DP), como en el PCI. */
    val fases: Map<String, Map<String, Int>> = emptyMap(),
    /** El enlace de la foto referencial abierta. */
    val referencia: String? = null,
    /** Ir a la cámara: el registro y la etapa. Se consume una vez. */
    val irACamara: Pair<String, pe.servicon.sigov.datos.Fase>? = null,
    val cuadrilla: String = "",
    val trabajando: String? = null,   // el id de la partida que se está cambiando
    val aviso: String? = null,
    val error: String? = null,
    /** La partida que se quiso finalizar sin avance: abre el aviso (OBS-04). */
    val sinAvance: ItemProgramado? = null,
    /** Las partidas cuyo cierre espera señal (REV3-OBS-13). */
    val cierresEnCola: Set<String> = emptySet(),
    /** El lado con que se ejecutó cada partida (del parte), para rotularlo aparte del programado. */
    val ladosEjecutados: Map<String, String> = emptyMap(),
    /**
     * Ronda 6 (MR-02): la semana del día que se mira. null con [semanaConsultada]
     * = no publicada; sin consultar (sin señal) no se afirma nada.
     */
    val semanaDelDia: pe.servicon.sigov.datos.SemanaPublicada? = null,
    val semanaConsultada: Boolean = false,
    /**
     * Ronda 7 (MR-02 C4): sin conexión, la programación sale de la copia del
     * teléfono; aquí cuándo se guardó (null = vino de la nube ahora).
     */
    val copiaDe: Long? = null,
) {
    val esHoy: Boolean get() = fecha == Peru.hoy()
    val metaTotal: Double get() = items.sumOf { it.meta ?: 0.0 }
    val ejecutadoTotal: Double get() = items.sumOf { it.ejecutado ?: 0.0 }
}

/**
 * La programación del día.
 *
 * Es lo primero que se mira al bajar de la camioneta: qué partidas toca, en
 * qué tramo y cuánto se espera. Se puede mover de día para revisar lo de
 * ayer o preparar lo de mañana.
 */
@HiltViewModel
class ProgramacionViewModel @Inject constructor(
    private val ruta: androidx.lifecycle.SavedStateHandle,
    private val campo: CampoRepositorio,
    private val sesion: SesionRepositorio,
    private val partes: ParteDao,
    private val documentos: pe.servicon.sigov.datos.DocumentosRepositorio,
    private val colaEnvio: pe.servicon.sigov.datos.sync.ColaRepositorio,
    private val diaElegido: pe.servicon.sigov.datos.DiaElegido,
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoProgramacion())
    val estado: StateFlow<EstadoProgramacion> = _estado.asStateFlow()

    // Desde la semana de Mi Avance se llega a un día concreto (SEG-V2-OBS-25)
    init {
        // Ronda 7 (R7-MR-05): sin fecha en la ruta, el día elegido en Mi Jornada (no hoy)
        cargar(ruta.get<String>("fecha")?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: diaElegido.actual())
    }

    fun moverDia(dias: Long) = cargar(_estado.value.fecha.plusDays(dias))

    /** Al volver a la pantalla se relee, sin el indicador de carga. */
    fun alVolver() = cargar(_estado.value.fecha, silencioso = true)

    fun volverAHoy() = cargar(Peru.hoy())

    /** Ir a un día cualquiera desde el calendario. */
    fun irA(fecha: LocalDate) = cargar(fecha)

    /** La foto referencial de la partida, con un enlace temporal. */
    fun verReferencia(item: ItemProgramado) {
        val ruta = item.fotoReferencia ?: return
        viewModelScope.launch {
            val url = documentos.enlace(ruta)
            _estado.update {
                if (url == null) it.copy(error = "No se pudo abrir la foto referencial. Revisa la señal.")
                else it.copy(referencia = url)
            }
        }
    }

    fun cerrarReferencia() = _estado.update { it.copy(referencia = null) }

    /**
     * «Tomar fotos» abre la cámara de frente (Elvis, 22/10): sin preguntar la
     * etapa, porque la cámara ya trae Antes, Durante y Después. Empieza en la
     * primera que todavía no tiene foto.
     */
    fun tomarFotos(item: ItemProgramado) {
        val tiene = _estado.value.fases[item.id].orEmpty()
        val fase = listOf(pe.servicon.sigov.datos.Fase.ANTES, pe.servicon.sigov.datos.Fase.DURANTE, pe.servicon.sigov.datos.Fase.DESPUES)
            .firstOrNull { (tiene[it.valor] ?: 0) == 0 } ?: pe.servicon.sigov.datos.Fase.DESPUES
        tomarFoto(item, fase)
    }

    /** La foto de una etapa de la partida: sobre su registro del reporte de hoy. */
    fun tomarFoto(item: ItemProgramado, fase: pe.servicon.sigov.datos.Fase) {
        _estado.update { it.copy(trabajando = item.id, error = null) }
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla() ?: error("Tu usuario no dirige ninguna cuadrilla.")
                campo.registroDeLaPartida(cuadrilla.servicioId, cuadrilla.id, item)
            }.onSuccess { registro ->
                _estado.update { it.copy(trabajando = null, irACamara = registro.clientId to fase) }
            }.onFailure { fallo ->
                _estado.update { it.copy(trabajando = null, error = fallo.enCristiano()) }
            }
        }
    }

    fun camaraAbierta() = _estado.update { it.copy(irACamara = null) }

    fun iniciar(item: ItemProgramado) = accion(item, "Partida iniciada. Suerte allá afuera.") {
        campo.iniciarPartida(item.id)
    }

    /**
     * Finalizar exige avance registrado (OBS-04). Antes se mandaba igual y el
     * rechazo del servidor llegaba como error técnico; ahora se pregunta
     * primero, con la salida a la mano: registrar el avance o cancelar.
     */
    fun finalizar(item: ItemProgramado) {
        viewModelScope.launch {
            val enLaNube = (item.ejecutado ?: 0.0) > 0
            val enElEquipo = runCatching { partes.registrosDePartida(item.id) }.getOrDefault(0) > 0
            when {
                !enLaNube && !enElEquipo -> _estado.update { it.copy(sinAvance = item) }
                // Lo anotó sin señal: el cierre sale detrás de su avance, sin
                // que el capataz tenga que volver a finalizar (Elvis, 22/10)
                !enLaNube -> {
                    val registro = partes.ultimoRegistroDePartida(item.id)
                    val enCola = registro?.let { colaEnvio.envio(it.clientId) }
                    colaEnvio.encolar(
                        tabla = "rpc:partida_finalizar",
                        etiqueta = listOfNotNull("Cierre de partida", item.actividad, "Programación",
                            pe.servicon.sigov.datos.Progresiva.rango(item.progresivaInicio, item.progresivaFin)?.let { "km $it" }).joinToString(" · "),
                        cuerpo = kotlinx.serialization.json.buildJsonObject {
                            put("p_item", kotlinx.serialization.json.JsonPrimitive(item.id))
                        },
                        dependeDe = enCola?.takeIf { it.estado != pe.servicon.sigov.datos.local.EstadoEnvio.ENVIADO }?.clientId,
                    )
                    _estado.update {
                        it.copy(aviso = "Listo: la partida se cierra sola en cuanto se envíe su avance.",
                            cierresEnCola = it.cierresEnCola + item.id)
                    }
                }
                else -> accion(item, "Partida cerrada. Queda esperando el visto bueno del supervisor.") {
                    campo.finalizarPartida(item.id)
                }
            }
        }
    }

    fun cerrarAvisoSinAvance() = _estado.update { it.copy(sinAvance = null) }

    fun reportarImpedimento(item: ItemProgramado, motivo: String) =
        accion(item, "Reportado. El supervisor ya lo sabe.") {
            campo.reportarImpedimento(item.id, motivo)
        }

    /**
     * El molde de las tres: marcar, hacer, recargar.
     *
     * Se recarga desde la nube en vez de tocar la lista en memoria porque
     * el servidor puede decidir otra cosa —rechazar el cierre, por ejemplo—
     * y enseñar un estado que el servidor no aceptó sería mentir.
     */
    private fun accion(item: ItemProgramado, exito: String, bloque: suspend () -> Unit) {
        _estado.update { it.copy(trabajando = item.id, error = null) }
        viewModelScope.launch {
            runCatching { bloque() }
                .onSuccess {
                    _estado.update { it.copy(trabajando = null, aviso = exito) }
                    cargar(_estado.value.fecha)
                }
                // Un fallo al actuar se avisa abajo; la lista sigue a la vista
                .onFailure { fallo ->
                    _estado.update { it.copy(trabajando = null, aviso = fallo.enCristiano()) }
                }
        }
    }

    fun avisoVisto() = _estado.update { it.copy(aviso = null, error = null) }

    private fun cargar(fecha: LocalDate, silencioso: Boolean = false) {
        // Ronda 7 (R7-MR-05): el día que se mira aquí es el que muestra la portada al volver
        diaElegido.fijar(fecha)
        _estado.update { it.copy(cargando = !silencioso || it.items.isEmpty(), fecha = fecha, error = null) }
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla()
                    ?: error("Tu usuario no dirige ninguna cuadrilla. Avisa al coordinador.")
                val (items, copiaDe) = campo.programacionConOrigen(cuadrilla.servicioId, cuadrilla.id, fecha)
                val consultaSemana = runCatching { campo.semanaPublicada(cuadrilla.servicioId, cuadrilla.id, fecha) }
                val locales = runCatching { partes.fasesDePartidas(items.map { i -> i.id }) }.getOrDefault(emptyList())
                    .groupBy { c -> c.registroClientId }
                    .mapValues { (_, cs) -> cs.associate { c -> c.fase to c.cuantas } }
                // Lado programado y lado ejecutado, cada uno con su rótulo (ronda 5)
                val ladosEjecutados = items.mapNotNull { i ->
                    runCatching { partes.ultimoRegistroDePartida(i.id) }.getOrNull()?.lado?.takeIf { l -> l.isNotBlank() }?.let { l -> i.id to l }
                }.toMap()
                // Lo de la nube (de cualquier teléfono) y lo que sigue en este:
                // el mayor de los dos, para no contar dos veces lo ya subido
                val fases = items.associate { i ->
                    val aqui = locales[i.id].orEmpty()
                    i.id to mapOf(
                        "antes" to maxOf(i.fotosAntes, aqui["antes"] ?: 0),
                        "durante" to maxOf(i.fotosDurante, aqui["durante"] ?: 0),
                        "despues" to maxOf(i.fotosDespues, aqui["despues"] ?: 0),
                        "general" to maxOf(i.fotosGeneral, aqui.filterKeys { it !in setOf("antes", "durante", "despues") }.values.sum()),
                    ).filterValues { it > 0 }
                }
                // Finalizadas sin señal: se cierran solas al sincronizar (REV3-OBS-13)
                val cierres = runCatching { colaEnvio.sinConfirmar("rpc:partida_finalizar") }.getOrDefault(emptyList())
                    .mapNotNull { e ->
                        runCatching { kotlinx.serialization.json.Json.parseToJsonElement(e.cuerpo) }.getOrNull()
                            ?.let { it as? kotlinx.serialization.json.JsonObject }
                            ?.get("p_item")?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
                    }
                    .toSet()
                _estado.update {
                    it.copy(cargando = false, items = items, fases = fases, cuadrilla = cuadrilla.name, cierresEnCola = cierres, ladosEjecutados = ladosEjecutados,
                        semanaDelDia = consultaSemana.getOrNull(), semanaConsultada = consultaSemana.isSuccess, copiaDe = copiaDe)
                }
            }.onFailure { fallo ->
                _estado.update { it.copy(cargando = false, error = fallo.enCristiano()) }
            }
        }
    }
}
