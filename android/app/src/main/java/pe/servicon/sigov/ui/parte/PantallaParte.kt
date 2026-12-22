package pe.servicon.sigov.ui.parte

import pe.servicon.sigov.ui.programacion.SelectorDeDia
import pe.servicon.sigov.datos.OrigenDelTrabajo
import pe.servicon.sigov.datos.Peru
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.theme.AzulClaro
import pe.servicon.sigov.ui.theme.AzulSuave
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.TintaSuave
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * El parte diario: lo que la cuadrilla ejecutó hoy.
 *
 * Cada actividad se anota con su tramo, sus progresivas y su metrado, y de
 * ella cuelgan las fotos. Es el documento que después valida el supervisor y
 * sustenta la valorización.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun PantallaParte(
    vm: ParteViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    /** Sin flecha cuando se entra como pestaña de la barra inferior. */
    conVolver: Boolean = true,
    alTomarEvidencia: (registroClientId: String) -> Unit = {},
    /** Ronda 6 (SSOMA-01): abre el formato en la fecha de la jornada del parte. */
    alAbrirDocumento: (pe.servicon.sigov.datos.DocumentoDelDia) -> Unit = {},
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    // Al volver de fotografiar el ATS o la charla, la lista de la jornada se actualiza
    val ciclo = androidx.lifecycle.compose.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(ciclo) {
        val observador = androidx.lifecycle.LifecycleEventObserver { _, evento ->
            if (evento == androidx.lifecycle.Lifecycle.Event.ON_RESUME) vm.cargarDocumentosJornada()
        }
        ciclo.lifecycle.addObserver(observador)
        onDispose { ciclo.lifecycle.removeObserver(observador) }
    }
    val avisos = remember { SnackbarHostState() }
    var formularioAbierto by remember { mutableStateOf(false) }
    var anotandoMaterial by remember { mutableStateOf(false) }
    var anotandoRecurso by remember { mutableStateOf(false) }
    var editandoDatos by remember { mutableStateOf(false) }
    var confirmandoEnvio by remember { mutableStateOf(false) }
    var menuAbierto by remember { mutableStateOf(false) }
    // La actividad abierta para completarla, y a cuál se le anota material o equipo
    var abierto by remember { mutableStateOf<String?>(null) }
    // Ronda 6 (REP-03): con el parte enviado o validado no se abre la cámara; se explica antes
    var fotoBloqueada by remember { mutableStateOf(false) }
    val tomarEvidencia: (String) -> Unit = { id -> if (estado.parte?.editable == true) alTomarEvidencia(id) else fotoBloqueada = true }
    var materialDe by remember { mutableStateOf<RegistroLocal?>(null) }
    var recursoDe by remember { mutableStateOf<RegistroLocal?>(null) }
    // Con muchas actividades (200 ítems al día), filtrar y buscar (Elvis, 21/10)
    var filtro by rememberSaveable { mutableStateOf("todos") }
    var busqueda by rememberSaveable { mutableStateOf("") }
    var verTodas by rememberSaveable { mutableStateOf(false) }
    // Ronda 7 (R7-JEF-05): «Reporte diario → Corregir» baja a la observación del supervisor
    val lista = androidx.compose.foundation.lazy.rememberLazyListState()
    val alcance = rememberCoroutineScope()

    // Desde una partida («Registrar avance») el formulario se abre solo
    LaunchedEffect(estado.partidaInicial) {
        if (estado.partidaInicial != null) formularioAbierto = true
    }
    // …o, si ya tenía avance hoy, se abre ese registro para corregirlo
    LaunchedEffect(estado.corregir) {
        estado.corregir?.let { abierto = it; vm.correccionAbierta() }
    }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.aviso ?: estado.error)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    // Rediseño UX (12/2026): lo de la jornada arriba y compacto; actividades,
    // materiales y equipos en pestañas; la acción principal fija abajo.
    var pestana by rememberSaveable { mutableIntStateOf(0) }
    val hayObservacion = estado.observacion != null
    val hayDocumentos = estado.documentosJornada.isNotEmpty()
    val hayHistorial = estado.historial.isNotEmpty()
    // Dónde quedan las pestañas en la lista, para bajar a ellas
    val indicePestanas = 1 + (if (hayObservacion) 1 else 0) + (if (hayDocumentos) 1 else 0) +
        (if (hayHistorial) 1 else 0) + (if (estado.parte != null) 1 else 0)

    ArmazonDeApartado(
        titulo = "Reporte diario",
        seccion = "Apartado 4.6",
        alVolver = if (conVolver) alVolver else null,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Registra lo ejecutado en el día y genera el formato oficial.",
        avisos = avisos,
        acciones = {
            // El formato SIG-OP-F01, armado aquí mismo: el supervisor puede
            // pedir el parte en el frente de trabajo, sin señal.
            if (estado.parte != null && estado.registros.isNotEmpty()) {
                if (estado.imprimiendo) {
                    Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                            color = Marca.Azul,
                        )
                    }
                } else {
                    IconButton(onClick = { vm.imprimirParte(compartir = false) }) {
                        Icon(Icons.Outlined.PictureAsPdf, contentDescription = "Ver el parte en PDF",
                            tint = Marca.Azul)
                    }
                    Box {
                        IconButton(onClick = { menuAbierto = true }) {
                            Icon(Icons.Outlined.IosShare, contentDescription = "Compartir el parte",
                                tint = Marca.VerdeBandera)
                        }
                        DropdownMenu(expanded = menuAbierto, onDismissRequest = { menuAbierto = false }) {
                            DropdownMenuItem(
                                text = { Text("Compartir el PDF") },
                                onClick = { menuAbierto = false; vm.imprimirParte(compartir = true) },
                                leadingIcon = { Icon(Icons.Outlined.PictureAsPdf, null) },
                            )
                            DropdownMenuItem(
                                text = { Text("Exportar Excel (.xlsx)") },
                                onClick = { menuAbierto = false; vm.exportar(comoExcel = true) },
                                leadingIcon = { Icon(Icons.Outlined.TableChart, null) },
                            )
                            DropdownMenuItem(
                                text = { Text("Exportar datos (.csv)") },
                                onClick = { menuAbierto = false; vm.exportar(comoExcel = false) },
                                leadingIcon = { Icon(Icons.Outlined.Description, null) },
                            )
                        }
                    }
                }
            }
        },
    ) { relleno ->
      Column(Modifier.fillMaxSize().padding(relleno)) {
        // De qué día es el reporte: hoy, o uno anterior que quedó pendiente
        SelectorDeDia(
            etiqueta = Peru.fechaLarga(estado.fecha),
            esHoy = estado.fecha == Peru.hoy(),
            alRetroceder = { vm.cambiarFecha(-1) },
            alAvanzar = { vm.cambiarFecha(1) },
            alVolverAHoy = vm::volverAHoy,
            fecha = estado.fecha,
            permitirFuturo = false,
            alElegir = vm::irADia,
        )
        Box(Modifier.weight(1f).fillMaxWidth()) {
        when {
            estado.cargando -> Box(
                Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator(color = Marca.Azul) }

            estado.parte == null -> Box(
                Modifier.fillMaxSize().padding(32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    IconoUx(Icons.Outlined.ErrorOutline, Semaforo.Vencido, 56.dp)
                    Spacer(Modifier.height(12.dp))
                    Text(
                        estado.error ?: "No se pudo abrir el parte.",
                        style = MaterialTheme.typography.bodyLarge,
                        textAlign = TextAlign.Center,
                    )
                }
            }

            else -> LazyColumn(
                state = lista,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp, 12.dp, 14.dp, 24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item { Resumen(estado) }
                // Ronda 7 (R7-JEF-05): la observación del PARTE dice quién la hizo y cuándo,
                // y lleva a la actividad observada (el registro que se corrige)
                estado.observacion?.let { nota ->
                    val quien = estado.historial.lastOrNull { it.accion == "observado" }
                    val actividad = actividadObservada(nota, estado.registros) { r -> estado.itemDe(r) }
                    item {
                        ObservacionDelSupervisor(
                            nota = nota,
                            por = quien?.por,
                            cuando = quien?.at?.let { Peru.fechaHora(it) },
                            actividad = actividad?.actividadNombre,
                            alAbrirActividad = actividad?.let { a -> { abierto = a.clientId } },
                            alVerActividades = {
                                pestana = 0
                                alcance.launch { lista.animateScrollToItem(indicePestanas.coerceAtMost(lista.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)) }
                            },
                        )
                    }
                }
                if (hayDocumentos) {
                    item {
                        DocumentosDeLaJornada(
                            estado.fecha, estado.documentosJornada, estado.parte?.estado, alAbrirDocumento,
                            // El reporte diario no es un formato SSOMA: se corrige aquí mismo
                            alAbrirReporte = { alcance.launch { lista.animateScrollToItem(if (estado.observacion != null) 1 else 0) } },
                        )
                    }
                }
                if (hayHistorial) item { HistorialDelParte(estado.historial) }
                estado.parte?.let { p ->
                    item { DatosDelDia(p, alEditar = { editandoDatos = true }, vehiculos = estado.vehiculosDelDia, supervisor = estado.supervisor) }
                }

                // Actividades · Materiales · Equipos: una sola lista a la vista
                stickyHeader(key = "pestanas") {
                    Box(Modifier.fillMaxWidth().background(Fondo).padding(top = 4.dp, bottom = 2.dp)) {
                        PestanasUx(
                            opciones = listOf(
                                "Actividades" to estado.registros.size,
                                "Materiales" to estado.consumos.size,
                                "Equipos" to estado.recursos.size,
                            ),
                            elegida = pestana,
                            alElegir = { pestana = it },
                        )
                    }
                }

                when (pestana) {
                    1 -> item {
                        MaterialesUsados(
                            consumos = estado.consumos,
                            alAgregar = { anotandoMaterial = true },
                            alQuitar = vm::descartarConsumo,
                            // Ronda 6 (KARDEX-02): enviado o validado, el material no se anota sin revisión
                            cerrado = when (estado.parte?.estado) {
                                "validado" -> "El reporte está validado: el material no se anota aquí. Si falta, pide al supervisor que observe el reporte (queda una nueva versión) y anótalo al corregirlo."
                                "enviado" -> "El reporte está enviado al supervisor: el material no se anota hasta que lo valide u observe."
                                else -> null
                            },
                        )
                    }
                    2 -> item {
                        RecursosDelDia(
                            recursos = estado.recursos,
                            editable = estado.parte?.editable == true,
                            alAgregar = { anotandoRecurso = true },
                            alQuitar = vm::descartarRecurso,
                        )
                    }
                    else -> if (estado.registros.isEmpty()) {
                        item {
                            TarjetaUx {
                                Column(
                                    Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 32.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    IconoUx(Icons.Outlined.Straighten, Marca.Azul, 56.dp)
                                    Spacer(Modifier.height(12.dp))
                                    Text("Todavía no registras nada", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.height(4.dp))
                                    Text(
                                        "Anota la primera actividad ejecutada. Funciona sin señal.",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = TintaSuave,
                                        textAlign = TextAlign.Center,
                                    )
                                }
                            }
                        }
                    } else {
                        val filtrados = estado.registros
                            .filter { r -> cumpleFiltro(r, filtro) }
                            .filter { r -> coincide(r, busqueda, estado.itemDe(r)) }
                        val visibles = if (verTodas) filtrados else filtrados.take(LIMITE)
                        if (estado.registros.size > 3) {
                            item {
                                FiltrosDeActividades(
                                    registros = estado.registros,
                                    filtro = filtro,
                                    alFiltrar = { filtro = it; verTodas = false },
                                    busqueda = busqueda,
                                    alBuscar = { busqueda = it; verTodas = false },
                                    conBuscador = estado.registros.size > LIMITE,
                                )
                            }
                        }
                        if (filtrados.isEmpty()) {
                            item {
                                Text(
                                    "Ninguna actividad en este filtro.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TintaSuave,
                                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
                                )
                            }
                        }
                        items(visibles, key = { it.clientId }) { registro ->
                            Registro(
                                registro = registro,
                                item = estado.itemDe(registro),
                                fases = estado.fotosPorFase[registro.clientId].orEmpty(),
                                materiales = estado.consumos.count { c -> c.registroClientId == registro.clientId },
                                equipos = estado.recursos.count { r -> r.registroClientId == registro.clientId },
                                editable = estado.parte?.editable == true,
                                porEnviar = registro.clientId in estado.porEnviar,
                                programadaEl = registro.planItemId?.let { estado.fechasProgramadas[it] }
                                    ?.takeIf { it != estado.parte?.fecha },
                                alAbrir = { abierto = registro.clientId },
                                alTomarEvidencia = { tomarEvidencia(registro.clientId) },
                            )
                        }
                        // Un corte: lo demás queda a un toque, y abajo el resumen sigue a la mano
                        if (filtrados.size > visibles.size) {
                            item {
                                OutlinedButton(
                                    onClick = { verTodas = true },
                                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                                    modifier = Modifier.fillMaxWidth().height(48.dp),
                                ) {
                                    Text("Ver las ${filtrados.size - visibles.size} actividades restantes")
                                }
                            }
                        } else if (verTodas && filtrados.size > LIMITE) {
                            item {
                                TextButton(onClick = { verTodas = false }, modifier = Modifier.fillMaxWidth().height(48.dp)) {
                                    Text("Mostrar solo las primeras $LIMITE")
                                }
                            }
                        }
                        // Enviado o validado, el día está cerrado: ya no se agregan actividades
                        if (estado.parte?.editable == true) {
                            item { BotonAgregarActividad(alTocar = { formularioAbierto = true }) }
                        }
                    }
                }
            }
        }
        }
        // La acción principal, fija abajo y al alcance del pulgar: sin
        // actividades, registrar la primera; con actividades, enviar el día
        if (!estado.cargando && estado.parte != null && estado.parte!!.editable) {
            BarraDeAccionUx {
                if (estado.registros.isEmpty()) {
                    Button(
                        onClick = { formularioAbierto = true },
                        colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                    ) {
                        Icon(Icons.Outlined.Add, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Registrar actividad", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                    }
                } else {
                    BotonEnviar(reenviar = estado.parte?.estado == "observado", alTocar = { confirmandoEnvio = true })
                }
            }
        }
      }
    }

    if (anotandoRecurso || recursoDe != null) {
        DialogoRecurso(
            alCerrar = { anotandoRecurso = false; recursoDe = null },
            alGuardar = { q ->
                vm.registrarRecurso(q, recursoDe)
                anotandoRecurso = false; recursoDe = null
            },
        )
    }

    // Completar una actividad: metrado, materiales, equipos y observación
    estado.registros.firstOrNull { it.clientId == abierto }?.let { r ->
        if (materialDe == null && recursoDe == null) {
            DetalleDelRegistro(
                registro = r,
                codigo = estado.codigoDe(r),
                item = estado.itemDe(r),
                fases = estado.fotosPorFase[r.clientId].orEmpty(),
                meta = r.planItemId?.let { id -> estado.programadas.firstOrNull { it.id == id }?.meta },
                fotos = vm.fotosDe(r.clientId).collectAsState(initial = emptyList()).value,
                consumos = estado.consumos.filter { c -> c.registroClientId == r.clientId },
                recursos = estado.recursos.filter { x -> x.registroClientId == r.clientId },
                editable = estado.parte?.editable == true,
                alGuardar = { cantidad, obs -> vm.completar(r, cantidad, obs) { abierto = null } },
                alAgregarMaterial = { materialDe = r },
                alAgregarEquipo = { recursoDe = r },
                alQuitarConsumo = vm::descartarConsumo,
                alQuitarRecurso = vm::descartarRecurso,
                alTomarFoto = { abierto = null; tomarEvidencia(r.clientId) },
                alCerrar = { abierto = null },
            )
        }
    }

    if (fotoBloqueada) {
        val validado = estado.parte?.estado == "validado"
        AlertDialog(
            onDismissRequest = { fotoBloqueada = false },
            title = { Text(if (validado) "Reporte validado" else "Reporte enviado") },
            text = {
                Text(
                    if (validado) "Este reporte ya fue validado: no se le agregan fotos directamente y la versión validada (con sus fotos y su historial) se conserva tal cual.\n\nSi falta una foto, pide al supervisor que observe el reporte con el motivo: queda una nueva versión y ahí la agregas."
                    else "Este reporte está enviado al supervisor: no se le agregan fotos hasta que lo valide u observe.\n\nSi falta una foto, pide al supervisor que lo observe con el motivo y agrégala al corregirlo."
                )
            },
            confirmButton = { TextButton(onClick = { fotoBloqueada = false }) { Text("Entendido") } },
        )
    }

    if (editandoDatos) {
        estado.parte?.let { p ->
            DialogoDatosDelDia(
                parte = p,
                personalSugerido = estado.personalSugerido,
                alCerrar = { editandoDatos = false },
                alGuardar = { clima, inicio, fin, personal, notas ->
                    vm.guardarDatosDelDia(clima, inicio, fin, personal, notas)
                    editandoDatos = false
                },
            )
        }
    }

    if (confirmandoEnvio) {
        DialogoEnviar(
            registros = estado.registros.size,
            sinFotos = estado.registros.count { (estado.fotosPorRegistro[it.clientId] ?: 0) == 0 },
            faltanDatos = estado.parte?.let { it.horaInicio == null || it.personal == null } ?: false,
            alCerrar = { confirmandoEnvio = false },
            alEnviar = { vm.enviar(); confirmandoEnvio = false },
        )
    }

    if (anotandoMaterial || materialDe != null) {
        DialogoMaterialUsado(
            stock = estado.stockCuadrilla,
            insumos = estado.insumos,
            // Desde una actividad, el material queda en ella
            registros = materialDe?.let { listOf(it) } ?: estado.registros,
            rendimientos = estado.rendimientos,
            yaAnotados = estado.consumos,
            alCerrar = { anotandoMaterial = false; materialDe = null },
            alGuardar = { id, nombre, unidad, cantidad, registro ->
                vm.registrarConsumo(id, nombre, unidad, cantidad, registro)
                anotandoMaterial = false; materialDe = null
            },
        )
    }

    // La partida de la que se llegó, fija mientras el formulario está abierto
    val desdePartida = remember(formularioAbierto) {
        estado.partidaInicial?.let { OrigenDelTrabajo.Programado(it) }
    }
    var guardados by remember(formularioAbierto) { mutableIntStateOf(0) }

    if (formularioAbierto) {
        FormularioActividad(
            actividades = estado.actividades,
            tramos = estado.tramos,
            programadas = estado.programadas,
            // Los ítems del reporte que ya se atendieron también se ofrecen,
            // marcados «Registrado»: elegirlos completa su misma línea
            pcis = estado.pcis + estado.itemsPciDelDia.values.filter { i -> estado.pcis.none { it.id == i.id } },
            tramoPorDefecto = estado.tramoPorDefecto,
            inicial = desdePartida,
            guardando = estado.guardando,
            registrados = estado.registros.flatMap { listOfNotNull(it.planItemId, it.pciItemId) }.toSet(),
            cuadrilla = estado.cuadrilla,
            guardados = guardados,
            insumos = estado.insumos,
            rendimientos = estado.rendimientos,
            conAvance = estado.conAvance,
            alCorregir = { id -> formularioAbierto = false; vm.partidaInicialAtendida(); abierto = id },
            alCerrar = { formularioAbierto = false; vm.partidaInicialAtendida() },
            alGuardar = { actividad, tramo, ini, fin, lado, cantidad, obs, origen, detalle, materiales, equipos ->
                vm.registrar(actividad, tramo, ini, fin, lado, cantidad, obs, origen, detalle, materiales, equipos) {
                    // Desde una partida se vuelve a ella; si no, a la lista del paso 2
                    if (desdePartida != null) { formularioAbierto = false; vm.partidaInicialAtendida() }
                    else guardados++
                }
            },
        )
    }
}

/**
 * El estado del reporte de un vistazo: en qué paso va (borrador → enviado →
 * validado u observado) y cuántas actividades lleva y le faltan.
 */
@Composable
internal fun Resumen(estado: EstadoParte) {
    val enCola = ("envio:" + estado.parte?.clientId) in estado.porEnviar
    val texto = if (!estado.estadoConfirmado && estado.parte?.idEnServidor == null && estado.registros.isEmpty()) "Consultando…"
        else if (estado.parte?.idEnServidor == null && estado.registros.isEmpty() && estado.parte?.estado == "borrador") "Sin registrar"
        else estadoDelParte(estado.parte?.estado, enCola)
    val estadoParte = estado.parte?.estado
    val color = when {
        estadoParte == "enviado" && enCola -> Marca.Naranja
        estadoParte == "validado" -> Marca.VerdeBandera
        estadoParte == "observado" -> Marca.Naranja
        estadoParte == "enviado" -> AzulClaro
        else -> Marca.Azul
    }
    TarjetaUx {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoUx(
                    when (estadoParte) {
                        "validado" -> Icons.Outlined.TaskAlt
                        "observado" -> Icons.Outlined.ReportProblem
                        "enviado" -> if (enCola) Icons.Outlined.CloudUpload else Icons.AutoMirrored.Outlined.Send
                        else -> Icons.Outlined.EditNote
                    },
                    color,
                )
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Estado del reporte", style = MaterialTheme.typography.labelMedium, color = TintaSuave)
                    Text(texto, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = color)
                }
            }
            // Los pasos del reporte, como una línea de avance
            if (texto != "Consultando…" && texto != "Sin registrar" && estadoParte in setOf("borrador", "enviado", "validado", "observado")) {
                PasosDelReporte(estadoParte!!)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                val n = estado.registros.size
                EtiquetaUx(if (n == 1) "1 actividad" else "$n actividades", Marca.Azul, Icons.Outlined.Straighten)
                if (estado.porCompletar > 0) {
                    EtiquetaUx("${estado.porCompletar} por completar", Semaforo.Vencido, Icons.Outlined.ErrorOutline)
                }
            }
        }
    }
}

