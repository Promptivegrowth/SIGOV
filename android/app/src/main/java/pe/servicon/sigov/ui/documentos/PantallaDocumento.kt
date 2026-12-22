package pe.servicon.sigov.ui.documentos

import android.Manifest
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.servicon.sigov.datos.DocumentoDelDia
import pe.servicon.sigov.datos.DocumentosRepositorio
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.ui.evidencia.Disparador
import pe.servicon.sigov.ui.evidencia.VisorDeCamara
import pe.servicon.sigov.ui.componentes.EncabezadoDeApartado
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.Tinta
import pe.servicon.sigov.ui.theme.TintaSuave
import java.io.File
import java.time.LocalDate
import javax.inject.Inject

/**
 * Una página: en la nube (con enlace) o todavía en el teléfono.
 * Ronda 7 (R7-SSO-03): con su toma (original o corrección), su estado y
 * cuándo se tomó y se recibió.
 */
data class Pagina(
    val clientId: String,
    val modelo: Any,
    val enTelefono: Boolean,
    val toma: pe.servicon.sigov.datos.TomaDePagina? = null,
    val tomadaEn: String? = null,
)

data class EstadoDocumento(
    val documento: DocumentoDelDia? = null,
    val paginas: List<Pagina> = emptyList(),
    val cargando: Boolean = true,
    val guardando: Boolean = false,
    val camara: Boolean = false,
    /** Ronda 6 (SSOMA-01): el documento es de una jornada anterior (regularización). */
    val jornadaAnterior: Boolean = false,
    /** La jornada no admite adjuntos del jefe: por qué y quién regulariza. */
    val cerrada: String? = null,
    val aviso: String? = null,
    val error: String? = null,
)

