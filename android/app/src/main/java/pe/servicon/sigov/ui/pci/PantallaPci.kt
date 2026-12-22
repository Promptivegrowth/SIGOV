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
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ReportProblem
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material.icons.outlined.Straighten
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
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
import pe.servicon.sigov.datos.Lados
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.codigoCortoDePci
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.componentes.VisorConZoom
import coil.compose.AsyncImage
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.NaranjaOscuro
import pe.servicon.sigov.ui.theme.NaranjaSuave
import pe.servicon.sigov.ui.theme.Semaforo
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * Los PCI de la cuadrilla, como en la propuesta de Elvis (13/10) y el
 * rediseño del 22/12 (maqueta J2/J3).
 *
 * Arriba, el PCI elegido en fichas (o todos) y una tarjeta con el avance:
 * cuántos ítems ya están ejecutados (con sus tres fotos), cuántos observados
 * y cuántos faltan. Debajo, tres pestañas —Pendientes, Observados y
 * Ejecutados— que son los mismos filtros de estado de siempre; Pendientes y
 * Ejecutados se abren en sus etapas con fichas. Luego los plazos, el
 * buscador y los ítems por vencimiento. Al tocar un ítem se abre su ficha:
 * datos clave, fotos por etapa, la observación (quién, cuándo y qué) con la
 * cámara al lado, y el metrado plegado. Flujo: elegir PCI → filtrar →
 * registrar fotos → revisar → con las tres fotos, a validación.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaPci(
    vm: PciViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alTomarFoto: (registroId: String, fase: Fase) -> Unit,
    /** Sin flecha cuando se entra como pestaña de la barra inferior. */
    conVolver: Boolean = true,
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
        titulo = pci?.let { codigoCortoDePci(it.code) ?: it.code } ?: if (estado.soloConsulta) "PCI · Consulta COVINCA" else "Mis PCI",
        // Rediseño 22/12: sin «Apartado 4.5»; el subtítulo dice qué se mira
        seccion = subtituloDe(estado),
        alVolver = if (estado.abierto != null) ({ vm.cerrarPci() }) else if (conVolver) alVolver else null,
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

/** La línea bajo el título: qué se está mirando (antes decía «Apartado 4.5»). */
private fun subtituloDe(estado: EstadoPci): String {
    estado.pciAbierto?.let { pci ->
        return pci.title?.trim()?.takeIf { it.isNotEmpty() }
            ?.let { if (it.length > 60) it.take(57).trimEnd() + "…" else it }
            ?: "${pci.items} ${if (pci.items == 1) "ítem" else "ítems"}"
    }
    val n = estado.pcis.size
    return if (estado.soloConsulta) "Todas las cuadrillas" + (if (n > 0) " · $n PCI" else "")
    else "Pendientes de la cuadrilla" + (if (n > 0) " · $n PCI ${if (n == 1) "activo" else "activos"}" else "")
}

// ─── La lista ─────────────────────────────────────────────────────────────

/** Las etapas de un ítem ya ejecutado (con sus tres fotos), en su orden. */
private val ETAPAS_EJECUTADAS = listOf(Estado.CONFORMES, Estado.SIN_PUBLICAR, Estado.PUBLICADO, Estado.VALIDADOS)

/** Las tres pestañas: cada una agrupa filtros de estado que ya existen. */
private enum class PestanaPci(val rotulo: String) {
    PENDIENTES("Pendientes"),
    OBSERVADOS("Observados"),
    EJECUTADOS("Ejecutados"),
}

private fun pestanaDe(e: Estado): PestanaPci? = when (e) {
    Estado.PENDIENTES, Estado.POR_ATENDER, Estado.EN_EJECUCION -> PestanaPci.PENDIENTES
    Estado.OBSERVADOS -> PestanaPci.OBSERVADOS
    Estado.TODOS -> null
    else -> PestanaPci.EJECUTADOS
}

private fun ejecutados(estado: EstadoPci): Int = ETAPAS_EJECUTADAS.sumOf { estado.cuantos(it) }

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ListaDeItems(estado: EstadoPci, vm: PciViewModel?, alRegistrarFotos: (ItemPci) -> Unit) {
    val general = estado.abierto == null
    val visibles = estado.visibles
    val enVista = estado.estadoEnVista
    // El filtro de estado: en la vista general lo llevan los contadores; dentro
    // de un PCI, su propio filtro (los dos del ViewModel, como antes)
    val elegirEstado: (Estado) -> Unit = { e ->
        if (e != enVista) {
            if (general) vm?.elegirContador(e) else vm?.filtrarEstadoDelPci(e)
        }
    }
    var buscando by remember { mutableStateOf(false) }
    val conBuscador = buscando || estado.busqueda.isNotEmpty()

    LazyColumn(
        contentPadding = PaddingValues(top = 4.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // El PCI elegido, en fichas; «Todos» es la vista general
        item { SelectorDePci(estado, vm) }

        // Cuánto va ejecutado: el vistazo que pide el jefe
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ResumenDeAvance(estado)
                // Cómo va el PCI entero, con todas sus cuadrillas (CASO 6)
                if (!general && vm != null) SituacionDelPci(estado.abierto, vm)
            }
        }

        // Pendientes · Observados · Ejecutados, sus etapas y los plazos
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                PestanasDeEstado(estado, elegirEstado)
                FichasDeEtapa(estado, elegirEstado)
                Fichas {
                    FilterChip(
                        selected = estado.plazo == null,
                        onClick = { vm?.filtrarPlazo(null) },
                        label = { Text("Cualquier plazo") },
                    )
                    estado.plazosEnVista.forEach { p ->
                        FilterChip(
                            selected = estado.plazo == p,
                            onClick = { vm?.filtrarPlazo(p) },
                            label = { Text("${etiquetaPlazo(p)} · ${estado.cuantos(p)}") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = colorDe(p).copy(alpha = 0.16f),
                                selectedLabelColor = colorDe(p),
                            ),
                        )
                    }
                }
            }
        }

        // Cuántos se ven, el buscador (a pedido) y el orden
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(
                    Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Mostrando ${visibles.size} ${if (visibles.size == 1) "ítem" else "ítems"}" +
                            (if (enVista != Estado.TODOS) " · ${enVista.etiqueta}" else ""),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(onClick = {
                        if (conBuscador) {
                            vm?.buscar("")
                            buscando = false
                        } else buscando = true
                    }) {
                        Icon(
                            if (conBuscador) Icons.Outlined.Close else Icons.Outlined.Search,
                            contentDescription = if (conBuscador) "Cerrar la búsqueda" else "Buscar",
                            tint = Marca.Azul,
                        )
                    }
                    SelectorDeOrden(estado.orden, { vm?.ordenar(it) })
                }
                if (conBuscador) {
                    OutlinedTextField(
                        value = estado.busqueda,
                        onValueChange = { vm?.buscar(it) },
                        placeholder = { Text("Buscar por ruta, código o descripción") },
                        leadingIcon = { Icon(Icons.Outlined.Search, null) },
                        trailingIcon = if (estado.busqueda.isNotEmpty()) {
                            { IconButton(onClick = { vm?.buscar("") }) { Icon(Icons.Outlined.Close, "Borrar la búsqueda") } }
                        } else null,
                        singleLine = true,
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    )
                }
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
                    alTocar = { vm?.abrirFicha(item) },
                    alRegistrarFotos = { alRegistrarFotos(item) },
                    alVerReferencia = { vm?.verReferencia(item) },
                )
            }
        }

        item {
            Text(
                "A = Antes · D = Durante · DP = Después, con cuántas fotos lleva cada etapa. Con las tres el ítem pasa solo a «En revisión SERVICON»; validado, se publica a COVINCA y queda «Publicado · pendiente COVINCA» hasta su decisión.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
            )
        }
    }
}

