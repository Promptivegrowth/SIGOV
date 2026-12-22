package pe.servicon.sigov.ui.higiene

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.servicon.sigov.datos.CharlaRepositorio
import pe.servicon.sigov.datos.HigieneRepositorio
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.PuntoDeHigiene
import pe.servicon.sigov.datos.RespuestaHigiene
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.Ubicacion
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import pe.servicon.sigov.ui.documentos.BarraInferiorDeAccion
import pe.servicon.sigov.ui.documentos.BotonGrande
import pe.servicon.sigov.ui.documentos.CajaDeAviso
import pe.servicon.sigov.ui.documentos.IconoEnCuadro
import pe.servicon.sigov.ui.documentos.TarjetaBlanca
import pe.servicon.sigov.ui.documentos.TituloSeccion
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Tinta
import pe.servicon.sigov.ui.theme.TintaSuave
import pe.servicon.sigov.ui.theme.Semaforo
import javax.inject.Inject

data class EstadoHigiene(
    val cargando: Boolean = true,
    val cuadrilla: String = "",
    /** Lo que ya está guardado hoy, en la nube o en el equipo. */
    val guardadas: Map<String, RespuestaHigiene> = emptyMap(),
    /** Lo que el capataz está marcando ahora: Sí, No o sin tocar. */
    val respuestas: Map<PuntoDeHigiene, Boolean> = emptyMap(),
    val notas: Map<PuntoDeHigiene, String> = emptyMap(),
    val personas: String = "",
    val guardando: Boolean = false,
    val aviso: String? = null,
    val error: String? = null,
) {
    /** Los cinco puntos con Sí o No. */
    val respondido: Boolean get() = respuestas.size == PuntoDeHigiene.entries.size
    /** Ronda 7 (R7-SSO-04): cada «No» necesita su motivo para estar completo. */
    val faltaMotivo: List<PuntoDeHigiene>
        get() = PuntoDeHigiene.entries.filter { respuestas[it] == false && notas[it].isNullOrBlank() }
    val sinResponder: List<PuntoDeHigiene> get() = PuntoDeHigiene.entries.filter { it !in respuestas }
    val completo: Boolean get() = respondido && faltaMotivo.isEmpty()
    /** Lo que le falta, dicho para el borrador: «falta el motivo de Bloqueador solar». */
    val queFalta: String
        get() = listOfNotNull(
            faltaMotivo.takeIf { it.isNotEmpty() }?.let { l -> "falta el motivo de " + l.joinToString(", ") { it.etiqueta } },
            sinResponder.takeIf { it.isNotEmpty() }?.let { l -> "falta responder " + l.joinToString(", ") { it.etiqueta } },
        ).joinToString("; ")
    /** Lo guardado (nube o teléfono) también puede estar incompleto. */
    val guardadoIncompleto: Boolean
        get() = yaGuardado && (guardadas.size < PuntoDeHigiene.entries.size || guardadas.values.any { !it.cumple && it.nota.isNullOrBlank() })
    val yaGuardado: Boolean get() = guardadas.isNotEmpty()
    val cumplidos: Int get() = respuestas.values.count { it }
    /** Si lo que se ve en pantalla es distinto de lo guardado. */
    val cambiado: Boolean
        get() = PuntoDeHigiene.entries.any { p ->
            val g = guardadas[p.valor]
            val nota = if (respuestas[p] == false) notas[p]?.trim().orEmpty() else ""
            respuestas[p] != g?.cumple || nota != g?.nota.orEmpty()
        }
}

/**
 * El checklist de higiene del día (OBS-58).
 *
 * Antes estaba metido en la pantalla de charlas, cada toque registraba sin
 * confirmar y solo existía el «Sí». Ahora es un checklist propio: los cinco
 * puntos con Sí o No, el porqué de cada No y un solo botón para guardarlo.
 */
