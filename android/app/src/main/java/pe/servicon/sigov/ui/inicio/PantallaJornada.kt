package pe.servicon.sigov.ui.inicio

import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.clickable
import androidx.compose.ui.Alignment
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ListAlt
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.ui.componentes.AzulejoDeMenu
import pe.servicon.sigov.ui.componentes.Banner
import pe.servicon.sigov.ui.componentes.Esqueleto
import pe.servicon.sigov.ui.componentes.TonoBanner
import pe.servicon.sigov.ui.componentes.CabeceraDeMarca
import pe.servicon.sigov.ui.componentes.EncabezadoDeApartado
import pe.servicon.sigov.ui.componentes.FichaDato
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave

/**
 * «Mi Jornada», el apartado 4.3 de la especificación.
 *
 * Responde de un vistazo a lo que el capataz necesita al bajar de la
 * camioneta: en qué fecha y sector está, quién lo supervisa, cuánto le queda
 * en caja, qué le toca hoy y si algo quedó esperando señal. Debajo, el menú
 * en cuadrícula con los apartados del documento.
 */
@Composable
fun PantallaJornada(
    vm: JornadaViewModel = hiltViewModel(),
    alSalir: () -> Unit,
    alAbrirParte: () -> Unit = {},
    alAbrirProgramacion: () -> Unit = {},
    alAbrirPci: () -> Unit = {},
    alAbrirCaja: () -> Unit = {},
    alAbrirEvidencias: () -> Unit = {},
    alAbrirMateriales: () -> Unit = {},
    alAbrirEquipos: () -> Unit = {},
    alAbrirInventario: () -> Unit = {},
    alAbrirObservaciones: () -> Unit = {},
    alAbrirVehiculos: () -> Unit = {},
    alAbrirCharlas: () -> Unit = {},
    alAbrirHigiene: () -> Unit = {},
    alAbrirAst: () -> Unit = {},
    alAbrirAvance: () -> Unit = {},
    alAbrirSincronizacion: () -> Unit = {},
    alAbrirConfiguracion: () -> Unit = {},
    alAbrirDocumento: (pe.servicon.sigov.datos.DocumentoDelDia) -> Unit = {},
    alAbrirAvisos: () -> Unit = {},
    /** Hallazgos SSOMA de la cuadrilla: se responden con evidencia (guía Jefe F6.3). */
    alAbrirHallazgos: () -> Unit = {},
    /** El reporte y la higiene de un día anterior, para subsanarlos. */
    alAbrirParteDelDia: (String) -> Unit = { alAbrirParte() },
    alAbrirHigieneDelDia: (String) -> Unit = { alAbrirHigiene() },
    /** Rediseño UX: el ítem observado se abre directo, para corregir su foto. */
    alAbrirItemPci: (pciId: String, itemId: String) -> Unit = { _, _ -> alAbrirPci() },
    /** Rediseño UX: un día de la tira semanal abre su programación. */
    alAbrirProgramacionDelDia: (String) -> Unit = { alAbrirProgramacion() },
) {
    // Android 13+: permiso para mostrar los avisos como notificación del teléfono
    val pedirPermiso = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission(),
    ) { }
    androidx.compose.runtime.LaunchedEffect(Unit) {
        if (android.os.Build.VERSION.SDK_INT >= 33) pedirPermiso.launch(android.Manifest.permission.POST_NOTIFICATIONS)
    }

    val estado by vm.estado.collectAsStateWithLifecycle()
    var eligiendoDia by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    // Con la cuenta compartida, quién usa este celular (Elvis, 12/11). Se
    // pregunta una vez; después se cambia tocando la ficha.
    var eligiendoPersona by remember { mutableStateOf(false) }
    LaunchedEffect(estado.personas, estado.quienUsa) {
        if (estado.personas.isNotEmpty() && estado.quienUsa == null) eligiendoPersona = true
    }
    if (eligiendoPersona && estado.personas.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = { if (estado.quienUsa != null) eligiendoPersona = false },
            title = { Text("¿Quién usa este celular?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        "La cuenta de la cuadrilla se usa en varios celulares. Lo que registres desde este quedará a nombre de quien elijas.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    estado.personas.forEach { nombre ->
                        Row(
                            Modifier.fillMaxWidth().clickable { vm.fijarQuienUsa(nombre); eligiendoPersona = false }.padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RadioButton(selected = estado.quienUsa == nombre, onClick = { vm.fijarQuienUsa(nombre); eligiendoPersona = false })
                            Text(nombre, style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
            },
            confirmButton = {
                if (estado.quienUsa != null) TextButton(onClick = { eligiendoPersona = false }) { Text("Listo") }
            },
        )
    }

    // Al volver de una pantalla (la charla recién fotografiada, por ejemplo)
    // los documentos se actualizan solos
    val ciclo = androidx.lifecycle.compose.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(ciclo) {
        // Sin «la primera vez no»: al volver, esta pantalla se compone de
        // nuevo y esa marca se reiniciaba, así que nunca refrescaba
        val observador = androidx.lifecycle.LifecycleEventObserver { _, evento ->
            if (evento == androidx.lifecycle.Lifecycle.Event.ON_RESUME) { vm.refrescarDocumentos(); vm.refrescarSemana() }
        }
        ciclo.lifecycle.addObserver(observador)
        onDispose { ciclo.lifecycle.removeObserver(observador) }
    }

    // Rediseño UX (12/2026, llamada con Elvis): «Hoy». Lo urgente primero —lo
    // observado por corregir y lo que toca hoy—, luego el avance de sus PCI y
    // los formatos del día; el resto del menú pasó a «Más» en la barra inferior.
    val esJefe = estado.rol == "jefe_cuadrilla"
    // El avance de sus PCI: solo para el jefe y una vez que se sabe su cuadrilla
    val pci = if (esJefe && !estado.cargando) {
        val pciVm: pe.servicon.sigov.ui.pci.PciViewModel = hiltViewModel()
        val cicloPci = androidx.lifecycle.compose.LocalLifecycleOwner.current
        DisposableEffect(cicloPci) {
            val obs = androidx.lifecycle.LifecycleEventObserver { _, e ->
                if (e == androidx.lifecycle.Lifecycle.Event.ON_RESUME) pciVm.alVolver()
            }
            cicloPci.lifecycle.addObserver(obs)
            onDispose { cicloPci.lifecycle.removeObserver(obs) }
        }
        pciVm.estado.collectAsStateWithLifecycle().value
    } else null
    ContenidoHoy(
        estado = estado,
        pciItems = pci?.items.orEmpty(),
        pciTotal = pci?.pcis?.size ?: 0,
        pciCargando = pci?.cargando ?: true,
        alReintentar = vm::refrescar,
        alElegirPersona = { eligiendoPersona = true },
        alElegirDia = { eligiendoDia = true },
        alVolverAHoy = { vm.verDia(pe.servicon.sigov.datos.Peru.hoy()) },
        alAbrirAvisos = alAbrirAvisos,
        alAbrirSincronizacion = alAbrirSincronizacion,
        alAbrirObservaciones = alAbrirObservaciones,
        alAbrirInventario = alAbrirInventario,
        alAbrirProgramacion = alAbrirProgramacion,
        alAbrirProgramacionDelDia = alAbrirProgramacionDelDia,
        alAbrirItemPci = alAbrirItemPci,
        alAbrirPci = alAbrirPci,
        alAbrirParteDelDia = alAbrirParteDelDia,
        alAbrirHigieneDelDia = alAbrirHigieneDelDia,
        alAbrirDocumento = alAbrirDocumento,
        alAbrirParte = alAbrirParte,
        alAbrirCaja = alAbrirCaja,
        alAbrirAvance = alAbrirAvance,
    )
    if (eligiendoDia) ElegirDia(estado.diaDocumentos, alElegir = vm::verDia, alCerrar = { eligiendoDia = false })
}

/**
 * El contenido de «Hoy», sin ViewModel: recibe lo ya calculado y solo lo
 * presenta (así también se dibuja en las capturas de verificación).
 */
@Composable
fun ContenidoHoy(
    estado: EstadoJornada,
    pciItems: List<pe.servicon.sigov.datos.ItemPci>,
    pciTotal: Int,
    pciCargando: Boolean,
    alReintentar: () -> Unit = {},
    alElegirPersona: () -> Unit = {},
    alElegirDia: () -> Unit = {},
    alVolverAHoy: () -> Unit = {},
    alAbrirAvisos: () -> Unit = {},
    alAbrirSincronizacion: () -> Unit = {},
    alAbrirObservaciones: () -> Unit = {},
    alAbrirInventario: () -> Unit = {},
    alAbrirProgramacion: () -> Unit = {},
    alAbrirProgramacionDelDia: (String) -> Unit = {},
    alAbrirItemPci: (pciId: String, itemId: String) -> Unit = { _, _ -> },
    alAbrirPci: () -> Unit = {},
    alAbrirParteDelDia: (String) -> Unit = {},
    alAbrirHigieneDelDia: (String) -> Unit = {},
    alAbrirDocumento: (pe.servicon.sigov.datos.DocumentoDelDia) -> Unit = {},
    alAbrirParte: () -> Unit = {},
    alAbrirCaja: () -> Unit = {},
    alAbrirAvance: () -> Unit = {},
) {
    val esJefe = estado.rol == "jefe_cuadrilla"
    Surface(color = Fondo, modifier = Modifier.fillMaxSize()) {
    Column(Modifier.fillMaxSize()) {
        EncabezadoHoy(
            saludo = estado.saludo,
            nombre = estado.nombre,
            detalle = listOf(estado.cuadrillaCodigo, estado.sector).filter { it.isNotBlank() }.joinToString(" · ")
                .ifBlank { if (estado.cargando) "Cargando tu cuadrilla…" else estado.cuadrilla },
            avisos = estado.avisos,
            pendientes = estado.pendientes,
            rechazados = estado.rechazados,
            alAbrirAvisos = alAbrirAvisos,
            alAbrirSincronizacion = alAbrirSincronizacion,
        )
        CabeceraDeMarca()

        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // El error, arriba y con su salida; no en letra chica al pie
            estado.error?.let {
                Banner(it, tono = TonoBanner.Error, titulo = "No se pudo actualizar", accion = "Reintentar", alAccion = alReintentar)
            }
            if (estado.cargando) {
                Esqueleto(bloques = listOf(148.dp, 72.dp, 132.dp, 72.dp))
            } else if (!esJefe) {
                Text(
                    "Desde el teléfono registras observaciones de campo y revisas el inventario vial. " +
                        "La programación, los PCI y las revisiones se gestionan en la plataforma web.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TintaSuave,
                )
                TarjetaAtajo(Icons.Outlined.ReportProblem, "Observaciones", "Registrar en campo", Marca.Naranja, alAbrirObservaciones, Modifier.fillMaxWidth())
                TarjetaAtajo(Icons.Outlined.Map, "Inventario vial", "Consulta del tramo", Marca.Azul, alAbrirInventario, Modifier.fillMaxWidth())
            } else {
                if (estado.personas.isNotEmpty()) {
                    Surface(
                        onClick = alElegirPersona,
                        color = Color.White, shape = MaterialTheme.shapes.medium,
                        border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(Modifier.heightIn(min = 48.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.PhoneAndroid, null, tint = Marca.Azul, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(10.dp))
                            Text("Usa este celular: ", style = MaterialTheme.typography.bodyMedium, color = TintaSuave)
                            Text(estado.quienUsa ?: "elegir", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            Text("Cambiar", style = MaterialTheme.typography.labelLarge, color = pe.servicon.sigov.ui.theme.AzulClaro)
                        }
                    }
                }

                // ── El día y la semana ───────────────────────────────────────
                TarjetaDia(
                    estado = estado,
                    alElegirDia = alElegirDia,
                    alVolverAHoy = alVolverAHoy,
                    alAbrirProgramacion = alAbrirProgramacion,
                    alAbrirDia = alAbrirProgramacionDelDia,
                )

                // ── Lo observado por corregir y el avance de sus PCI ─────────
                PorCorregir(pciItems, alAbrirItem = { alAbrirItemPci(it.pciId, it.id) }, alVerTodos = alAbrirPci)
                HoyTeToca(estado.programadas, estado.semana != null, alAbrirProgramacion)
                MisPci(pciItems, pciTotal, pciCargando, alAbrirPci)

                // ── Los formatos y el reporte del día ────────────────────────
                if (estado.documentos.isNotEmpty()) {
                    DocumentosDelDia(
                        documentos = estado.documentos,
                        alTocar = { d ->
                            when (d.tipo) {
                                "reporte_diario" -> alAbrirParteDelDia(d.fecha)
                                "higiene" -> alAbrirHigieneDelDia(d.fecha)
                                else -> alAbrirDocumento(d)
                            }
                        },
                    )
                }

                // ── Atajos para registrar ────────────────────────────────────
                Titulo("Registrar")
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.height(IntrinsicSize.Min)) {
                    TarjetaAtajo(Icons.Outlined.EditNote, "Reporte diario", "Lo ejecutado e insumos", Marca.VerdeBandera, alAbrirParte, Modifier.weight(1f).fillMaxHeight())
                    TarjetaAtajo(Icons.Outlined.AccountBalanceWallet, "Caja chica", estado.saldo.takeIf { it != "—" } ?: "Saldo y gastos", Marca.Azul, alAbrirCaja, Modifier.weight(1f).fillMaxHeight())
                }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.height(IntrinsicSize.Min)) {
                    TarjetaAtajo(Icons.Outlined.ReportProblem, "Observación", "Algo en la vía, con GPS", Marca.Naranja, alAbrirObservaciones, Modifier.weight(1f).fillMaxHeight())
                    TarjetaAtajo(Icons.Outlined.BarChart, "Mi avance", "Del día y la semana", Marca.Azul, alAbrirAvance, Modifier.weight(1f).fillMaxHeight())
                }
            }
            Spacer(Modifier.height(4.dp))
        }
    }
    }
}

