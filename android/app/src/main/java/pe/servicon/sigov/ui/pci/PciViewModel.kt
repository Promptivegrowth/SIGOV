package pe.servicon.sigov.ui.pci

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.servicon.sigov.datos.CampoRepositorio
import pe.servicon.sigov.datos.DocumentosRepositorio
import pe.servicon.sigov.datos.Fase
import pe.servicon.sigov.datos.ItemPci
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.ResumenPci
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.datos.local.ParteDao
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import javax.inject.Inject

/**
 * Cuánto le queda a un ítem, como en la propuesta de Elvis: «1 día, 2, 3,
 * 7, 14 días, vencidos». Cada plazo incluye a los más cortos: «7 días» es lo
 * que vence de hoy a siete días.
 */
/**
 * El orden de la lista. Por km, la cuadrilla avanza por la vía sin saltos:
 * el número de ítem del PCI no sigue el orden de los lugares (Elvis, 21/10).
 */
enum class OrdenPci(val etiqueta: String, val corto: String) {
    VENCIMIENTO("Por vencimiento", "vencimiento"),
    KM_ASC("Por km, de menor a mayor", "km ascendente"),
    KM_DESC("Por km, de mayor a menor", "km descendente"),
    ITEM("Por n.º de ítem", "n.º de ítem"),
}

enum class Plazo(val etiqueta: String, val dias: Int) {
    UN_DIA("1 día", 1),
    DOS_DIAS("2 días", 2),
    TRES_DIAS("3 días", 3),
    SIETE_DIAS("7 días", 7),
    CATORCE_DIAS("14 días", 14),
    VENCIDO("Vencidos", -1),
}

/**
 * En qué anda el ítem, según sus fotos (Elvis, video del 13/10): sin fotos,
 * por atender; con alguna, en ejecución; con las tres (antes, durante y
 * después), conforme; y observado si el visor o el supervisor lo devolvió.
 */
enum class Estado(val etiqueta: String) {
    PENDIENTES("Pendientes"),
    POR_ATENDER("Por atender"),
    EN_EJECUCION("En ejecución"),
    OBSERVADOS("Observados"),
    // REV3-OBS-03: con sus tres fotos el ítem queda «Por validar»; «Conforme»
    // es solo lo que COVINCA aprobó.
    // Ronda 7 (R7-JEF-01): «Por validar» mezclaba la revisión interna de
    // SERVICON con la decisión de COVINCA. Ahora son tres estados aparte, cada
    // uno con su contador y su filtro; un ítem está en uno solo. CONFORMES
    // conserva el nombre (lo usan los avisos y Mi Avance) y es solo lo interno.
    CONFORMES("En revisión SERVICON"),
    SIN_PUBLICAR("Validado · sin publicar"),
    PUBLICADO("Publicado · pendiente COVINCA"),
    VALIDADOS("Conformes COVINCA"),
    TODOS("Todos"),
}

/**
 * Los días que le quedan, calculados en el teléfono con la fecha de Perú:
 * el número que bajó de la nube se congela si el equipo pasa días sin señal.
 */
fun diasQueLeQuedan(item: ItemPci): Int? =
    item.vence?.let { runCatching { ChronoUnit.DAYS.between(Peru.hoy(), LocalDate.parse(it.take(10))).toInt() }.getOrNull() }
        ?: item.diasRestantes

/**
 * El estado que ve el capataz. Cuenta las fotos que aún están en el
 * teléfono: si ya tomó las tres, el ítem está conforme aunque la nube se
 * entere al haber señal.
 */
fun estadoDe(item: ItemPci): Estado = when {
    item.estaObservado -> Estado.OBSERVADOS
    // Atendido es con sus tres fotos (Elvis, 26/10: un «atendido» sin la del
    // durante se contradice); lo que COVINCA ya validó queda como está
    item.esConforme -> Estado.VALIDADOS
    item.estaLevantado && (!item.exigeEvidencia || item.fotosCompletas) -> etapaDeRevision(item)
    item.fotosCompletas -> etapaDeRevision(item)
    item.estaEnAtencion || item.estaLevantado || item.fotosAntes + item.fotosDurante + item.fotosDespues > 0 -> Estado.EN_EJECUCION
    else -> Estado.POR_ATENDER
}

