package pe.servicon.sigov.ui.pci

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ReportProblem
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material.icons.outlined.Straighten
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.datos.Fase
import pe.servicon.sigov.datos.ItemPci
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.ResumenPci
import pe.servicon.sigov.datos.codigoCortoDePci
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.componentes.VisorConZoom
import coil.compose.AsyncImage
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo

/**
 * Los PCI de la cuadrilla, como en la propuesta de Elvis (13/10).
 *
 * La vista general junta los ítems de todos los PCI activos: arriba cuatro
 * contadores que filtran (por atender, en ejecución, conformes,
 * observados), los PCI en paralelo, el buscador y los plazos; abajo, los
 * ítems por vencimiento. Al tocar un PCI se ven solo sus ítems, con su
 * propio filtro de estado y los botones «Registrar fotos» y «Foto
 * referencial». Flujo: elegir PCI → filtrar → registrar fotos → revisar →
 * con las tres fotos, a validación.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaPci(
    vm: PciViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alTomarFoto: (registroId: String, fase: Fase) -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }
    var fotoAbierta by remember { mutableStateOf<pe.servicon.sigov.datos.FotoDelItem?>(null) }
    var quitando by remember { mutableStateOf<pe.servicon.sigov.datos.FotoDelItem?>(null) }

    // Con la ficha abierta el mensaje va dentro de ella: abajo quedaría tapado
    LaunchedEffect(estado.aviso, estado.error, estado.ficha) {
        if (estado.ficha != null) return@LaunchedEffect
        (estado.error ?: estado.aviso)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    // A la cámara con la fase ya elegida; al volver se recargan las cuentas
    val tomarFoto by rememberUpdatedState(alTomarFoto)
    LaunchedEffect(estado.irACamara) {
        estado.irACamara?.let { (registro, fase) ->
            vm.camaraAbierta()
            tomarFoto(registro, fase)
        }
    }
    val ciclo = LocalLifecycleOwner.current
    DisposableEffect(ciclo) {
        // Al volver de la cámara esta pantalla se vuelve a componer: quién
        // sabe si ya cargó una vez es el ViewModel, que sobrevive al viaje
        val observador = LifecycleEventObserver { _, evento ->
            if (evento == Lifecycle.Event.ON_RESUME) vm.alVolver()
        }
        ciclo.lifecycle.addObserver(observador)
        onDispose { ciclo.lifecycle.removeObserver(observador) }
    }

    // Atrás, dentro de un PCI, vuelve a la vista general
    BackHandler(enabled = estado.abierto != null) { vm.cerrarPci() }

    estado.referencia?.let { url ->
        VisorConZoom(modelo = url, descripcion = "Foto referencial", alCerrar = vm::cerrarReferencia)
    }
    fotoAbierta?.let { f ->
        VisorConZoom(modelo = f.modelo, descripcion = "Foto del " + nombreDeFase(f.fase), alCerrar = { fotoAbierta = null })
    }
    quitando?.let { f ->
        AlertDialog(
            onDismissRequest = { quitando = null },
            title = { Text("¿Quitar esta foto?") },
            text = { Text("Se quita la foto del ${nombreDeFase(f.fase)}. Si la etapa queda sin foto, el ítem vuelve a ejecución.") },
            confirmButton = { TextButton(onClick = { vm.quitarFoto(f); quitando = null }) { Text("Quitar", color = Semaforo.Vencido) } },
            dismissButton = { TextButton(onClick = { quitando = null }) { Text("Cancelar") } },
        )
    }

    estado.itemEnFicha?.let { item ->
        ModalBottomSheet(
            onDismissRequest = { vm.cerrarFicha(); if (vm.volverAlCerrar) alVolver() },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        ) {
            FichaDelItem(
                item = item,
                metrado = estado.metradoDe(item),
                fotosPorEnviar = estado.fotosPorEnviar[item.id] ?: 0,
                ocupado = estado.trabajando == item.id,
                error = estado.error,
                aviso = estado.aviso,
                referencia = estado.referenciaDeFicha,
                fotos = estado.fotosDeFicha,
                cargandoFotos = estado.cargandoFotos,
                alVerFoto = { fotoAbierta = it },
                alQuitarFoto = { quitando = it },
                alTomarFoto = { fase -> vm.tomarFoto(item, fase) },
                alVerReferencia = { vm.verReferencia(item) },
                alRegistrarMetrado = { cantidad, motivo -> vm.registrarMetrado(item, cantidad, motivo) },
                soloConsulta = estado.soloConsulta,
                alRevisar = { conforme, nota -> vm.revisar(item, conforme, nota) },
            )
        }
    }

    val pci = estado.pciAbierto
    ArmazonDeApartado(
        titulo = pci?.let { codigoCortoDePci(it.code) } ?: if (estado.soloConsulta) "PCI · Consulta COVINCA" else "PCI · Pendientes de la cuadrilla",
        seccion = "Apartado 4.5",
        alVolver = { if (estado.abierto != null) vm.cerrarPci() else alVolver() },
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = if (pci == null) (if (estado.soloConsulta) "Los ítems de los PCI de todas las cuadrillas, " else "Los ítems de tus PCI activos, ") + "${estado.orden.etiqueta.lowercase()}."
                else "${pci.items} ítems en este PCI (los de apoyo temporal llevan su etiqueta).",
        avisos = avisos,
    ) { relleno ->
        Box(Modifier.fillMaxSize().padding(relleno)) {
            when {
                estado.cargando -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }

                estado.pcis.isEmpty() && estado.error != null -> Box(
                    Modifier.fillMaxSize().padding(32.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(estado.error!!, style = MaterialTheme.typography.bodyLarge) }

                estado.pcis.isEmpty() -> SinNada("Ningún PCI activo", "Tu cuadrilla no tiene requerimientos abiertos.")

                else -> ListaDeItems(
                    estado = estado,
                    vm = vm,
                    // A la cámara de frente, en la primera etapa sin foto (Elvis, 22/10)
                    alRegistrarFotos = { item ->
                        vm.tomarFoto(
                            item,
                            when {
                                item.fotosAntes == 0 -> Fase.ANTES
                                item.fotosDurante == 0 -> Fase.DURANTE
                                else -> Fase.DESPUES
                            },
                        )
                    },
                )
            }
        }
    }
}

// ─── La lista ─────────────────────────────────────────────────────────────

@Composable
private fun ListaDeItems(estado: EstadoPci, vm: PciViewModel, alRegistrarFotos: (ItemPci) -> Unit) {
    val general = estado.abierto == null
    val visibles = estado.visibles
    LazyColumn(
        contentPadding = PaddingValues(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (!general && estado.pcis.size > 1) {
            item {
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    estado.pcisOrdenados.forEach { p ->
                        FilterChip(
                            selected = p.pciId == estado.abierto,
                            onClick = { vm.abrirPci(p.pciId) },
                            label = { Text(codigoCortoDePci(p.code) ?: p.code) },
                        )
                    }
                }
            }
        }
        if (general) {
            // Los contadores filtran al tocarlos. Ronda 7 (R7-JEF-01): arriba lo
            // que está en manos de la cuadrilla; abajo, ya con sus tres fotos,
            // cada etapa de la revisión aparte (SERVICON, sin publicar,
            // pendiente de COVINCA y conforme): un ítem cuenta en uno solo.
            item {
                Row(
                    Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(Estado.POR_ATENDER, Estado.EN_EJECUCION, Estado.OBSERVADOS).forEach { e ->
                        Contador(e, estado.cuantos(e), estado.estado == e, Modifier.weight(1f)) { vm.elegirContador(e) }
                    }
                }
                Row(
                    Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(start = 12.dp, end = 12.dp, top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(Estado.CONFORMES, Estado.SIN_PUBLICAR, Estado.PUBLICADO, Estado.VALIDADOS).forEach { e ->
                        Contador(e, estado.cuantos(e), estado.estado == e, Modifier.weight(1f).fillMaxHeight()) { vm.elegirContador(e) }
                    }
                }
            }
            item {
                Titulo(
                    if (estado.pcis.size == 1) "PCI activo"
                    else "PCIs activos (${estado.pcis.size} en paralelo)",
                )
                Row(
                    Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    estado.pcisOrdenados.forEach { p -> TarjetaDePci(p) { vm.abrirPci(p.pciId) } }
                }
            }
        } else {
            // Cómo va el PCI entero, con todas sus cuadrillas (CASO 6)
            item { SituacionDelPci(estado.abierto, vm) }
            // Dentro del PCI, su propio filtro de estado
            item {
                Fichas {
                    Estado.entries.forEach { e ->
                        val n = estado.cuantos(e)
                        FilterChip(
                            selected = estado.estadoDelPci == e,
                            onClick = { vm.filtrarEstadoDelPci(e) },
                            label = { Text("${e.etiqueta} · $n") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = colorDe(e).copy(alpha = 0.16f),
                                selectedLabelColor = colorDe(e),
                            ),
                        )
                    }
                }
            }
        }
        item {
            OutlinedTextField(
                value = estado.busqueda,
                onValueChange = vm::buscar,
                placeholder = { Text("Buscar por ruta, código o descripción") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = if (estado.busqueda.isNotEmpty()) {
                    { IconButton(onClick = { vm.buscar("") }) { Icon(Icons.Outlined.Close, "Borrar la búsqueda") } }
                } else null,
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            )
            Fichas {
                FilterChip(
                    selected = estado.plazo == null,
                    onClick = { vm.filtrarPlazo(null) },
                    label = { Text("Cualquier plazo") },
                )
                estado.plazosEnVista.forEach { p ->
                    FilterChip(
                        selected = estado.plazo == p,
                        onClick = { vm.filtrarPlazo(p) },
                        label = { Text("${etiquetaPlazo(p)} · ${estado.cuantos(p)}") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = colorDe(p).copy(alpha = 0.16f),
                            selectedLabelColor = colorDe(p),
                        ),
                    )
                }
            }
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Mostrando ${visibles.size} ${if (visibles.size == 1) "ítem" else "ítems"}" +
                        (if (estado.estadoEnVista != Estado.TODOS) " · ${estado.estadoEnVista.etiqueta}" else ""),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
                SelectorDeOrden(estado.orden, vm::ordenar)
            }
        }

        if (visibles.isEmpty()) {
            item { SinNada("Nada en este filtro", "Prueba con otro estado, plazo o búsqueda.") }
        }
        items(visibles, key = { it.id }) { item ->
            Box(Modifier.padding(horizontal = 16.dp)) {
                TarjetaDeItem(
                    item = item,
                    // El visor no ejecuta: abre la ficha para revisar
                    conBotones = !estado.soloConsulta,
                    conPci = general,
                    ocupado = estado.trabajando == item.id,
                    alTocar = { vm.abrirFicha(item) },
                    alRegistrarFotos = { alRegistrarFotos(item) },
                    alVerReferencia = { vm.verReferencia(item) },
                )
            }
        }

        if (!general) {
            item {
                Text(
                    "A = Antes · D = Durante · DP = Después, con cuántas fotos lleva cada etapa. Con las tres el ítem pasa solo a «En revisión SERVICON»; validado, se publica a COVINCA y queda «Publicado · pendiente COVINCA» hasta su decisión.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun Contador(e: Estado, n: Int, elegido: Boolean, modifier: Modifier, alTocar: () -> Unit) {
    val color = colorDe(e)
    Column(
        modifier
            .background(color.copy(alpha = if (elegido) 0.22f else 0.09f), RoundedCornerShape(12.dp))
            .then(if (elegido) Modifier.border(2.dp, color, RoundedCornerShape(12.dp)) else Modifier)
            .clickable(onClick = alTocar)
            .padding(vertical = 10.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("$n", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = color)
        // Cinco contadores en una fila: el rótulo baja de línea entre
        // palabras, nunca a mitad de una («Observado/s»)
        Text(
            rotuloDeContador(e),
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
            textAlign = TextAlign.Center,
            maxLines = 3,
            softWrap = false,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

/** Ronda 7 (R7-JEF-01): el rótulo del contador, en dos líneas a lo más. */
private fun rotuloDeContador(e: Estado): String = when (e) {
    Estado.CONFORMES -> "En revisión\nSERVICON"
    Estado.SIN_PUBLICAR -> "Validado\nsin publicar"
    Estado.PUBLICADO -> "Publicado\npendiente\nCOVINCA"
    Estado.VALIDADOS -> "Conformes\nCOVINCA"
    else -> e.etiqueta.replace(' ', '\n')
}

