package pe.servicon.sigov.ui.programacion

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.datos.ItemProgramado
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.parte.EtiquetaUx
import pe.servicon.sigov.ui.parte.IconoUx
import pe.servicon.sigov.ui.parte.TarjetaUx
import pe.servicon.sigov.ui.parte.TituloUx
import pe.servicon.sigov.ui.theme.AzulClaro
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.TintaSuave
import java.util.Locale

/**
 * Qué le toca hoy a la cuadrilla.
 *
 * Cada partida muestra dónde se ejecuta y cuánto se espera, y cuánto lleva
 * ejecutado según lo que ya se registró en el parte. Así el capataz sabe, sin
 * preguntar por radio, qué le falta para cerrar el día.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaProgramacion(
    vm: ProgramacionViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alRegistrarAvance: (ItemProgramado) -> Unit = {},
    alTomarFoto: (registroId: String, fase: pe.servicon.sigov.datos.Fase) -> Unit = { _, _ -> },
) {
    val estado by vm.estado.collectAsStateWithLifecycle()

    // Al volver de la cámara o del reporte: las fotos y el estado cambiaron
    val ciclo = androidx.compose.ui.platform.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(ciclo) {
        var primera = true
        val observador = androidx.lifecycle.LifecycleEventObserver { _, evento ->
            if (evento == androidx.lifecycle.Lifecycle.Event.ON_RESUME) {
                if (primera) primera = false else vm.alVolver()
            }
        }
        ciclo.lifecycle.addObserver(observador)
        onDispose { ciclo.lifecycle.removeObserver(observador) }
    }

    // A la cámara con la etapa ya elegida
    val tomarFoto by androidx.compose.runtime.rememberUpdatedState(alTomarFoto)
    LaunchedEffect(estado.irACamara) {
        estado.irACamara?.let { (registro, fase) ->
            vm.camaraAbierta()
            tomarFoto(registro, fase)
        }
    }

    val avisos = remember { SnackbarHostState() }
    var impedimento by remember { mutableStateOf<ItemProgramado?>(null) }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.error ?: estado.aviso)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    estado.sinAvance?.let { partida ->
        AlertDialog(
            onDismissRequest = vm::cerrarAvisoSinAvance,
            icon = { Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = Marca.Naranja) },
            title = { Text("Falta el avance") },
            text = { Text("Primero registre el avance ejecutado de esta actividad.") },
            confirmButton = {
                Button(shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, onClick = { vm.cerrarAvisoSinAvance(); alRegistrarAvance(partida) }) {
                    Text("Registrar avance")
                }
            },
            dismissButton = { TextButton(onClick = vm::cerrarAvisoSinAvance) { Text("Cancelar") } },
        )
    }

    estado.referencia?.let { url ->
        pe.servicon.sigov.ui.componentes.VisorConZoom(modelo = url, descripcion = "Foto referencial", alCerrar = vm::cerrarReferencia)
    }

    impedimento?.let { partida ->
        DialogoDeImpedimento(
            partida = partida,
            alCerrar = { impedimento = null },
            alReportar = { motivo ->
                vm.reportarImpedimento(partida, motivo)
                impedimento = null
            },
        )
    }

    ArmazonDeApartado(
        titulo = "Programación",
        seccion = "Apartado 4.4",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Actividades asignadas por el supervisor a tu cuadrilla.",
        avisos = avisos,
    ) { relleno ->
        Column(Modifier.fillMaxSize().padding(relleno)) {

            SelectorDeDia(
                etiqueta = Peru.fechaLarga(estado.fecha),
                esHoy = estado.esHoy,
                alRetroceder = { vm.moverDia(-1) },
                alAvanzar = { vm.moverDia(1) },
                alVolverAHoy = vm::volverAHoy,
                fecha = estado.fecha,
                alElegir = vm::irA,
                // Rediseño UX (12/2026): la semana de lunes a sábado a un toque
                conSemana = true,
            )
            // Ronda 7 (MR-02 C4): sin conexión se dice de cuándo es lo que se ve
            estado.copiaDe?.takeIf { !estado.cargando }?.let { t -> AvisoDeCopia(t) }

            when {
                estado.cargando -> Box(
                    Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator(color = Marca.Azul) }

                estado.error != null && estado.items.isEmpty() -> Box(
                    Modifier.fillMaxSize().padding(32.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IconoUx(Icons.Outlined.ErrorOutline, Semaforo.Vencido, 56.dp)
                        Spacer(Modifier.height(12.dp))
                        Text(estado.error!!, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
                    }
                }

                estado.items.isEmpty() -> Box(
                    Modifier.fillMaxSize().padding(16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    TarjetaUx {
                        Column(
                            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 28.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            IconoUx(Icons.Outlined.EventAvailable, Marca.Azul, 56.dp)
                            Spacer(Modifier.height(12.dp))
                            Text("Sin partidas programadas", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(4.dp))
                            // Ronda 6 (MR-02): semana sin publicar ≠ semana publicada sin partidas ese día
                            val s = estado.semanaDelDia
                            Text(
                                when {
                                    s != null && s.partidas == 0 ->
                                        "La semana ${s.semana.toString().padStart(2, '0')} está publicada (versión ${s.version}), pero no tiene partidas para tu cuadrilla."
                                    s != null ->
                                        "La semana ${s.semana.toString().padStart(2, '0')} está publicada (versión ${s.version}). Este día no tiene partidas para tu cuadrilla."
                                    !estado.semanaConsultada ->
                                        "Sin señal: no se pudo confirmar si la semana está publicada. Vuelve a abrir al recuperar la conexión."
                                    else -> "La semana de este día aún no está publicada por el supervisor. Un borrador no se muestra."
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = TintaSuave,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }

                else -> LazyColumn(
                    contentPadding = PaddingValues(14.dp, 12.dp, 14.dp, 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    item { Resumen(estado) }
                    item { TituloUx("Checklist del día") }
                    items(estado.items, key = { it.id }) { item ->
                        Partida(
                            item = item,
                            ocupada = estado.trabajando == item.id,
                            alIniciar = { vm.iniciar(item) },
                            alFinalizar = { vm.finalizar(item) },
                            alReportar = { impedimento = item },
                            alRegistrarAvance = { alRegistrarAvance(item) },
                            alVerReferencia = { vm.verReferencia(item) },
                            fases = estado.fases[item.id].orEmpty(),
                            alTomarFotos = { vm.tomarFotos(item) },
                            cierreEnCola = item.id in estado.cierresEnCola,
                            ladoEjecutado = estado.ladosEjecutados[item.id],
                        )
                    }
                }
            }
        }
    }
}

/**
 * Ronda 7 (MR-02 C4): la programación que se ve salió de la copia del
 * teléfono: de cuándo es y que no se pudo confirmar si hay una más nueva.
 */
