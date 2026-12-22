package pe.servicon.sigov.ui.evidencia

import android.Manifest
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.datos.local.EvidenciaLocal
import pe.servicon.sigov.datos.EvidenciaEnGaleria
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FlashAuto
import androidx.compose.material.icons.outlined.FlashOff
import androidx.compose.material.icons.outlined.FlashOn
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.BrandingWatermark
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material.icons.outlined.GpsOff
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Photo
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberMultiplePermissionsState
import pe.servicon.sigov.datos.Fase
import pe.servicon.sigov.datos.FechaEditada
import pe.servicon.sigov.datos.Peru
import androidx.compose.material.icons.outlined.EditCalendar
import androidx.compose.material.icons.outlined.Restore
import androidx.compose.material.icons.outlined.ScreenRotation
import androidx.compose.ui.text.style.TextAlign
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import pe.servicon.sigov.datos.Sello
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.SuperficieOscura
import pe.servicon.sigov.ui.theme.NaranjaOscuro
import java.io.File

/**
 * La cámara de evidencias.
 *
 * Disparar tiene que ser una sola acción: el capataz está parado en la berma,
 * con casco y guantes. Lo que la foto necesita para valer —posición, fecha,
 * tramo y actividad— la app lo pone sola.
 *
 * El visor es el protagonista (rediseño 22/12): ocupa toda la pantalla y los
 * controles van encima, sobre un degradado. Los ajustes del sello se pliegan
 * en un chip y las fotos tomadas se revisan desde la miniatura.
 */