@HiltViewModel
class HigieneViewModel @Inject constructor(
    ruta: androidx.lifecycle.SavedStateHandle,
    private val higiene: HigieneRepositorio,
    private val charlas: CharlaRepositorio,
    private val sesion: SesionRepositorio,
    private val ubicacion: Ubicacion,
) : ViewModel() {

    /** El día que se responde: hoy, o uno anterior que se subsana desde la Jornada. */
    val dia: java.time.LocalDate = ruta.get<String>("fecha")
        ?.let { runCatching { java.time.LocalDate.parse(it) }.getOrNull() }
        ?.takeIf { !it.isAfter(Peru.hoy()) } ?: Peru.hoy()

    private val _estado = MutableStateFlow(EstadoHigiene())
    val estado: StateFlow<EstadoHigiene> = _estado.asStateFlow()

    init { cargar() }

    private fun cargar() {
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla()
                    ?: error("Tu usuario no dirige ninguna cuadrilla. Avisa al coordinador.")
                val guardadas = higiene.respuestasDeHoy(cuadrilla.servicioId, cuadrilla.id, dia)
                val miembros = runCatching { charlas.miembros(cuadrilla.servicioId, cuadrilla.id).size }.getOrDefault(0)
                Triple(cuadrilla.name, guardadas, miembros)
            }.onSuccess { (nombre, guardadas, miembros) ->
                _estado.update {
                    it.copy(
                        cargando = false,
                        cuadrilla = nombre,
                        guardadas = guardadas,
                        respuestas = PuntoDeHigiene.entries.mapNotNull { p -> guardadas[p.valor]?.let { g -> p to g.cumple } }.toMap(),
                        notas = PuntoDeHigiene.entries.mapNotNull { p -> guardadas[p.valor]?.nota?.let { n -> p to n } }.toMap(),
                        personas = (guardadas.values.firstNotNullOfOrNull { g -> g.personas } ?: miembros.takeIf { m -> m > 0 })
                            ?.toString().orEmpty(),
                    )
                }
            }.onFailure { f -> _estado.update { it.copy(cargando = false, error = f.enCristiano()) } }
        }
    }

    fun responder(punto: PuntoDeHigiene, cumple: Boolean) =
        _estado.update { it.copy(respuestas = it.respuestas + (punto to cumple)) }

    fun anotar(punto: PuntoDeHigiene, nota: String) =
        _estado.update { it.copy(notas = it.notas + (punto to nota)) }

    fun personas(texto: String) =
        _estado.update { it.copy(personas = texto.filter(Char::isDigit).take(3)) }

    /**
     * Ronda 7 (R7-SSO-04): completo solo con los cinco puntos y el motivo de
     * cada «No». Con [comoBorrador] se guarda igual lo que hay, dicho como
     * borrador incompleto (SSOMA lo ve «Incompleto», no registrado).
     */
    fun guardar(comoBorrador: Boolean = false) {
        val e = _estado.value
        if (!e.completo && !comoBorrador) {
            _estado.update { it.copy(error = "Checklist incompleto: ${e.queFalta}. Complétalo o guárdalo como borrador incompleto.") }
            return
        }
        if (e.respuestas.isEmpty()) {
            _estado.update { it.copy(error = "Responde al menos un punto para guardar el borrador.") }
            return
        }
        _estado.update { it.copy(guardando = true) }
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla() ?: error("Sin cuadrilla asignada.")
                val donde = runCatching { ubicacion.actual() }.getOrNull()
                higiene.guardarChecklist(
                    cuadrilla.servicioId, cuadrilla.id, e.respuestas, e.notas,
                    e.personas.toIntOrNull(), donde, dia,
                )
                higiene.respuestasDeHoy(cuadrilla.servicioId, cuadrilla.id, dia)
            }.onSuccess { guardadas ->
                _estado.update {
                    it.copy(
                        guardando = false,
                        guardadas = guardadas,
                        aviso = when {
                            !e.completo -> "Borrador incompleto guardado: ${e.queFalta}."
                            e.yaGuardado -> "Checklist corregido."
                            else -> "Checklist de higiene guardado."
                        },
                    )
                }
            }.onFailure { f -> _estado.update { it.copy(guardando = false, error = f.enCristiano()) } }
        }
    }

    fun avisoVisto() = _estado.update { it.copy(aviso = null, error = null) }
}