/**
 * Ronda 6 (PCI-03) y Ronda 7 (R7-JEF-01): ya con sus tres fotos, en qué etapa
 * está, con la misma regla de la nube (resumen del PCI): publicado es versión
 * > 0 sin cambios pendientes de publicar y sin la conformidad de COVINCA;
 * validado sin publicar es lo que SERVICON validó y aún no sale (o cambió
 * después de publicarse); lo demás sigue en revisión de SERVICON, también lo
 * que tiene las fotos en el teléfono y aún no llega.
 */
private fun etapaDeRevision(item: ItemPci): Estado {
    val version = item.versionPublicada ?: 0
    return when {
        item.estaLevantado && version > 0 && item.publicacionPendiente != true && item.covincaEstado != "conforme" -> Estado.PUBLICADO
        item.validadoServicon -> Estado.SIN_PUBLICAR
        else -> Estado.CONFORMES
    }
}

/** Ronda 6 (PCI-03): la etapa, dicha para los textos de la ficha. */
enum class Etapa(val etiqueta: String) {
    POR_VALIDAR_SERVICON("En revisión SERVICON"),
    VALIDADO_SIN_PUBLICAR("Validado · sin publicar"),
    PUBLICADO("Publicado · pendiente COVINCA"),
}

fun etapaDe(item: ItemPci): Etapa? = when (estadoDe(item)) {
    Estado.CONFORMES -> Etapa.POR_VALIDAR_SERVICON
    Estado.SIN_PUBLICAR -> Etapa.VALIDADO_SIN_PUBLICAR
    Estado.PUBLICADO -> Etapa.PUBLICADO
    else -> null
}

/** Ronda 7 (R7-JEF-01): ya salió de la cuadrilla y aún no tiene la conformidad. */
fun enRevision(e: Estado): Boolean = e == Estado.CONFORMES || e == Estado.SIN_PUBLICAR || e == Estado.PUBLICADO

/** Ya salió de la cuadrilla: por validar o conforme. Ninguno corre plazo. */
fun yaAtendido(item: ItemPci): Boolean = estadoDe(item).let { enRevision(it) || it == Estado.VALIDADOS }

fun cumple(item: ItemPci, estado: Estado): Boolean = when (estado) {
    Estado.PENDIENTES -> !yaAtendido(item)
    Estado.TODOS -> true
    else -> estadoDe(item) == estado
}

/** Chip «Vencidos» (lo abierto cuya fecha ya pasó) y «Sin plazo». */
const val PLAZO_VENCIDOS = -1
const val PLAZO_SIN = 0

/**
 * El filtro de plazo es el plazo OFICIAL del ítem (term_days), el mismo de
 * Supervisor y Residente (ronda 5, TR-02): antes «7 días» era «vence de hoy
 * a 7 días» y el Jefe veía 0 donde la web mostraba 62 ya vencidos. Un ítem
 * de 7 días se encuentra en «7 días» aunque su fecha ya haya pasado.
 */
fun cumple(item: ItemPci, plazo: Int?): Boolean = when (plazo) {
    null -> true
    PLAZO_VENCIDOS -> !yaAtendido(item) && (diasQueLeQuedan(item)?.let { it < 0 } ?: false)
    PLAZO_SIN -> item.plazoDias == null
    else -> item.plazoDias == plazo
}

/** Los plazos que existen en los ítems, para los chips: «1 día · 3», «7 días · 62»… */
fun plazosDe(items: List<ItemPci>): List<Int> =
    items.mapNotNull { it.plazoDias }.distinct().sorted() + (if (items.any { it.plazoDias == null }) listOf(PLAZO_SIN) else emptyList())

fun etiquetaPlazo(p: Int): String = when (p) {
    PLAZO_VENCIDOS -> "Vencidos"
    PLAZO_SIN -> "Sin plazo"
    1 -> "1 día"
    else -> "$p días"
}

/** Lo que llega por la ruta: el número de días, o los nombres de antes («VENCIDO», «UN_DIA»…). */
fun plazoDeRuta(v: String): Int? = v.toIntOrNull() ?: when (v) {
    "VENCIDO" -> PLAZO_VENCIDOS
    else -> Plazo.entries.firstOrNull { it.name == v }?.dias
}

private fun coincide(item: ItemPci, busqueda: String): Boolean {
    val q = busqueda.trim().lowercase()
    if (q.isEmpty()) return true
    // Un número es el n.º del ítem o un km, no cualquier «1» de la descripción
    // (Elvis, 24/10: con «1» salían 58 ítems)
    q.removePrefix("ítem").removePrefix("item").trim().takeIf { t -> t.isNotEmpty() && t.all { it.isDigit() } }?.let { n ->
        val km = n.toLong()
        return item.numero?.toLong() == km ||
            listOfNotNull(item.progresiva, item.progresivaFin).any { (it / 1000).toLong() == km }
    }
    return listOfNotNull(
        item.tramo, item.pciCodigo, item.pciCorto, item.description, item.actividad,
        item.numero?.let { "ítem $it" }, item.numero?.let { "item $it" },
    ).any { it.lowercase().contains(q) }
}