@HiltViewModel
class DocumentoViewModel @Inject constructor(
    private val documentos: DocumentosRepositorio,
    private val sesion: SesionRepositorio,
    private val cola: pe.servicon.sigov.datos.sync.ColaRepositorio,
    guardado: SavedStateHandle,
) : ViewModel() {

    val tipo: String = guardado["tipo"] ?: "ats"
    private val vehiculo: String? = guardado.get<String>("vehiculo")?.takeIf { it.isNotBlank() }
    private val titulo: String? = guardado.get<String>("titulo")?.takeIf { it.isNotBlank() }
    private val fecha: LocalDate = guardado.get<String>("fecha")?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: Peru.hoy()
    private val clave = tipo + "|" + (vehiculo ?: "") + "|" + (titulo ?: "")

    private val _estado = MutableStateFlow(EstadoDocumento())
    val estado: StateFlow<EstadoDocumento> = _estado.asStateFlow()

    init {
        cargar()
        // Ronda 7 (R7-JEF-06): con la pantalla abierta, cuando la cola cambia
        // (la foto terminó de subir) se vuelve a consultar: antes seguía
        // diciendo «1 foto por enviar» hasta salir y volver a entrar
        viewModelScope.launch {
            kotlinx.coroutines.flow.combine(cola.pendientes, cola.conArchivoPendiente) { n, a -> n to a.size }
                .distinctUntilChanged()
                .drop(1)
                .collectLatest {
                    kotlinx.coroutines.delay(700)
                    cargar()
                }
        }
    }

    fun cargar() {
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla() ?: error("Tu usuario no dirige ninguna cuadrilla.")
                val delDia = documentos.delDia(cuadrilla.servicioId, cuadrilla.id, fecha)
                val doc = delDia.firstOrNull { it.clave == clave }
                    ?: DocumentoDelDia(cuadrilla.id, fecha.toString(), tipo, vehiculo, null, titulo)
                // Ronda 6 (SSOMA-01): la jornada es la del documento, no la de hoy.
                // Con el reporte ya validado, el jefe no agrega adjuntos: regulariza SSOMA.
                val hoy = Peru.hoy()
                val cerrada = when {
                    fecha.isAfter(hoy) -> "No se cargan documentos de una jornada futura."
                    delDia.any { it.tipo == "reporte_diario" && it.estado == "validado" } && doc.estado != "observado" ->
                        "La jornada del " + Peru.fechaLarga(fecha).replaceFirstChar { it.lowercase() } + " está cerrada: su reporte diario ya fue validado. " +
                            "La regularización la hace el Encargado SSOMA o el Administrador en SIGOV web (Seguridad › Documentos)."
                    else -> null
                }
                val remotas = doc.documentoId?.let { id ->
                    documentos.paginasConToma(id).map { p ->
                        Pagina(p.pagina.clientId, documentos.enlace(p.pagina.ruta) ?: "", false, p.toma, p.pagina.tomadaEn)
                    }
                } ?: emptyList()
                val locales = documentos.paginasLocales(cuadrilla.id, fecha, clave)
                    .map { f -> Pagina(f.nameWithoutExtension, f, true) }
                _estado.update { it.copy(documento = doc, paginas = remotas + locales, cargando = false, jornadaAnterior = fecha != hoy, cerrada = cerrada) }
            }.onFailure { f -> _estado.update { it.copy(cargando = false, error = f.enCristiano()) } }
        }
    }

    fun abrirCamara(si: Boolean) = _estado.update { it.copy(camara = si) }
    fun avisoVisto() = _estado.update { it.copy(aviso = null, error = null) }
    fun archivoTemporal(): File = documentos.archivoTemporal()

    fun guardarFoto(toma: File) {
        _estado.update { it.copy(guardando = true) }
        viewModelScope.launch {
            runCatching {
                val cuadrilla = sesion.cuadrilla() ?: error("Tu usuario no dirige ninguna cuadrilla.")
                // Que termine aunque el capataz salga de la pantalla en ese
                // segundo: si no, la página podía perderse (SEG-V2-OBS-02)
                kotlinx.coroutines.withContext(kotlinx.coroutines.NonCancellable) {
                    documentos.cargarPagina(cuadrilla.servicioId, cuadrilla.id, fecha, tipo, toma, vehiculo, titulo)
                }
            }.onSuccess {
                _estado.update { it.copy(guardando = false, aviso = "Página guardada. Se enviará al haber señal.") }
                cargar()
            }.onFailure { f -> _estado.update { it.copy(guardando = false, error = f.enCristiano()) } }
        }
    }

    fun quitar(pagina: Pagina) {
        viewModelScope.launch {
            runCatching { documentos.quitarPagina(pagina.clientId) }
                .onSuccess { _estado.update { it.copy(aviso = "Página quitada.") }; cargar() }
                .onFailure { f -> _estado.update { it.copy(error = f.enCristiano()) } }
        }
    }

    fun fallo(m: String) = _estado.update { it.copy(error = m, guardando = false) }
}