/** Los PCI activos en fichas: «Todos» (vista general) y uno por PCI, con sus vencidos. */
@Composable
internal fun SelectorDePci(estado: EstadoPci, vm: PciViewModel?) {
    val general = estado.abierto == null
    Fichas {
        FilterChip(
            selected = general,
            onClick = { if (!general) vm?.cerrarPci() },
            label = { Text(if (estado.pcis.size == 1) "Vista general" else "Todos · ${estado.pcis.size} PCI") },
            colors = FilterChipDefaults.filterChipColors(
                selectedContainerColor = Marca.Azul,
                selectedLabelColor = Color.White,
            ),
        )
        estado.pcisOrdenados.forEach { p ->
            FilterChip(
                selected = p.pciId == estado.abierto,
                onClick = { if (p.pciId != estado.abierto) vm?.abrirPci(p.pciId) },
                label = { Text(codigoCortoDePci(p.code) ?: p.code, fontWeight = FontWeight.SemiBold) },
                trailingIcon = when {
                    p.vencidos > 0 -> {
                        { Insignia(p.vencidos, Semaforo.Vencido, "${p.vencidos} ${if (p.vencidos == 1) "vencido" else "vencidos"}") }
                    }
                    p.completado -> {
                        { Icon(Icons.Outlined.CheckCircle, contentDescription = "Completado", tint = Semaforo.EnPlazo, modifier = Modifier.size(18.dp)) }
                    }
                    else -> null
                },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = Marca.Azul,
                    selectedLabelColor = Color.White,
                ),
            )
        }
    }
}