data class EstadoPci(
    val cargando: Boolean = true,
    /** Visor COVINCA: ve todas las cuadrillas y revisa; no ejecuta. */
    val soloConsulta: Boolean = false,
    val cuadrilla: String = "",
    /** Los PCI activos de la cuadrilla (el supervisor puede pausar alguno). */
    val pcis: List<ResumenPci> = emptyList(),
    val items: List<ItemPci> = emptyList(),
    /** El PCI que se está mirando; sin él, la vista general. */
    val abierto: String? = null,
    /** El filtro de la vista general: lo eligen los cuatro contadores. */
    val estado: Estado = Estado.PENDIENTES,
    /** El filtro de dentro de un PCI, aparte del de la vista general. */
    val estadoDelPci: Estado = Estado.PENDIENTES,
    val plazo: Int? = null,
    val orden: OrdenPci = OrdenPci.VENCIMIENTO,
    val busqueda: String = "",
    /** La ficha del ítem abierta. */
    val ficha: String? = null,
    /** Fotos tomadas que aún no llegan a la nube, por ítem. */
    val fotosPorEnviar: Map<String, Int> = emptyMap(),
    /** Metrado anotado en el equipo que quizá aún no sube, por ítem. */
    val metradoLocal: Map<String, Double> = emptyMap(),
    val trabajando: String? = null,
    /** Ir a la cámara: el registro y la fase. Se consume una vez. */
    val irACamara: Pair<String, Fase>? = null,
    /** El enlace de la foto referencial abierta. */
    val referencia: String? = null,
    /** La foto referencial del ítem de la ficha, ya firmada: se ve sin tocar nada. */
    val referenciaDeFicha: String? = null,
    /** Las fotos que ya tiene el ítem de la ficha, para verlas y quitar la que salió mal. */
    val fotosDeFicha: List<pe.servicon.sigov.datos.FotoDelItem> = emptyList(),
    val cargandoFotos: Boolean = false,
    val aviso: String? = null,
    val error: String? = null,
) {
    val pciAbierto: ResumenPci? get() = pcis.firstOrNull { it.pciId == abierto }

    /** Los PCI con algo por hacer primero; después, lo que vence antes. */
    val pcisOrdenados: List<ResumenPci>
        get() = pcis.sortedWith(
            compareBy<ResumenPci> { it.completado }
                .thenByDescending { it.vencidos > 0 }
                .thenBy { it.proximoVencimiento ?: "9999-12-31" },
        )

    /** Los ítems de la pantalla: todos, o los del PCI abierto. */
    private val itemsEnVista: List<ItemPci>
        get() = if (abierto == null) items else items.filter { it.pciId == abierto }

    val estadoEnVista: Estado get() = if (abierto == null) estado else estadoDelPci

    /** Los ítems que se ven, en el orden elegido (por omisión, lo que vence antes). */
    val visibles: List<ItemPci>
        get() {
            val filtrados = itemsEnVista.filter {
                cumple(it, estadoEnVista) && cumple(it, plazo) && coincide(it, busqueda)
            }
            val porItem = compareBy<ItemPci> { it.pciCodigo }.thenBy { it.numero ?: Int.MAX_VALUE }
            return when (orden) {
                OrdenPci.VENCIMIENTO -> filtrados.sortedWith(compareBy<ItemPci> { it.vence ?: "9999-12-31" }.then(porItem))
                // Los ítems sin progresiva van al final en los dos sentidos
                OrdenPci.KM_ASC -> filtrados.sortedWith(compareBy<ItemPci> { it.progresiva ?: Double.MAX_VALUE }.then(porItem))
                OrdenPci.KM_DESC -> filtrados.sortedWith(compareByDescending<ItemPci> { it.progresiva ?: -1.0 }.then(porItem))
                OrdenPci.ITEM -> filtrados.sortedWith(porItem)
            }
        }

    fun cuantos(e: Estado): Int = itemsEnVista.count { cumple(it, e) }
    fun cuantos(p: Int): Int = itemsEnVista.count { cumple(it, p) && cumple(it, estadoEnVista) }
    /** Los chips de plazo de la vista: los plazos que existen y, si hay, los vencidos. */
    val plazosEnVista: List<Int> get() = plazosDe(itemsEnVista) + PLAZO_VENCIDOS

    val itemEnFicha: ItemPci? get() = items.firstOrNull { it.id == ficha }

    fun metradoDe(item: ItemPci): Double = maxOf(item.metradoRegistrado, metradoLocal[item.id] ?: 0.0)
}