@Composable
internal fun AvisoDeCopia(guardadoEn: Long) {
    val cuando = if (guardadoEn <= 0L) "sin fecha"
        else java.time.Instant.ofEpochMilli(guardadoEn).atZone(Peru.zona)
            .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm"))
    Row(
        Modifier.fillMaxWidth()
            .background(Marca.Naranja.copy(alpha = 0.10f))
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Outlined.CloudOff, contentDescription = null, tint = Marca.Naranja, modifier = Modifier.size(18.dp))
        Text(
            "Último dato guardado el $cuando · sin conexión, no se pudo confirmar si hay una versión más nueva",
            style = MaterialTheme.typography.bodySmall,
            color = Marca.Naranja,
        )
    }
}

private val letrasDelDia = mapOf(
    java.time.DayOfWeek.MONDAY to "Lun", java.time.DayOfWeek.TUESDAY to "Mar", java.time.DayOfWeek.WEDNESDAY to "Mié",
    java.time.DayOfWeek.THURSDAY to "Jue", java.time.DayOfWeek.FRIDAY to "Vie", java.time.DayOfWeek.SATURDAY to "Sáb",
    java.time.DayOfWeek.SUNDAY to "Dom",
)

/** Nombre corto del día: «Lun», «Mar»… */
internal fun letraDelDia(d: java.time.LocalDate): String = letrasDelDia[d.dayOfWeek].orEmpty()