/**
 * Un documento del día: la foto del formato físico, una o varias páginas.
 * Elvis: «ingreso a uno de esos apartados y simplemente debo guardar las
 * fotos nada más».
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalPermissionsApi::class)
@Composable
fun PantallaDocumento(
    vm: DocumentoViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    /** Ronda 7 (R7-JEF-05): el reporte diario se corrige en el parte de esa fecha. */
    alAbrirReporte: (String) -> Unit = {},
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }
    val contexto = LocalContext.current
    val permiso = rememberPermissionState(Manifest.permission.CAMERA)
    var ampliada by remember { mutableStateOf<Pagina?>(null) }
    var quitando by remember { mutableStateOf<Pagina?>(null) }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.error ?: estado.aviso)?.let { avisos.showSnackbar(it); vm.avisoVisto() }
    }

    val doc = estado.documento
    val editable = doc?.estado != "conforme" && estado.cerrada == null
    val fechaLarga = doc?.fecha?.let { runCatching { Peru.fechaLarga(LocalDate.parse(it)) }.getOrNull() } ?: ""
    val abrirCamara = {
        if (permiso.status.isGranted) vm.abrirCamara(true) else permiso.launchPermissionRequest()
    }

    // Rediseño UX (12/2026): encabezado blanco compacto como el resto de la
    // app, y la acción principal —tomar la foto del formato— fija abajo, al
    // alcance del pulgar.
    Scaffold(
        containerColor = Fondo,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        snackbarHost = { SnackbarHost(avisos) },
        topBar = {
            EncabezadoDeApartado(
                titulo = doc?.nombre ?: "Documento",
                seccion = fechaLarga,
                alVolver = { if (estado.camara) vm.abrirCamara(false) else alVolver() },
            )
        },
        bottomBar = {
            if (!estado.camara && !estado.cargando && vm.tipo != "reporte_diario") {
                BarraInferiorDeAccion {
                    if (editable) {
                        BotonGrande(
                            texto = when {
                                doc?.estado == "observado" -> "Tomar foto del formato corregido"
                                estado.paginas.isEmpty() -> "Tomar foto del formato"
                                else -> "Agregar otra página"
                            },
                            icono = Icons.Outlined.PhotoCamera,
                            habilitado = !estado.guardando,
                            cargando = estado.guardando,
                            alTocar = abrirCamara,
                        )
                    } else if (estado.cerrada != null) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Icon(Icons.Outlined.Lock, contentDescription = null, tint = Semaforo.Vencido, modifier = Modifier.size(22.dp))
                            Text(estado.cerrada!!, style = MaterialTheme.typography.bodyMedium, color = Semaforo.Vencido)
                        }
                    } else {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Icon(Icons.Outlined.CheckCircle, contentDescription = null, tint = Semaforo.Levantado, modifier = Modifier.size(22.dp))
                            Text(
                                "SSOMA dio este documento por conforme.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = TintaSuave,
                            )
                        }
                    }
                }
            }
        },
    ) { relleno ->
        if (estado.camara && permiso.status.isGranted) {
            Box(Modifier.fillMaxSize().padding(relleno).background(Color.Black)) {
                var disparo by remember { mutableStateOf<ImageCapture?>(null) }
                VisorDeCamara(onListo = { disparo = it })
                pe.servicon.sigov.ui.evidencia.BotonDeFlash(disparo, Modifier.align(Alignment.TopEnd).padding(top = 56.dp, end = 12.dp))
                Text(
                    "Encuadra la hoja completa, sin sombras",
                    color = Color.White,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.align(Alignment.TopCenter).padding(12.dp)
                        .background(Color.Black.copy(alpha = 0.5f), pe.servicon.sigov.ui.theme.FormasSigov.large)
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                )
                Disparador(
                    habilitado = disparo != null && !estado.guardando,
                    guardando = estado.guardando,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 28.dp),
                    alDisparar = {
                        val destino = vm.archivoTemporal()
                        disparo?.takePicture(
                            ImageCapture.OutputFileOptions.Builder(destino).build(),
                            ContextCompat.getMainExecutor(contexto),
                            object : ImageCapture.OnImageSavedCallback {
                                override fun onImageSaved(r: ImageCapture.OutputFileResults) {
                                    vm.guardarFoto(destino)
                                    vm.abrirCamara(false)
                                }
                                override fun onError(e: ImageCaptureException) {
                                    vm.fallo("No se pudo tomar la foto. Vuelve a intentarlo.")
                                }
                            },
                        )
                    },
                )
            }
            return@Scaffold
        }

        Column(
            Modifier.fillMaxSize().padding(relleno).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (estado.cargando) {
                LinearProgressIndicator(Modifier.fillMaxWidth(), color = Marca.Azul)
                return@Column
            }
            // Ronda 7 (R7-JEF-05): el reporte diario no es un formato SSOMA que se
            // fotografía: su observación es del supervisor y se corrige en el parte
            if (vm.tipo == "reporte_diario") {
                TarjetaBlanca {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        doc?.let { EstadoDelDocumento(it) }
                        if (!doc?.observacion.isNullOrBlank()) {
                            CajaDeAviso(
                                titulo = "Observación del supervisor",
                                texto = doc!!.observacion!!,
                                color = Semaforo.Vencido,
                                icono = Icons.Outlined.WarningAmber,
                            )
                        }
                        Text(
                            "El reporte diario se corrige en sus actividades (metrado, nota o fotos) y se vuelve a enviar desde el Reporte Diario.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TintaSuave,
                        )
                    }
                }
                BotonGrande(
                    texto = "Ir al reporte diario",
                    icono = Icons.AutoMirrored.Outlined.ArrowForward,
                    color = Marca.Azul,
                    alTocar = { alAbrirReporte(doc?.fecha ?: Peru.hoy().toString()) },
                )
                return@Column
            }

            // El estado, de un vistazo: etiqueta de color y cuántas páginas hay dónde
            doc?.let { d ->
                TarjetaBlanca {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconoEnCuadro(Icons.Outlined.Description, colorDelEstado(d))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            EstadoDelDocumento(d)
                            // Ronda 7 (R7-JEF-06): los tres estados, contados con lo que de verdad hay
                            ResumenDePaginas(d, estado.paginas)
                        }
                    }
                }
            }

            // Ronda 6 (SSOMA-01): se dice de qué jornada es y que la carga real queda con su fecha
            if (estado.jornadaAnterior && estado.cerrada == null) {
                CajaDeAviso(
                    titulo = "Regularización de la jornada del " + (doc?.fecha?.let { runCatching { Peru.fechaLarga(LocalDate.parse(it)).replaceFirstChar { c -> c.lowercase() } }.getOrNull() } ?: ""),
                    texto = "La foto se registra en esa jornada. La fecha y hora reales de la carga (hoy) quedan guardadas y SSOMA la revisa como siempre.",
                    color = Marca.Azul,
                    icono = Icons.Outlined.History,
                )
            }

            if (doc?.estado == "observado" && !doc.observacion.isNullOrBlank()) {
                CajaDeAviso(
                    titulo = "Observación SSOMA",
                    texto = doc.observacion,
                    pie = "Toma la foto del formato corregido: vuelve a revisión.",
                    color = Marca.Naranja,
                    icono = Icons.Outlined.WarningAmber,
                )
            }

            TituloSeccion(
                if (estado.paginas.isEmpty()) "Fotos del formato"
                // Ronda 7 (R7-SSO-03): con correcciones, las fotos no son páginas distintas
                else if (estado.paginas.any { (it.toma?.toma ?: 0) > 0 || it.toma?.estado == "observada" })
                    "${estado.paginas.size} fotos · original y correcciones"
                else "${estado.paginas.size} ${if (estado.paginas.size == 1) "página" else "páginas"}",
            )
            if (estado.paginas.isEmpty()) {
                // Sin fotos todavía: un marco grande que invita a tomar la primera
                VacioConIcono(
                    icono = Icons.Outlined.AddAPhoto,
                    titulo = "Todavía no hay fotos de este formato.",
                    detalle = if (editable) "Encuadra la hoja completa, sin sombras." else null,
                    alTocar = if (editable && !estado.guardando) abrirCamara else null,
                )
            } else {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(estado.paginas, key = { it.clientId }) { p ->
                        Surface(
                            color = Color.White,
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
                            modifier = Modifier.width(140.dp),
                        ) {
                            Column(Modifier.padding(6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Box {
                                    AsyncImage(
                                        model = p.modelo,
                                        contentDescription = "Página",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxWidth().height(170.dp).clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                                            .background(Color(0xFFE6E8EC)).clickable { ampliada = p },
                                    )
                                    if (p.enTelefono) {
                                        Text(
                                            "Por enviar",
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Color.White,
                                            modifier = Modifier.align(Alignment.BottomStart).padding(6.dp)
                                                .background(Marca.Naranja, RoundedCornerShape(50))
                                                .padding(horizontal = 8.dp, vertical = 2.dp),
                                        )
                                    }
                                    // Ronda 7 (R7-SSO-03): la original observada, la reemplazada y la
                                    // vigente se conservan para la auditoría: no se quitan
                                    if (editable && (p.toma?.estado == null || p.toma.estado == "por_revisar")) {
                                        Box(
                                            Modifier.align(Alignment.TopEnd).size(48.dp)
                                                .clickable { quitando = p },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Box(
                                                Modifier.size(32.dp).clip(pe.servicon.sigov.ui.theme.FormasSigov.large)
                                                    .background(Color.Black.copy(alpha = 0.55f)),
                                                contentAlignment = Alignment.Center,
                                            ) { Icon(Icons.Outlined.Close, contentDescription = "Quitar", tint = Color.White, modifier = Modifier.size(18.dp)) }
                                        }
                                    }
                                }
                                Column(Modifier.padding(horizontal = 2.dp, vertical = 4.dp)) {
                                    RotuloDePagina(p, doc?.estado == "observado" || estado.paginas.any { it.toma?.estado == "observada" })
                                }
                            }
                        }
                    }
                }
                Text(
                    "Toca una foto para verla en grande.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
            }
            Spacer(Modifier.height(8.dp))
        }
    }

    ampliada?.let { p ->
        pe.servicon.sigov.ui.componentes.VisorConZoom(modelo = p.modelo, descripcion = "Página", alCerrar = { ampliada = null })
    }

    quitando?.let { p ->
        AlertDialog(
            onDismissRequest = { quitando = null },
            icon = { Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = Semaforo.Vencido) },
            title = { Text("¿Quitar esta página?") },
            text = { Text("Úsalo si la foto salió borrosa o es de otro formato.") },
            confirmButton = { TextButton(onClick = { vm.quitar(p); quitando = null }) { Text("Quitar", color = Semaforo.Vencido) } },
            dismissButton = { TextButton(onClick = { quitando = null }) { Text("Cancelar") } },
        )
    }
}