@Composable
fun PantallaHigiene(vm: HigieneViewModel = hiltViewModel(), alVolver: () -> Unit) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.aviso ?: estado.error)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    ArmazonDeApartado(
        titulo = "Checklist de higiene",
        seccion = "Apartado 6.5",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Responde Sí o No en cada punto y guarda. Si algo no se cumplió, di por qué.",
        avisos = avisos,
    ) { relleno ->
        if (estado.cargando) {
            Box(Modifier.fillMaxSize().padding(relleno), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            return@ArmazonDeApartado
        }
        // Rediseño UX (12/2026): los cinco puntos en filas compactas con Sí/No
        // a la derecha, y el botón de guardar fijo abajo, al alcance del pulgar.
        Column(Modifier.fillMaxSize().padding(relleno)) {
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Resumen(estado, vm.dia)

                TituloSeccion("¿Se cumplió hoy?", Modifier.padding(top = 4.dp))
                PuntoDeHigiene.entries.forEach { punto ->
                    FilaPunto(
                        punto = punto,
                        respuesta = estado.respuestas[punto],
                        nota = estado.notas[punto].orEmpty(),
                        faltaMotivo = punto in estado.faltaMotivo,
                        alResponder = { vm.responder(punto, it) },
                        alAnotar = { vm.anotar(punto, it) },
                    )
                }

                TarjetaBlanca {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconoEnCuadro(Icons.Outlined.Groups, Marca.Azul)
                        Spacer(Modifier.width(12.dp))
                        OutlinedTextField(
                            value = estado.personas,
                            onValueChange = vm::personas,
                            label = { Text("Personas en la cuadrilla hoy") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                // Ronda 7 (R7-SSO-04): lo incompleto se puede guardar, pero dicho como borrador
                if (!estado.completo && estado.respuestas.isNotEmpty()) {
                    CajaDeAviso(
                        "Borrador incompleto: ${estado.queFalta}.",
                        Marca.Naranja,
                        icono = Icons.Outlined.EditNote,
                    )
                }
                Spacer(Modifier.height(8.dp))
            }

            BarraInferiorDeAccion {
                BotonGrande(
                    texto = when {
                        estado.guardando -> "Guardando…"
                        !estado.respondido -> "Faltan ${PuntoDeHigiene.entries.size - estado.respuestas.size} por responder"
                        estado.faltaMotivo.isNotEmpty() -> "Falta el motivo de ${estado.faltaMotivo.size} «No»"
                        estado.yaGuardado && !estado.cambiado -> "Guardado"
                        estado.yaGuardado -> "Guardar corrección"
                        else -> "Guardar checklist"
                    },
                    icono = if (estado.yaGuardado && !estado.cambiado) Icons.Outlined.CheckCircle else Icons.Outlined.Save,
                    alTocar = { vm.guardar() },
                    habilitado = !estado.guardando && estado.completo && (!estado.yaGuardado || estado.cambiado),
                    cargando = estado.guardando,
                )
                if (!estado.completo && estado.respuestas.isNotEmpty()) {
                    OutlinedButton(
                        onClick = { vm.guardar(comoBorrador = true) },
                        enabled = !estado.guardando && (!estado.yaGuardado || estado.cambiado),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    ) { Text("Guardar como borrador incompleto") }
                }
            }
        }
    }
}

@Composable
private fun Resumen(estado: EstadoHigiene, dia: java.time.LocalDate) {
    val porEnviar = estado.guardadas.values.any { it.porEnviar }
    val (texto, color) = when {
        !estado.yaGuardado -> (if (dia == Peru.hoy()) "Todavía no se registra hoy" else "No se registró ese día") to Semaforo.Urgente
        // Ronda 7 (R7-SSO-04): un «No» sin motivo no es un checklist completo
        estado.guardadoIncompleto -> "Borrador incompleto: falta el motivo de un «No» o responder algún punto" +
            (if (porEnviar) " · se envía al haber señal" else "") to Marca.Naranja
        porEnviar -> "Guardado en el celular · se envía al haber señal" to Marca.Naranja
        estado.guardadas.values.any { !it.cumple } ->
            "Registrado · ${estado.guardadas.values.count { it.cumple }} de ${PuntoDeHigiene.entries.size} cumplidos · incumplimiento con motivo" to Marca.Naranja
        else -> "Registrado hoy · ${estado.guardadas.values.count { it.cumple }} de ${PuntoDeHigiene.entries.size} cumplidos" to Marca.VerdeBandera
    }
    Surface(color = color.copy(alpha = 0.10f), shape = pe.servicon.sigov.ui.theme.FormasSigov.large, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            IconoEnCuadro(
                when {
                    !estado.yaGuardado -> Icons.Outlined.PendingActions
                    color == Marca.VerdeBandera -> Icons.Outlined.TaskAlt
                    else -> Icons.Outlined.WarningAmber
                },
                color,
            )
            Spacer(Modifier.width(12.dp))
            Column {
                Text(Peru.fechaLarga(dia), style = MaterialTheme.typography.labelMedium, color = TintaSuave)
                Text(texto, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = color)
            }
        }
    }
}

@Composable
private fun FilaPunto(
    punto: PuntoDeHigiene,
    respuesta: Boolean?,
    nota: String,
    faltaMotivo: Boolean = false,
    alResponder: (Boolean) -> Unit,
    alAnotar: (String) -> Unit,
) {
    TarjetaBlanca(
        borde = when (respuesta) {
            true -> Marca.VerdeBandera.copy(alpha = 0.45f)
            false -> Semaforo.Vencido.copy(alpha = 0.45f)
            null -> null
        },
    ) {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(punto.etiqueta, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = Tinta)
                    Text(punto.detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave)
                }
                Spacer(Modifier.width(8.dp))
                Opcion("Sí", Icons.Outlined.Check, respuesta == true, Marca.VerdeBandera) { alResponder(true) }
                Spacer(Modifier.width(8.dp))
                Opcion("No", Icons.Outlined.Close, respuesta == false, Semaforo.Vencido) { alResponder(false) }
            }
            if (respuesta == false) {
                OutlinedTextField(
                    value = nota,
                    onValueChange = alAnotar,
                    label = { Text("¿Por qué no se cumplió? (obligatorio)") },
                    placeholder = { Text("No llegó el bloqueador, sin agua en la unidad…") },
                    isError = faltaMotivo,
                    supportingText = if (faltaMotivo) { { Text("Escribe el motivo: un «No» sin motivo deja el checklist incompleto.") } } else null,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** Sí o No: un cuadro de 64×52 con icono y texto; relleno cuando está elegido. */
@Composable
private fun Opcion(texto: String, icono: androidx.compose.ui.graphics.vector.ImageVector, elegida: Boolean, color: Color, alTocar: () -> Unit) {
    Surface(
        onClick = alTocar,
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        color = if (elegida) color else Color.White,
        contentColor = if (elegida) Color.White else TintaSuave,
        border = if (elegida) null else androidx.compose.foundation.BorderStroke(1.dp, Borde),
        modifier = Modifier.size(width = 64.dp, height = 52.dp),
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(icono, contentDescription = null, modifier = Modifier.size(20.dp))
            Text(texto, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        }
    }
}