/**
 * Los PCI de la cuadrilla, según la propuesta de Elvis (13/10): una vista
 * general con los ítems de todos sus PCI activos, cuatro contadores que
 * filtran, buscador y plazos; y la pantalla de cada PCI. El ítem cambia de
 * estado solo con sus fotos: ya no se «levanta» a mano.
 */
@HiltViewModel
class PciViewModel @Inject constructor(
    private val ruta: androidx.lifecycle.SavedStateHandle,
    private val campo: CampoRepositorio,
    private val sesion: SesionRepositorio,
    private val partes: ParteDao,
    private val documentos: DocumentosRepositorio,
    private val configuracion: pe.servicon.sigov.datos.Configuracion,
    private val evidencias: pe.servicon.sigov.datos.EvidenciaRepositorio,
) : ViewModel() {

    private val _estado = MutableStateFlow(
        EstadoPci(orden = OrdenPci.entries.firstOrNull { it.name == configuracion.ordenPci } ?: OrdenPci.VENCIMIENTO)
    )
    val estado: StateFlow<EstadoPci> = _estado.asStateFlow()

    /** Ya llegó la primera carga: desde ahí, cada regreso a la pantalla recarga. */
    private var cargoUnaVez = false

    /** El ítem que se pidió abrir al llegar; se abre cuando los ítems cargan. */
    private var itemPedido: String? = null

    /**
     * Se llegó a un ítem desde PCI en mapa (o un aviso): al cerrar su ficha
     * se vuelve allá, no al listado general (REV3-OBS-32 y 49).
     */
    val volverAlCerrar: Boolean = ruta.get<String>("item") != null

    init {
        // Desde Mi Avance: la cifra tocada llega ya filtrada, también dentro
        // del PCI abierto (que filtra con su propio estado)
        ruta.get<String>("estado")?.let { e -> Estado.entries.firstOrNull { it.name == e } }
            ?.let { e -> _estado.update { it.copy(estado = e, estadoDelPci = e) } }
        ruta.get<String>("plazo")?.let { plazoDeRuta(it) }
            ?.let { p -> _estado.update { it.copy(plazo = p) } }
        ruta.get<String>("pci")?.let { id -> _estado.update { it.copy(abierto = id) } }
        // Desde PCI en mapa: la ficha de ese ítem, ya abierta (Elvis, 26/10)
        itemPedido = ruta.get<String>("item")
        cargar()
    }


    /** Al volver de la cámara: las fotos recién tomadas cambian las cuentas y el estado. */
    fun alVolver() {
        if (cargoUnaVez) cargar(silencioso = true)
        _estado.value.ficha?.let { cargarFotos(it) }
    }

    fun abrirPci(id: String) = _estado.update { it.copy(abierto = id, estadoDelPci = Estado.PENDIENTES) }

    private val _situacion = kotlinx.coroutines.flow.MutableStateFlow<Map<String, kotlinx.serialization.json.JsonObject>>(emptyMap())
    /** La situación de cada PCI con todas sus cuadrillas (CASO 6). */
    val situacion: kotlinx.coroutines.flow.StateFlow<Map<String, kotlinx.serialization.json.JsonObject>> = _situacion

    fun cargarSituacion(pciId: String) {
        viewModelScope.launch {
            campo.situacionPci(pciId)?.let { s -> _situacion.update { it + (pciId to s) } }
        }
    }
    fun cerrarPci() = _estado.update { it.copy(abierto = null, ficha = null) }

    /** Tocar un contador filtra por él; tocarlo otra vez vuelve a lo pendiente. */
    fun elegirContador(e: Estado) = _estado.update {
        it.copy(estado = if (it.estado == e) Estado.PENDIENTES else e)
    }
    fun filtrarEstadoDelPci(e: Estado) = _estado.update { it.copy(estadoDelPci = e) }
    fun filtrarPlazo(p: Int?) = _estado.update { it.copy(plazo = if (it.plazo == p) null else p) }
    fun buscar(texto: String) = _estado.update { it.copy(busqueda = texto) }

    fun abrirFicha(item: ItemPci) {
        _estado.update { it.copy(ficha = item.id, referenciaDeFicha = null, fotosDeFicha = emptyList(), aviso = null, error = null) }
        cargarFotos(item.id)
        // La foto referencial se muestra en la ficha, sin otro toque (Elvis, 21/10)
        val ruta = item.fotoReferencia ?: return
        viewModelScope.launch {
            val url = documentos.enlace(ruta)
            _estado.update { if (it.ficha == item.id) it.copy(referenciaDeFicha = url) else it }
        }
    }

    /** Al cerrar la ficha se va con ella lo que decía: no reaparece abajo. */
    fun cerrarFicha() = _estado.update { it.copy(ficha = null, referenciaDeFicha = null, fotosDeFicha = emptyList(), aviso = null, error = null) }

    /** Todas las fotos del ítem: las de este teléfono y las que ya están en la nube. */
    private fun cargarFotos(itemId: String) {
        _estado.update { it.copy(cargandoFotos = true) }
        viewModelScope.launch {
            val fotos = runCatching { evidencias.fotosDeItemPci(itemId) }.getOrDefault(emptyList())
            _estado.update { if (it.ficha == itemId) it.copy(fotosDeFicha = fotos, cargandoFotos = false) else it }
        }
    }

    /**
     * Quita una foto que salió mal (Elvis, 21/10: «pueden eliminarlo y
     * nuevamente tomar»), mientras COVINCA no valide el ítem. Si a la etapa
     * no le queda foto, el ítem vuelve a ejecución.
     */
    fun quitarFoto(foto: pe.servicon.sigov.datos.FotoDelItem) {
        val itemId = _estado.value.ficha ?: return
        viewModelScope.launch {
            val item = _estado.value.itemEnFicha
            val fase = when (foto.fase) { "antes" -> "del antes"; "durante" -> "del durante"; "despues" -> "del después"; else -> "" }
            val referencia = listOfNotNull(
                "foto $fase".trim(),
                item?.numero?.let { "ítem $it" },
                item?.pciCorto,
            ).joinToString(" · ")
            runCatching { evidencias.eliminarPorClientId(foto.clientId, referencia) }
                .onSuccess {
                    _estado.update {
                        it.copy(
                            fotosDeFicha = it.fotosDeFicha.filterNot { f -> f.clientId == foto.clientId },
                            aviso = "Foto quitada." + if (foto.porEnviar) "" else " Se actualiza en la nube al haber señal.",
                        )
                    }
                    // La nube recalcula el estado del ítem; se vuelve a leer al rato
                    kotlinx.coroutines.delay(2500)
                    cargar(silencioso = true)
                    cargarFotos(itemId)
                }
                .onFailure { f -> _estado.update { it.copy(error = f.enCristiano()) } }
        }
    }

    fun ordenar(o: OrdenPci) {
        configuracion.ordenPci = o.name
        _estado.update { it.copy(orden = o) }
    }
    fun camaraAbierta() = _estado.update { it.copy(irACamara = null) }
    fun avisoVisto() = _estado.update { it.copy(aviso = null, error = null) }

    /** La foto referencial del ítem, con un enlace temporal. */
    fun verReferencia(item: ItemPci) {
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
     * La foto de una fase. Si el ítem no se había iniciado, se inicia
     * primero; si no hay señal para eso, la foto se toma igual: lo que
     * importa en la quebrada es no perderla.
     */
    fun tomarFoto(item: ItemPci, fase: Fase) {
        _estado.update { it.copy(trabajando = item.id, aviso = null, error = null) }
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla() ?: error("Tu usuario no dirige ninguna cuadrilla.")
                if (item.status == "pendiente") runCatching { campo.iniciarAtencionPci(item.id) }
                campo.registroDelItemPci(cuadrilla.servicioId, cuadrilla.id, item)
            }.onSuccess { registro ->
                _estado.update { it.copy(trabajando = null, irACamara = registro.clientId to fase) }
            }.onFailure { fallo ->
                _estado.update { it.copy(trabajando = null, error = fallo.enCristiano()) }
            }
        }
    }

    private var it_cargoAntes = false

    /** «Conforme COVINCA» u «Observar» (Visor COVINCA): con señal, y se recarga. */
    fun revisar(item: ItemPci, conforme: Boolean, nota: String?) {
        _estado.update { it.copy(trabajando = item.id, aviso = null, error = null) }
        viewModelScope.launch {
            runCatching { campo.revisarItemPci(item.id, conforme, nota) }
                .onSuccess {
                    _estado.update {
                        it.copy(trabajando = null, ficha = null,
                            aviso = if (conforme) "Ítem ${item.numero ?: ""}: Conforme COVINCA." else "Ítem ${item.numero ?: ""} observado: la cuadrilla recibe el aviso.")
                    }
                    cargar(silencioso = true)
                }
                .onFailure { fallo -> _estado.update { it.copy(trabajando = null, error = fallo.enCristiano()) } }
        }
    }

    /** El metrado es opcional: el ítem queda conforme por sus fotos. */
    fun registrarMetrado(item: ItemPci, cantidad: Double, motivoExceso: String? = null) {
        _estado.update { it.copy(trabajando = item.id, aviso = null, error = null) }
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla() ?: error("Tu usuario no dirige ninguna cuadrilla.")
                val registro = campo.registroDelItemPci(cuadrilla.servicioId, cuadrilla.id, item)
                campo.fijarMetrado(registro, cantidad, excesoMotivo = motivoExceso)
            }.onSuccess {
                _estado.update {
                    it.copy(
                        trabajando = null,
                        metradoLocal = it.metradoLocal + (item.id to cantidad),
                        aviso = "Metrado registrado. Se enviará al haber señal.",
                    )
                }
            }.onFailure { fallo ->
                _estado.update { it.copy(trabajando = null, error = fallo.enCristiano()) }
            }
        }
    }

    /**
     * La lista no se cambia por un indicador de carga al recargar: el
     * capataz no pierde su lugar entre cientos de ítems (OBS-09).
     */
    fun cargar(silencioso: Boolean = false) {
        if (!silencioso) _estado.update { it.copy(cargando = it.items.isEmpty(), error = null) }
        viewModelScope.launch {
            runCatching {
                // El Visor COVINCA ve los PCI de todas las cuadrillas (Elvis, 17/11)
                val esVisor = sesion.perfil()?.role == "visor"
                val cuadrilla = if (esVisor) null else sesion.cuadrilla()
                    ?: error("Tu usuario no dirige ninguna cuadrilla. Avisa al coordinador.")
                val servicioId = cuadrilla?.servicioId ?: sesion.servicioId()
                    ?: error(sesion.motivoSinContrato())
                val pcis = campo.pciDeLaCuadrilla(servicioId, cuadrilla?.id).filter { esVisor || it.activo }
                // Las fotos del teléfono que aún no suben cuentan igual: el
                // capataz las tomó y no tiene por qué volver a tomarlas
                val locales = runCatching { partes.fotosPciPorEnviar() }.getOrDefault(emptyList())
                fun local(id: String, fase: String) = locales.filter { it.pciItemId == id && it.fase == fase }.sumOf { it.cuantas }
                val activos = pcis.map { it.pciId }.toSet()
                val items = campo.itemsPciDeLaCuadrilla(servicioId, cuadrilla?.id)
                    .filter { (esVisor || it.activoParaCuadrilla) && it.pciId in activos }
                    .map { i ->
                        i.copy(
                            fotosAntes = i.fotosAntes + local(i.id, "antes"),
                            fotosDurante = i.fotosDurante + local(i.id, "durante"),
                            fotosDespues = i.fotosDespues + local(i.id, "despues"),
                        )
                    }
                val porEnviar = locales.groupBy { it.pciItemId }.mapValues { (_, l) -> l.sumOf { it.cuantas } }
                cargoUnaVez = true
                itemPedido?.let { id ->
                    itemPedido = null
                    items.firstOrNull { it.id == id }?.let { i -> viewModelScope.launch { abrirFicha(i) } }
                }
                val primeraVez = !it_cargoAntes
                it_cargoAntes = true
                _estado.update {
                    it.copy(
                        cargando = false,
                        soloConsulta = esVisor,
                        // COVINCA abre en lo que espera su revisión
                        // (Ronda 7, R7-JEF-01: lo publicado, no lo que aún revisa SERVICON)
                        estado = if (esVisor && primeraVez) Estado.PUBLICADO else it.estado,
                        pcis = pcis,
                        items = items,
                        fotosPorEnviar = porEnviar,
                        cuadrilla = cuadrilla?.name ?: "Todas las cuadrillas",
                        // Si el PCI abierto se pausó, se vuelve a la vista general
                        abierto = it.abierto?.takeIf { id -> id in activos },
                    )
                }
            }.onFailure { fallo ->
                _estado.update { it.copy(cargando = false, error = fallo.enCristiano()) }
            }
        }
    }
}