/** Borrador → Enviado → Validado (u Observado): hecho en verde, actual en azul. */
@Composable
internal fun PasosDelReporte(estado: String) {
    val actual = when (estado) { "borrador" -> 0; "enviado" -> 1; else -> 2 }
    val pasos = listOf("Borrador", "Enviado", if (estado == "observado") "Observado" else "Validado")
    Row(verticalAlignment = Alignment.CenterVertically) {
        pasos.forEachIndexed { i, nombre ->
            val hecho = i < actual || (i == 2 && estado == "validado")
            val observado = i == 2 && estado == "observado"
            val enCurso = i == actual && !hecho && !observado
            val color = when {
                observado -> Marca.Naranja
                hecho -> Marca.VerdeBandera
                enCurso -> Marca.Azul
                else -> Borde
            }
            Box(
                Modifier.size(22.dp).background(if (hecho || observado || enCurso) color else Color.White, CircleShape)
                    .border(2.dp, color, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    hecho -> Icon(Icons.Outlined.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                    observado -> Icon(Icons.Outlined.PriorityHigh, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                    enCurso -> Box(Modifier.size(8.dp).background(Color.White, CircleShape))
                }
            }
            Text(
                nombre,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (i <= actual) FontWeight.SemiBold else FontWeight.Medium,
                color = if (i <= actual || hecho) (if (observado) Marca.Naranja else MaterialTheme.colorScheme.onSurface) else TintaSuave,
                modifier = Modifier.padding(start = 6.dp),
                maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            )
            if (i < pasos.lastIndex) {
                Box(
                    Modifier.weight(1f).padding(horizontal = 6.dp).height(2.dp)
                        .background(if (i < actual) Marca.VerdeBandera else Borde, RoundedCornerShape(1.dp)),
                )
            }
        }
    }
}

private const val LIMITE = 8

private fun cumpleFiltro(r: RegistroLocal, filtro: String): Boolean = when (filtro) {
    "programacion" -> r.origen == "programacion"
    "pci" -> r.origen == "pci"
    "otros" -> r.origen != "programacion" && r.origen != "pci"
    "completar" -> r.cantidad <= 0.0
    else -> true
}

private fun coincide(r: RegistroLocal, q: String, item: Int?): Boolean {
    val t = q.trim().lowercase()
    if (t.isEmpty()) return true
    val numero = t.removePrefix("ítem").removePrefix("item").trim()
    return r.actividadNombre.lowercase().contains(t) ||
        (item != null && numero.isNotEmpty() && item.toString() == numero) ||
        r.pciCodigo?.lowercase()?.contains(t) == true ||
        Progresiva.rango(r.progresivaInicio, r.progresivaFin)?.contains(t) == true
}

/** Programado · PCI · Otros, como en «Registrar actividad», y lo que falta completar. */
@Composable
private fun FiltrosDeActividades(
    registros: List<RegistroLocal>,
    filtro: String,
    alFiltrar: (String) -> Unit,
    busqueda: String,
    alBuscar: (String) -> Unit,
    conBuscador: Boolean,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                "todos" to "Todas",
                "programacion" to "Programado",
                "pci" to "PCI",
                "otros" to "Otros",
                "completar" to "Por completar",
            ).forEach { (clave, nombre) ->
                val n = registros.count { cumpleFiltro(it, clave) }
                if (clave == "todos" || n > 0) {
                    FilterChip(
                        selected = filtro == clave,
                        onClick = { alFiltrar(clave) },
                        label = { Text("$nombre · $n") },
                        colors = if (clave == "completar") FilterChipDefaults.filterChipColors(
                            labelColor = Semaforo.Vencido,
                            selectedContainerColor = Semaforo.Vencido.copy(alpha = 0.14f),
                            selectedLabelColor = Semaforo.Vencido,
                        ) else FilterChipDefaults.filterChipColors(),
                    )
                }
            }
        }
        if (conBuscador) {
            OutlinedTextField(
                value = busqueda,
                onValueChange = alBuscar,
                placeholder = { Text("Buscar actividad, ítem o progresiva") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = if (busqueda.isNotEmpty()) {
                    { IconButton(onClick = { alBuscar("") }) { Icon(Icons.Outlined.Close, "Borrar la búsqueda") } }
                } else null,
                singleLine = true,
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/**
 * Una actividad del reporte. Tocarla la abre para completar metrado,
 * materiales, equipos y observación; mientras le falte el metrado va en
 * rojo (Elvis, 21/10). Las fotos se cuentan por etapa: A · D · DP.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Registro(
    registro: RegistroLocal,
    item: Int?,
    fases: Map<String, Int>,
    materiales: Int,
    equipos: Int,
    editable: Boolean,
    porEnviar: Boolean = false,
    /** La fecha programada, cuando no es la de la ejecución (REV3-OBS-20). */
    programadaEl: String? = null,
    alAbrir: () -> Unit,
    alTomarEvidencia: () -> Unit,
) {
    val incompleta = editable && registro.cantidad <= 0.0
    // De dónde salió. En la valorización es lo primero que se revisa:
    // un metrado sin origen es un metrado que hay que ir a preguntar.
    val (rotulo, tinte, icono) = when (registro.origen) {
        "programacion" -> Triple("Según programación", Marca.VerdeBandera, Icons.Outlined.EventAvailable)
        "pci" -> Triple("Levantamiento de PCI", AzulClaro, Icons.Outlined.Checklist)
        else -> Triple("No programado", TintaSuave, Icons.Outlined.PostAdd)
    }
    TarjetaUx(
        alTocar = alAbrir,
        borde = if (incompleta) BorderStroke(1.5.dp, Semaforo.Vencido.copy(alpha = 0.7f)) else null,
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                IconoUx(icono, tinte)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    if (registro.origen == "pci") {
                        Text(
                            listOfNotNull(registro.pciCodigo?.let { pe.servicon.sigov.datos.codigoCortoDePci(it) }, item?.let { "Ítem $it" })
                                .joinToString(" · "),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = AzulClaro,
                        )
                    }
                    Text(
                        registro.actividadNombre,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        listOfNotNull(
                            registro.tramoNombre,
                            Progresiva.rango(registro.progresivaInicio, registro.progresivaFin),
                            pe.servicon.sigov.datos.Lados.etiqueta(registro.lado),
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                Spacer(Modifier.width(8.dp))
                // El metrado, grande: es lo que se valoriza
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        pe.servicon.sigov.datos.Numeros.tres(registro.cantidad),
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (incompleta) Semaforo.Vencido else Marca.Azul,
                    )
                    registro.unidad?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = TintaSuave) }
                }
            }

            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                EtiquetaUx(rotulo, tinte)
                // Guardado en el equipo, sube al haber señal (SEG-V2-OBS-03)
                if (porEnviar) EtiquetaUx("Por enviar", Marca.Naranja, Icons.Outlined.CloudUpload)
            }
            programadaEl?.let { f ->
                Text(
                    "Programado ${f.split("-").reversed().joinToString("/")} · ejecutado en este reporte",
                    style = MaterialTheme.typography.labelMedium,
                    color = Marca.Naranja,
                )
            }

            registro.observacion?.takeIf { it.isNotBlank() }?.let {
                Text(
                    "«$it»",
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
            }

            // Las fotos por etapa, como en el módulo PCI; tocar agrega otra
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    onClick = alTomarEvidencia,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    color = Marca.Azul.copy(alpha = 0.07f),
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.heightIn(min = 48.dp).padding(horizontal = 12.dp),
                    ) {
                        Icon(Icons.Outlined.PhotoCamera, contentDescription = "Tomar foto", tint = Marca.Azul, modifier = Modifier.size(20.dp))
                        if (fases.values.sum() == 0 && registro.origen != "pci") {
                            Text("Tomar evidencia fotográfica", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = Marca.Naranja)
                        } else {
                            ContadorPorEtapa(fases, exigeLasTres = registro.origen == "pci" || registro.planItemId != null)
                        }
                    }
                }
                Spacer(Modifier.weight(1f))
                Icon(Icons.Outlined.ChevronRight, contentDescription = "Completar", tint = TintaSuave)
            }

            // Lo que le falta o lo que ya tiene
            val pie = listOfNotNull(
                if (incompleta) "Falta el metrado · tócala para completarla" else null,
                if (materiales > 0) "$materiales material${if (materiales == 1) "" else "es"}" else null,
                if (equipos > 0) "$equipos equipo${if (equipos == 1) "" else "s"}" else null,
            ).joinToString(" · ").ifEmpty { if (editable) "Toca para anotar materiales y equipos" else "" }
            if (pie.isNotEmpty()) {
                Text(
                    pie,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (incompleta) FontWeight.SemiBold else FontWeight.Medium,
                    color = if (incompleta) Semaforo.Vencido else TintaSuave,
                )
            }
        }
    }
}