/** El día de los documentos: hoy o cualquiera anterior, nunca a futuro. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ElegirDia(actual: java.time.LocalDate, alElegir: (java.time.LocalDate) -> Unit, alCerrar: () -> Unit) {
    val hoy = pe.servicon.sigov.datos.Peru.hoy()
    val estadoFecha = rememberDatePickerState(
        initialSelectedDateMillis = actual.atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toEpochMilli(),
        selectableDates = object : SelectableDates {
            override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                !java.time.Instant.ofEpochMilli(utcTimeMillis).atZone(java.time.ZoneOffset.UTC).toLocalDate().isAfter(hoy)
            override fun isSelectableYear(year: Int) = year <= hoy.year
        },
    )
    DatePickerDialog(
        onDismissRequest = alCerrar,
        confirmButton = {
            TextButton(onClick = {
                estadoFecha.selectedDateMillis?.let {
                    alElegir(java.time.Instant.ofEpochMilli(it).atZone(java.time.ZoneOffset.UTC).toLocalDate())
                }
                alCerrar()
            }) { Text("Ver ese día") }
        },
        dismissButton = { TextButton(onClick = alCerrar) { Text("Cancelar") } },
    ) { DatePicker(state = estadoFecha, title = { Text("¿Qué día quieres revisar?", modifier = Modifier.padding(start = 24.dp, top = 16.dp)) }) }
}

/**
 * Los formatos del día (Elvis: «si no has tomado la foto, que aparezca en
 * rojo, como son formatos diarios»). Un toque y se carga.
 */
