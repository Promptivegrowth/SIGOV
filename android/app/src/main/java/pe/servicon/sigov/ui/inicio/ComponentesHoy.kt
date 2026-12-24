package pe.servicon.sigov.ui.inicio

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import pe.servicon.sigov.datos.ItemPci
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.ui.componentes.SimboloDeMarca
import pe.servicon.sigov.ui.pci.Estado as EstadoPci
import pe.servicon.sigov.ui.theme.Estado
import pe.servicon.sigov.ui.theme.PrimarioOscuro
import pe.servicon.sigov.ui.pci.diasQueLeQuedan
import pe.servicon.sigov.ui.pci.estadoDe
import pe.servicon.sigov.ui.pci.yaAtendido
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.TintaSuave
import java.time.DayOfWeek
import java.time.LocalDate

/*
 * Rediseño UX (12/2026, llamada con Elvis): las piezas de «Hoy». Solo
 * presentan lo que ya calculan JornadaViewModel y PciViewModel; ninguna
 * guarda ni cambia datos.
 */

private val Tarjeta = RoundedCornerShape(8.dp)
private val Filete = androidx.compose.foundation.BorderStroke(1.dp, Borde)

@Composable
internal fun Titulo(texto: String, accion: String? = null, alTocarAccion: () -> Unit = {}) {
    pe.servicon.sigov.ui.componentes.TituloDeSeccion(texto, accion = accion, alAccion = alTocarAccion)
}