/**
 * Ronda 7 (R7-JEF-06): cuántas páginas siguen en el teléfono (por enviar),
 * cuántas ya recibió la nube y esperan la revisión SSOMA, y si SSOMA ya
 * observó o dio conforme. Con dos páginas y una por enviar, dice 1.
 */
@Composable
private fun ResumenDePaginas(doc: DocumentoDelDia, paginas: List<Pagina>) {
    val enTelefono = paginas.count { it.enTelefono }
    val recibidas = paginas.count { !it.enTelefono }
    val porRevisar = paginas.count { !it.enTelefono && (it.toma == null || it.toma.estado == "por_revisar") }
    val lineas = buildList {
        if (enTelefono > 0) add(
            (if (enTelefono == 1) "1 página" else "$enTelefono páginas") +
                " pendiente(s) en el teléfono (por enviar): se envían solas al haber señal." to Marca.Naranja
        )
        if (recibidas > 0) when (doc.estado) {
            "conforme" -> add("Recibido · conforme SSOMA." to Semaforo.Levantado)
            "observado" -> add("Recibido · observado por SSOMA: toma la foto del formato corregido." to Semaforo.Vencido)
            else -> if (porRevisar > 0) add(
                (if (porRevisar == 1) "1 página recibida" else "$porRevisar páginas recibidas") + " · pendiente de revisión SSOMA." to Marca.Azul
            )
        }
    }
    if (lineas.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        lineas.forEach { (t, c) -> Text(t, style = MaterialTheme.typography.bodySmall, color = c) }
    }
}