@Composable
private fun DocumentosDelDia(
    documentos: List<pe.servicon.sigov.datos.DocumentoDelDia>,
    alTocar: (pe.servicon.sigov.datos.DocumentoDelDia) -> Unit,
) {
    // Ronda 7 (R7-SSO-04): «Todo al día» solo si todo está completo y conforme;
    // si no, cuántos hay en cada grupo (registrados, por revisar, observados, incompletos)
    val porGrupo = documentos.groupingBy { it.grupo }.eachCount()
    val alDia = documentos.all { it.grupo == pe.servicon.sigov.datos.GrupoDocumento.REGISTRADO }
    Card(
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(vertical = 8.dp)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Formatos y reporte del día",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.weight(1f),
                )
                pe.servicon.sigov.ui.componentes.Insignia(
                    if (alDia) "Todo al día" else "Hay pendientes",
                    if (alDia) pe.servicon.sigov.ui.theme.Estado.Verde else pe.servicon.sigov.ui.theme.Estado.Rojo,
                    punto = true,
                )
            }
            // Rediseño UX (12/2026): sin la fila de cuatro contadores; cada
            // formato ya dice su estado en su color, y arriba, si hay pendientes.
            documentos.forEach { d ->
                val color = pe.servicon.sigov.ui.documentos.colorDelEstado(d)
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { alTocar(d) }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.size(8.dp).background(color, CircleShape))
                    Column(Modifier.weight(1f)) {
                        Text(d.nombre, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                        Text(
                            d.estadoLegible + d.rotuloPaginas,
                            style = MaterialTheme.typography.bodySmall,
                            color = color,
                        )
                    }
                    Icon(
                        if (d.esFoto && d.falta) Icons.Outlined.PhotoCamera else Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                        contentDescription = null,
                        tint = if (d.falta) color else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}