/** El PCI: solo su código y cuántos ítems tiene (un PCI trae defectos mezclados). */
@Composable
private fun TarjetaDePci(pci: ResumenPci, alTocar: () -> Unit) {
    val color = when {
        pci.vencidos > 0 -> Semaforo.Vencido
        pci.urgentes > 0 -> Semaforo.Urgente
        pci.completado -> Semaforo.Levantado
        else -> Semaforo.EnPlazo
    }
    OutlinedCard(
        onClick = alTocar,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, color.copy(alpha = 0.6f)),
        modifier = Modifier.widthIn(min = 132.dp),
    ) {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    codigoCortoDePci(pci.code) ?: pci.code,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(Modifier.width(4.dp))
                Icon(Icons.Outlined.ChevronRight, contentDescription = null, modifier = Modifier.size(18.dp))
            }
            Text(
                "${pci.items} ${if (pci.items == 1) "ítem" else "ítems"} · ${pci.abiertos} ${if (pci.abiertos == 1) "pendiente" else "pendientes"}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (pci.vencidos > 0) {
                Text("${pci.vencidos} ${if (pci.vencidos == 1) "vencido" else "vencidos"}", style = MaterialTheme.typography.labelSmall, color = Semaforo.Vencido)
            }
        }
    }
}

/**
 * El ítem en una tarjeta compacta: número, título corto, dónde, estado y
 * plazo. Dentro de un PCI lleva además sus dos botones.
 */