/** El encabezado de «Hoy»: saludo, cuadrilla y tramo, envío y avisos. */
@Composable
internal fun EncabezadoHoy(
    saludo: String,
    nombre: String,
    detalle: String,
    avisos: Int,
    pendientes: Int,
    rechazados: Int,
    alAbrirAvisos: () -> Unit,
    alAbrirSincronizacion: () -> Unit,
) {
    // La presencia de la marca vive aquí: navy del wordmark, el isotipo en su
    // placa y un filete lima al pie. El resto de la app es blanco y neutro.
    Surface(color = PrimarioOscuro) {
        Column {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 72.dp).padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SimboloDeMarca(tamano = 40.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    val primerNombre = nombre.trim().split(" ").firstOrNull().orEmpty()
                    Text(
                        if (primerNombre.isBlank()) saludo else "$saludo, $primerNombre",
                        style = MaterialTheme.typography.titleLarge,
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(detalle, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.78f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                // El envío, de un vistazo: lima si todo subió, ámbar si espera señal
                IconButton(onClick = alAbrirSincronizacion, modifier = Modifier.size(48.dp)) {
                    BadgedBox(badge = {
                        if (pendientes > 0) Badge(containerColor = Color.White, contentColor = PrimarioOscuro) {
                            Text(if (pendientes > 99) "99+" else "$pendientes")
                        }
                    }) {
                        Icon(
                            when {
                                rechazados > 0 -> Icons.Outlined.CloudOff
                                pendientes > 0 -> Icons.Outlined.CloudUpload
                                else -> Icons.Outlined.CloudDone
                            },
                            contentDescription = when {
                                rechazados > 0 -> "Sincronización: hay envíos rechazados"
                                pendientes > 0 -> "Sincronización: $pendientes por enviar"
                                else -> "Sincronización: todo enviado"
                            },
                            tint = when {
                                rechazados > 0 -> Color(0xFFFFB4AB)
                                pendientes > 0 -> Color(0xFFF2C14E)
                                else -> Marca.Lima
                            },
                        )
                    }
                }
                IconButton(onClick = alAbrirAvisos, modifier = Modifier.size(48.dp)) {
                    BadgedBox(badge = {
                        if (avisos > 0) Badge(containerColor = Marca.Lima, contentColor = PrimarioOscuro) {
                            Text(if (avisos > 99) "99+" else "$avisos")
                        }
                    }) {
                        Icon(Icons.Outlined.Notifications, contentDescription = "Avisos", tint = Color.White)
                    }
                }
            }
            Box(Modifier.fillMaxWidth().height(3.dp).background(Marca.Lima))
        }
    }
}

/** El día que se mira, la semana publicada y la tira de lunes a sábado. */
@Composable
internal fun TarjetaDia(
    estado: EstadoJornada,
    alElegirDia: () -> Unit,
    alVolverAHoy: () -> Unit,
    alAbrirProgramacion: () -> Unit,
    alAbrirDia: (String) -> Unit,
) {
    val hoy = Peru.hoy()
    val dia = estado.diaDocumentos
    val esHoy = dia == hoy
    Surface(color = Color.White, shape = Tarjeta, border = Filete, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(
                    Modifier.weight(1f).clip16().clickable(onClick = alElegirDia).padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f, fill = false)) {
                        Text(
                            if (esHoy) "Hoy" else "Viendo el día",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (esHoy) TintaSuave else Marca.Naranja,
                        )
                        Text(
                            Peru.fechaLarga(dia),
                            style = MaterialTheme.typography.titleMedium,
                            color = pe.servicon.sigov.ui.theme.Titulo,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Icon(Icons.Outlined.CalendarMonth, contentDescription = "Elegir otro día", tint = pe.servicon.sigov.ui.theme.AzulClaro,
                        modifier = Modifier.padding(start = 8.dp).size(20.dp))
                }
                if (!esHoy) {
                    TextButton(onClick = alVolverAHoy) { Text("Volver a hoy") }
                }
            }

            // La semana publicada (o por qué no se ve)
            if (!estado.cargando) {
                val s = estado.semana
                val sinConfirmar = s == null && !estado.semanaConfirmada
                val tono = when {
                    s != null -> Estado.Verde
                    sinConfirmar -> Estado.Neutro
                    else -> Estado.Ambar
                }
                val color = tono.texto
                Surface(onClick = alAbrirProgramacion, color = tono.fondo, border = androidx.compose.foundation.BorderStroke(1.dp, tono.borde), shape = RoundedCornerShape(6.dp)) {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
                        Text(
                            when {
                                s != null -> "Semana ${s.semana.toString().padStart(2, '0')} publicada · " +
                                    "${s.partidas} ${if (s.partidas == 1) "partida" else "partidas"}" +
                                    (if (s.version > 1) " · versión ${s.version}" else "")
                                sinConfirmar -> "Semana sin confirmar (sin señal)"
                                else -> "La semana aún no está publicada"
                            },
                            style = MaterialTheme.typography.labelLarge,
                            color = color,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (s != null && s.version > 1 && !s.motivo.isNullOrBlank()) {
                            Text("Último cambio: ${s.motivo}", style = MaterialTheme.typography.bodySmall, color = Marca.Naranja)
                        }
                        // Ronda 7 (MR-02 C4): sin señal, de cuándo es lo que se ve
                        if (s != null && !estado.semanaConfirmada) {
                            Text(
                                "Dato guardado el " + (estado.semanaGuardadaEn?.let {
                                    java.time.Instant.ofEpochMilli(it).atZone(Peru.zona)
                                        .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm"))
                                } ?: "—") + " · sin conexión para confirmar si hay otra versión",
                                style = MaterialTheme.typography.bodySmall,
                                color = Marca.Naranja,
                            )
                        }
                    }
                }
            }

            // Lunes a sábado: cada día abre su programación
            val lunes = dia.with(DayOfWeek.MONDAY)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                (0L..5L).map { lunes.plusDays(it) }.forEach { d ->
                    DiaDeLaTira(d, esHoy = d == hoy, elegido = d == dia, Modifier.weight(1f)) { alAbrirDia(d.toString()) }
                }
            }
        }
    }
}