@OptIn(ExperimentalPermissionsApi::class, ExperimentalMaterial3Api::class)
@Composable
fun PantallaCamara(
    registroClientId: String,
    /** La fase con que se abre: desde la ficha PCI se llega con la foto ya elegida. */
    faseInicial: Fase? = null,
    vm: CamaraViewModel = hiltViewModel(),
    alVolver: () -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }
    val contexto = LocalContext.current

    LaunchedEffect(registroClientId) { vm.abrir(registroClientId, faseInicial) }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.aviso ?: estado.error)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    val permisos = rememberMultiplePermissionsState(
        listOf(Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION)
    )
    LaunchedEffect(Unit) {
        if (!permisos.allPermissionsGranted) permisos.launchMultiplePermissionRequest()
    }
    val hayCamara = permisos.permissions
        .first { it.permission == Manifest.permission.CAMERA }.status.isGranted

    LaunchedEffect(permisos.allPermissionsGranted) {
        if (permisos.allPermissionsGranted) vm.buscarPosicion()
    }

    var disparo by remember { mutableStateOf<ImageCapture?>(null) }
    // Solo fotos horizontales (Elvis, P9; COVINCA observa las verticales). La
    // pantalla está fija en vertical, así que el giro del celular se lee del
    // sensor y se le pasa a la cámara.
    val giro by rememberGiroDelEquipo()
    LaunchedEffect(giro, disparo) { disparo?.targetRotation = giro }
    val horizontal = giro == android.view.Surface.ROTATION_90 || giro == android.view.Surface.ROTATION_270

    // Lo que se ve en pantalla, derivado del estado (sin tocar el ViewModel)
    val coordenadas = estado.punto?.let {
        "%.5f, %.5f  ±%.0f m".format(it.latitud, it.longitud, it.precision)
    }
    val conFoto = estado.evidencias.map { it.fase }.toSet()
    val esPci = estado.registro?.pciItemId != null
    val contador = when {
        estado.evidencias.isEmpty() -> null
        esPci -> "${estado.fases.count { it.valor in conFoto }}/${estado.fases.size}"
        else -> "${estado.evidencias.size}"
    }

    var hojaDelSello by remember { mutableStateOf(false) }
    var hojaDeFotos by remember { mutableStateOf(false) }
    // La foto que se tocó en la revisión, para verla, ampliarla o quitarla
    var abierta by remember { mutableStateOf<EvidenciaLocal?>(null) }

    Box(Modifier.fillMaxSize().background(Color.Black)) {

        if (hayCamara) {
            VisorDeCamara(onListo = { disparo = it })
        } else {
            Column(
                Modifier.fillMaxSize().padding(32.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    "La cámara necesita tu permiso",
                    style = MaterialTheme.typography.titleMedium,
                    color = Color.White,
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "Sin foto sellada la actividad no queda sustentada.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.7f),
                )
                Spacer(Modifier.height(16.dp))
                Button(shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, onClick = { permisos.launchMultiplePermissionRequest() }) {
                    Text("Dar permiso")
                }
            }
        }

        // ── Arriba: volver, qué se fotografía y el flash, sobre el visor ──
        Column(
            Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.75f), Color.Transparent)))
                .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val registro = estado.registro
            Cabecera(
                titulo = registro?.actividadNombre ?: "Evidencia fotográfica",
                detalle = registro?.let { r ->
                    listOfNotNull(
                        r.pciCodigo?.let { if (it.trim().startsWith("PCI", ignoreCase = true)) it.trim() else "PCI $it" },
                        Progresiva.rango(r.progresivaInicio, r.progresivaFin),
                        r.tramoNombre,
                    ).joinToString(" · ").ifBlank { null }
                },
                alVolver = alVolver,
                flash = { if (hayCamara) BotonDeFlash(disparo, Modifier.heightIn(min = 48.dp), compacto = true) },
            )
            if (hayCamara && !horizontal) AvisoDeGirarCompacto()
        }

        // ── Abajo: fase, sello y la fila del disparador, sobre un degradado ──
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(
                    Brush.verticalGradient(
                        listOf(Color.Transparent, Color.Black.copy(alpha = 0.6f), Color.Black.copy(alpha = 0.9f))
                    )
                )
                .padding(top = 36.dp, bottom = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            SelectorDeFase(
                fases = estado.fases,
                fase = estado.fase,
                conFoto = conFoto,
                alCambiarFase = vm::cambiarFase,
            )

            ChipDelSello(
                conMarca = estado.conMarcaDeAgua,
                selloActivo = estado.sello.activo,
                fechaEditada = estado.fechaEditada,
                buscando = estado.buscandoGps,
                precision = estado.punto?.let { "±%.0f m".format(it.precision) },
                alTocar = { hojaDelSello = true },
            )

            Row(
                Modifier.fillMaxWidth().padding(horizontal = 28.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    MiniaturaDeFotos(
                        ultima = estado.evidencias.lastOrNull(),
                        contador = contador,
                        alAbrir = { hojaDeFotos = true },
                    )
                }

                if (hayCamara) {
                    Disparador(
                        habilitado = disparo != null && !estado.guardando && horizontal,
                        guardando = estado.guardando,
                        alDisparar = {
                            val destino = vm.archivoTemporal()
                            disparo?.takePicture(
                                ImageCapture.OutputFileOptions.Builder(destino).build(),
                                ContextCompat.getMainExecutor(contexto),
                                object : ImageCapture.OnImageSavedCallback {
                                    override fun onImageSaved(r: ImageCapture.OutputFileResults) {
                                        vm.sellar(destino)
                                    }

                                    override fun onError(e: ImageCaptureException) {
                                        vm.fallo("No se pudo tomar la foto. Vuelve a intentarlo.")
                                    }
                                },
                            )
                        },
                    )
                } else {
                    Spacer(Modifier.size(78.dp))
                }

                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                    if (hayCamara) {
                        // Una foto que ya existe: de otro celular o para subsanar
                        // (OBS 2, CASO 9). Se elige la etapa antes de guardarla.
                        BotonDeGaleria(
                            destino = { vm.archivoTemporal() },
                            alElegir = { vm.sellar(it) },
                            modifier = Modifier.size(56.dp),
                            extra = {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    estado.fases.forEach { f ->
                                        androidx.compose.material3.FilterChip(
                                            selected = estado.fase == f, onClick = { vm.cambiarFase(f) },
                                            label = { Text(f.etiqueta) },
                                        )
                                    }
                                }
                            },
                        )
                    }
                }
            }
        }

        SnackbarHost(
            avisos,
            Modifier.align(Alignment.TopCenter).padding(top = 76.dp),
        )
    }

    if (hojaDelSello) {
        HojaDelSello(
            estado = estado,
            coordenadas = coordenadas,
            alAlternarMarca = vm::alternarMarca,
            alEditarFecha = vm::editarFecha,
            alUsarHoraReal = vm::usarHoraReal,
            alCerrar = { hojaDelSello = false },
        )
    }

    if (hojaDeFotos) {
        HojaDeFotos(
            fotos = estado.evidencias,
            resumen = when {
                esPci -> "${estado.fases.count { it.valor in conFoto }} de ${estado.fases.size} etapas"
                estado.evidencias.size == 1 -> "1 foto"
                else -> "${estado.evidencias.size} fotos"
            },
            alAbrir = { abierta = it },
            alCerrar = { hojaDeFotos = false },
        )
    }

    abierta?.let { foto ->
        VisorDeFoto(
            foto = paraElVisor(foto, estado.registro),
            alCerrar = { abierta = null },
            alEliminar = { vm.eliminar(foto); abierta = null },
        )
    }
}