/** «Registrar actividad» al pie de la lista: un recuadro punteado, fácil de tocar. */
@Composable
internal fun BotonAgregarActividad(alTocar: () -> Unit) {
    val color = AzulClaro
    Surface(
        onClick = alTocar,
        color = AzulSuave.copy(alpha = 0.5f),
        shape = FormaUx,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .drawBehind {
                drawRoundRect(
                    color = color.copy(alpha = 0.6f),
                    style = Stroke(width = 1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(14f, 10f))),
                    cornerRadius = CornerRadius(16.dp.toPx()),
                )
            },
    ) {
        Row(
            Modifier.heightIn(min = 56.dp).padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Outlined.Add, contentDescription = null, tint = color)
            Spacer(Modifier.width(8.dp))
            Text("Registrar actividad", style = MaterialTheme.typography.labelLarge, color = color)
        }
    }
}

/**
 * Ronda 6 (SSOMA-01): los formatos de la jornada del parte, con su estado. Cada
 * uno se abre en ESA fecha (no en la de hoy) para regularizarlo. El estado del
 * ATS (p. ej. Observado y su motivo) se ve aquí sin aprobar nada por sí solo.
 */
@Composable
internal fun DocumentosDeLaJornada(
    fecha: java.time.LocalDate,
    docs: List<pe.servicon.sigov.datos.DocumentoDelDia>,
    estadoParte: String?,
    alAbrir: (pe.servicon.sigov.datos.DocumentoDelDia) -> Unit,
    alAbrirReporte: () -> Unit = {},
) {
    val hoy = pe.servicon.sigov.datos.Peru.hoy()
    val jornada = pe.servicon.sigov.datos.Peru.fechaLarga(fecha).replaceFirstChar { it.lowercase() }
    val cerrada = estadoParte == "validado"
    val faltan = docs.count { it.falta }
    TarjetaUx {
        Column(Modifier.padding(vertical = 10.dp)) {
            Row(Modifier.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Documentos de esta jornada", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text(
                        if (fecha == hoy) "Jornada de hoy, " + jornada + "."
                        else "Jornada del " + jornada + ". Lo que cargues aquí queda en esa jornada, con la fecha real de carga.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                if (faltan > 0) EtiquetaUx("$faltan por cargar", Semaforo.Vencido)
                else EtiquetaUx("Completos", Marca.VerdeBandera, Icons.Outlined.Check)
            }
            Spacer(Modifier.height(4.dp))
            docs.forEach { d ->
                val falta = d.falta
                // Ronda 7 (R7-JEF-05): el reporte diario observado por el supervisor se
                // corrige en este mismo parte (sus actividades), no con la cámara de
                // formatos SSOMA; el ATS y la charla siguen su propio flujo SSOMA
                val esReporte = d.tipo == "reporte_diario"
                val observado = d.estado == "observado"
                val color = when {
                    observado -> Marca.Naranja
                    falta -> Semaforo.Vencido
                    else -> Semaforo.EnPlazo
                }
                Row(
                    Modifier.fillMaxWidth()
                        .then(
                            if (esReporte) Modifier.clickable { alAbrirReporte() }
                            else if (!cerrada || d.estado == "observado") Modifier.clickable { alAbrir(d) } else Modifier
                        )
                        .heightIn(min = 56.dp)
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    IconoUx(
                        when {
                            observado -> Icons.Outlined.ReportProblem
                            falta -> Icons.Outlined.AddAPhoto
                            else -> Icons.Outlined.TaskAlt
                        },
                        color,
                        40.dp,
                    )
                    Column(Modifier.weight(1f)) {
                        Text(d.nombre, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        Text(
                            d.estadoLegible + d.rotuloPaginas,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (falta || observado) color else TintaSuave,
                        )
                        if (d.estado == "observado" && !d.observacion.isNullOrBlank()) {
                            Text(
                                (if (esReporte) "Observación del supervisor: " else "Motivo SSOMA: ") + d.observacion,
                                style = MaterialTheme.typography.bodySmall, color = Marca.Naranja,
                            )
                        }
                    }
                    val accion = if (esReporte) {
                        if (d.estado == "observado") "Corregir" else "Ver"
                    } else if (!cerrada || d.estado == "observado") {
                        when {
                            d.estado == "observado" -> "Subsanar"
                            d.paginas + d.porEnviar == 0 -> "Cargar foto"
                            else -> "Ver"
                        }
                    } else null
                    accion?.let { a ->
                        val principal = a != "Ver"
                        Surface(
                            color = if (principal) (if (observado) Marca.Naranja else Marca.Azul) else Marca.Azul.copy(alpha = 0.08f),
                            shape = RoundedCornerShape(50),
                        ) {
                            Text(
                                a,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = if (principal) Color.White else Marca.Azul,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            )
                        }
                    }
                }
            }
            if (cerrada && docs.any { it.tipo != "reporte_diario" && it.paginas + it.porEnviar == 0 }) {
                Text(
                    "El reporte de esta jornada ya está validado: los adjuntos faltantes los regulariza el Encargado SSOMA o el Administrador en SIGOV web.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Semaforo.Vencido,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp),
                )
            }
        }
    }
}

/**
 * Ronda 7 (R7-JEF-05): la actividad a la que apunta la observación del
 * supervisor, si la nota la nombra (por su nombre o «ítem N»). Si no se
 * reconoce ninguna, null: el jefe revisa las actividades de la lista.
 */
private fun actividadObservada(nota: String, registros: List<RegistroLocal>, itemDe: (RegistroLocal) -> Int?): RegistroLocal? {
    val n = nota.lowercase(Locale("es", "PE"))
    val porItem = Regex("""[íi]tem\s*(\d+)""").find(n)?.groupValues?.get(1)?.toIntOrNull()
    porItem?.let { i -> registros.firstOrNull { itemDe(it) == i }?.let { return it } }
    return registros
        .filter { it.actividadNombre.length >= 4 && n.contains(it.actividadNombre.lowercase(Locale("es", "PE"))) }
        .maxByOrNull { it.actividadNombre.length }
}

/*
 * Rediseño UX (12/2026): piezas visuales comunes del reporte, la caja, la
 * programación y el avance. Solo presentan; no guardan ni cambian datos.
 */

internal val FormaUx = pe.servicon.sigov.ui.theme.FormasSigov.medium
private val FileteUx = BorderStroke(1.dp, Borde)

/** Tarjeta blanca con sombra suave sobre el fondo gris. */
@Composable
internal fun TarjetaUx(
    modifier: Modifier = Modifier,
    alTocar: (() -> Unit)? = null,
    habilitada: Boolean = true,
    borde: BorderStroke? = null,
    contenido: @Composable () -> Unit,
) {
    if (alTocar != null) {
        Surface(
            onClick = alTocar, enabled = habilitada, color = Color.White, shape = FormaUx,
            border = borde ?: FileteUx, modifier = modifier.fillMaxWidth(),
        ) { contenido() }
    } else {
        Surface(color = Color.White, shape = FormaUx, border = borde ?: FileteUx, modifier = modifier.fillMaxWidth()) {
            contenido()
        }
    }
}

/** Título de sección: corto, en mayúsculas y gris; con una acción opcional a la derecha. */
@Composable
internal fun TituloUx(texto: String, modifier: Modifier = Modifier, accion: String? = null, alTocarAccion: () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(start = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(width = 3.dp, height = 16.dp).background(pe.servicon.sigov.ui.theme.Primario))
        Spacer(Modifier.width(8.dp))
        Text(
            texto,
            style = MaterialTheme.typography.titleMedium,
            color = pe.servicon.sigov.ui.theme.Texto,
            modifier = Modifier.weight(1f),
        )
        if (accion != null) {
            TextButton(onClick = alTocarAccion, contentPadding = PaddingValues(horizontal = 8.dp)) {
                Text(accion, style = MaterialTheme.typography.labelLarge, color = AzulClaro)
            }
        }
    }
}

