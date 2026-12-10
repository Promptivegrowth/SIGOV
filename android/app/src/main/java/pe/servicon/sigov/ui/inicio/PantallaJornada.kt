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

    // El color de fondo se declara aquí: sin él se transparenta el fondo de
    // la ventana, que es el de la pantalla de arranque.
    Surface(color = Fondo, modifier = Modifier.fillMaxSize()) {
    Column(Modifier.fillMaxSize()) {
        CabeceraDeMarca()
        EncabezadoDeApartado(
            titulo = "Mi Jornada",
            seccion = "Apartado 4.3 · ${estado.saludo}",
            persona = estado.nombre.ifBlank { null },
            cuadrilla = estado.cuadrilla.ifBlank { null },
            acciones = {
                // La campana: avisos de PCI, observaciones del supervisor, COVINCA y SSOMA
                IconButton(onClick = alAbrirAvisos) {
                    BadgedBox(badge = {
                        if (estado.avisos > 0) Badge { Text(if (estado.avisos > 99) "99+" else estado.avisos.toString()) }
                    }) {
                        Icon(Icons.Outlined.Notifications, contentDescription = "Avisos", tint = Marca.Azul)
                    }
                }
                IconButton(onClick = { vm.salir(alSalir) }) {
                    Icon(
                        Icons.Outlined.Logout,
                        contentDescription = "Cerrar sesión",
                        tint = TintaSuave,
                    )
                }
            },
        )

        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // El supervisor, el residente, el administrador y SSOMA no llevan
            // cuadrilla en el teléfono: registran observaciones e inspeccionan el
            // inventario; lo demás está en la plataforma web (matriz, 14/11)
            val esJefe = estado.rol == "jefe_cuadrilla"
            val esVisor = estado.rol == "visor"
            if (!esJefe && !estado.cargando) {
                Text(
                    if (esVisor) "Consulta COVINCA: los PCI de todas las cuadrillas con su conformidad, las fotos de antes, durante y después " +
                        "y el inventario vial. Solo visualización; también puedes revisar y descargar desde la plataforma web."
                    else "Desde el teléfono registras observaciones de campo y revisas el inventario vial. " +
                        "La programación, los PCI y las revisiones se gestionan en la plataforma web.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TintaSuave,
                )
            }
            if (esJefe) {
                // ── La fila de contexto del documento ───────────────────────
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Tocar la fecha permite ir a un día anterior y subsanar lo que faltó
                    FichaDato(
                        Icons.Outlined.CalendarMonth,
                        if (estado.diaDocumentos == pe.servicon.sigov.datos.Peru.hoy()) "Fecha" else "Viendo el día",
                        estado.fechaCorta,
                        if (estado.diaDocumentos == pe.servicon.sigov.datos.Peru.hoy()) Marca.Azul else Marca.Naranja,
                        Modifier.weight(1f),
                        alTocar = { eligiendoDia = true },
                    )
                    FichaDato(
                        Icons.Outlined.Groups, "Cuadrilla",
                        estado.cuadrillaCodigo.ifBlank { if (estado.cargando) "…" else "—" },
                        Marca.VerdeBandera, Modifier.weight(1f),
                    )
                }
                if (estado.personas.isNotEmpty()) {
                    FichaDato(
                        Icons.Outlined.PhoneAndroid, "Usa este celular",
                        estado.quienUsa ?: "Elegir",
                        Marca.Azul, Modifier.fillMaxWidth(),
                        alTocar = { eligiendoPersona = true },
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FichaDato(
                        Icons.Outlined.SupervisorAccount, "Supervisor",
                        // Mientras carga no se afirma nada: «Sin asignar» es una
                        // frase que dice algo, y a los dos segundos resulta falsa.
                        estado.supervisor.ifBlank { if (estado.cargando) "…" else "Sin asignar" },
                        Marca.Azul, Modifier.weight(1f),
                    )
                    FichaDato(
                        Icons.Outlined.Place, "Sector / Tramo",
                        estado.sector.ifBlank { if (estado.cargando) "…" else "—" },
                        Marca.Naranja, Modifier.weight(1f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FichaDato(
                        Icons.Outlined.AccountBalanceWallet, "Saldo disponible",
                        estado.saldo,
                        Marca.VerdeBandera, Modifier.weight(1f),
                        alTocar = alAbrirCaja,
                    )
                    FichaDato(
                        // Lo que espera señal, y dicho así (SEG-V2-OBS-01): lo que
                        // falta hacer está en «Documentos del día» y en PCI
                        // Ronda 7 (R7-JEF-03): lo rechazado por el servidor no es «por enviar»: va aparte
                        Icons.Outlined.CloudUpload, "Por sincronizar",
                        when {
                            estado.pendientes == 0 && estado.rechazados == 0 -> "Todo enviado"
                            estado.pendientes == 0 -> "0 · ${estado.rechazados} rechazado${if (estado.rechazados == 1) "" else "s"}"
                            estado.rechazados > 0 -> "${estado.pendientes} · ${estado.rechazados} rech."
                            else -> estado.pendientes.toString()
                        },
                        when {
                            estado.rechazados > 0 -> pe.servicon.sigov.ui.theme.Semaforo.Vencido
                            estado.pendientes == 0 -> Marca.VerdeBandera
                            else -> Marca.Naranja
                        },
                        Modifier.weight(1f),
                        alTocar = alAbrirSincronizacion,
                    )
                }

                // ── La semana publicada que rige hoy (consulta) ─────────────
                if (!estado.cargando) {
                    val s = estado.semana
                    val sinConfirmar = s == null && !estado.semanaConfirmada
                    Surface(
                        onClick = alAbrirProgramacion,
                        color = if (s != null) Marca.Azul.copy(alpha = 0.08f) else if (sinConfirmar) Color(0x14000000) else Marca.Naranja.copy(alpha = 0.10f),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                            Text(
                                if (s != null) "Semana ${s.semana.toString().padStart(2, '0')} publicada · versión ${s.version}" +
                                    // Ronda 7 (R7-MR-05): la semana es la del día elegido
                                    (if (estado.diaDocumentos != pe.servicon.sigov.datos.Peru.hoy()) " · día ${estado.fechaCorta}" else "")
                                else if (sinConfirmar) "Semana sin confirmar"
                                else "Semana sin publicar",
                                style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold,
                                color = if (s != null) Marca.Azul else Marca.Naranja,
                            )
                            Text(
                                if (s != null) buildString {
                                    s.publicadaEl?.let { append("Publicada el " + it.take(10).split("-").reversed().joinToString("/") + " · ") }
                                    append("${s.partidas} ${if (s.partidas == 1) "partida" else "partidas"} de tu cuadrilla")
                                } else if (sinConfirmar) "Sin señal: no se pudo consultar la programación publicada. Se actualiza sola al volver la conexión."
                                else "La programación aparece aquí cuando el supervisor la publica. Un borrador no se muestra.",
                                style = MaterialTheme.typography.bodySmall, color = TintaSuave,
                            )
                            if (s != null && s.version > 1 && !s.motivo.isNullOrBlank()) {
                                Text("Último cambio: ${s.motivo}", style = MaterialTheme.typography.bodySmall, color = Marca.Naranja)
                            }
                            // Ronda 7 (MR-02 C4): sin señal, de cuándo es lo que se ve
                            if (s != null && !estado.semanaConfirmada) {
                                Text(
                                    "Último dato guardado el " + (estado.semanaGuardadaEn?.let {
                                        java.time.Instant.ofEpochMilli(it).atZone(pe.servicon.sigov.datos.Peru.zona)
                                            .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm"))
                                    } ?: "—") + " · sin conexión, no se pudo confirmar si hay una versión más nueva",
                                    style = MaterialTheme.typography.bodySmall, color = Marca.Naranja,
                                )
                            }
                        }
                    }
                }

                // ── Los documentos del día: lo que falta, en rojo ───────────
                if (estado.diaDocumentos != pe.servicon.sigov.datos.Peru.hoy()) {
                    Surface(
                        color = Marca.Naranja.copy(alpha = 0.12f),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "Documentos del " + pe.servicon.sigov.datos.Peru.fechaLarga(estado.diaDocumentos).lowercase() +
                                    ". Toca uno en rojo para subsanarlo.",
                                style = MaterialTheme.typography.bodySmall,
                                color = Marca.Naranja,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(onClick = { vm.verDia(pe.servicon.sigov.datos.Peru.hoy()) }) { Text("Volver a hoy") }
                        }
                    }
                }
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
            }

            // ── El menú, en cuadrícula de dos columnas ──────────────────
            Text(
                "Menú principal",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 6.dp),
            )

            val azul = Marca.Azul
            val verde = Marca.VerdeBandera
            val apartados = listOf(
                Apartado(Icons.Outlined.Assignment, "Programación", "Lo asignado a tu cuadrilla", azul, estado.programadas, alAbrirProgramacion),
                Apartado(Icons.AutoMirrored.Outlined.ListAlt, "Ítems PCI", "Pendientes de culminar", verde, estado.pci, alAbrirPci),
                Apartado(Icons.Outlined.EditNote, "Reporte Diario", "Registrar lo ejecutado", azul, 0, alAbrirParte),
                Apartado(Icons.Outlined.PhotoCamera, "Fotos / Evidencias", "Fotos con GPS y sello", verde, 0, alAbrirEvidencias),
                Apartado(Icons.Outlined.Map, "Inventario vial", "Qué hay en tu tramo", azul, 0, alAbrirInventario),
                Apartado(Icons.Outlined.ReportProblem, "Observaciones", "Lo que no está en el inventario", verde, 0, alAbrirObservaciones),
                Apartado(Icons.Outlined.AccountBalanceWallet, "Mi Caja", "Saldo y movimientos", azul, 0, alAbrirCaja),
                // El jefe de cuadrilla ejecuta lo programado; los materiales los
                // pide el supervisor de campo según la programación (regla 1.2).
                Apartado(Icons.Outlined.Inventory2, "Materiales", "Solicitar insumos", verde, 0, alAbrirMateriales)
                    .takeIf { estado.rol != "jefe_cuadrilla" },
                Apartado(Icons.Outlined.HealthAndSafety, "Equipos SSOMA", "Extintores, botiquines", azul, 0, alAbrirEquipos),
                Apartado(Icons.Outlined.DirectionsCar, "Vehículos", "Papeles y revisión", verde, 0, alAbrirVehiculos),
                Apartado(Icons.Outlined.ReportProblem, "Hallazgos SSOMA", "Responder con evidencia", azul, 0, alAbrirHallazgos)
                    .takeIf { estado.rol == "jefe_cuadrilla" },
                Apartado(Icons.Outlined.Campaign, "Charlas", "Charla de 5 minutos", azul, 0, alAbrirCharlas),
                Apartado(Icons.Outlined.CleanHands, "Higiene", "Checklist del día", verde, 0, alAbrirHigiene),
                Apartado(Icons.Outlined.Assignment, "ATS", "Análisis de Trabajo Seguro", verde, 0, alAbrirAst),
                Apartado(Icons.Outlined.BarChart, "Mi Avance", "Cumplimiento del día", verde, 0, alAbrirAvance),
                Apartado(Icons.Outlined.Sync, "Sincronización", "Registros pendientes", azul, estado.pendientes, alAbrirSincronizacion),
                Apartado(Icons.Outlined.Settings, "Configuración", "Sello y envío de fotos", verde, 0, alAbrirConfiguracion),
            ).filterNotNull()
                // Sin cuadrilla, lo que se hace en campo con otro rol; el Visor
                // COVINCA consulta y revisa (Elvis, 17/11)
                .filter { a ->
                    when {
                        esJefe -> true
                        esVisor -> a.titulo in setOf("Ítems PCI", "Fotos / Evidencias", "Inventario vial")
                        else -> a.titulo in setOf("Inventario vial", "Observaciones", "Sincronización", "Configuración")
                    }
                }
                .map { a ->
                    if (!esVisor) a else when (a.titulo) {
                        "Ítems PCI" -> a.copy(detalle = "Consulta y conformidad", insignia = 0)
                        "Fotos / Evidencias" -> a.copy(detalle = "Antes, durante y después")
                        "Inventario vial" -> a.copy(detalle = "Consulta del inventario")
                        else -> a
                    }
                }

            apartados.chunked(2).forEach { pareja ->
                // La fila se mide por el azulejo más alto y los dos se
                // estiran a esa altura: quedan parejos sin fijar dp.
                Row(
                    Modifier.height(IntrinsicSize.Min),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pareja.forEach { a ->
                        AzulejoDeMenu(
                            icono = a.icono,
                            titulo = a.titulo,
                            detalle = a.detalle,
                            color = a.color,
                            insignia = a.insignia,
                            alTocar = a.alTocar,
                            modifier = Modifier.weight(1f).fillMaxHeight(),
                        )
                    }
                    // Si la fila quedó impar, el hueco se reserva para que el
                    // azulejo solitario no ocupe todo el ancho.
                    if (pareja.size == 1) Spacer(Modifier.weight(1f))
                }
            }

            estado.error?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }

            BandaDeCampana()
            Spacer(Modifier.height(4.dp))
        }
    }
    }
    if (eligiendoDia) ElegirDia(estado.diaDocumentos, alElegir = vm::verDia, alCerrar = { eligiendoDia = false })
}