/**
 * El día que se mira. Tocar la fecha abre un calendario para ir a cualquier
 * día, mes o año sin retroceder día por día (Elvis, video del 13/10).
 * Con [conSemana], debajo va la tira de lunes a sábado de esa semana: cada
 * día se abre con el mismo [alElegir] del calendario.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SelectorDeDia(
    etiqueta: String,
    esHoy: Boolean,
    alRetroceder: () -> Unit,
    alAvanzar: () -> Unit,
    alVolverAHoy: () -> Unit,
    fecha: java.time.LocalDate? = null,
    permitirFuturo: Boolean = true,
    alElegir: ((java.time.LocalDate) -> Unit)? = null,
    conSemana: Boolean = false,
) {
    var calendario by remember { mutableStateOf(false) }
    if (calendario && fecha != null && alElegir != null) {
        val hoy = Peru.hoy()
        val estadoFecha = rememberDatePickerState(
            initialSelectedDateMillis = fecha.atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toEpochMilli(),
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                    permitirFuturo || !java.time.Instant.ofEpochMilli(utcTimeMillis).atZone(java.time.ZoneOffset.UTC).toLocalDate().isAfter(hoy)
            },
        )
        DatePickerDialog(
            onDismissRequest = { calendario = false },
            confirmButton = {
                TextButton(onClick = {
                    estadoFecha.selectedDateMillis?.let {
                        alElegir(java.time.Instant.ofEpochMilli(it).atZone(java.time.ZoneOffset.UTC).toLocalDate())
                    }
                    calendario = false
                }) { Text("Ir a ese día") }
            },
            dismissButton = { TextButton(onClick = { calendario = false }) { Text("Cancelar") } },
        ) { DatePicker(state = estadoFecha) }
    }
    // Rediseño UX (12/2026): barra blanca compacta; «Volver a hoy» como ficha
    Surface(color = Color.White) {
        Column {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = alRetroceder) {
                    Icon(Icons.Outlined.ChevronLeft, contentDescription = "Día anterior", tint = Marca.Azul)
                }
                Row(
                    Modifier.weight(1f)
                        .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                        .then(if (alElegir != null) Modifier.clickable { calendario = true } else Modifier)
                        .heightIn(min = 48.dp)
                        .padding(horizontal = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    if (alElegir != null) {
                        Icon(Icons.Outlined.CalendarMonth, contentDescription = "Elegir otro día",
                            modifier = Modifier.size(20.dp), tint = AzulClaro)
                        Spacer(Modifier.width(8.dp))
                    }
                    Column(Modifier.weight(1f, fill = false)) {
                        Text(
                            if (esHoy) "Hoy" else "Otro día",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (esHoy) TintaSuave else Marca.Naranja,
                        )
                        Text(
                            etiqueta,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (!esHoy) {
                        Spacer(Modifier.width(8.dp))
                        Surface(onClick = alVolverAHoy, color = Marca.Azul.copy(alpha = 0.08f), shape = RoundedCornerShape(50)) {
                            Text(
                                "Volver a hoy",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = Marca.Azul,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            )
                        }
                    }
                }
                IconButton(onClick = alAvanzar) {
                    Icon(Icons.Outlined.ChevronRight, contentDescription = "Día siguiente", tint = Marca.Azul)
                }
            }
            if (conSemana && fecha != null && alElegir != null) {
                val hoy = Peru.hoy()
                val lunes = fecha.with(java.time.DayOfWeek.MONDAY)
                Row(
                    Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    (0L..5L).map { lunes.plusDays(it) }.forEach { d ->
                        val elegido = d == fecha
                        val habilitado = permitirFuturo || !d.isAfter(hoy)
                        Surface(
                            onClick = { alElegir(d) },
                            enabled = habilitado && !elegido,
                            color = if (elegido) Marca.Azul else Color.White,
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            border = if (elegido) null else androidx.compose.foundation.BorderStroke(1.dp, if (d == hoy) Marca.Azul else Borde),
                            modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                        ) {
                            Column(
                                Modifier.padding(vertical = 6.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Text(
                                    letraDelDia(d),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (elegido) Color.White else TintaSuave,
                                )
                                Text(
                                    d.dayOfMonth.toString(),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = if (elegido) Color.White else if (habilitado) Marca.Azul else TintaSuave.copy(alpha = 0.5f),
                                )
                            }
                        }
                    }
                }
            }
            HorizontalDivider(color = Borde)
        }
    }
}

@Composable
private fun Resumen(estado: EstadoProgramacion) {
    TarjetaUx {
        // Ronda 6 (MR-03): cumplimiento por partidas (culminadas / total) aparte del metrado
        // físico; el metrado solo se suma si todas las partidas usan la misma unidad
        val unidades = estado.items.map { it.unidad.orEmpty() }.distinct()
        val culminadas = estado.items.count { it.status == "ejecutado" }
        val total = estado.items.size
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoUx(Icons.Outlined.Checklist, if (total > 0 && culminadas == total) Marca.VerdeBandera else Marca.Azul)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "$culminadas de $total culminadas",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = Marca.Azul,
                    )
                    Text(
                        if (total == 1) "1 partida programada" else "$total partidas programadas",
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                if (unidades.size == 1) {
                    val u = unidades[0].let { if (it.isBlank()) "" else " $it" }
                    Dato("Metrado físico", cifra(estado.ejecutadoTotal) + " / " + cifra(estado.metaTotal) + u)
                }
            }
            LinearProgressIndicator(
                progress = { if (total == 0) 0f else culminadas.toFloat() / total },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                color = Marca.VerdeBandera,
                trackColor = Borde,
                drawStopIndicator = {},
            )
            Text(
                if (unidades.size == 1) "Culminadas = cumplimiento por número de partidas. Metrado físico = lo registrado (por validar o validado) frente a la meta."
                else "Las partidas tienen unidades distintas (" + unidades.filter { it.isNotBlank() }.joinToString(", ") + "): el metrado no se suma; míralo en cada partida.",
                style = MaterialTheme.typography.bodySmall,
                color = TintaSuave,
            )
        }
    }
}

@Composable
private fun Dato(etiqueta: String, valor: String) {
    Column(horizontalAlignment = Alignment.End) {
        Text(
            etiqueta,
            style = MaterialTheme.typography.labelMedium,
            color = TintaSuave,
        )
        Text(valor, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Marca.Azul)
    }
}

/** La casilla del checklist: hecha en verde, en curso en azul, pendiente vacía. */
@Composable
internal fun CasillaDeEstado(status: String) {
    val (fondo, borde, icono) = when (status) {
        "ejecutado" -> Triple(Marca.VerdeBandera, Marca.VerdeBandera, Icons.Outlined.Check)
        "por_validar" -> Triple(Marca.VerdeBandera.copy(alpha = 0.15f), Marca.VerdeBandera, Icons.Outlined.HourglassTop)
        "en_curso" -> Triple(Marca.Azul.copy(alpha = 0.10f), Marca.Azul, Icons.Outlined.PlayArrow)
        "suspendido", "reprogramado" -> Triple(Marca.Naranja.copy(alpha = 0.12f), Marca.Naranja, Icons.Outlined.PriorityHigh)
        "programado" -> Triple(Color.White, Borde, null)
        else -> Triple(Borde, Borde, Icons.Outlined.Close)
    }
    Box(
        Modifier.size(32.dp).background(fondo, pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .border(2.dp, borde, pe.servicon.sigov.ui.theme.FormasSigov.medium),
        contentAlignment = Alignment.Center,
    ) {
        icono?.let {
            Icon(it, contentDescription = null, tint = if (status == "ejecutado") Color.White else borde, modifier = Modifier.size(18.dp))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Partida(
    item: ItemProgramado,
    ocupada: Boolean = false,
    alIniciar: () -> Unit = {},
    alFinalizar: () -> Unit = {},
    alReportar: () -> Unit = {},
    alRegistrarAvance: () -> Unit = {},
    alVerReferencia: () -> Unit = {},
    fases: Map<String, Int> = emptyMap(),
    alTomarFotos: () -> Unit = {},
    cierreEnCola: Boolean = false,
    ladoEjecutado: String? = null,
) {
    val avance = ((item.avance ?: 0.0) / 100.0).coerceIn(0.0, 1.0).toFloat()

    val cerrada = item.status == "ejecutado"
    TarjetaUx(borde = if (item.estaObservada) androidx.compose.foundation.BorderStroke(1.5.dp, Marca.Naranja.copy(alpha = 0.6f)) else null) {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                // Rediseño UX (12/2026): la casilla del checklist del día
                CasillaDeEstado(item.status)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        item.actividad ?: "Partida sin nombre",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (cerrada) TintaSuave else MaterialTheme.colorScheme.onSurface,
                        textDecoration = if (cerrada) TextDecoration.LineThrough else null,
                    )
                    // El código de partida va, pero en segundo plano (regla 1.3)
                    item.actividadCodigo?.takeIf { it.startsWith("COV") }?.let {
                        Text(it, style = MaterialTheme.typography.labelMedium,
                            color = TintaSuave.copy(alpha = 0.8f))
                    }
                    Text(
                        listOfNotNull(
                            item.tramo,
                            item.sector?.let { "sector $it" },
                        ).joinToString(" · ").ifBlank { "Sin tramo indicado" },
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                    // Todo lo que manda el supervisor, para no volver a escribirlo (OBS-02)
                    Text(
                        listOfNotNull(
                            Progresiva.rango(item.progresivaInicio, item.progresivaFin) ?: "Sin progresiva indicada",
                            // El lado siempre a la vista (Elvis: «no indica si es lado izquierdo o derecho»)
                            run {
                                val prog = item.lado?.takeIf { it.isNotBlank() }?.let { pe.servicon.sigov.datos.Lados.codigo(it) ?: it }
                                val ejec = ladoEjecutado?.let { pe.servicon.sigov.datos.Lados.codigo(it) ?: it }
                                when {
                                    prog == null && ejec == null -> "lado programado: sin indicar"
                                    prog == null -> "lado programado: sin indicar · ejecutado: $ejec"
                                    ejec != null && ejec != prog -> "lado programado: $prog · ejecutado: $ejec"
                                    else -> "lado $prog"
                                }
                            },
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    // La fecha de la partida en la tarjeta (REV3-OBS-07)
                    Text(
                        listOfNotNull(
                            "Programada para el " + item.fecha.take(10).split("-").reversed().joinToString("/"),
                            item.supervisor?.let { "por $it" },
                        ).joinToString(" "),
                        style = MaterialTheme.typography.labelMedium,
                        color = TintaSuave,
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        cifra(item.meta ?: 0.0),
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        color = Marca.Azul,
                    )
                    item.unidad?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.labelMedium,
                            color = TintaSuave,
                        )
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            FlowRow(
                Modifier.padding(start = 44.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                EtiquetaDeEstado(item.status)
                // El origen importa: una partida que nace de un PCI tiene plazo
                when {
                    item.pciItemCodigo != null -> Etiqueta(
                        "PCI ${item.pciItemCodigo}" + (item.pciItemNumero?.let { " · ítem $it" } ?: ""), AzulClaro)
                    item.pciOrigen != null -> Etiqueta("Nace del ${item.pciOrigen}", AzulClaro)
                    item.origen == "E" -> Etiqueta("Emergencia", Marca.Naranja)
                }
            }

            item.notes?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(8.dp))
                Row(
                    Modifier.fillMaxWidth().background(Fondo, pe.servicon.sigov.ui.theme.FormasSigov.medium).padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.Info, contentDescription = null, tint = AzulClaro, modifier = Modifier.size(18.dp))
                    Text("Indicación: $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                }
            }

            // Dónde queda exactamente: la foto que cargó el supervisor al programar
            if (item.fotoReferencia != null) {
                Spacer(Modifier.height(10.dp))
                Boton("Foto referencial", Icons.Outlined.Image, Marca.Azul, ocupada, Modifier.fillMaxWidth(), alVerReferencia)
            }

            item.impedimento?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(8.dp))
                Text(
                    "«$it»",
                    style = MaterialTheme.typography.bodySmall,
                    color = Marca.Naranja,
                )
            }

            Spacer(Modifier.height(12.dp))
            LinearProgressIndicator(
                progress = { avance },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                color = if (avance >= 1f) Marca.VerdeBandera else Marca.Verde,
                trackColor = Borde,
                drawStopIndicator = {},
            )
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                // Acumulado, saldo y % (CASO 12)
                val ej = item.ejecutado ?: 0.0
                val mt = item.meta ?: 0.0
                val u = item.unidad?.let { " $it" } ?: ""
                Text(
                    "Acumulado ${cifra(ej)} de ${cifra(mt)}$u · " +
                        (if (ej > mt) "exceso ${cifra(ej - mt)}$u" else "saldo ${cifra(mt - ej)}$u") +
                        (if (mt > 0) " · ${"%.0f".format(ej / mt * 100)} % avance físico" else ""),
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                    modifier = Modifier.weight(1f).padding(end = 6.dp),
                )
                // Las fotos por etapa, como en el PCI (Elvis, 22/10)
                if (item.estaEnCurso || fases.isNotEmpty()) {
                    pe.servicon.sigov.ui.parte.ContadorPorEtapa(fases, exigeLasTres = true)
                }
            }
            if (item.estaEnCurso) {
                Spacer(Modifier.height(4.dp))
                Text(
                    "Con su avance y una foto de antes, durante y después pasa sola a «Por validar».",
                    style = MaterialTheme.typography.labelMedium,
                    color = TintaSuave,
                )
            }

            // Lo que se puede hacer ahora, y solo eso: ofrecer «Finalizar»
            // sobre una partida que no se ha empezado invita a un error que
            // el servidor va a rechazar de todos modos.
            if (!item.estaCerrada) {
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    when {
                        item.esperaValidacion -> Text(
                            "Esperando el visto bueno del supervisor.",
                            style = MaterialTheme.typography.bodySmall,
                            color = Marca.Naranja,
                        )

                        // Iniciar → Registrar avance → Evidencias → Finalizar, en la
                        // misma tarjeta (OBS-02)
                        item.estaEnCurso -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Boton("Registrar avance", Icons.Outlined.EditNote, Marca.Azul,
                                    ocupada, Modifier.weight(1f), alRegistrarAvance, relleno = true)
                                // Las fotos de esta actividad, desde la misma tarjeta (Elvis, 13/10)
                                Boton("Tomar fotos", Icons.Outlined.PhotoCamera, Marca.Azul,
                                    ocupada, Modifier.weight(1f), alTomarFotos)
                            }
                            if (cierreEnCola) {
                                Text(
                                    "Finalizada · pendiente de sincronización: se cierra sola al enviarse.",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Marca.Naranja,
                                )
                            } else Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Boton("Finalizar", Icons.Outlined.CheckCircle, Marca.VerdeBandera,
                                    ocupada, Modifier.weight(1f), alFinalizar, relleno = true)
                                Boton("No ejecutado", Icons.Outlined.ReportProblem, Marca.Naranja,
                                    ocupada, Modifier.weight(1f), alReportar)
                            }
                        }

                        // REV3-OBS-11: lo No ejecutado no se retoma desde el
                        // celular; el supervisor la reprograma y la causal queda
                        item.estaObservada -> Text(
                            "Pendiente de reprogramación: el supervisor le pondrá una nueva fecha.",
                            style = MaterialTheme.typography.bodySmall,
                            color = Marca.Naranja,
                        )

                        else -> {
                            Boton("Iniciar", Icons.Outlined.PlayArrow, Marca.Azul,
                                ocupada, Modifier.weight(1f), alIniciar, relleno = true)
                            Boton("No ejecutado", Icons.Outlined.ReportProblem, Marca.Naranja,
                                ocupada, Modifier.weight(1f), alReportar)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Boton(
    texto: String,
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    color: Color,
    ocupada: Boolean,
    modifier: Modifier = Modifier,
    alTocar: () -> Unit,
    /** Rediseño UX (12/2026): la acción principal de la tarjeta va llena. */
    relleno: Boolean = false,
) {
    val contenido: @Composable RowScope.() -> Unit = {
        if (ocupada) {
            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = if (relleno) Color.White else color)
        } else {
            Icon(icono, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(texto, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
    if (relleno) {
        Button(
            onClick = alTocar,
            enabled = !ocupada,
            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
            modifier = modifier.height(48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = color),
            contentPadding = PaddingValues(horizontal = 12.dp),
            content = contenido,
        )
    } else {
        OutlinedButton(
            onClick = alTocar,
            enabled = !ocupada,
            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
            // 48 dp de alto: en obra se toca con guantes
            modifier = modifier.height(48.dp),
            border = androidx.compose.foundation.BorderStroke(1.dp, color.copy(alpha = 0.5f)),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = color),
            contentPadding = PaddingValues(horizontal = 12.dp),
            content = contenido,
        )
    }
}

/** El estado, dicho como lo nombra el contrato. */
@Composable
internal fun EtiquetaDeEstado(status: String) {
    val (texto, color) = when (status) {
        "programado" -> "Pendiente" to Marca.Azul
        "en_curso" -> "En ejecución" to Marca.Azul
        "por_validar" -> "Por validar" to Marca.Naranja
        "ejecutado" -> "Culminada" to Marca.VerdeBandera
        "suspendido" -> "No ejecutada · por reprogramar" to Marca.Naranja
        "reprogramado" -> "Reprogramada" to Marca.Naranja
        else -> "Anulada" to Color.Gray
    }
    Etiqueta(texto, color)
}

/**
 * Por qué no se pudo ejecutar.
 *
 * Se pide por escrito y no con una lista de motivos fijos: el supervisor
 * necesita reprogramar y justificar ante el cliente, y «otro» no justifica
 * nada. Lo que se escriba aquí viaja tal cual al aviso que le llega.
 */
@Composable
private fun DialogoDeImpedimento(
    partida: ItemProgramado,
    alCerrar: () -> Unit,
    alReportar: (String) -> Unit,
) {
    var motivo by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text("¿Por qué no se ejecutó?") },
        text = {
            Column {
                Text(
                    partida.actividad ?: "Esta partida",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    placeholder = { Text("No llegó el material, vía cerrada, lluvia…") },
                    minLines = 3,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "El supervisor lo recibe al instante para reprogramar.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { alReportar(motivo.trim()) },
                enabled = motivo.isNotBlank(),
            ) { Text("Reportar") }
        },
        dismissButton = { TextButton(onClick = alCerrar) { Text("Cancelar") } },
    )
}

@Composable
private fun Etiqueta(texto: String, color: Color) = EtiquetaUx(texto, color)

/** Los metrados se dictan con un decimal; más cifras solo estorban. */
// Ronda 7 (R7-MR-04): la precisión guardada, no 1 decimal (0,75 no es 0,8)
private fun cifra(valor: Double): String = pe.servicon.sigov.datos.Numeros.metrado(valor)