/** Un número en un círculo, como los vencidos de cada PCI. */
@Composable
private fun Insignia(n: Int, color: Color, descripcion: String) {
    Box(
        Modifier
            .defaultMinSize(minWidth = 22.dp, minHeight = 22.dp)
            .background(color, CircleShape)
            .padding(horizontal = 5.dp)
            .clearAndSetSemantics { contentDescription = descripcion },
        contentAlignment = Alignment.Center,
    ) {
        Text("$n", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold, lineHeight = 16.sp)
    }
}

/**
 * El avance de un vistazo: «55 de 100 ítems ejecutados», con una barra
 * (verde lo ejecutado, naranja lo observado, gris lo que falta). Todo sale
 * de los mismos contadores de estado de la pantalla.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ResumenDeAvance(estado: EstadoPci) {
    val total = estado.cuantos(Estado.TODOS)
    val hechos = ejecutados(estado)
    val observados = estado.cuantos(Estado.OBSERVADOS)
    val faltan = (estado.cuantos(Estado.PENDIENTES) - observados).coerceAtLeast(0)
    val base = estado.abierto?.let { id -> estado.items.filter { it.pciId == id } } ?: estado.items
    val vencidos = base.count { cumple(it, PLAZO_VENCIDOS) }
    val porcentaje = if (total > 0) hechos * 100 / total else 0
    val donde = estado.pciAbierto?.let { codigoCortoDePci(it.code) ?: it.code }
        ?: if (estado.soloConsulta) "Todos los PCI"
        else if (estado.pcis.size == 1) "Tu PCI activo"
        else "Tus ${estado.pcis.size} PCI"

    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .background(MaterialTheme.colorScheme.surface, pe.servicon.sigov.ui.theme.FormasSigov.large)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, pe.servicon.sigov.ui.theme.FormasSigov.large)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(Modifier.fillMaxWidth()) {
            Text(
                "$hechos",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                color = Marca.Azul,
                modifier = Modifier.alignByBaseline(),
            )
            Spacer(Modifier.width(6.dp))
            Text(
                "de $total ${if (total == 1) "ítem ejecutado" else "ítems ejecutados"}",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.weight(1f).alignByBaseline(),
            )
            Text(
                "$donde · $porcentaje %",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.alignByBaseline(),
            )
        }
        Row(
            Modifier
                .fillMaxWidth()
                .height(10.dp)
                .clip(RoundedCornerShape(5.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clearAndSetSemantics { contentDescription = "Avance: $hechos de $total ítems ejecutados" },
        ) {
            if (hechos > 0) Box(Modifier.weight(hechos.toFloat()).fillMaxHeight().background(Semaforo.EnPlazo))
            if (observados > 0) Box(Modifier.weight(observados.toFloat()).fillMaxHeight().background(Marca.Naranja))
            if (faltan > 0) Box(Modifier.weight(faltan.toFloat()).fillMaxHeight())
        }
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Leyenda(Semaforo.EnPlazo, "$hechos ${if (hechos == 1) "ejecutado" else "ejecutados"}")
            Leyenda(Marca.Naranja, "$observados ${if (observados == 1) "observado" else "observados"}")
            Leyenda(MaterialTheme.colorScheme.outline, "$faltan por ejecutar")
            if (vencidos > 0) Leyenda(Semaforo.Vencido, "$vencidos ${if (vencidos == 1) "vencido" else "vencidos"}", Semaforo.Vencido)
        }
    }
}

@Composable
private fun Leyenda(color: Color, texto: String, colorTexto: Color = MaterialTheme.colorScheme.onSurface) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(10.dp).background(color, RoundedCornerShape(3.dp)))
        Spacer(Modifier.width(6.dp))
        Text(texto, style = MaterialTheme.typography.bodySmall, color = colorTexto)
    }
}

/**
 * Pendientes · Observados · Ejecutados, con su número. Son los filtros de
 * estado de siempre: Pendientes es lo que sigue en manos de la cuadrilla
 * (incluye los observados), Ejecutados lo que ya tiene sus tres fotos.
 */