/**
 * Ronda 7 (R7-SSO-03): qué es cada foto: la original observada, la
 * corrección pendiente de revisión, la vigente o una reemplazada, con la
 * fecha y hora en que se tomó y en que la recibió la nube.
 */
@Composable
private fun RotuloDePagina(p: Pagina, huboObservacion: Boolean) {
    val t = p.toma
    val (texto, color) = when {
        p.enTelefono -> (if (huboObservacion) "Corrección · por enviar" else "En el teléfono · por enviar") to Marca.Naranja
        t == null -> "Recibida" to Marca.Azul
        t.estado == "observada" -> (if (t.toma == 0) "Original observada" else "${t.etiqueta ?: "Corrección"} · observada") to Semaforo.Vencido
        t.estado == "reemplazada" -> "${t.etiqueta ?: "Toma"} · reemplazada" to pe.servicon.sigov.ui.theme.Texto3
        t.estado == "vigente" -> "Vigente · ${t.etiqueta ?: ""}".trimEnd(' ', '·') to Semaforo.Levantado
        else -> (if (t.toma == 0) "Original · pendiente de revisión" else "Corrección · pendiente de revisión") to Marca.Azul
    }
    Text(texto, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = color)
    val tomada = (t?.tomadaEn ?: p.tomadaEn)?.let(::fechaHoraLima)
    val recibida = t?.recibidaEn?.let(::fechaHoraLima)
    tomada?.let { Text("Tomada $it", style = MaterialTheme.typography.labelMedium, color = TintaSuave) }
    recibida?.let { Text("Recibida $it", style = MaterialTheme.typography.labelMedium, color = TintaSuave) }
    t?.motivo?.takeIf { it.isNotBlank() && t.estado == "observada" }?.let {
        Text("Motivo: $it", style = MaterialTheme.typography.labelMedium, color = Semaforo.Vencido, maxLines = 3, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
    }
}

/** «09/12 18:40», en hora de Lima, de una marca ISO de la nube. */
private fun fechaHoraLima(iso: String): String? = runCatching {
    java.time.OffsetDateTime.parse(iso).atZoneSameInstant(Peru.zona)
        .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
}.getOrNull()

@Composable
fun EstadoDelDocumento(doc: DocumentoDelDia) {
    EtiquetaColor(doc.estadoLegible, colorDelEstado(doc))
}

fun colorDelEstado(doc: DocumentoDelDia): Color = when {
    doc.falta -> Semaforo.Vencido
    doc.porEnviar > 0 -> Marca.Naranja
    doc.estado in setOf("conforme", "validado") -> Semaforo.Levantado
    doc.estado in setOf("pendiente_revision", "subsanado", "enviado") -> Marca.Azul
    doc.estado == "borrador" -> Semaforo.PorVencer
    else -> pe.servicon.sigov.ui.theme.Texto3
}

/**
 * El acceso a la foto del formato desde su apartado: lo principal es la foto
 * del papel; el formulario digital queda como opción.
 *
 * Rediseño UX (12/2026): tarjeta blanca con el estado en una etiqueta de
 * color y un botón verde grande «Tomar foto» —la acción protagonista—. Con
 * [estado] nulo se usa [detalle] como texto de apoyo.
 */
@Composable
fun AccesoAFoto(
    titulo: String,
    detalle: String,
    alTocar: () -> Unit,
    estado: String? = null,
    colorEstado: Color = TintaSuave,
    accion: String = "Tomar foto",
    icono: ImageVector = Icons.Outlined.Description,
) {
    TarjetaBlanca(alTocar = alTocar) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoEnCuadro(icono, if (estado != null) colorEstado else Marca.VerdeBandera)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(titulo, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Tinta)
                    if (estado != null) EtiquetaColor(estado, colorEstado)
                    Text(detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave)
                }
            }
            BotonGrande(
                texto = accion,
                icono = Icons.Outlined.PhotoCamera,
                alTocar = alTocar,
                alto = 48.dp,
            )
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────
// Rediseño UX (12/2026): piezas de presentación compartidas por los
// apartados de SSOMA, la galería, los avisos y la sincronización. Solo
// dibujan; no guardan ni deciden nada.
// ─────────────────────────────────────────────────────────────────────────

