package pe.servicon.sigov.ui.ssoma

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.clip
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.ui.componentes.ConformeONo
import pe.servicon.sigov.datos.PUNTOS_PREOPERACIONAL
import pe.servicon.sigov.datos.Vehiculo
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo

/**
 * La flota.
 *
 * Lo primero que se ve de cada vehículo es qué papel vence antes, porque es
 * lo que decide si puede salir. Debajo, el preoperacional del día.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaVehiculos(
    vm: VehiculosViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alFotografiar: (Vehiculo) -> Unit = {},
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }
    var revisando by remember { mutableStateOf<Vehiculo?>(null) }
    // Reemplazo de un titular (o null con nuevoTemporal) y devolución
    var reemplazando by remember { mutableStateOf<Vehiculo?>(null) }
    var nuevoTemporal by remember { mutableStateOf(false) }
    var devolviendo by remember { mutableStateOf<Vehiculo?>(null) }

    // Con un diálogo abierto el error va dentro de él (abajo quedaría tapado)
    val dialogoAbierto = reemplazando != null || nuevoTemporal || devolviendo != null
    LaunchedEffect(estado.aviso, estado.error, dialogoAbierto) {
        if (dialogoAbierto && estado.error != null) return@LaunchedEffect
        (estado.aviso ?: estado.error)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    ArmazonDeApartado(
        titulo = "Vehículos",
        seccion = "Apartado 6.6",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Papeles del vehículo y revisión de antes de salir.",
        avisos = avisos,
    ) { relleno ->
        Column(Modifier.fillMaxSize().padding(relleno)) {

            // El jefe ve lo de su cuadrilla y nada más: el interruptor que
            // mostraba lo de todo el contrato se retiró (OBS-61/65). Administrar
            // lo de todas las cuadrillas es de SSOMA, desde la web.

            when {
                estado.cargando -> Box(
                    Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator() }

                estado.error != null && estado.vehiculos.isEmpty() -> Box(
                    Modifier.fillMaxSize().padding(32.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(estado.error!!, style = MaterialTheme.typography.bodyLarge) }

                estado.visibles.isEmpty() -> Box(Modifier.fillMaxSize().padding(16.dp)) {
                    pe.servicon.sigov.ui.documentos.VacioConIcono(
                        icono = Icons.Outlined.DirectionsCar,
                        titulo = "Sin vehículos",
                    )
                }

                else -> LazyColumn(
                    contentPadding = PaddingValues(16.dp, 16.dp, 16.dp, 24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // Un solo camino para la unidad que entra: el reemplazo de
                    // un titular, con su motivo y su fecha (SEG-V2-OBS-09)
                    // Rediseño UX (12/2026): una sola tarjeta por vehículo, con la foto
                    // del checklist como botón principal; los papeles, plegados.
                    items(estado.visibles, key = { it.id }) { vehiculo ->
                        FilaVehiculo(
                            vehiculo = vehiculo,
                            hoy = estado.hoy,
                            alRevisar = { revisando = vehiculo },
                            alReemplazar = { reemplazando = vehiculo },
                            alDevolver = { devolviendo = vehiculo },
                            // El checklist físico del vehículo, fotografiado (OBS-67)
                            alFotografiar = { alFotografiar(vehiculo) },
                        )
                    }
                    if (estado.historial.isNotEmpty()) {
                        item { HistorialDeReemplazos(estado.historial) }
                    }
                }
            }
        }
    }

    revisando?.let { vehiculo ->
        Preoperacional(
            vehiculo = vehiculo,
            guardando = estado.guardando,
            alCerrar = { revisando = null },
            alRegistrar = { puntos, km, hallazgo ->
                vm.registrarPreoperacional(vehiculo, puntos, km, hallazgo) { revisando = null }
            },
        )
    }

    if (reemplazando != null || nuevoTemporal) {
        DialogoVehiculoNuevo(
            titular = reemplazando,
            flota = estado.vehiculos,
            guardando = estado.guardando,
            error = estado.error,
            alCerrar = { reemplazando = null; nuevoTemporal = false; vm.avisoVisto() },
            alGuardar = { placa, tipo, marca, modelo, motivo, km, obs, desde, documentos ->
                val titular = reemplazando
                val cerrar = { reemplazando = null; nuevoTemporal = false }
                if (titular != null) vm.registrarReemplazo(titular, placa, tipo, marca, modelo, motivo, km, obs, desde, documentos, cerrar)
                else vm.altaTemporal(placa, tipo, marca, modelo, km, obs, cerrar)
            },
        )
    }
    devolviendo?.let { v ->
        DialogoDevolverTitular(
            reemplazo = v,
            guardando = estado.guardando,
            error = estado.error,
            alCerrar = { devolviendo = null; vm.avisoVisto() },
            alConfirmar = { km -> vm.devolverTitular(v, km) { devolviendo = null } },
        )
    }
}

@Composable
private fun FilaVehiculo(
    vehiculo: Vehiculo,
    hoy: String,
    alRevisar: () -> Unit,
    alReemplazar: () -> Unit = {},
    alDevolver: () -> Unit = {},
    alFotografiar: () -> Unit = {},
) {
    val color = colorDeSemaforo(vehiculo.semaforo)
    val revisado = vehiculo.revisadoHoy(hoy)
    var verPapeles by rememberSaveable(vehiculo.id) { mutableStateOf(false) }

    pe.servicon.sigov.ui.documentos.TarjetaBlanca {
        Column {
            Column(Modifier.padding(16.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                    pe.servicon.sigov.ui.documentos.IconoEnCuadro(Icons.Outlined.DirectionsCar, color)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            vehiculo.plate,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            listOfNotNull(
                                vehiculo.tipo,
                                listOfNotNull(vehiculo.brand, vehiculo.model, vehiculo.anio?.toString()).joinToString(" ")
                                    .ifBlank { null },
                            ).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        // Dos cosas distintas, dichas aparte (REV3-OBS-41)
                        Text(
                            "Estado mecánico: ${vehiculo.estadoLegible}",
                            style = MaterialTheme.typography.bodySmall,
                            color = if (vehiculo.status == "operativo") MaterialTheme.colorScheme.onSurface else Semaforo.PorVencer,
                        )
                        Text(
                            "Habilitación documental: ${vehiculo.habilitacion}",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (vehiculo.documentosEnRegla) Marca.VerdeBandera else Semaforo.Vencido,
                        )
                        // De dónde viene: titular, reemplazo de otro o temporal (OBS-70 a 72)
                        Text(
                            when {
                                vehiculo.esReemplazo -> "Reemplazo de ${vehiculo.reemplazaA ?: "titular"} desde ${vehiculo.asignadoDesde?.let { it.substring(8, 10) + "/" + it.substring(5, 7) } ?: "hoy"}"
                                vehiculo.asignacion == "temporal" -> "Temporal" + if (vehiculo.validacion == "pendiente") " · por validar" else ""
                                else -> "Titular de la cuadrilla"
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = if (vehiculo.esTitular) Marca.Azul else Marca.Naranja,
                        )
                    }
                    if (revisado) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                Icons.Outlined.CheckCircle,
                                contentDescription = null,
                                tint = Marca.VerdeBandera,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                "Revisado hoy",
                                style = MaterialTheme.typography.labelMedium,
                                color = Marca.VerdeBandera,
                            )
                        }
                    }
                }

                // Lo útil para el jefe (OBS-66)
                if (verPapeles) {
                Spacer(Modifier.height(10.dp))
                Text(
                    listOfNotNull(
                        vehiculo.kilometraje?.let { "Km actual: ${"%,d".format(it)}" },
                        vehiculo.kmProximoServicio?.let { "Próx. mantenimiento: ${"%,d".format(it)} km" },
                        vehiculo.proximoServicioEl?.let { "o el ${it.substring(8, 10)}/${it.substring(5, 7)}/${it.substring(0, 4)}" },
                    ).joinToString(" · ").ifBlank { "Kilometraje sin registrar" },
                    style = MaterialTheme.typography.bodySmall,
                )
                }
                if (vehiculo.documentosVencidos.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        vehiculo.documentosVencidos.let { v ->
                            if (v.size == 1) "No apto para circular: venció ${v[0]}. Renuévalo o avisa al supervisor."
                            else "No apto para circular: vencieron ${v.dropLast(1).joinToString(", ")} y ${v.last()}. Renuévalos o avisa al supervisor."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                        color = Semaforo.Vencido,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Semaforo.Vencido.copy(alpha = 0.10f), RoundedCornerShape(8.dp))
                            .padding(10.dp),
                    )
                }
                if (vehiculo.documentosVencidos.isEmpty() && vehiculo.documentosFaltantes.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "No habilitado: falta registrar " + vehiculo.documentosFaltantes.let { f ->
                            if (f.size == 1) f[0] else f.dropLast(1).joinToString(", ") + " y " + f.last()
                        } + ". Pide al supervisor que los registre antes de salir.",
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                        color = Semaforo.Vencido,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Semaforo.Vencido.copy(alpha = 0.10f), RoundedCornerShape(8.dp))
                            .padding(10.dp),
                    )
                }
                // Los papeles y el mantenimiento, plegados (Rediseño UX 12/2026)
                Spacer(Modifier.height(6.dp))
                Row(
                    Modifier.fillMaxWidth().clip(pe.servicon.sigov.ui.theme.FormasSigov.medium).clickable { verPapeles = !verPapeles }
                        .heightIn(min = 48.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Description, contentDescription = null, tint = Marca.Azul, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "Papeles y mantenimiento",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    Icon(
                        if (verPapeles) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                        contentDescription = if (verPapeles) "Ocultar" else "Ver",
                        tint = pe.servicon.sigov.ui.theme.TintaSuave,
                    )
                }
                if (verPapeles) {
                Papel("SOAT", vehiculo.soat)
                Papel("Revisión técnica", vehiculo.revisionTecnica)
                Papel("Póliza", vehiculo.poliza)
                }

                vehiculo.kmParaServicio?.takeIf { verPapeles }?.let { km ->
                    Spacer(Modifier.height(8.dp))
                    Text(
                        if (km <= 0) "Servicio vencido por kilometraje"
                        else "Faltan ${"%,d".format(km)} km para el servicio",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (km <= 1000) Semaforo.PorVencer
                        else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                Spacer(Modifier.height(10.dp))
                // El registro es la foto del checklist en papel; la revisión
                // en la app queda como apoyo opcional (SEG-V2-OBS-07)
                pe.servicon.sigov.ui.documentos.BotonGrande(
                    texto = "Fotografiar el checklist",
                    icono = Icons.Outlined.PhotoCamera,
                    alTocar = alFotografiar,
                )
                Text(
                    "La foto del checklist vehicular llenado en papel.",
                    style = MaterialTheme.typography.bodySmall,
                    color = pe.servicon.sigov.ui.theme.TintaSuave,
                    modifier = Modifier.padding(top = 4.dp, start = 4.dp),
                )
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TextButton(onClick = alRevisar, modifier = Modifier.weight(1f)) {
                        Text(if (revisado) "Revisión en la app · ver" else "Revisión en la app (opcional)")
                    }
                    if (vehiculo.esReemplazo || !vehiculo.temporal) {
                        TextButton(
                            onClick = if (vehiculo.esReemplazo) alDevolver else alReemplazar,
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(if (vehiculo.esReemplazo) "Volvió ${vehiculo.reemplazaA ?: "el titular"}" else "Registrar reemplazo")
                        }
                    }
                }
            }
        }
    }
}

/** Una línea por papel, con su fecha y su color. */
@Composable
private fun Papel(nombre: String, fecha: String?) {
    if (fecha == null) {
        Text("$nombre: sin registrar", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        return
    }
    val dias = runCatching {
        java.time.temporal.ChronoUnit.DAYS.between(
            java.time.LocalDate.now(pe.servicon.sigov.datos.Peru.zona),
            java.time.LocalDate.parse(fecha),
        ).toInt()
    }.getOrNull()

    Row(
        Modifier.fillMaxWidth().padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            nombre,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            plazoDias(dias),
            style = MaterialTheme.typography.bodySmall,
            fontWeight = if ((dias ?: 99) <= 15) FontWeight.SemiBold else FontWeight.Normal,
            color = colorDeDias(dias),
        )
    }
}