/** Etiqueta de estado: texto del color sobre su mismo color al 12 %. */
@Composable
internal fun EtiquetaUx(texto: String, color: Color, icono: ImageVector? = null) {
    Surface(color = color.copy(alpha = 0.08f), shape = pe.servicon.sigov.ui.theme.FormasSigov.extraSmall, border = BorderStroke(1.dp, color.copy(alpha = 0.30f))) {
        Row(
            Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            icono?.let { Icon(it, contentDescription = null, tint = color, modifier = Modifier.size(14.dp)) }
            Text(texto, style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
        }
    }
}

/** Icono en un cuadro redondeado con el fondo de su color al 10 %. */
@Composable
internal fun IconoUx(icono: ImageVector, color: Color, tamano: Dp = 44.dp) {
    Box(
        Modifier.size(tamano).background(color.copy(alpha = 0.10f), androidx.compose.foundation.shape.CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icono, contentDescription = null, tint = color, modifier = Modifier.size(tamano * 0.52f))
    }
}

/** La barra fija de abajo con la acción principal de la pantalla. */
@Composable
internal fun BarraDeAccionUx(contenido: @Composable RowScope.() -> Unit) {
    Surface(color = Color.White) {
        Column {
            HorizontalDivider(color = Borde)
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) { contenido() }
        }
    }
}