/** La fila de arriba: volver, el ítem con su progresiva y el flash. */
@Composable
private fun Cabecera(
    titulo: String,
    detalle: String?,
    alVolver: () -> Unit,
    flash: @Composable () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Surface(
            onClick = alVolver,
            shape = CircleShape,
            color = Color.Black.copy(alpha = 0.55f),
            contentColor = Color.White,
            modifier = Modifier.size(48.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Volver")
            }
        }
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
            detalle?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.85f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                )
            }
        }
        flash()
    }
}

/** «Gira el celular», discreto: una píldora arriba en vez de tapar el centro. */
@Composable
private fun AvisoDeGirarCompacto() {
    Row(
        Modifier
            .background(Color.Black.copy(alpha = 0.65f), pe.servicon.sigov.ui.theme.FormasSigov.large)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Outlined.ScreenRotation, contentDescription = null, tint = Marca.NaranjaLogo, modifier = Modifier.size(20.dp))
        Text(
            "Gira el celular · las fotos van en horizontal",
            style = MaterialTheme.typography.labelLarge,
            color = Color.White,
        )
    }
}

/**
 * Las fases como una píldora segmentada. Cada botón mide lo que su palabra:
 * con la letra del teléfono agrandada, «Después» no se corta (OBS-22); si no
 * caben todos, la fila se desliza. La fase que ya tiene foto lleva su check.
 */