/**
 * El preoperacional.
 *
 * Todos los puntos arrancan en conforme porque lo normal es que el vehículo
 * esté bien; lo que el conductor hace es marcar lo que NO está, que es más
 * rápido y refleja lo que realmente revisa.
 */
@Composable
private fun Preoperacional(
    vehiculo: Vehiculo,
    guardando: Boolean,
    alCerrar: () -> Unit,
    alRegistrar: (puntos: Map<String, Boolean>, km: Int?, hallazgo: String?) -> Unit,
) {
    // Lo que SIGOV ya sabe de los papeles no se marca a mano (REV3-OBS-43)
    val papelesBloqueados = !vehiculo.documentosEnRegla
    val notaDePapeles = listOfNotNull(
        vehiculo.documentosVencidos.takeIf { it.isNotEmpty() }?.let { "vencido: " + it.joinToString(", ") },
        vehiculo.documentosFaltantes.takeIf { it.isNotEmpty() }?.let { "sin registrar: " + it.joinToString(", ") },
    ).joinToString("; ")
    val puntos = remember {
        mutableStateMapOf<String, Boolean>().apply {
            PUNTOS_PREOPERACIONAL.forEach { (clave, _) -> put(clave, !(clave == "documentos" && papelesBloqueados)) }
        }
    }
    // Un hallazgo por cada punto No conforme (REV3-OBS-44)
    val hallazgos = remember {
        mutableStateMapOf<String, String>().apply { if (papelesBloqueados) put("documentos", "Según SIGOV, $notaDePapeles") }
    }
    // Vacío a propósito: si se prellenaba con el último, el capataz lo dejaba
    // como estaba y el kilometraje del día nunca se anotaba (OBS-68).
    var kilometraje by remember { mutableStateOf("") }
    var hallazgo by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    val observados = puntos.count { !it.value }

    Dialog(
        onDismissRequest = alCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(0.96f).fillMaxHeight(0.92f),
            shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
            color = MaterialTheme.colorScheme.surface,
        ) {
            Column(Modifier.fillMaxSize()) {
                Text(
                    "Antes de salir · ${vehiculo.plate}",
                    style = MaterialTheme.typography.headlineSmall,
                    modifier = Modifier.padding(20.dp, 20.dp, 20.dp, 4.dp),
                )
                Text(
                    "Revisa cada punto: Conforme o No conforme",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 20.dp),
                )

                Column(
                    Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    OutlinedTextField(
                        value = kilometraje,
                        onValueChange = { kilometraje = it.filter(Char::isDigit) },
                        label = { Text("Kilometraje del tablero") },
                        supportingText = vehiculo.kilometraje?.let { { Text("Último registrado: %,d km".format(it)) } },
                        suffix = { Text("km") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Spacer(Modifier.height(6.dp))

                    PUNTOS_PREOPERACIONAL.forEach { (clave, etiqueta) ->
                        val conforme = puntos[clave] ?: true
                        // La etiqueta arriba y las dos fichas debajo: en una fila,
                        // las fichas dejaban al texto 2 cm y se partía letra por
                        // letra (SEG-V2-OBS-08)
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .background(
                                    if (conforme) Color.Transparent
                                    else Semaforo.Urgente.copy(alpha = 0.08f),
                                    pe.servicon.sigov.ui.theme.FormasSigov.medium,
                                )
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Text(
                                etiqueta,
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (conforme) MaterialTheme.colorScheme.onSurface
                                else Semaforo.Urgente,
                            )
                            if (clave == "documentos" && papelesBloqueados) {
                                Text("No conforme · lo sabe SIGOV ($notaDePapeles). No se puede marcar conforme.",
                                    style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = Semaforo.Vencido)
                            } else {
                                ConformeONo(conforme = conforme, alCambiar = { puntos[clave] = it })
                            }
                            if (!conforme && !(clave == "documentos" && papelesBloqueados)) {
                                OutlinedTextField(
                                    value = hallazgos[clave].orEmpty(),
                                    onValueChange = { hallazgos[clave] = it.take(200) },
                                    label = { Text("Qué encontraste en este punto") },
                                    singleLine = false, minLines = 1,
                                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }


                    error?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                }

                HorizontalDivider()
                Row(
                    Modifier.fillMaxWidth().padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    OutlinedButton(
                        onClick = alCerrar,
                        modifier = Modifier.weight(1f).height(52.dp),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    ) { Text("Cancelar") }

                    Button(
                        onClick = {
                            error = when {
                                kilometraje.isBlank() -> "Anota el kilometraje del tablero."
                                vehiculo.kilometraje != null && (kilometraje.toIntOrNull() ?: 0) < vehiculo.kilometraje ->
                                    "El kilometraje no puede ser menor que el último registrado (%,d km).".format(vehiculo.kilometraje)
                                puntos.any { (k, ok) -> !ok && hallazgos[k].isNullOrBlank() } ->
                                    "Escribe qué encontraste en cada punto No conforme."
                                else -> null
                            }
                            if (error == null) {
                                // Cada hallazgo con su punto: «Llantas y aro de repuesto: poco labrado»
                                val texto = PUNTOS_PREOPERACIONAL.filter { (k, _) -> puntos[k] == false }
                                    .joinToString("\n") { (k, etiqueta) -> "$etiqueta: ${hallazgos[k].orEmpty().trim()}" }
                                alRegistrar(
                                    puntos.toMap(),
                                    kilometraje.toIntOrNull(),
                                    texto.ifBlank { null },
                                )
                            }
                        },
                        enabled = !guardando,
                        modifier = Modifier.weight(1f).height(52.dp),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    ) {
                        if (guardando) {
                            CircularProgressIndicator(
                                Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Text(
                                if (observados > 0) "Registrar con $observados observado"
                                else "Todo conforme",
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun plazoDias(dias: Int?): String = when {
    dias == null -> "Sin fecha"
    dias < 0 -> if (dias == -1) "Venció ayer" else "Venció hace ${-dias} días"
    dias == 0 -> "Vence hoy"
    dias == 1 -> "Vence mañana"
    else -> "Faltan $dias días"
}

private fun colorDeDias(dias: Int?): Color = when {
    dias == null -> Semaforo.EnPlazo
    dias < 0 -> Semaforo.Vencido
    dias <= 7 -> Semaforo.Urgente
    dias <= 15 -> Semaforo.PorVencer
    dias <= 30 -> Marca.VerdeBandera
    else -> Semaforo.EnPlazo
}

/** Los reemplazos de la cuadrilla: quién entró por quién, cuándo y por qué (SEG-V2-OBS-09). */
@Composable
private fun HistorialDeReemplazos(historial: List<pe.servicon.sigov.datos.ReemplazoDeVehiculo>) {
    Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Historial de reemplazos", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        historial.forEach { h ->
            Card(
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = CardDefaults.outlinedCardBorder(),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(12.dp)) {
                    Text("${h.placa} por ${h.titular ?: "—"}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        listOfNotNull(
                            h.motivoLegible,
                            "desde ${dma(h.desde)}",
                            h.hasta?.let { "hasta ${dma(it)}" } ?: "en curso",
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    // El kilometraje del reemplazo: inicial → final (REV3-REC-03)
                    h.kmInicial?.let { ini ->
                        Text(
                            "%,d km".format(ini) + (h.kmFinal?.let { fin -> " → %,d km · recorrió %,d km".format(fin, fin - ini) } ?: " → en uso"),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}

private fun dma(iso: String): String = iso.take(10).split("-").let { if (it.size == 3) "${it[2]}/${it[1]}/${it[0]}" else iso }
