package pe.servicon.sigov.ui.inicio

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collectLatest
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.datos.CajaRepositorio
import pe.servicon.sigov.datos.CampoRepositorio
import pe.servicon.sigov.datos.DocumentoDelDia
import pe.servicon.sigov.datos.DocumentosRepositorio
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.sync.ColaRepositorio
import javax.inject.Inject

data class EstadoJornada(
    val nombre: String = "",
    val cuadrilla: String = "",
    val cuadrillaCodigo: String = "",
    val supervisor: String = "",
    val sector: String = "",
    val saldo: String = "—",
    val fecha: String = "",
    val fechaCorta: String = "",
    val saludo: String = "",
    val programadas: Int = 0,
    val pci: Int = 0,
    val pendientes: Int = 0,
    /** El rol de quien entra: decide qué apartados se le ofrecen. */
    val rol: String = "jefe_cuadrilla",
    /** Los formatos que la cuadrilla debe tener hoy (OBS-53, §16). */
    val documentos: List<DocumentoDelDia> = emptyList(),
    /**
     * El día cuyos documentos se ven (Elvis, video del 12/10): hoy, o uno
     * anterior para subsanar lo que faltó. Nunca uno futuro.
     */
    val diaDocumentos: java.time.LocalDate = Peru.hoy(),
    /** Avisos sin leer: la campana de arriba. */
    val avisos: Int = 0,
    /**
     * El jefe y el subjefe, que comparten la cuenta de la cuadrilla; vacío si
     * la cuadrilla no tiene subjefe. Y cuál de ellos usa este celular.
     */
    val personas: List<String> = emptyList(),
    val quienUsa: String? = null,
    val error: String? = null,
    /** Mientras no se sepa la cuadrilla, no se afirma nada sobre ella */
    val cargando: Boolean = true,
    /** La semana publicada que rige hoy (null: sin semana publicada) */
    val semana: pe.servicon.sigov.datos.SemanaPublicada? = null,
    /** Ronda 6 (MR-02): la consulta de la semana respondió (si no, no se afirma «sin publicar»). */
    val semanaConfirmada: Boolean = false,
    /** Ronda 7 (MR-02 C4): cuándo se confirmó por última vez la semana con la nube. */
    val semanaGuardadaEn: Long? = null,
    /** Ronda 7 (R7-JEF-03): envíos rechazados por el servidor; no son «por sincronizar». */
    val rechazados: Int = 0,
)