@Composable
private fun SelectorDeFase(
    fases: List<Fase>,
    fase: Fase,
    conFoto: Set<String>,
    alCambiarFase: (Fase) -> Unit,
) {
    Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
        Row(
            Modifier
                .horizontalScroll(rememberScrollState())
                .background(Color.Black.copy(alpha = 0.55f), RoundedCornerShape(28.dp))
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            fases.forEach { opcion ->
                val elegida = opcion == fase
                Surface(
                    onClick = { alCambiarFase(opcion) },
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
                    color = if (elegida) Color.White else Color.Transparent,
                    contentColor = if (elegida) Marca.Azul else Color.White,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Row(
                        Modifier.padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (opcion.valor in conFoto) {
                            Icon(
                                Icons.Outlined.Check,
                                contentDescription = "Con foto",
                                tint = if (elegida) Marca.VerdeBandera else Marca.Verde,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        Text(
                            opcion.etiqueta,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = if (elegida) FontWeight.Bold else FontWeight.Normal,
                            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                            softWrap = false,
                        )
                    }
                }
            }
        }
    }
}

/** El sello y el GPS en una línea; al tocarlo se abren sus ajustes. */
@Composable
private fun ChipDelSello(
    conMarca: Boolean,
    selloActivo: Boolean,
    fechaEditada: FechaEditada?,
    buscando: Boolean,
    precision: String?,
    alTocar: () -> Unit,
) {
    val momento = relojDelSello(fechaEditada)
    val imprime = conMarca && selloActivo
    Surface(
        onClick = alTocar,
        shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
        color = Color.Black.copy(alpha = 0.6f),
        contentColor = Color.White,
        modifier = Modifier.heightIn(min = 48.dp).padding(horizontal = 12.dp),
    ) {
        Row(
            Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                Icons.Outlined.BrandingWatermark,
                contentDescription = null,
                tint = if (imprime && fechaEditada != null) Marca.NaranjaLogo else Color.White,
                modifier = Modifier.size(18.dp),
            )
            Text(
                when {
                    !selloActivo -> "Sello desactivado"
                    !conMarca -> "Sin sello"
                    else -> "Sello: " + momento.format(DateTimeFormatter.ofPattern("dd/MM HH:mm"))
                },
                style = MaterialTheme.typography.labelLarge,
                color = if (imprime && fechaEditada != null) Marca.NaranjaLogo else Color.White,
                maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            )
            Text("·", color = Color.White.copy(alpha = 0.7f))
            when {
                buscando -> {
                    CircularProgressIndicator(Modifier.size(12.dp), strokeWidth = 2.dp, color = Marca.Verde)
                    Text("GPS…", style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                }
                precision != null ->
                    Text("GPS $precision", style = MaterialTheme.typography.labelLarge, color = Marca.Verde, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                else ->
                    Text("Sin GPS", style = MaterialTheme.typography.labelLarge, color = Marca.NaranjaLogo, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
            }
            Icon(Icons.Outlined.ExpandLess, contentDescription = "Ajustes del sello", modifier = Modifier.size(20.dp))
        }
    }
}

/** La última foto tomada, con cuántas van; al tocarla se revisan todas. */
@Composable
private fun MiniaturaDeFotos(ultima: EvidenciaLocal?, contador: String?, alAbrir: () -> Unit) {
    Box(Modifier.size(64.dp)) {
        Surface(
            onClick = alAbrir,
            enabled = ultima != null,
            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
            color = Color.White.copy(alpha = 0.12f),
            border = BorderStroke(2.dp, Color.White.copy(alpha = if (ultima != null) 1f else 0.4f)),
            modifier = Modifier.size(56.dp).align(Alignment.BottomStart),
        ) {
            if (ultima != null) {
                AsyncImage(
                    model = File(ultima.rutaLocal),
                    contentDescription = "Ver las fotos tomadas",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Photo, contentDescription = "Aún no hay fotos", tint = Color.White.copy(alpha = 0.5f))
                }
            }
        }
        contador?.let {
            Text(
                it,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = Color.White,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .background(Marca.VerdeBandera, pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .padding(horizontal = 6.dp, vertical = 1.dp),
            )
        }
    }
}

/**
 * Los ajustes del sello, plegados: lo que va a quedar impreso, el interruptor
 * para imprimirlo y, en PCI, la fecha editable (Elvis, P24).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaDelSello(
    estado: EstadoCamara,
    coordenadas: String?,
    alAlternarMarca: () -> Unit,
    alEditarFecha: (LocalDateTime) -> Unit,
    alUsarHoraReal: () -> Unit,
    alCerrar: () -> Unit,
) {
    val hoja = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val alcance = rememberCoroutineScope()
    ModalBottomSheet(onDismissRequest = alCerrar, sheetState = hoja) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Sello de la foto", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)

            // Lo que va a quedar impreso, donde va a quedar: abajo a la derecha
            Box(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 140.dp)
                    .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .background(Brush.verticalGradient(listOf(Color(0xFF5B7A99), Color(0xFF2E333B)))),
            ) {
                SelloEnVivo(
                    buscando = estado.buscandoGps,
                    coordenadas = coordenadas,
                    modifier = Modifier.align(Alignment.TopStart).padding(10.dp),
                )
                if (estado.conMarcaDeAgua && estado.sello.activo) {
                    SelloPrevio(
                        fechaEditada = estado.fechaEditada,
                        extras = estado.sello.extras,
                        modifier = Modifier.align(Alignment.BottomEnd).padding(10.dp),
                    )
                } else {
                    Text(
                        "La foto se guardará sin el sello impreso",
                        style = MaterialTheme.typography.labelLarge,
                        color = Color.White,
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(10.dp)
                            .background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(6.dp))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }

            Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(
                    Icons.Outlined.BrandingWatermark,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(22.dp),
                )
                Column(Modifier.weight(1f)) {
                    Text("Imprimir el sello sobre la foto", style = MaterialTheme.typography.bodyLarge)
                    Text(
                        // Lo que lleva el sello lo decide el contrato, así que
                        // este texto no puede estar cableado: diría una cosa
                        // mientras la foto sale con otra.
                        resumenDelSello(estado.sello),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = estado.conMarcaDeAgua,
                    onCheckedChange = { alAlternarMarca() },
                    colors = SwitchDefaults.colors(checkedTrackColor = Marca.VerdeBandera),
                )
            }

            // Corregir la fecha del sello solo en fotos de PCI (Elvis, P24)
            if (estado.registro?.pciItemId != null) {
                HorizontalDivider()
                FechaDelSello(
                    editada = estado.fechaEditada,
                    alEditar = alEditarFecha,
                    alUsarHoraReal = alUsarHoraReal,
                )
            }

            Row(
                Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surfaceVariant, pe.servicon.sigov.ui.theme.FormasSigov.medium)
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Outlined.Info, contentDescription = null, tint = Marca.Azul, modifier = Modifier.size(20.dp))
                Text(
                    "Qué datos lleva el sello se elige en Configuración y vale para todas las cámaras de la app.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Button(shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, 
                onClick = { alcance.launch { hoja.hide() }.invokeOnCompletion { alCerrar() } },
                colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul, contentColor = Color.White),
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text("Listo") }
        }
    }
}

/**
 * Las fotos tomadas para esta actividad, en grande. Al tocar una se abre el
 * visor, donde se amplía o se quita (OBS-21).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaDeFotos(
    fotos: List<EvidenciaLocal>,
    resumen: String,
    alAbrir: (EvidenciaLocal) -> Unit,
    alCerrar: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = alCerrar,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = SuperficieOscura,
        contentColor = Color.White,
    ) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "Fotos tomadas",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    resumen,
                    style = MaterialTheme.typography.labelLarge,
                    color = Color.White,
                    modifier = Modifier
                        .background(Marca.VerdeBandera.copy(alpha = 0.35f), pe.servicon.sigov.ui.theme.FormasSigov.large)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
            Text(
                "Toca una foto para verla en grande, ampliarla o quitarla.",
                style = MaterialTheme.typography.bodySmall,
                color = Color.White.copy(alpha = 0.75f),
            )
            if (fotos.isEmpty()) {
                Text("Aún no hay fotos de esta actividad.", style = MaterialTheme.typography.bodyMedium)
            } else {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    modifier = Modifier.fillMaxWidth().heightIn(max = 560.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // La más reciente primero
                    items(fotos.asReversed(), key = { it.clientId }) { foto ->
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .aspectRatio(4f / 3f)
                                .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                                .background(Color.Black)
                                .clickable { alAbrir(foto) },
                        ) {
                            AsyncImage(
                                model = File(foto.rutaLocal),
                                contentDescription = foto.fase,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                            Text(
                                Fase.entries.firstOrNull { it.valor == foto.fase }?.etiqueta ?: foto.fase,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(6.dp)
                                    .background(Marca.Azul.copy(alpha = 0.9f), RoundedCornerShape(8.dp))
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                            Text(
                                listOfNotNull(
                                    LocalDateTime.ofInstant(Instant.ofEpochMilli(foto.tomadaEn), Peru.zona)
                                        .format(DateTimeFormatter.ofPattern("HH:mm")),
                                    foto.precision.takeIf { it > 0 }?.let { "±%.0f m".format(it) },
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White,
                                modifier = Modifier
                                    .align(Alignment.BottomEnd)
                                    .padding(6.dp)
                                    .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(8.dp))
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

/** El visor. Se ata al ciclo de vida para que la cámara se suelte al salir. */
@Composable
internal fun VisorDeCamara(onListo: (ImageCapture) -> Unit) {
    val flash by modoDeFlash
    val contexto = LocalContext.current
    val dueno = LocalLifecycleOwner.current

    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            // Lo que se ve es lo que sale (Elvis, 22/10: la foto traía más a
            // los costados que el visor). La vista previa es 4:3 como la toma
            // y se muestra entera, sin recortarla para llenar la pantalla.
            val vista = PreviewView(ctx).apply {
                scaleType = PreviewView.ScaleType.FIT_CENTER
            }
            val proveedorFuturo = ProcessCameraProvider.getInstance(ctx)
            proveedorFuturo.addListener({
                val proveedor = proveedorFuturo.get()
                val cuatroTercios = androidx.camera.core.resolutionselector.ResolutionSelector.Builder()
                    .setAspectRatioStrategy(
                        androidx.camera.core.resolutionselector.AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY
                    )
                    .build()
                val vistaPrevia = Preview.Builder().setResolutionSelector(cuatroTercios).build()
                    .also { it.setSurfaceProvider(vista.surfaceProvider) }
                // La toma en la mayor resolución 4:3 del equipo: de ahí sale
                // el original 4080 × 3060 que pide COVINCA (OBS-23)
                val captura = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .setResolutionSelector(
                        androidx.camera.core.resolutionselector.ResolutionSelector.Builder()
                            .setAspectRatioStrategy(
                                androidx.camera.core.resolutionselector.AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY
                            )
                            .setResolutionStrategy(
                                androidx.camera.core.resolutionselector.ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY
                            )
                            .build()
                    )
                    .setJpegQuality(95)
                    // El flash que eligió el capataz (REV3-OBS-02)
                    .setFlashMode(flash)
                    .build()
                runCatching {
                    proveedor.unbindAll()
                    // El mismo encuadre para la vista previa y la toma
                    val grupo = androidx.camera.core.UseCaseGroup.Builder()
                        .addUseCase(vistaPrevia)
                        .addUseCase(captura)
                        .apply { vista.viewPort?.let { setViewPort(it) } }
                        .build()
                    proveedor.bindToLifecycle(dueno, CameraSelector.DEFAULT_BACK_CAMERA, grupo)
                    onListo(captura)
                }
            }, ContextCompat.getMainExecutor(ctx))
            vista
        },
    )
}

/** Lo que va a quedar impreso en la foto, visible antes de disparar. */
@Composable
internal fun SelloEnVivo(buscando: Boolean, coordenadas: String?, modifier: Modifier = Modifier) {
    Surface(
        color = Color.Black.copy(alpha = 0.55f),
        shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
        modifier = modifier,
    ) {
        Row(
            Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            when {
                buscando -> {
                    CircularProgressIndicator(
                        Modifier.size(15.dp),
                        strokeWidth = 2.dp,
                        color = Marca.Verde,
                    )
                    Text("Buscando posición…", color = Color.White, style = MaterialTheme.typography.bodySmall)
                }

                coordenadas != null -> {
                    Icon(
                        Icons.Outlined.GpsFixed,
                        contentDescription = null,
                        tint = Marca.Verde,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(coordenadas, color = Color.White, style = MaterialTheme.typography.bodySmall)
                }

                else -> {
                    Icon(
                        Icons.Outlined.GpsOff,
                        contentDescription = null,
                        tint = Marca.NaranjaLogo,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        "Sin GPS · la foto se guarda igual",
                        color = Color.White,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

/**
 * Cómo está girado el celular, en los valores que entiende la cámara. La
 * actividad está fija en vertical, así que se lee del sensor de orientación.
 */
@Composable
internal fun rememberGiroDelEquipo(): State<Int> {
    val contexto = LocalContext.current
    val giro = remember { mutableIntStateOf(android.view.Surface.ROTATION_0) }
    DisposableEffect(Unit) {
        val oyente = object : android.view.OrientationEventListener(contexto) {
            override fun onOrientationChanged(grados: Int) {
                if (grados == ORIENTATION_UNKNOWN) return
                giro.intValue = when (grados) {
                    in 60 until 120 -> android.view.Surface.ROTATION_270
                    in 150 until 210 -> android.view.Surface.ROTATION_180
                    in 240 until 300 -> android.view.Surface.ROTATION_90
                    in 0 until 30, in 330..360 -> android.view.Surface.ROTATION_0
                    else -> giro.intValue   // en la diagonal, se queda como estaba
                }
            }
        }
        if (oyente.canDetectOrientation()) oyente.enable() else giro.intValue = android.view.Surface.ROTATION_90
        onDispose { oyente.disable() }
    }
    return giro
}

/** Mientras el celular esté vertical, no se dispara: se pide girarlo. */
@Composable
internal fun AvisoDeGirar(modifier: Modifier = Modifier) {
    Column(
        modifier
            .background(Color.Black.copy(alpha = 0.65f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(horizontal = 20.dp, vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(Icons.Outlined.ScreenRotation, contentDescription = null, tint = Color.White, modifier = Modifier.size(36.dp))
        Spacer(Modifier.height(6.dp))
        Text("Gira el celular", style = MaterialTheme.typography.titleMedium, color = Color.White, fontWeight = FontWeight.Bold)
        Text("Las fotos van en horizontal", style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.85f))
    }
}

@Composable
internal fun Disparador(
    habilitado: Boolean,
    guardando: Boolean,
    modifier: Modifier = Modifier,
    alDisparar: () -> Unit,
) {
    Surface(
        onClick = alDisparar,
        enabled = habilitado,
        shape = CircleShape,
        color = if (habilitado) Color.White else Color.White.copy(alpha = 0.4f),
        modifier = modifier.size(78.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            if (guardando) {
                CircularProgressIndicator(Modifier.size(28.dp), color = Marca.Azul, strokeWidth = 3.dp)
            } else {
                Box(
                    Modifier
                        .size(62.dp)
                        .clip(CircleShape)
                        .background(Marca.Verde),
                )
            }
        }
    }
}

/** Qué campos lleva el sello, dicho en una línea. */
private fun resumenDelSello(sello: Sello): String {
    if (!sello.activo) return "Desactivado para este contrato"
    val extras = sello.extras
    return when (extras.size) {
        0 -> "Fecha y hora · lo demás se cambia en Configuración"
        else -> "Fecha y hora, " + extras.joinToString(", ")
    }
}

/** El reloj del sello: avanza solo, para que la vista previa no mienta. */
@Composable
private fun relojDelSello(editada: FechaEditada?): LocalDateTime {
    var ahora by remember { mutableStateOf(Instant.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(1_000)
            ahora = Instant.now()
        }
    }
    return editada?.let { it.momento.plusSeconds(java.time.Duration.between(it.editadaEn, ahora).seconds) }
        ?: LocalDateTime.ofInstant(ahora, Peru.zona)
}

/** La fecha y hora tal como saldrán, abajo a la derecha de la foto. */
@Composable
internal fun SelloPrevio(fechaEditada: FechaEditada?, extras: List<String>, modifier: Modifier = Modifier) {
    val momento = relojDelSello(fechaEditada)
    Column(modifier, horizontalAlignment = Alignment.End) {
        if (extras.isNotEmpty()) {
            Text(
                "+ " + extras.joinToString(", "),
                style = MaterialTheme.typography.labelSmall,
                color = Color.White.copy(alpha = 0.85f),
                textAlign = TextAlign.End,
                modifier = Modifier.background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(6.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
            Spacer(Modifier.height(4.dp))
        }
        Text(
            Peru.sello(momento),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = if (fechaEditada != null) Marca.NaranjaLogo else Color.White,
            modifier = Modifier.background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(6.dp))
                .padding(horizontal = 8.dp, vertical = 2.dp),
        )
    }
}

/**
 * La fecha y hora del sello, editable antes de la toma y sin pedir motivo
 * (Elvis: «simplemente que aparezca editar y coloque la fecha y la hora»).
 * Editada se ve en naranja, para que nadie la deje puesta sin darse cuenta.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FechaDelSello(
    editada: FechaEditada?,
    alEditar: (LocalDateTime) -> Unit,
    alUsarHoraReal: () -> Unit,
) {
    val momento = relojDelSello(editada)
    var paso by remember { mutableStateOf(0) }          // 0 nada · 1 fecha · 2 hora
    var dia by remember { mutableStateOf<LocalDate?>(null) }

    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            Icons.Outlined.EditCalendar,
            contentDescription = null,
            tint = if (editada != null) NaranjaOscuro else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(22.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(
                if (editada != null) "Fecha del sello editada" else "Fecha y hora del sello",
                style = MaterialTheme.typography.bodyLarge,
                color = if (editada != null) NaranjaOscuro else MaterialTheme.colorScheme.onSurface,
            )
            Text(
                Peru.sello(momento) + if (editada != null) "" else " · hora real",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (editada != null) {
            TextButton(onClick = alUsarHoraReal) {
                Icon(Icons.Outlined.Restore, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Hora real")
            }
        }
        TextButton(onClick = { paso = 1 }) { Text("Editar", color = Marca.VerdeBandera, fontWeight = FontWeight.SemiBold) }
    }

    if (paso == 1) {
        val hoy = Peru.hoy()
        val estadoFecha = rememberDatePickerState(
            initialSelectedDateMillis = momento.toLocalDate().atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
            // Hacia atrás sin límite (Elvis, P24: «a N días»); nunca a futuro
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean {
                    val dia = Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate()
                    return !dia.isAfter(hoy)
                }
                override fun isSelectableYear(year: Int) = year <= hoy.year
            },
        )
        DatePickerDialog(
            onDismissRequest = { paso = 0 },
            confirmButton = {
                TextButton(onClick = {
                    dia = estadoFecha.selectedDateMillis?.let {
                        Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()
                    }
                    paso = if (dia != null) 2 else 0
                }) { Text("Siguiente") }
            },
            dismissButton = { TextButton(onClick = { paso = 0 }) { Text("Cancelar") } },
        ) { DatePicker(state = estadoFecha) }
    }

    if (paso == 2) {
        val estadoHora = rememberTimePickerState(
            initialHour = momento.hour,
            initialMinute = momento.minute,
            is24Hour = true,
        )
        AlertDialog(
            onDismissRequest = { paso = 0 },
            title = { Text("Hora del sello") },
            text = { TimePicker(state = estadoHora) },
            confirmButton = {
                TextButton(onClick = {
                    dia?.let { alEditar(LocalDateTime.of(it, LocalTime.of(estadoHora.hour, estadoHora.minute))) }
                    paso = 0
                }) { Text("Usar esta fecha") }
            },
            dismissButton = { TextButton(onClick = { paso = 0 }) { Text("Cancelar") } },
        )
    }
}

/** La foto recién tomada, con lo que el visor necesita para su ficha. */
private fun paraElVisor(foto: EvidenciaLocal, registro: RegistroLocal?) = EvidenciaEnGaleria(
    id = foto.clientId,
    clientId = foto.clientId,
    servicioId = foto.servicioId,
    phase = foto.fase,
    ruta = foto.rutaDestino,
    tomadaEn = java.time.Instant.ofEpochMilli(foto.tomadaEn).toString(),
    actividad = registro?.actividadNombre,
    tramo = registro?.tramoNombre,
    progresiva = foto.progresiva,
    pciCodigo = registro?.pciCodigo,
    caption = foto.leyenda,
    lat = foto.latitud.takeIf { it != 0.0 },
    lng = foto.longitud.takeIf { it != 0.0 },
    precision = foto.precision.toDouble().takeIf { it > 0 },
    watermarked = foto.conMarcaDeAgua,
).also { it.rutaLocal = foto.rutaLocal }


/**
 * El flash de las cámaras de SIGOV (REV3-OBS-02): automático, encendido o
 * apagado, para documentos y evidencias en sombra, de noche o bajo techo. Se
 * recuerda mientras la app esté abierta; por omisión, automático, que lo
 * enciende solo cuando hay poca luz.
 */
internal val modoDeFlash = androidx.compose.runtime.mutableIntStateOf(ImageCapture.FLASH_MODE_AUTO)

@Composable
internal fun BotonDeFlash(
    disparo: ImageCapture?,
    modifier: Modifier = Modifier,
    /** En la cabecera de la cámara de evidencias: el icono y una palabra. */
    compacto: Boolean = false,
) {
    var modo by modoDeFlash
    val (icono, largo) = when (modo) {
        ImageCapture.FLASH_MODE_ON -> androidx.compose.material.icons.Icons.Outlined.FlashOn to "Flash encendido"
        ImageCapture.FLASH_MODE_OFF -> androidx.compose.material.icons.Icons.Outlined.FlashOff to "Flash apagado"
        else -> androidx.compose.material.icons.Icons.Outlined.FlashAuto to "Flash automático"
    }
    val texto = if (!compacto) largo else when (modo) {
        ImageCapture.FLASH_MODE_ON -> "Activo"
        ImageCapture.FLASH_MODE_OFF -> "Apagado"
        else -> "Auto"
    }
    androidx.compose.material3.Surface(
        onClick = {
            modo = when (modo) {
                ImageCapture.FLASH_MODE_AUTO -> ImageCapture.FLASH_MODE_ON
                ImageCapture.FLASH_MODE_ON -> ImageCapture.FLASH_MODE_OFF
                else -> ImageCapture.FLASH_MODE_AUTO
            }
            disparo?.flashMode = modo
        },
        shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
        color = Color.Black.copy(alpha = 0.55f),
        contentColor = Color.White,
        modifier = modifier,
    ) {
        androidx.compose.foundation.layout.Row(
            Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(6.dp),
        ) {
            androidx.compose.material3.Icon(icono, contentDescription = if (compacto) largo else null)
            androidx.compose.material3.Text(texto, style = androidx.compose.material3.MaterialTheme.typography.labelMedium)
        }
    }
}