@Composable
private fun PestanasDeEstado(estado: EstadoPci, elegir: (Estado) -> Unit) {
    val actual = pestanaDe(estado.estadoEnVista)
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        PestanaPci.entries.forEach { p ->
            val n = when (p) {
                PestanaPci.PENDIENTES -> estado.cuantos(Estado.PENDIENTES)
                PestanaPci.OBSERVADOS -> estado.cuantos(Estado.OBSERVADOS)
                PestanaPci.EJECUTADOS -> ejecutados(estado)
            }
            val color = when (p) {
                PestanaPci.PENDIENTES -> Marca.Azul
                PestanaPci.OBSERVADOS -> NaranjaOscuro
                PestanaPci.EJECUTADOS -> Semaforo.EnPlazo
            }
            val elegida = p == actual
            Column(
                Modifier
                    .weight(1f)
                    .heightIn(min = 56.dp)
                    .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .background(if (elegida) MaterialTheme.colorScheme.surface else Color.Transparent)
                    .then(if (elegida) Modifier.border(1.dp, color.copy(alpha = 0.45f), pe.servicon.sigov.ui.theme.FormasSigov.medium) else Modifier)
                    .selectable(selected = elegida, role = Role.Tab) {
                        when (p) {
                            PestanaPci.PENDIENTES -> elegir(Estado.PENDIENTES)
                            PestanaPci.OBSERVADOS -> elegir(Estado.OBSERVADOS)
                            // No hay un filtro que junte las cuatro etapas: se
                            // abre en la primera que tenga ítems
                            PestanaPci.EJECUTADOS -> if (actual != PestanaPci.EJECUTADOS) {
                                elegir(ETAPAS_EJECUTADAS.firstOrNull { estado.cuantos(it) > 0 } ?: Estado.CONFORMES)
                            }
                        }
                    }
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    "$n",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = if (elegida || n > 0) color else MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    p.rotulo,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (elegida) FontWeight.SemiBold else FontWeight.Medium,
                    color = if (elegida) color else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Dentro de la pestaña, sus etapas; y siempre «Ver todos». */
@Composable
private fun FichasDeEtapa(estado: EstadoPci, elegir: (Estado) -> Unit) {
    val enVista = estado.estadoEnVista
    val etapas = when (pestanaDe(enVista)) {
        PestanaPci.PENDIENTES -> listOf(Estado.PENDIENTES, Estado.POR_ATENDER, Estado.EN_EJECUCION)
        PestanaPci.EJECUTADOS -> ETAPAS_EJECUTADAS
        else -> emptyList()
    }
    Fichas {
        etapas.forEach { e ->
            FilterChip(
                selected = enVista == e,
                onClick = { elegir(e) },
                label = { Text("${rotuloDeEtapa(e)} · ${estado.cuantos(e)}") },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = colorDe(e).copy(alpha = 0.16f),
                    selectedLabelColor = colorDe(e),
                ),
            )
        }
        FilterChip(
            selected = enVista == Estado.TODOS,
            onClick = { elegir(Estado.TODOS) },
            label = { Text("Ver todos · ${estado.cuantos(Estado.TODOS)}") },
        )
    }
}

private fun rotuloDeEtapa(e: Estado): String = when (e) {
    Estado.PENDIENTES -> "Todos los pendientes"
    Estado.SIN_PUBLICAR -> "Validado sin publicar"
    else -> e.etiqueta
}

/**
 * El ítem en una tarjeta compacta: «Ítem N · PCI X», la actividad en dos
 * líneas a lo más, dónde, sus tres casillas A/D/DP, estado y plazo, y una
 * sola acción principal. Si está observado, quién y qué, en naranja.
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
    val observado = item.estaObservado
    Card(
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = if (observado) BorderStroke(1.5.dp, Marca.Naranja.copy(alpha = 0.7f)) else CardDefaults.outlinedCardBorder(),
        modifier = Modifier.fillMaxWidth().clickable(onClick = alTocar),
    ) {
        Row(Modifier.height(IntrinsicSize.Min)) {
            Box(Modifier.width(5.dp).fillMaxHeight().background(colorDe(estado)))
            Column(
                Modifier.weight(1f).padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(verticalAlignment = Alignment.Top) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            listOfNotNull(item.numero?.let { "Ítem $it" }, item.pciCorto.takeIf { conPci }).joinToString(" · ").ifEmpty { "Ítem" },
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                        )
                        Text(
                            item.tituloCorto,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            ubicacionCorta(item),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    CasillasDeFotos(item)
                }
                // Los observados con quién observó y qué, a la vista (Elvis)
                if (observado) AvisoDeObservacion(item, compacto = true)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.weight(1f)) { Etiqueta(etiquetaDe(item), colorDe(estado)) }
                    if (item.fotoReferencia != null && !conBotones) {
                        Icon(Icons.Outlined.Image, contentDescription = "Tiene foto referencial", tint = Marca.Azul, modifier = Modifier.size(18.dp))
                    }
                    textoDelPlazo(item).takeIf { it.isNotEmpty() }?.let {
                        Text(it, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = colorDelPlazo(item), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    }
                }
                if (conBotones) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (!item.esConforme) {
                            Boton(
                                if (observado) "Corregir foto" else "Registrar fotos",
                                Icons.Outlined.PhotoCamera,
                                Marca.Azul,
                                ocupado,
                                true,
                                Modifier.weight(1f),
                                // La acción principal va llena mientras el ítem sigue en manos de la cuadrilla
                                relleno = !yaAtendido(item),
                                alTocar = alRegistrarFotos,
                            )
                        }
                        Boton(
                            "Referencial", Icons.Outlined.Image, Marca.Azul, false,
                            item.fotoReferencia != null,
                            if (item.esConforme) Modifier.weight(1f) else Modifier,
                            alTocar = alVerReferencia,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Las tres casillas A · D · DP, cada una con cuántas fotos lleva: llena en
 * verde si ya tiene, vacía si falta.
 */
@Composable
private fun CasillasDeFotos(item: ItemPci) {
    if (!item.exigeEvidencia) return
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        listOf(
            Triple("A", "Antes", item.fotosAntes),
            Triple("D", "Durante", item.fotosDurante),
            Triple("DP", "Después", item.fotosDespues),
        ).forEach { (letra, nombre, n) ->
            val tiene = n > 0
            val color = if (tiene) Semaforo.EnPlazo else MaterialTheme.colorScheme.onSurfaceVariant
            Column(
                Modifier
                    .size(width = 38.dp, height = 42.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (tiene) Semaforo.EnPlazo.copy(alpha = 0.14f) else Color.Transparent)
                    .border(
                        1.dp,
                        if (tiene) Semaforo.EnPlazo.copy(alpha = 0.6f) else MaterialTheme.colorScheme.outlineVariant,
                        RoundedCornerShape(8.dp),
                    )
                    .clearAndSetSemantics { contentDescription = "$nombre: $n ${if (n == 1) "foto" else "fotos"}" },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(letra, fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Bold, color = color)
                Text("$n", fontSize = 12.sp, lineHeight = 16.sp, color = color)
            }
        }
    }
}

/**
 * La observación en un aviso naranja: «Observado por … · fecha» y el
 * comentario. En la ficha lleva al lado la cámara para corregir.
 */
@Composable
private fun AvisoDeObservacion(
    item: ItemPci,
    compacto: Boolean,
    accion: (@Composable () -> Unit)? = null,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(NaranjaSuave, pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .border(1.dp, Marca.Naranja.copy(alpha = 0.45f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Outlined.ReportProblem, contentDescription = null, tint = NaranjaOscuro, modifier = Modifier.size(18.dp))
            // CASO 40: quién observó, con su entidad, y cuándo
            Text(
                quienObservo(item),
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                color = NaranjaOscuro,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(
            item.observacion?.takeIf { it.isNotBlank() }?.let { "«${it.trim()}»" } ?: "Sin comentario registrado.",
            style = if (compacto) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = if (compacto) 2 else Int.MAX_VALUE,
            overflow = TextOverflow.Ellipsis,
        )
        if (!compacto) {
            Text(
                "Vuelve a tomar las fotos que hagan falta: con las tres etapas pasa a revisión otra vez.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        accion?.invoke()
    }
}

/** «Observado por Visor COVINCA – Nombre · 18/12/2026 10:40». */
private fun quienObservo(item: ItemPci): String {
    val quien = listOfNotNull(item.observadoPor, item.observadoPorNombre?.takeIf { it.isNotBlank() }).joinToString(" – ")
    val cuando = item.observadoEn?.let { pe.servicon.sigov.datos.Peru.fechaHora(it) }
    return (if (quien.isNotEmpty()) "Observado por $quien" else "Observado") + (cuando?.let { " · $it" } ?: "")
}

// ─── La ficha del ítem ────────────────────────────────────────────────────

/**
 * El ítem completo: la descripción entera, sus datos clave, las fotos por
 * etapa, la observación (si la hay) con la cámara al lado, la foto
 * referencial y, plegado, el metrado. No hay que «levantarlo»: con las tres
 * fotos pasa solo a «Por validar».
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
    var metradoAbierto by remember(item.id) { mutableStateOf(false) }
    val cantidad = texto.replace(',', '.').toDoubleOrNull()
    val estado = estadoDe(item)
    // Un solo botón: la cámara ya trae Antes, Durante y Después, y abre en
    // la primera etapa sin foto (Elvis, 24/10: elegirla dos veces era un doble paso)
    val tomarFotos = {
        alTomarFoto(
            when {
                item.fotosAntes == 0 -> Fase.ANTES
                item.fotosDurante == 0 -> Fase.DURANTE
                else -> Fase.DESPUES
            },
        )
    }

    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                listOfNotNull(item.numero?.let { "Ítem $it" }, item.pciCorto).joinToString(" · ").ifEmpty { "Ítem" },
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = Marca.Azul,
                modifier = Modifier.weight(1f),
            )
            Etiqueta(cortoDe(estado), colorDe(estado))
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                item.description ?: item.actividad ?: "Ítem sin descripción",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
            )
            item.actividad?.takeIf { it != item.description }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        DatosClave(item)

        // Lo que no entra en la cuadrícula: tramo, apoyo y lo pedido
        listOfNotNull(
            item.tramo?.takeIf { it.isNotBlank() }?.let { "Tramo: $it" },
            item.quantity?.let { "Cantidad pedida: ${numero(it)} ${item.unidad.orEmpty()}".trimEnd() },
        ).takeIf { it.isNotEmpty() }?.let {
            Text(it.joinToString(" · "), style = MaterialTheme.typography.bodyMedium)
        }
        if (item.deApoyo) {
            Text(
                "Apoyo temporal · otra cuadrilla" + (item.apoyoHasta?.let { " · hasta " + it.take(16).replace('T', ' ') } ?: ""),
                style = MaterialTheme.typography.labelLarge,
                color = Marca.Naranja,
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
                    .background(color.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .padding(12.dp),
            )
        }

        // Las fotos que ya se tomaron, por etapa (Elvis, 21/10)
        FotosTomadas(fotos, cargandoFotos, quitables = !item.esConforme && !soloConsulta, publicado = (item.versionPublicada ?: 0) > 0, alVer = alVerFoto, alQuitar = alQuitarFoto)

        // Observado: quién, cuándo y qué, con la cámara ahí mismo
        val corrigeAqui = item.estaObservado && !soloConsulta && !item.esConforme
        if (item.estaObservado) {
            AvisoDeObservacion(
                item,
                compacto = false,
                accion = if (corrigeAqui) {
                    {
                        Boton(
                            "Tomar / reemplazar foto", Icons.Outlined.PhotoCamera, Marca.Azul, ocupado, true,
                            Modifier.fillMaxWidth(), relleno = true, alTocar = tomarFotos,
                        )
                    }
                } else null,
            )
        }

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

        if (soloConsulta) {
            // Visor COVINCA: consulta y su revisión, sin ejecutar (Elvis, 17/11)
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
                    minLines = 2, shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, modifier = Modifier.fillMaxWidth(),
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
        } else if (!item.esConforme) {
            // Observado, la cámara ya está en el aviso: aquí no se repite
            if (!corrigeAqui) {
                Boton(
                    "Tomar fotos", Icons.Outlined.PhotoCamera, Marca.Azul, ocupado, true, Modifier.fillMaxWidth(),
                    relleno = !yaAtendido(item), alTocar = tomarFotos,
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
                color = if (cargandoFotos) MaterialTheme.colorScheme.onSurfaceVariant else if (faltan.isNotEmpty()) NaranjaOscuro else Marca.VerdeBandera,
            )
        }

        FotoReferencialDeFicha(item, referencia, alVerReferencia)

        if (!soloConsulta && !item.esConforme) {
            // El metrado, plegado: es opcional
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .border(1.dp, MaterialTheme.colorScheme.outlineVariant, pe.servicon.sigov.ui.theme.FormasSigov.medium),
            ) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .clickable { metradoAbierto = !metradoAbierto }
                        .padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Outlined.Straighten, contentDescription = null, tint = Marca.Azul)
                    Column(Modifier.weight(1f)) {
                        Text("Metrado ejecutado", style = MaterialTheme.typography.titleSmall)
                        Text(
                            if (metrado > 0) "Registrado: ${numero(metrado)}" + (item.unidad?.let { " $it" } ?: "") else "Opcional",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Icon(
                        if (metradoAbierto) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                        contentDescription = if (metradoAbierto) "Plegar el metrado" else "Desplegar el metrado",
                    )
                }
                if (metradoAbierto) {
                    Row(
                        Modifier.padding(start = 14.dp, end = 14.dp, bottom = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = texto,
                            onValueChange = { nuevo -> texto = nuevo.filter { it.isDigit() || it == '.' || it == ',' } },
                            label = { Text("Cantidad") },
                            suffix = { item.unidad?.let { Text(it) } },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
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
                        label = { Text("Motivo (opcional)") }, shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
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

/** Progresiva, lado, plazo y estado, en una cuadrícula de 2 × 2. */
@Composable
private fun DatosClave(item: ItemPci) {
    val estado = estadoDe(item)
    Column(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Dato("Progresiva", Progresiva.rango(item.progresiva, item.progresivaFin) ?: "Sin progresiva", Modifier.weight(1f))
            Dato("Lado", Lados.etiqueta(item.side) ?: "Sin indicar", Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Dato(
                "Plazo", plazoDe(item), Modifier.weight(1f),
                detalle = textoDelPlazo(item).takeIf { it.isNotEmpty() }, colorDetalle = colorDelPlazo(item),
            )
            Dato("Estado", etiquetaDe(item), Modifier.weight(1f), colorValor = colorDe(estado))
        }
    }
}

@Composable
private fun Dato(
    rotulo: String,
    valor: String,
    modifier: Modifier,
    colorValor: Color = Color.Unspecified,
    detalle: String? = null,
    colorDetalle: Color = Color.Unspecified,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(rotulo, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(valor, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = colorValor)
        detalle?.let { Text(it, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = colorDetalle) }
    }
}

/** «7 días · 19/12»: el plazo oficial y la fecha en que vence. */
private fun plazoDe(item: ItemPci): String =
    listOfNotNull(
        item.plazoDias?.let { etiquetaPlazo(it) },
        item.vence?.let { v -> runCatching { LocalDate.parse(v.take(10)).format(DateTimeFormatter.ofPattern("dd/MM")) }.getOrNull() },
    ).joinToString(" · ").ifEmpty { "Sin plazo" }

/** El estado en una palabra o dos, para el título de la ficha. */
private fun cortoDe(e: Estado): String = when (e) {
    Estado.POR_ATENDER -> "Por atender"
    Estado.EN_EJECUCION -> "En ejecución"
    Estado.OBSERVADOS -> "Observado"
    Estado.CONFORMES -> "En revisión"
    Estado.SIN_PUBLICAR -> "Validado"
    Estado.PUBLICADO -> "En COVINCA"
    Estado.VALIDADOS -> "Conforme"
    Estado.PENDIENTES, Estado.TODOS -> e.etiqueta
}

// ─── Piezas ───────────────────────────────────────────────────────────────

/**
 * La situación del PCI completo: si varias cuadrillas lo comparten, cada jefe
 * ve cuánto falta para terminarlo entre todos (CASO 6). Sin señal no se
 * muestra: las cifras de la nube no se inventan. Va plegada.
 */
@Composable
private fun SituacionDelPci(pciId: String?, vm: PciViewModel) {
    if (pciId == null) return
    LaunchedEffect(pciId) { vm.cargarSituacion(pciId) }
    val todas by vm.situacion.collectAsState()
    val s = todas[pciId] ?: return
    var abierta by remember(pciId) { mutableStateOf(false) }
    fun n(clave: String) = s[clave]?.jsonPrimitive?.intOrNull ?: 0
    val cuadrillas = (s["cuadrillas"] as? kotlinx.serialization.json.JsonArray).orEmpty().mapNotNull { it as? kotlinx.serialization.json.JsonObject }
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .background(Marca.Azul.copy(alpha = 0.06f)),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clickable { abierta = !abierta }
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "PCI completo · todas las cuadrillas",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            Text(
                "${n("conformes")}/${n("items")} conformes",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Icon(
                if (abierta) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                contentDescription = if (abierta) "Plegar la situación del PCI" else "Ver la situación del PCI",
                modifier = Modifier.padding(start = 4.dp),
            )
        }
        if (abierta) {
            Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
    }
}

@Composable
private fun Fichas(contenido: @Composable RowScope.() -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = contenido,
    )
}

@Composable
private fun Etiqueta(texto: String, color: Color) {
    Text(
        texto,
        style = MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.SemiBold,
        color = color,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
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
        Text(detalle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}

/**
 * Un botón de 48 dp de alto (en obra se toca con guantes): con borde, o
 * lleno si es la acción principal.
 */
@Composable
private fun Boton(
    texto: String,
    icono: ImageVector,
    color: Color,
    ocupado: Boolean,
    habilitado: Boolean,
    modifier: Modifier = Modifier,
    relleno: Boolean = false,
    alTocar: () -> Unit,
) {
    val contenido: @Composable RowScope.() -> Unit = {
        if (ocupado) {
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
            enabled = !ocupado && habilitado,
            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
            contentPadding = PaddingValues(horizontal = 12.dp),
            modifier = modifier.height(48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = Color.White),
            content = contenido,
        )
    } else {
        OutlinedButton(
            onClick = alTocar,
            enabled = !ocupado && habilitado,
            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
            contentPadding = PaddingValues(horizontal = 12.dp),
            modifier = modifier.height(48.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = color),
            content = contenido,
        )
    }
}

/** «km 1207+430 → 465 · lado LD · Tramo», en una línea para la tarjeta. */
private fun ubicacionCorta(item: ItemPci): String =
    listOfNotNull(
        Progresiva.rango(item.progresiva, item.progresivaFin)?.let { "km $it" } ?: "Sin progresiva",
        Lados.codigo(item.side)?.let { "lado $it" } ?: "lado sin indicar",
        item.tramo?.takeIf { it.isNotBlank() },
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

/** El color de cada estado (observado en naranja, como en la maqueta). */
private fun colorDe(e: Estado): Color = when (e) {
    Estado.POR_ATENDER -> pe.servicon.sigov.ui.theme.Texto3
    Estado.EN_EJECUCION -> Semaforo.PorVencer
    Estado.CONFORMES -> Semaforo.Levantado
    Estado.SIN_PUBLICAR -> pe.servicon.sigov.ui.theme.Primario
    Estado.PUBLICADO -> pe.servicon.sigov.ui.theme.PrimarioOscuro
    Estado.VALIDADOS -> pe.servicon.sigov.ui.theme.Estado.Verde.texto
    Estado.OBSERVADOS -> NaranjaOscuro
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
        TextButton(onClick = { abierto = true }, modifier = Modifier.heightIn(min = 48.dp)) {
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
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .padding(12.dp),
            )
            url == null -> Box(
                Modifier
                    .fillMaxWidth()
                    .height(160.dp)
                    .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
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
                        .height(160.dp)
                        .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .clickable(onClick = alVer),
                )
                Text(
                    "Toca la foto para verla completa y con zoom.",
                    style = MaterialTheme.typography.bodySmall,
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
    val fases = listOf("antes", "durante", "despues")
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            if (cargando || fotos.isEmpty()) "Fotos"
            else "Fotos · ${fases.count { f -> fotos.any { it.fase == f } }} de 3 etapas",
            style = MaterialTheme.typography.titleSmall,
        )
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
                "Todavía no hay fotos de este ítem.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }
        fases.forEach { fase ->
            val deLaFase = fotos.filter { it.fase == fase }
            val falta = deLaFase.isEmpty()
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.width(84.dp)) {
                    Text(
                        nombreDeFase(fase).replaceFirstChar { it.uppercase() },
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = if (falta) Semaforo.Vencido else MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        if (falta) "Falta" else "${deLaFase.size} ${if (deLaFase.size == 1) "foto" else "fotos"}",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (falta) Semaforo.Vencido else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Row(
                    Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    deLaFase.forEach { f ->
                        Box(Modifier.size(84.dp)) {
                            AsyncImage(
                                model = f.modelo,
                                contentDescription = "Foto del " + nombreDeFase(fase),
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { alVer(f) },
                            )
                            if (f.porEnviar) {
                                Text(
                                    "Por enviar",
                                    fontSize = 12.sp,
                                    lineHeight = 16.sp,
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
                                        .size(40.dp)
                                        .clip(CircleShape)
                                        .clickable { alQuitar(f) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Box(
                                        Modifier.size(26.dp).background(Color.Black.copy(alpha = 0.6f), CircleShape),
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
        }
        // Las de registro general (sin etapa), si alguna hubo
        fotos.filter { it.fase !in setOf("antes", "durante", "despues") }.takeIf { it.isNotEmpty() }?.let { otras ->
            Text("Otras fotos · ${otras.size}", style = MaterialTheme.typography.labelLarge)
        }
    }
}