@Composable
private fun TarjetaDeItem(
    item: ItemPci,
    conBotones: Boolean,
    /** En la vista general la tarjeta dice de qué PCI es. */
    conPci: Boolean = false,
    ocupado: Boolean,
    alTocar: () -> Unit,
    alRegistrarFotos: () -> Unit,
    alVerReferencia: () -> Unit,
) {
    val estado = estadoDe(item)
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = CardDefaults.outlinedCardBorder(),
        modifier = Modifier.fillMaxWidth().clickable(onClick = alTocar),
    ) {
        Row(Modifier.height(IntrinsicSize.Min)) {
            Box(Modifier.width(5.dp).fillMaxHeight().background(colorDe(estado)))
            Column(Modifier.weight(1f).padding(start = 14.dp, top = 12.dp, bottom = 12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        listOfNotNull(item.numero?.let { "Ítem $it" }, item.pciCorto.takeIf { conPci }).joinToString(" · "),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                    Etiqueta(etiquetaDe(item), colorDe(estado))
                }
                Text(
                    item.tituloCorto,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    ubicacion(item),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ContadorDeFotos(item)
                    if (item.fotoReferencia != null) {
                        Icon(Icons.Outlined.Image, contentDescription = "Tiene foto referencial", tint = Marca.Azul, modifier = Modifier.size(18.dp))
                    }
                    Spacer(Modifier.weight(1f))
                    textoDelPlazo(item).takeIf { it.isNotEmpty() }?.let {
                        Text(it, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = colorDelPlazo(item))
                    }
                }
                // Los observados con su observación a la vista (Elvis)
                if (item.estaObservado && !item.observacion.isNullOrBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Observación: " + item.observacion,
                        style = MaterialTheme.typography.bodySmall,
                        color = Semaforo.Vencido,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Semaforo.Vencido.copy(alpha = 0.08f), RoundedCornerShape(8.dp))
                            .padding(8.dp),
                    )
                }
                if (conBotones) {
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (!item.esConforme) {
                            Boton("Registrar fotos", Icons.Outlined.PhotoCamera, Marca.Azul, ocupado, true, Modifier.weight(1f), alRegistrarFotos)
                        }
                        Boton(
                            "Foto referencial", Icons.Outlined.Image, Marca.Azul, false,
                            item.fotoReferencia != null, Modifier.weight(1f), alVerReferencia,
                        )
                    }
                }
            }
            Icon(
                Icons.Outlined.ChevronRight,
                contentDescription = null,
                modifier = Modifier.align(Alignment.CenterVertically).padding(horizontal = 6.dp),
            )
        }
    }
}