private data class Apartado(
    val icono: ImageVector,
    val titulo: String,
    val detalle: String,
    val color: Color,
    val insignia: Int,
    val alTocar: () -> Unit,
)

/** La banda de campaña del pie, que cierra la pantalla con la marca. */
@Composable
private fun BandaDeCampana() {
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(Brush.horizontalGradient(listOf(Marca.Azul, Marca.VerdeBandera)))
            .padding(horizontal = 16.dp, vertical = 14.dp),
    ) {
        Column {
            Text(
                "PREVENCIÓN HOY,",
                style = MaterialTheme.typography.titleSmall,
                color = Color.White,
                fontWeight = FontWeight.Bold,
            )
            Text(
                "VÍAS MÁS SEGURAS MAÑANA",
                style = MaterialTheme.typography.titleSmall,
                color = Color.White,
                fontWeight = FontWeight.Bold,
            )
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
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = CardDefaults.outlinedCardBorder(),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(vertical = 8.dp)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Documentos del día",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    if (alDia) "Todo al día" else "Hay pendientes",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (alDia) Marca.VerdeBandera else pe.servicon.sigov.ui.theme.Semaforo.Vencido,
                )
            }
            if (!alDia) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    pe.servicon.sigov.datos.GrupoDocumento.entries.forEach { g ->
                        val n = porGrupo[g] ?: 0
                        val c = when (g) {
                            pe.servicon.sigov.datos.GrupoDocumento.REGISTRADO -> Marca.VerdeBandera
                            pe.servicon.sigov.datos.GrupoDocumento.POR_REVISAR -> Marca.Azul
                            pe.servicon.sigov.datos.GrupoDocumento.CON_OBSERVACIONES -> pe.servicon.sigov.ui.theme.Semaforo.Vencido
                            pe.servicon.sigov.datos.GrupoDocumento.INCOMPLETO -> Marca.Naranja
                        }
                        Column(
                            Modifier.weight(1f).background(c.copy(alpha = 0.10f), RoundedCornerShape(8.dp)).padding(vertical = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text("$n", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = c)
                            Text(
                                when (g) {
                                    pe.servicon.sigov.datos.GrupoDocumento.REGISTRADO -> "Registrados"
                                    pe.servicon.sigov.datos.GrupoDocumento.POR_REVISAR -> "Pendientes\nde revisión"
                                    pe.servicon.sigov.datos.GrupoDocumento.CON_OBSERVACIONES -> "Con\nobservaciones"
                                    pe.servicon.sigov.datos.GrupoDocumento.INCOMPLETO -> "Incompletos"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                maxLines = 2,
                            )
                        }
                    }
                }
            }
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
                    Box(Modifier.size(10.dp).background(color, CircleShape))
                    Column(Modifier.weight(1f)) {
                        Text(d.nombre, style = MaterialTheme.typography.bodyLarge)
                        Text(
                            d.estadoLegible + (if (d.paginas > 0) " · ${d.paginas} pág." else ""),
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