private val FormaTarjeta = pe.servicon.sigov.ui.theme.FormasSigov.medium

/** La tarjeta blanca del rediseño, sobre el fondo gris claro. */
@Composable
fun TarjetaBlanca(
    modifier: Modifier = Modifier,
    alTocar: (() -> Unit)? = null,
    borde: Color? = null,
    contenido: @Composable () -> Unit,
) {
    // Sin sombra: la separación la hace el filete de 1 px, como en la web
    val trazo = androidx.compose.foundation.BorderStroke(if (borde != null) 1.5.dp else 1.dp, borde ?: pe.servicon.sigov.ui.theme.Borde)
    if (alTocar != null) {
        Surface(
            onClick = alTocar,
            color = Color.White,
            shape = FormaTarjeta,
            border = trazo,
            modifier = modifier.fillMaxWidth(),
        ) { contenido() }
    } else {
        Surface(
            color = Color.White,
            shape = FormaTarjeta,
            border = trazo,
            modifier = modifier.fillMaxWidth(),
        ) { contenido() }
    }
}

/** El título de una sección: en mayúsculas, pequeño y gris. */
@Composable
fun TituloSeccion(texto: String, modifier: Modifier = Modifier, accion: (@Composable () -> Unit)? = null) {
    Row(modifier.fillMaxWidth().padding(start = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(width = 3.dp, height = 16.dp).background(pe.servicon.sigov.ui.theme.Primario))
        Spacer(Modifier.width(8.dp))
        Text(
            texto,
            style = MaterialTheme.typography.titleMedium,
            color = pe.servicon.sigov.ui.theme.Texto,
            modifier = Modifier.weight(1f),
        )
        accion?.invoke()
    }
}