/** «A 0/1 · D 0/1 · DP 0/1», cada uno en verde si ya tiene su foto. */
@Composable
private fun ContadorDeFotos(item: ItemPci) {
    if (!item.exigeEvidencia) return
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf("A" to item.fotosAntes, "D" to item.fotosDurante, "DP" to item.fotosDespues).forEach { (letra, n) ->
            val color = if (n > 0) Semaforo.EnPlazo else Semaforo.Vencido
            Text(
                "$letra $n",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
                color = color,
                modifier = Modifier
                    .background(color.copy(alpha = 0.10f), RoundedCornerShape(6.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }
    }
}

// ─── La ficha del ítem ────────────────────────────────────────────────────

/**
 * El ítem completo: la descripción entera, dónde, la foto referencial, las
 * tres fotos y, si se quiere, el metrado. No hay que «levantarlo»: con las
 * tres fotos pasa solo a «Por validar».
 */
@Composable
private fun FichaDelItem(
    item: ItemPci,
    metrado: Double,
    fotosPorEnviar: Int,
    ocupado: Boolean,
    error: String?,
    aviso: String?,
    referencia: String?,
    fotos: List<pe.servicon.sigov.datos.FotoDelItem>,
    cargandoFotos: Boolean,
    alVerFoto: (pe.servicon.sigov.datos.FotoDelItem) -> Unit,
    alQuitarFoto: (pe.servicon.sigov.datos.FotoDelItem) -> Unit,
    alTomarFoto: (Fase) -> Unit,
    alVerReferencia: () -> Unit,
    alRegistrarMetrado: (Double, String?) -> Unit,
    soloConsulta: Boolean = false,
    alRevisar: (Boolean, String?) -> Unit = { _, _ -> },
) {
    var texto by remember(item.id) { mutableStateOf(if (metrado > 0) numero(metrado) else "") }
    var notaCovinca by remember(item.id) { mutableStateOf("") }
    var excesoPendiente by remember(item.id) { mutableStateOf<Double?>(null) }
    var motivoExceso by remember(item.id) { mutableStateOf("") }
    val cantidad = texto.replace(',', '.').toDoubleOrNull()
    val estado = estadoDe(item)

    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            listOfNotNull(item.pciCorto, item.numero?.let { "Ítem $it" }).joinToString(" · "),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            item.description ?: item.actividad ?: "Ítem sin descripción",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
        )
        item.actividad?.takeIf { it != item.description }?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium)
        }
        Text(ubicacion(item), style = MaterialTheme.typography.bodyMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Etiqueta(etiquetaDe(item), colorDe(estado))
            Text(textoDelPlazo(item), style = MaterialTheme.typography.labelLarge, color = colorDelPlazo(item))
        }
        if (item.deApoyo) {
            Text(
                "Apoyo temporal · otra cuadrilla" + (item.apoyoHasta?.let { " · hasta " + it.take(16).replace('T', ' ') } ?: ""),
                style = MaterialTheme.typography.labelLarge,
                color = pe.servicon.sigov.ui.theme.Marca.Naranja,
            )
        }
        item.quantity?.let {
            Text(
                "Cantidad pedida: ${numero(it)} ${item.unidad.orEmpty()}",
                style = MaterialTheme.typography.bodyMedium,
            )
        }

        (error ?: aviso)?.let { texto ->
            val color = if (error != null) Semaforo.Vencido else Marca.VerdeBandera
            Text(
                texto,
                style = MaterialTheme.typography.bodyMedium,
                color = color,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(color.copy(alpha = 0.10f), RoundedCornerShape(10.dp))
                    .padding(12.dp),
            )
        }

        if (item.estaObservado && !item.observacion.isNullOrBlank()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(Semaforo.Vencido.copy(alpha = 0.08f), RoundedCornerShape(10.dp))
                    .padding(12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = Semaforo.Vencido)
                Column {
                    // CASO 40: quién observó, con su entidad
                    Text(
                        item.observadoPor?.let { "Observado por: $it" } ?: "Observación",
                        style = MaterialTheme.typography.labelLarge, color = Semaforo.Vencido,
                    )
                    listOfNotNull(item.observadoPorNombre, item.observadoEn?.let { pe.servicon.sigov.datos.Peru.fechaHora(it) })
                        .takeIf { it.isNotEmpty() }
                        ?.let { Text(it.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Text(item.observacion!!, style = MaterialTheme.typography.bodyMedium)
                    Text(
                        "Vuelve a tomar las fotos que hagan falta: con las tres etapas pasa a revisión otra vez.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        FotoReferencialDeFicha(item, referencia, alVerReferencia)

        if (item.estaLevantado) {
            Text(
                if (soloConsulta) {
                    if (item.esConforme) "Conforme COVINCA."
                    else if (item.validadoServicon) "Validado por SERVICON: revisa las fotos y da tu conformidad u observa."
                    else "Culminado por la cuadrilla con sus tres fotos: revisa las fotos y da tu conformidad u observa."
                }
                else if (item.esConforme) "Conforme COVINCA: sus fotos ya no se cambian."
                // Ronda 6 (REP-03/VIS-07): lo publicado a COVINCA se conserva hasta que se publique otra versión
                else if ((item.versionPublicada ?: 0) > 0) "Publicado v${item.versionPublicada} a COVINCA: las fotos publicadas se conservan tal cual. Si una salió mal, toma la nueva: SERVICON la valida y se publica como nueva versión."
                else if (item.validadoServicon) "Validado por SERVICON: espera la conformidad de COVINCA. Si una foto salió mal, quítala y toma otra."
                else "Culminado con sus tres fotos: lo valida SERVICON y da la conformidad COVINCA. Si una foto salió mal, quítala y toma otra.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        // Las fotos que ya se tomaron, por etapa (Elvis, 21/10)
        FotosTomadas(fotos, cargandoFotos, quitables = !item.esConforme && !soloConsulta, publicado = (item.versionPublicada ?: 0) > 0, alVer = alVerFoto, alQuitar = alQuitarFoto)

        // Visor COVINCA: consulta y su revisión, sin ejecutar (Elvis, 17/11)
        if (soloConsulta) {
            Text(
                "Metrado ejecutado: " + (if (metrado > 0) numero(metrado) + (item.unidad?.let { " $it" } ?: "") else "sin registrar") +
                    (item.quantity?.let { " · solicitado " + numero(it) + (item.unidad?.let { u -> " $u" } ?: "") } ?: ""),
                style = MaterialTheme.typography.bodyMedium,
            )
            if (item.estaLevantado && !item.esConforme) {
                Text("Revisión COVINCA", style = MaterialTheme.typography.titleSmall)
                OutlinedTextField(
                    value = notaCovinca, onValueChange = { notaCovinca = it.take(500) },
                    label = { Text("Observación (obligatoria para observar)") },
                    minLines = 2, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth(),
                )
                Boton("Conforme COVINCA", Icons.Outlined.CheckCircle, Marca.VerdeBandera, ocupado, true, Modifier.fillMaxWidth()) {
                    alRevisar(true, null)
                }
                Boton("Observar", Icons.Outlined.ReportProblem, Semaforo.Vencido, ocupado, notaCovinca.isNotBlank(), Modifier.fillMaxWidth()) {
                    alRevisar(false, notaCovinca)
                }
            } else if (!item.esConforme) {
                Text(
                    "La cuadrilla aún no lo culmina: podrás revisarlo cuando tenga sus fotos de antes, durante y después.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            return@Column
        }
        if (item.esConforme) return@Column

        // Un solo botón: la cámara ya trae Antes, Durante y Después, y abre en
        // la primera etapa sin foto (Elvis, 24/10: elegirla dos veces era un doble paso)
        Boton(
            "Tomar fotos", Icons.Outlined.PhotoCamera, Marca.Azul, ocupado, true, Modifier.fillMaxWidth(),
        ) {
            alTomarFoto(
                when {
                    item.fotosAntes == 0 -> Fase.ANTES
                    item.fotosDurante == 0 -> Fase.DURANTE
                    else -> Fase.DESPUES
                },
            )
        }
        // Ronda 6 (PCI-03): mientras se buscan las fotos no se marca nada como faltante;
        // al terminar, una etapa falta solo si no está ni en el conteo ni entre las fotos cargadas
        val faltan = if (cargandoFotos) emptyList() else buildList {
            if (item.fotosAntes == 0 && fotos.none { it.fase == "antes" }) add("antes")
            if (item.fotosDurante == 0 && fotos.none { it.fase == "durante" }) add("durante")
            if (item.fotosDespues == 0 && fotos.none { it.fase == "despues" }) add("después")
        }
        Text(
            when {
                cargandoFotos -> "Cargando evidencias… las etapas se revisan cuando terminen de cargar."
                faltan.isNotEmpty() && item.exigeEvidencia ->
                    "Falta la foto del " + (if (faltan.size == 1) faltan[0] else faltan.dropLast(1).joinToString(", ") + " y " + faltan.last()) +
                        ". Con las tres pasa solo a «En revisión SERVICON»."
                fotosPorEnviar > 0 ->
                    "Ya tiene las tres fotos. ${if (fotosPorEnviar == 1) "1 foto sigue" else "$fotosPorEnviar fotos siguen"} en el teléfono: se envían solas al haber señal y entonces pasa a validación de SERVICON."
                // Ronda 6 (PCI-03): la etapa real; primero valida SERVICON y después se publica a COVINCA
                etapaDe(item) == Etapa.PUBLICADO ->
                    "Tiene sus tres fotos. Publicado v${item.versionPublicada ?: 0} a COVINCA: pendiente de su decisión."
                etapaDe(item) == Etapa.VALIDADO_SIN_PUBLICAR ->
                    "Tiene sus tres fotos y SERVICON ya lo validó: falta publicarlo a COVINCA."
                else -> "Ya tiene las tres fotos: pasa a validación de SERVICON."
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (cargandoFotos) MaterialTheme.colorScheme.onSurfaceVariant else if (faltan.isNotEmpty()) Marca.Naranja else Marca.VerdeBandera,
        )

        Text("Metrado ejecutado (opcional)", style = MaterialTheme.typography.titleSmall)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = texto,
                onValueChange = { nuevo -> texto = nuevo.filter { it.isDigit() || it == '.' || it == ',' } },
                label = { Text("Cantidad") },
                suffix = { item.unidad?.let { Text(it) } },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f),
            )
            Boton(
                "Guardar",
                Icons.Outlined.Straighten,
                Marca.Azul,
                ocupado,
                cantidad != null && cantidad > 0 && cantidad != metrado,
                Modifier,
            ) {
                val c = cantidad ?: return@Boton
                // OBS 1 / CASO 11: más de lo solicitado se puede, pero se avisa
                // antes y queda solicitado, ejecutado, diferencia, quién y cuándo
                val solicitado = item.quantity
                if (solicitado != null && solicitado > 0 && c > solicitado) excesoPendiente = c
                else alRegistrarMetrado(c, null)
            }
        }
    }
    excesoPendiente?.let { c ->
        val solicitado = item.quantity ?: 0.0
        AlertDialog(
            onDismissRequest = { excesoPendiente = null },
            title = { Text("Metrado sobre lo solicitado") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("El metrado ejecutado supera la cantidad solicitada para este ítem PCI. ¿Desea continuar?")
                    val u = item.unidad.orEmpty()
                    Text(
                        "Solicitado: ${numero(solicitado)} $u\nEjecutado: ${numero(c)} $u\nDiferencia: ${numero(c - solicitado)} $u",
                        style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold,
                    )
                    OutlinedTextField(
                        value = motivoExceso, onValueChange = { motivoExceso = it },
                        label = { Text("Motivo (opcional)") }, shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    alRegistrarMetrado(c, motivoExceso.trim().ifBlank { null })
                    excesoPendiente = null
                    motivoExceso = ""
                }) { Text("Continuar") }
            },
            dismissButton = { TextButton(onClick = { excesoPendiente = null }) { Text("Revisar") } },
        )
    }
}

// ─── Piezas ───────────────────────────────────────────────────────────────

/**
 * La situación del PCI completo: si varias cuadrillas lo comparten, cada jefe
 * ve cuánto falta para terminarlo entre todos (CASO 6). Sin señal no se
 * muestra: las cifras de la nube no se inventan.
 */
@Composable
private fun SituacionDelPci(pciId: String?, vm: PciViewModel) {
    if (pciId == null) return
    LaunchedEffect(pciId) { vm.cargarSituacion(pciId) }
    val todas by vm.situacion.collectAsState()
    val s = todas[pciId] ?: return
    fun n(clave: String) = s[clave]?.jsonPrimitive?.intOrNull ?: 0
    val cuadrillas = (s["cuadrillas"] as? kotlinx.serialization.json.JsonArray).orEmpty().mapNotNull { it as? kotlinx.serialization.json.JsonObject }
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 4.dp)
            .background(Marca.Azul.copy(alpha = 0.06f), RoundedCornerShape(10.dp))
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text("Situación del PCI · todas las cuadrillas", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        Text(
            listOf(
                "${n("items")} ítems", "${n("por_atender")} por atender", "${n("en_ejecucion")} en ejecución",
                "${n("por_validar")} por validar SERVICON", "${n("validado_sin_publicar")} validados sin publicar",
                "${n("publicado_por_decidir")} publicados por decidir COVINCA", "${n("observados")} observados", "${n("conformes")} conformes",
            ).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
        )
        if (cuadrillas.size > 1) {
            Text(
                cuadrillas.joinToString(" · ") { c ->
                    val code = c["crew"]?.jsonPrimitive?.contentOrNull ?: "—"
                    "$code ${c["culminados"]?.jsonPrimitive?.intOrNull ?: 0}/${c["items"]?.jsonPrimitive?.intOrNull ?: 0}"
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun Titulo(texto: String) {
    Text(
        texto,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 2.dp),
    )
}

@Composable
private fun Fichas(contenido: @Composable RowScope.() -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        content = contenido,
    )
}

@Composable
private fun Etiqueta(texto: String, color: Color) {
    Text(
        texto,
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.SemiBold,
        color = color,
        modifier = Modifier
            .background(color.copy(alpha = 0.12f), RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
private fun SinNada(titulo: String, detalle: String) {
    Column(
        Modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(Icons.Outlined.CheckCircle, contentDescription = null, modifier = Modifier.size(44.dp), tint = Marca.VerdeBandera)
        Spacer(Modifier.height(12.dp))
        Text(titulo, style = MaterialTheme.typography.titleMedium)
        Text(detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Un botón por fase: la foto y cuántas hay, en dos líneas para que quepa. */
@Composable
private fun Boton(
    texto: String,
    icono: ImageVector,
    color: Color,
    ocupado: Boolean,
    habilitado: Boolean,
    modifier: Modifier = Modifier,
    alTocar: () -> Unit,
) {
    OutlinedButton(
        onClick = alTocar,
        enabled = !ocupado && habilitado,
        shape = RoundedCornerShape(10.dp),
        contentPadding = PaddingValues(horizontal = 10.dp),
        // 48 dp de alto: en obra se toca con guantes
        modifier = modifier.height(48.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = color),
    ) {
        if (ocupado) {
            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = color)
        } else {
            Icon(icono, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(texto, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
    }
}

private fun ubicacion(item: ItemPci): String =
    listOf(
        item.tramo ?: "Sin tramo",
        Progresiva.rango(item.progresiva, item.progresivaFin) ?: "Sin progresiva",
        pe.servicon.sigov.datos.Lados.codigo(item.side)?.let { "lado $it" } ?: "lado sin indicar",
    ).joinToString(" · ")

/** El estado dicho como en la propuesta, con el matiz que hace falta. */
private fun etiquetaDe(item: ItemPci): String = when (estadoDe(item)) {
    // Ronda 6 (PCI-03): cada etapa con su nombre; publicado no es conforme
    // Ronda 7 (R7-JEF-01): cada etapa es su propio estado
    Estado.CONFORMES -> when {
        !item.estaLevantado -> "Por enviar · luego revisión SERVICON"
        item.status == "subsanado" -> "Subsanado · en revisión SERVICON"
        else -> "En revisión SERVICON"
    }
    Estado.SIN_PUBLICAR -> "Validado SERVICON · sin publicar"
    Estado.PUBLICADO -> "Publicado v" + (item.versionPublicada ?: 0) + " · pendiente de decisión COVINCA"
    Estado.VALIDADOS -> "Conforme COVINCA"
    Estado.OBSERVADOS -> item.observadoEntidad?.let { if (it == "COVINCA") "Observado por COVINCA" else "Observado por SERVICON" } ?: "Observado"
    Estado.EN_EJECUCION -> "En ejecución"
    else -> "Por atender"
}

/** El plazo dicho como lo diría un capataz, no como una fecha. */
private fun textoDelPlazo(item: ItemPci): String {
    if (yaAtendido(item)) return ""
    return when (val dias = diasQueLeQuedan(item)) {
        null -> "Sin plazo"
        0 -> "Vence hoy"
        1 -> "Vence mañana"
        -1 -> "Venció ayer"
        in Int.MIN_VALUE..-2 -> "Venció hace ${-dias} días"
        else -> "Faltan $dias días"
    }
}

private fun colorDe(p: Int): Color = when (p) {
    PLAZO_VENCIDOS -> Semaforo.Vencido
    1 -> Semaforo.Urgente
    2, 3 -> Semaforo.PorVencer
    else -> Semaforo.EnPlazo
}

private fun colorDelPlazo(item: ItemPci): Color {
    if (yaAtendido(item)) return Semaforo.Levantado
    val d = diasQueLeQuedan(item) ?: return Semaforo.EnPlazo
    return when {
        d < 0 -> Semaforo.Vencido
        d <= 1 -> Semaforo.Urgente
        d <= 3 -> Semaforo.PorVencer
        else -> Semaforo.EnPlazo
    }
}

/** Los colores de los cuatro contadores. */
private fun colorDe(e: Estado): Color = when (e) {
    Estado.POR_ATENDER -> Color(0xFF616161)
    Estado.EN_EJECUCION -> Semaforo.PorVencer
    Estado.CONFORMES -> Semaforo.Levantado
    Estado.SIN_PUBLICAR -> Color(0xFF0E7490)
    Estado.PUBLICADO -> Color(0xFF6D28D9)
    Estado.VALIDADOS -> Color(0xFF166534)
    Estado.OBSERVADOS -> Semaforo.Vencido
    Estado.PENDIENTES, Estado.TODOS -> Marca.Azul
}

// Ronda 7 (R7-MR-04): hasta 3 decimales, como se guardó (también va al campo de cantidad)
private fun numero(n: Double): String =
    if (n % 1.0 == 0.0) n.toLong().toString() else "%.3f".format(java.util.Locale.US, n).trimEnd('0').trimEnd('.')

/** El orden de la lista: por vencimiento, por km (en los dos sentidos) o por ítem. */
@Composable
private fun SelectorDeOrden(orden: OrdenPci, alElegir: (OrdenPci) -> Unit) {
    var abierto by remember { mutableStateOf(false) }
    Box {
        TextButton(onClick = { abierto = true }) {
            Icon(Icons.Outlined.SwapVert, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(4.dp))
            Text("Orden: ${orden.corto}", style = MaterialTheme.typography.labelLarge)
        }
        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
            OrdenPci.entries.forEach { o ->
                DropdownMenuItem(
                    text = { Text(o.etiqueta, fontWeight = if (o == orden) FontWeight.SemiBold else null) },
                    leadingIcon = if (o == orden) {
                        { Icon(Icons.Outlined.CheckCircle, contentDescription = null, tint = Marca.Azul) }
                    } else null,
                    onClick = { abierto = false; alElegir(o) },
                )
            }
        }
    }
}

/**
 * La foto referencial dentro de la ficha (Elvis, 21/10): dónde queda el
 * ítem, «cerca de una curva, una señal vertical», para tomar las fotos desde
 * ahí. Se ve sin otro toque; al tocarla se abre con zoom. Si aún no la
 * cargan, la ficha lo dice para que el encargado sepa a quién pedirla.
 */
@Composable
private fun FotoReferencialDeFicha(item: ItemPci, url: String?, alVer: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Foto referencial", style = MaterialTheme.typography.titleSmall)
        when {
            item.fotoReferencia == null -> Text(
                "Aún no tiene foto referencial. La cargan el supervisor o el visor COVINCA desde la web, del panel fotográfico de COVINCA.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f), RoundedCornerShape(10.dp))
                    .padding(12.dp),
            )
            url == null -> Box(
                Modifier
                    .fillMaxWidth()
                    .height(180.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .clickable(onClick = alVer),
                contentAlignment = Alignment.Center,
            ) {
                Text("Cargando la foto… sin señal, toca para reintentar", style = MaterialTheme.typography.bodySmall)
            }
            else -> {
                AsyncImage(
                    model = url,
                    contentDescription = "Foto referencial del ítem",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .clickable(onClick = alVer),
                )
                Text(
                    "Toca la foto para verla completa y con zoom.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

private fun nombreDeFase(fase: String): String = when (fase) {
    "antes" -> "antes"
    "durante" -> "durante"
    "despues" -> "después"
    else -> "registro"
}

/**
 * Las fotos del ítem por etapa, en miniatura: tocar una la abre con zoom y la
 * X la quita (mientras COVINCA no valide). Así se elige en el punto cuál
 * sirve, sin tener que volver (Elvis, 21/10).
 */
@Composable
private fun FotosTomadas(
    fotos: List<pe.servicon.sigov.datos.FotoDelItem>,
    cargando: Boolean,
    quitables: Boolean,
    /** Ronda 6: con el ítem publicado solo se quita lo que aún está en el teléfono (no lo publicado) */
    publicado: Boolean = false,
    alVer: (pe.servicon.sigov.datos.FotoDelItem) -> Unit,
    alQuitar: (pe.servicon.sigov.datos.FotoDelItem) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Fotos tomadas", style = MaterialTheme.typography.titleSmall)
        // Ronda 6 (PCI-03): «Cargando evidencias» antes de decir que falta una etapa
        if (cargando) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp)
                Text("Cargando evidencias…", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            return@Column
        }
        if (fotos.isEmpty()) {
            Text(
                if (cargando) "Buscando las fotos…" else "Todavía no hay fotos de este ítem.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }
        listOf("antes", "durante", "despues").forEach { fase ->
            val deLaFase = fotos.filter { it.fase == fase }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    nombreDeFase(fase).replaceFirstChar { it.uppercase() } + " · " + deLaFase.size,
                    style = MaterialTheme.typography.labelLarge,
                    color = if (deLaFase.isEmpty()) Semaforo.Vencido else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.width(96.dp),
                )
                if (deLaFase.isEmpty()) {
                    Text("Falta", style = MaterialTheme.typography.bodySmall, color = Semaforo.Vencido)
                }
                Row(
                    Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    deLaFase.forEach { f ->
                        Box(Modifier.size(76.dp)) {
                            AsyncImage(
                                model = f.modelo,
                                contentDescription = "Foto del " + nombreDeFase(fase),
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { alVer(f) },
                            )
                            if (f.porEnviar) {
                                Text(
                                    "Por enviar",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White,
                                    modifier = Modifier
                                        .align(Alignment.BottomStart)
                                        .padding(3.dp)
                                        .background(Marca.Naranja, RoundedCornerShape(6.dp))
                                        .padding(horizontal = 4.dp, vertical = 1.dp),
                                )
                            }
                            if (quitables && (!publicado || f.porEnviar)) {
                                Box(
                                    Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(3.dp)
                                        .size(24.dp)
                                        .background(Color.Black.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
                                        .clickable { alQuitar(f) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Outlined.Close, contentDescription = "Quitar la foto", tint = Color.White, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
        // Las de registro general (sin etapa), si alguna hubo
        fotos.filter { it.fase !in setOf("antes", "durante", "despues") }.takeIf { it.isNotEmpty() }?.let { otras ->
            Text("Otras fotos · ${otras.size}", style = MaterialTheme.typography.labelLarge)
        }
    }
}

