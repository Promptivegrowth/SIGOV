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
import pe.servicon.sigov.ui.pci.Estado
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

private val Tarjeta = RoundedCornerShape(16.dp)

@Composable
internal fun Titulo(texto: String, accion: String? = null, alTocarAccion: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(start = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            texto.uppercase(),
            style = MaterialTheme.typography.labelMedium,
            color = TintaSuave,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f),
        )
        if (accion != null) {
            TextButton(onClick = alTocarAccion, contentPadding = PaddingValues(horizontal = 8.dp)) {
                Text(accion, style = MaterialTheme.typography.labelLarge, color = pe.servicon.sigov.ui.theme.AzulClaro)
            }
        }
    }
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
    Surface(color = Color.White) {
        Column {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(start = 12.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SimboloDeMarca()
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    val primerNombre = nombre.trim().split(" ").firstOrNull().orEmpty()
                    Text(
                        if (primerNombre.isBlank()) saludo else "$saludo, $primerNombre",
                        style = MaterialTheme.typography.titleLarge,
                        color = Marca.Azul,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                // El envío, de un vistazo: verde si todo subió, naranja si espera señal
                IconButton(onClick = alAbrirSincronizacion) {
                    BadgedBox(badge = { if (pendientes > 0) Badge(containerColor = Marca.Naranja) { Text(if (pendientes > 99) "99+" else "$pendientes") } }) {
                        Icon(
                            when {
                                rechazados > 0 -> Icons.Outlined.CloudOff
                                pendientes > 0 -> Icons.Outlined.CloudUpload
                                else -> Icons.Outlined.CloudDone
                            },
                            contentDescription = "Sincronización",
                            tint = when {
                                rechazados > 0 -> Semaforo.Vencido
                                pendientes > 0 -> Marca.Naranja
                                else -> Marca.VerdeBandera
                            },
                        )
                    }
                }
                IconButton(onClick = alAbrirAvisos) {
                    BadgedBox(badge = { if (avisos > 0) Badge { Text(if (avisos > 99) "99+" else "$avisos") } }) {
                        Icon(Icons.Outlined.Notifications, contentDescription = "Avisos", tint = Marca.Azul)
                    }
                }
            }
            HorizontalDivider(color = Borde)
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
    Surface(color = Color.White, shape = Tarjeta, shadowElevation = 1.dp, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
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
                            fontWeight = FontWeight.Bold,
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
                val color = when {
                    s != null -> Marca.VerdeBandera
                    sinConfirmar -> TintaSuave
                    else -> Marca.Naranja
                }
                Surface(onClick = alAbrirProgramacion, color = color.copy(alpha = 0.10f), shape = RoundedCornerShape(12.dp)) {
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
            .background(fondo, RoundedCornerShape(12.dp))
            .then(if (!esHoy) Modifier.border(1.dp, Borde, RoundedCornerShape(12.dp)) else Modifier)
            .clickable(onClick = alTocar)
            .padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(letras[d.dayOfWeek].orEmpty(), style = MaterialTheme.typography.labelSmall, color = if (esHoy) Color.White else TintaSuave)
        Text(
            d.dayOfMonth.toString(),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = if (esHoy) Color.White else Marca.Azul,
        )
    }
}

private fun Modifier.clip16() = this.then(Modifier.clip(RoundedCornerShape(12.dp)))

/** Los ítems observados: quién observó, qué dijo y el botón para corregir. */
@Composable
internal fun PorCorregir(items: List<ItemPci>, alAbrirItem: (ItemPci) -> Unit, alVerTodos: () -> Unit) {
    val observados = items.filter { estadoDe(it) == Estado.OBSERVADOS }
    if (observados.isEmpty()) return
    Titulo("Por corregir · ${observados.size}", accion = if (observados.size > 2) "Ver todos" else null, alTocarAccion = alVerTodos)
    observados.take(2).forEach { item ->
        Surface(color = Color.White, shape = Tarjeta, shadowElevation = 1.dp, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.height(IntrinsicSize.Min)) {
                Box(Modifier.width(4.dp).fillMaxHeight().background(Marca.Naranja))
                Column(Modifier.weight(1f).padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        listOfNotNull(item.numero?.let { "Ítem $it" }, item.pciCorto?.let { "PCI $it" } ?: item.pciCodigo).joinToString(" · "),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(item.tituloCorto, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    val quien = listOfNotNull(item.observadoPor, item.observadoPorNombre?.takeIf { it.isNotBlank() }).joinToString(" · ")
                    val cuando = item.observadoEn?.let { runCatching { Peru.fechaHora(it) }.getOrNull() }
                    if (quien.isNotBlank() || cuando != null) {
                        Surface(color = Marca.Naranja.copy(alpha = 0.12f), shape = RoundedCornerShape(8.dp)) {
                            Text(
                                listOfNotNull("Observado por ${quien.ifBlank { "revisión" }}", cuando).joinToString(" · "),
                                style = MaterialTheme.typography.labelMedium,
                                color = Marca.Naranja,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            )
                        }
                    }
                    item.observacion?.takeIf { it.isNotBlank() }?.let {
                        Text("«$it»", style = MaterialTheme.typography.bodyMedium, color = Color(0xFF8A3A06))
                    }
                    Button(
                        onClick = { alAbrirItem(item) },
                        colors = ButtonDefaults.buttonColors(containerColor = Marca.VerdeBandera),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) {
                        Icon(Icons.Outlined.PhotoCamera, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Corregir foto", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

/** Lo programado para el día, con su acceso a la lista de trabajos. */
@Composable
internal fun HoyTeToca(programadas: Int, hayProgramacion: Boolean, alAbrirProgramacion: () -> Unit) {
    Surface(onClick = alAbrirProgramacion, color = Color.White, shape = Tarjeta, shadowElevation = 1.dp, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).background(Marca.Azul.copy(alpha = 0.10f), RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Checklist, contentDescription = null, tint = Marca.Azul)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    when (programadas) {
                        0 -> if (hayProgramacion) "Hoy no tienes trabajos programados" else "Sin programación para hoy"
                        1 -> "Hoy te toca 1 trabajo"
                        else -> "Hoy te tocan $programadas trabajos"
                    },
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text("Tu checklist del día: registra y fotografía cada uno", style = MaterialTheme.typography.bodySmall, color = TintaSuave)
            }
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = TintaSuave)
        }
    }
}

/** Ejecutado contra pendiente en sus PCI (Elvis: «de 100 ítems, 55 con sus 3 fotos»). */
@Composable
internal fun MisPci(items: List<ItemPci>, pcis: Int, cargando: Boolean, alAbrirPci: () -> Unit) {
    if (cargando && items.isEmpty()) return
    if (items.isEmpty()) return
    val total = items.size
    val ejecutados = items.count { yaAtendido(it) }
    val observados = items.count { estadoDe(it) == Estado.OBSERVADOS }
    val pendientes = total - ejecutados
    val vencenHoy = items.count { !yaAtendido(it) && diasQueLeQuedan(it) == 0 }
    val vencidos = items.count { !yaAtendido(it) && (diasQueLeQuedan(it)?.let { d -> d < 0 } ?: false) }
    val avance = if (total == 0) 0f else ejecutados.toFloat() / total

    Titulo("Mis PCI", accion = "Ver todo", alTocarAccion = alAbrirPci)
    Surface(onClick = alAbrirPci, color = Color.White, shape = Tarjeta, shadowElevation = 1.dp, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.size(84.dp)) {
                    CircularProgressIndicator(
                        progress = { avance },
                        modifier = Modifier.fillMaxSize(),
                        color = Marca.VerdeBandera,
                        trackColor = Borde,
                        strokeWidth = 9.dp,
                    )
                    Text("${(avance * 100).toInt()}%", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text("$ejecutados de $total", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = Marca.Azul)
                    Text(
                        "ítems ejecutados" + if (pcis > 1) " · $pcis PCI activos" else "",
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Etiqueta("$pendientes pendientes", TintaSuave)
                if (observados > 0) Etiqueta("$observados observados", Marca.Naranja)
                if (vencenHoy > 0) Etiqueta("$vencenHoy vencen hoy", Semaforo.PorVencer)
                else if (vencidos > 0) Etiqueta("$vencidos vencidos", Semaforo.Vencido)
            }
        }
    }
}

@Composable
private fun Etiqueta(texto: String, color: Color) {
    Surface(color = color.copy(alpha = 0.12f), shape = RoundedCornerShape(50)) {
        Text(texto, style = MaterialTheme.typography.labelMedium, color = color, fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp), maxLines = 1)
    }
}

/** Un atajo de dos líneas en tarjeta. */
@Composable
internal fun TarjetaAtajo(icono: ImageVector, titulo: String, detalle: String, color: Color, alTocar: () -> Unit, modifier: Modifier = Modifier) {
    Surface(onClick = alTocar, color = Color.White, shape = Tarjeta, shadowElevation = 1.dp, modifier = modifier) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).background(color.copy(alpha = 0.12f), RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                Icon(icono, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 2)
                Text(detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