/** Una etiqueta de estado: el texto en su color sobre ese color al 12 %. */
@Composable
fun EtiquetaColor(texto: String, color: Color, modifier: Modifier = Modifier) {
    Surface(color = color.copy(alpha = 0.12f), shape = RoundedCornerShape(50), modifier = modifier) {
        Text(
            texto,
            style = MaterialTheme.typography.labelMedium,
            color = color,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
        )
    }
}

/** El icono en su cuadro redondeado de color suave. */
@Composable
fun IconoEnCuadro(icono: ImageVector, color: Color, tamano: Dp = 44.dp, modifier: Modifier = Modifier) {
    Box(
        modifier.size(tamano).background(color.copy(alpha = 0.12f), pe.servicon.sigov.ui.theme.FormasSigov.medium),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icono, contentDescription = null, tint = color, modifier = Modifier.size(tamano * 0.52f))
    }
}

/** El botón principal relleno, ancho completo. */
@Composable
fun BotonGrande(
    texto: String,
    alTocar: () -> Unit,
    modifier: Modifier = Modifier,
    icono: ImageVector? = null,
    color: Color = Marca.Azul,
    habilitado: Boolean = true,
    cargando: Boolean = false,
    alto: Dp = 52.dp,
) {
    Button(
        onClick = alTocar,
        enabled = habilitado,
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = Color.White),
        modifier = modifier.fillMaxWidth().height(alto),
    ) {
        if (cargando) {
            CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = Color.White)
            Spacer(Modifier.width(10.dp))
        } else if (icono != null) {
            Icon(icono, contentDescription = null, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(10.dp))
        }
        Text(texto, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
    }
}

/** La barra blanca fija abajo que lleva la acción principal. */
@Composable
fun BarraInferiorDeAccion(contenido: @Composable ColumnScope.() -> Unit) {
    Surface(color = Color.White, shadowElevation = 8.dp) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            content = contenido,
        )
    }
}

/** Un aviso con icono, título y texto, sobre el color al 10 %. */
@Composable
fun CajaDeAviso(
    texto: String,
    color: Color,
    modifier: Modifier = Modifier,
    titulo: String? = null,
    pie: String? = null,
    icono: ImageVector = Icons.Outlined.Info,
) {
    Row(
        modifier.fillMaxWidth()
            .background(color.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icono, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            titulo?.let { Text(it, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = color) }
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = if (titulo != null) Tinta else color)
            pie?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = TintaSuave) }
        }
    }
}

/** El estado vacío: un icono grande, una frase y, si se puede, una acción. */
@Composable
fun VacioConIcono(
    icono: ImageVector,
    titulo: String,
    modifier: Modifier = Modifier,
    detalle: String? = null,
    alTocar: (() -> Unit)? = null,
) {
    TarjetaBlanca(modifier = modifier, alTocar = alTocar) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 28.dp, horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            IconoEnCuadro(icono, if (alTocar != null) Marca.VerdeBandera else TintaSuave, 64.dp)
            Text(titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = Tinta, textAlign = TextAlign.Center)
            detalle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = TintaSuave, textAlign = TextAlign.Center) }
        }
    }
}