/** Pestañas segmentadas: rótulo y cuántos hay; la elegida, en blanco. */
@Composable
internal fun PestanasUx(
    opciones: List<Pair<String, Int?>>,
    elegida: Int,
    alElegir: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .fillMaxWidth()
            .background(Borde.copy(alpha = 0.8f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        opciones.forEachIndexed { i, (rotulo, n) ->
            val activa = i == elegida
            Surface(
                onClick = { alElegir(i) },
                color = if (activa) Color.White else Color.Transparent,
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                shadowElevation = if (activa) 1.dp else 0.dp,
                modifier = Modifier.weight(1f).heightIn(min = 44.dp),
            ) {
                Row(
                    Modifier.heightIn(min = 44.dp).padding(horizontal = 6.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        rotulo,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = if (activa) FontWeight.Bold else FontWeight.Medium,
                        color = if (activa) Marca.Azul else TintaSuave,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (n != null) {
                        Spacer(Modifier.width(6.dp))
                        Box(
                            Modifier.background(if (activa) Marca.Azul else TintaSuave.copy(alpha = 0.18f), RoundedCornerShape(50))
                                .padding(horizontal = 7.dp, vertical = 1.dp),
                        ) {
                            Text(
                                if (n > 99) "99+" else "$n",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = if (activa) Color.White else TintaSuave,
                            )
                        }
                    }
                }
            }
        }
    }
}