@HiltViewModel
class JornadaViewModel @Inject constructor(
    private val sesion: SesionRepositorio,
    private val colaEnvio: ColaRepositorio,
    private val campo: CampoRepositorio,
    private val caja: CajaRepositorio,
    private val documentosRepo: DocumentosRepositorio,
    private val avisosRepo: pe.servicon.sigov.datos.AvisosRepositorio,
    private val materialRepo: pe.servicon.sigov.datos.MaterialRepositorio,
    private val configuracion: pe.servicon.sigov.datos.Configuracion,
    private val diaElegido: pe.servicon.sigov.datos.DiaElegido,
) : ViewModel() {

    private val _estado = MutableStateFlow(EstadoJornada())
    val estado: StateFlow<EstadoJornada> = _estado.asStateFlow()

    init {
        _estado.update {
            it.copy(
                fecha = Peru.fechaLarga(),
                fechaCorta = Peru.fechaCorta(),
                saludo = saludoSegunLaHora(),
            )
        }
        // Ronda 7 (R7-MR-05): el día elegido (aquí o en Programación) manda en la
        // portada: sus documentos y el aviso de SU semana, no la de hoy
        val inicial = diaElegido.actual().let { if (it.isAfter(Peru.hoy())) Peru.hoy() else it }
        _estado.update { it.copy(diaDocumentos = inicial, fechaCorta = Peru.fechaCorta(inicial)) }
        cargar()
        vigilarPendientes()
        viewModelScope.launch {
            diaElegido.dia.collectLatest { d ->
                val dia = if (d.isAfter(Peru.hoy())) Peru.hoy() else d
                if (dia != _estado.value.diaDocumentos) mostrarDia(dia)
            }
        }
        viewModelScope.launch {
            colaEnvio.cuantosRechazados.collectLatest { n -> _estado.update { it.copy(rechazados = n) } }
        }
        viewModelScope.launch {
            avisosRepo.sinLeer.collectLatest { n -> _estado.update { it.copy(avisos = n) } }
        }
    }

    /** Cuántos registros esperan señal, en vivo. */
    private fun vigilarPendientes() {
        viewModelScope.launch {
            var antes: Int? = null
            colaEnvio.pendientes.collectLatest { cuantos ->
                _estado.update { it.copy(pendientes = cuantos) }
                // Cuando la cola cambia —una foto que se acaba de guardar o
                // algo que terminó de subir— el estado de los documentos
                // cambió: se vuelve a consultar (SEG-V2-OBS-02)
                if (antes != null && cuantos != antes) refrescarDocumentos()
                antes = cuantos
            }
        }
    }

    /** Buenos días a las seis de la mañana, que es cuando se abre la app. */
    private fun saludoSegunLaHora(): String = when (Peru.hora().hour) {
        in 0..11 -> "Buenos días"
        in 12..18 -> "Buenas tardes"
        else -> "Buenas noches"
    }

    /** Quién usa este celular: lo llevan los avances que registre (0124). */
    fun fijarQuienUsa(nombre: String) {
        configuracion.fijarQuienUsa(nombre)
        _estado.update { it.copy(quienUsa = configuracion.quienUsa.value) }
    }

    private fun cargar() {
        viewModelScope.launch {
            runCatching {
                val perfil = sesion.perfil()
                val cuadrilla = sesion.cuadrilla()
                _estado.update {
                    it.copy(
                        nombre = perfil?.nombre.orEmpty(),
                        rol = perfil?.role ?: "jefe_cuadrilla",
                        cuadrilla = cuadrilla?.name.orEmpty(),
                        cuadrillaCodigo = cuadrilla?.code.orEmpty(),
                        // Solo se pregunta quién usa el celular si hay a quién elegir
                        personas = listOfNotNull(cuadrilla?.jefeNombre, cuadrilla?.subjefeNombre)
                            .map { n -> n.trim() }.filter { n -> n.isNotEmpty() }.distinct()
                            .takeIf { p -> p.size > 1 }.orEmpty(),
                        quienUsa = configuracion.quienUsa.value,
                    )
                }

                // El resto se baja después del perfil para que la pantalla no
                // espere a la red para mostrar el nombre.
                if (cuadrilla == null) {
                    // Supervisor, residente, administrador o SSOMA: sin cuadrilla,
                    // los catálogos del contrato para registrar observaciones e
                    // inspeccionar el inventario sin señal (matriz, 14/11)
                    sesion.servicioId()?.let { sid -> runCatching { campo.bajarCatalogos(sid) } }
                    runCatching { avisosRepo.notificarNuevos() }
                    _estado.update { it.copy(cargando = false) }
                    return@runCatching
                }
                runCatching { campo.bajarCatalogos(cuadrilla.servicioId) }
                // Los materiales y sus rendimientos, para registrar sin señal
                runCatching { materialRepo.insumos(cuadrilla.servicioId) }
                runCatching { materialRepo.rendimientos(cuadrilla.servicioId) }

                val programado = campo.programacionDelDia(cuadrilla.servicioId, cuadrilla.id)
                val consultaSemana = runCatching { campo.semanaPublicada(cuadrilla.servicioId, cuadrilla.id, _estado.value.diaDocumentos) }
                val pci = campo.pciAsignados(cuadrilla.servicioId, cuadrilla.id)
                val miCaja = runCatching { caja.miCaja(cuadrilla.servicioId, cuadrilla.id) }.getOrNull()
                val jefe = runCatching { sesion.supervisor(cuadrilla.servicioId, cuadrilla.id) }.getOrNull()
                val documentos = runCatching { documentosRepo.delDia(cuadrilla.servicioId, cuadrilla.id) }
                    .getOrDefault(emptyList())
                // Los avisos: la campana y, si hay nuevos, la notificación del teléfono
                runCatching { avisosRepo.notificarNuevos() }

                // El tramo fijo de la cuadrilla, por su subtramo (Elvis, 13/10)
                val suTramo = cuadrilla.tramoId?.let { id ->
                    runCatching { campo.tramos(cuadrilla.servicioId) }.getOrDefault(emptyList())
                        .firstOrNull { t -> t.id == id }?.name
                }
                _estado.update {
                    it.copy(
                        programadas = programado.size,
                        pci = pci.size,
                        semana = consultaSemana.getOrNull() ?: it.semana.takeIf { _ -> consultaSemana.isFailure },
                        semanaConfirmada = consultaSemana.isSuccess,
                        semanaGuardadaEn = if (consultaSemana.isSuccess) System.currentTimeMillis() else it.semanaGuardadaEn,
                        // El sector sale de lo que hoy toca; si no hay nada
                        // programado, el tramo de la cuadrilla.
                        sector = (programado.firstOrNull()?.tramo
                            ?: suTramo ?: pci.firstOrNull()?.tramo).orEmpty(),
                        supervisor = jefe.orEmpty(),
                        documentos = documentos,
                        saldo = miCaja?.caja?.let { c -> soles(c.balance) } ?: "—",
                        cargando = false,
                    )
                }
            }.onFailure { fallo ->
                _estado.update { it.copy(error = fallo.enCristiano(), cargando = false) }
            }
        }
    }

    /** Al volver a la jornada los números pueden haber cambiado. */
    fun refrescar() = cargar()

    /**
     * Al volver de otra pantalla se actualizan los documentos del día que se
     * está viendo (Elvis, video del 12/10: la charla ya tenía sus dos fotos
     * y en la Jornada seguía «Pendiente»). Es liviano: no vuelve a bajar los
     * catálogos ni la programación.
     */
    /** Ronda 6 (MR-02): al volver (de Programación o con señal), la semana vigente se vuelve a consultar. */
    fun refrescarSemana() {
        viewModelScope.launch {
            val cuadrilla = runCatching { sesion.cuadrilla() }.getOrNull() ?: return@launch
            // Ronda 7 (R7-MR-05): la semana del día que se mira, no la de hoy
            val dia = _estado.value.diaDocumentos
            runCatching { campo.semanaPublicada(cuadrilla.servicioId, cuadrilla.id, dia) }
                .onSuccess { s ->
                    _estado.update {
                        if (it.diaDocumentos != dia) it
                        else it.copy(semana = s, semanaConfirmada = true, semanaGuardadaEn = System.currentTimeMillis())
                    }
                }
                .onFailure { _ ->
                    // Sin señal: lo que se ve deja de estar confirmado (y si era de otra semana, no se muestra)
                    _estado.update { if (it.diaDocumentos != dia) it else it.copy(semanaConfirmada = false) }
                }
        }
    }

    fun refrescarDocumentos() {
        viewModelScope.launch {
            val cuadrilla = runCatching { sesion.cuadrilla() }.getOrNull() ?: return@launch
            val dia = _estado.value.diaDocumentos
            val documentos = runCatching { documentosRepo.delDia(cuadrilla.servicioId, cuadrilla.id, dia) }
                .getOrNull() ?: return@launch
            val miCaja = runCatching { caja.miCaja(cuadrilla.servicioId, cuadrilla.id) }.getOrNull()
            _estado.update {
                if (it.diaDocumentos != dia) it
                else it.copy(documentos = documentos, saldo = miCaja?.caja?.let { c -> soles(c.balance) } ?: it.saldo)
            }
        }
    }

    /** Ver los documentos de otro día: hoy o uno anterior, nunca a futuro. */
    fun verDia(dia: java.time.LocalDate) {
        val elegido = if (dia.isAfter(Peru.hoy())) Peru.hoy() else dia
        mostrarDia(elegido)
        // Ronda 7 (R7-MR-05): el día se comparte con Programación
        diaElegido.fijar(elegido)
    }

    /** Ronda 7 (R7-MR-05): la portada en ese día: sus documentos y su semana. */
    private fun mostrarDia(elegido: java.time.LocalDate) {
        val otraSemana = _estado.value.semana?.let { s ->
            val desde = s.desde?.let { runCatching { java.time.LocalDate.parse(it.take(10)) }.getOrNull() }
            val hasta = s.hasta?.let { runCatching { java.time.LocalDate.parse(it.take(10)) }.getOrNull() }
            desde == null || hasta == null || elegido.isBefore(desde) || elegido.isAfter(hasta)
        } ?: true
        _estado.update {
            it.copy(
                diaDocumentos = elegido, fechaCorta = Peru.fechaCorta(elegido),
                // El aviso de otra semana no se queda mientras llega el de la elegida
                semana = if (otraSemana) null else it.semana,
                semanaConfirmada = if (otraSemana) false else it.semanaConfirmada,
            )
        }
        refrescarDocumentos()
        refrescarSemana()
    }

    fun salir(alSalir: () -> Unit) {
        viewModelScope.launch {
            runCatching { sesion.salir() }
            alSalir()
        }
    }
}

/** El saldo como se dice en obra: «S/ 1,274.50». */
private fun soles(monto: Double): String =
    "S/ " + String.format(java.util.Locale("es", "PE"), "%,.2f", monto)