private val letras = mapOf(
    DayOfWeek.MONDAY to "Lun", DayOfWeek.TUESDAY to "Mar", DayOfWeek.WEDNESDAY to "Mié",
    DayOfWeek.THURSDAY to "Jue", DayOfWeek.FRIDAY to "Vie", DayOfWeek.SATURDAY to "Sáb", DayOfWeek.SUNDAY to "Dom",
)

@Composable
private fun DiaDeLaTira(d: LocalDate, esHoy: Boolean, elegido: Boolean, modifier: Modifier, alTocar: () -> Unit) {
    val fondo = when {
        esHoy -> Marca.Azul
        elegido -> Marca.Azul.copy(alpha = 0.10f)
        else -> Color.Transparent
    }
    Column(
        modifier
            .clip16()
            .background(fondo, RoundedCornerShape(8.dp))
            .then(if (!esHoy) Modifier.border(1.dp, if (elegido) Marca.Azul else Borde, RoundedCornerShape(8.dp)) else Modifier)
            .clickable(onClick = alTocar)
            .heightIn(min = 52.dp)
            .padding(vertical = 6.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(letras[d.dayOfWeek].orEmpty(), style = MaterialTheme.typography.labelSmall, color = if (esHoy) Color.White.copy(alpha = 0.85f) else TintaSuave)
        Text(
            d.dayOfMonth.toString(),
            style = MaterialTheme.typography.titleMedium,
            color = if (esHoy) Color.White else pe.servicon.sigov.ui.theme.Titulo,
        )
    }
}

private fun Modifier.clip16() = this.then(Modifier.clip(RoundedCornerShape(8.dp)))

/** Los ítems observados: quién observó, qué dijo y el botón para corregir. */
@Composable
internal fun PorCorregir(items: List<ItemPci>, alAbrirItem: (ItemPci) -> Unit, alVerTodos: () -> Unit) {
    val observados = items.filter { estadoDe(it) == EstadoPci.OBSERVADOS }
    if (observados.isEmpty()) return
    Titulo("Por corregir · ${observados.size}", accion = if (observados.size > 2) "Ver todos" else null, alTocarAccion = alVerTodos)
    observados.take(2).forEach { item ->
        Surface(color = Color.White, shape = Tarjeta, border = Filete, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.height(IntrinsicSize.Min)) {
                Box(Modifier.width(3.dp).fillMaxHeight().background(Estado.Observado.punto))
                Column(Modifier.weight(1f).padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        listOfNotNull(item.numero?.let { "Ítem $it" }, item.pciCorto?.let { "PCI $it" } ?: item.pciCodigo).joinToString(" · "),
                        style = MaterialTheme.typography.titleSmall,
                    )
                    Text(item.tituloCorto, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    val quien = listOfNotNull(item.observadoPor, item.observadoPorNombre?.takeIf { it.isNotBlank() }).joinToString(" · ")
                    val cuando = item.observadoEn?.let { runCatching { Peru.fechaHora(it) }.getOrNull() }
                    if (quien.isNotBlank() || cuando != null) {
                        pe.servicon.sigov.ui.componentes.Insignia(
                            listOfNotNull("Observado por ${quien.ifBlank { "revisión" }}", cuando).joinToString(" · "),
                            Estado.Observado,
                            punto = true,
                        )
                    }
                    item.observacion?.takeIf { it.isNotBlank() }?.let {
                        Text("«$it»", style = MaterialTheme.typography.bodyMedium, color = Estado.Observado.texto)
                    }
                    pe.servicon.sigov.ui.componentes.BotonPrimario(
                        "Corregir foto",
                        alTocar = { alAbrirItem(item) },
                        icono = Icons.Outlined.PhotoCamera,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

/** Lo programado para el día, con su acceso a la lista de trabajos. */
@Composable
internal fun HoyTeToca(programadas: Int, hayProgramacion: Boolean, alAbrirProgramacion: () -> Unit) {
    Surface(onClick = alAbrirProgramacion, color = Color.White, shape = Tarjeta, border = Filete, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            pe.servicon.sigov.ui.componentes.IconoTintado(Icons.Outlined.Checklist, Marca.Azul, tamano = 44.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    when (programadas) {
                        0 -> if (hayProgramacion) "Hoy no tienes trabajos programados" else "Sin programación para hoy"
                        1 -> "Hoy te toca 1 trabajo"
                        else -> "Hoy te tocan $programadas trabajos"
                    },
                    style = MaterialTheme.typography.titleSmall,
                )
                Text("Tu checklist del día: registra y fotografía cada uno", style = MaterialTheme.typography.bodySmall, color = TintaSuave)
            }
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = TintaSuave)
        }
    }
}

/** Ejecutado contra pendiente en sus PCI (Elvis: «de 100 ítems, 55 con sus 3 fotos»). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MisPci(items: List<ItemPci>, pcis: Int, cargando: Boolean, alAbrirPci: () -> Unit) {
    if (cargando && items.isEmpty()) return
    if (items.isEmpty()) return
    val total = items.size
    val ejecutados = items.count { yaAtendido(it) }
    val observados = items.count { estadoDe(it) == EstadoPci.OBSERVADOS }
    val pendientes = total - ejecutados
    val vencenHoy = items.count { !yaAtendido(it) && diasQueLeQuedan(it) == 0 }
    val vencidos = items.count { !yaAtendido(it) && (diasQueLeQuedan(it)?.let { d -> d < 0 } ?: false) }
    val avance = if (total == 0) 0f else ejecutados.toFloat() / total

    Titulo("Mis PCI", accion = "Ver todo", alTocarAccion = alAbrirPci)
    Surface(onClick = alAbrirPci, color = Color.White, shape = Tarjeta, border = Filete, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.size(84.dp)) {
                    CircularProgressIndicator(
                        progress = { avance },
                        modifier = Modifier.fillMaxSize(),
                        color = Marca.VerdeBandera,
                        trackColor = Estado.Verde.fondo,
                        strokeWidth = 8.dp,
                    )
                    Text("${(avance * 100).toInt()}%", style = MaterialTheme.typography.titleMedium, color = Estado.Verde.texto)
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text("$ejecutados de $total", style = MaterialTheme.typography.headlineSmall, color = pe.servicon.sigov.ui.theme.Titulo)
                    Text(
                        "ítems ejecutados" + if (pcis > 1) " · $pcis PCI activos" else "",
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
            }
            // FlowRow: a 360 dp y fuente grande las tres insignias no caben en una fila
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                pe.servicon.sigov.ui.componentes.Insignia("$pendientes pendientes")
                if (observados > 0) pe.servicon.sigov.ui.componentes.Insignia("$observados observados", Estado.Observado, punto = true)
                if (vencenHoy > 0) pe.servicon.sigov.ui.componentes.Insignia("$vencenHoy vencen hoy", Estado.Ambar, punto = true)
                else if (vencidos > 0) pe.servicon.sigov.ui.componentes.Insignia("$vencidos vencidos", Estado.Rojo, punto = true)
            }
        }
    }
}

@Composable
private fun Etiqueta(texto: String, color: Color) {
    Surface(color = color.copy(alpha = 0.12f), shape = RoundedCornerShape(50)) {
        Text(texto, style = MaterialTheme.typography.labelMedium, color = color, fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
    }
}

/** Un atajo de dos líneas en tarjeta: superficie neutra e ícono en círculo tenue. */
@Composable
internal fun TarjetaAtajo(icono: ImageVector, titulo: String, detalle: String, color: Color, alTocar: () -> Unit, modifier: Modifier = Modifier) {
    Surface(onClick = alTocar, color = Color.White, shape = Tarjeta, border = Filete, modifier = modifier) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            pe.servicon.sigov.ui.componentes.IconoTintado(icono, color, tamano = 40.dp)
            Column {
                Text(titulo, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
