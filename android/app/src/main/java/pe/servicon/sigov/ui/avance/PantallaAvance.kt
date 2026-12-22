package pe.servicon.sigov.ui.avance

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.datos.AvanceDia
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.ResumenAvance
import pe.servicon.sigov.ui.caja.soles
import pe.servicon.sigov.ui.theme.Semaforo
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.parte.EtiquetaUx
import pe.servicon.sigov.ui.parte.IconoUx
import pe.servicon.sigov.ui.parte.PestanasUx
import pe.servicon.sigov.ui.parte.TarjetaUx
import pe.servicon.sigov.ui.parte.TituloUx
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave
import java.util.Locale

/**
 * Mi Avance (apartado 4.11).
 *
 * Lo que la cuadrilla lleva hecho hoy, contra lo que se le pidió. No es un
 * informe para oficina: es la respuesta a «¿ya puedo cerrar el día?», que
 * hoy el capataz solo consigue llamando por radio al supervisor.
 *
 * Se mide por partidas cerradas y no por metrado sumado, porque una
 * cuadrilla ejecuta metros de cuneta, metros cuadrados de parchado y
 * unidades de señal el mismo día: sumarlos daría una cifra que no es nada.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaAvance(
    vm: AvanceViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alAbrirParte: () -> Unit = {},
    /** Evidencias con la semana elegida ya puesta (SEG-V2-OBS-26). */
    alAbrirEvidencias: (desde: String, hasta: String) -> Unit = { _, _ -> },
    /** PCI ya filtrado: por estado, por plazo o un PCI (SEG-V2-OBS-23/24). */
    alAbrirPci: (estado: String?, plazo: String?, pci: String?) -> Unit = { _, _, _ -> },
    /** La semana elegida, día por día (SEG-V2-OBS-25). */
    alAbrirProgramacion: (lunes: String) -> Unit = {},
    alAbrirCaja: () -> Unit = {},
    alAbrirMateriales: () -> Unit = {},
    alAbrirSincronizacion: () -> Unit = {},
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val (desdeSemana, hastaSemana) = remember(estado.semana) {
        pe.servicon.sigov.datos.AvanceRepositorio.semanaDe(Peru.hoy().plusWeeks(estado.semana.toLong()))
    }
    val abrirEvidencias = { alAbrirEvidencias(desdeSemana.toString(), hastaSemana.toString()) }

    // Rediseño UX (12/2026): hoy, la semana y los PCI en pestañas, para no
    // tener que recorrer una sola página larga
    var pestana by rememberSaveable { mutableIntStateOf(0) }

    ArmazonDeApartado(
        titulo = "Mi avance",
        seccion = "Apartado 4.11",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Tu día, tu semana, tus PCI, tus fotos y lo que tienes pendiente.",
        acciones = {
            IconButton(onClick = vm::refrescar) {
                Icon(Icons.Outlined.Refresh, contentDescription = "Actualizar", tint = Marca.Azul)
            }
        },
    ) { relleno ->
        when {
            estado.cargando -> Box(
                Modifier.fillMaxSize().padding(relleno),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator(color = Marca.Azul) }

            estado.error != null -> Box(
                Modifier.fillMaxSize().padding(relleno).padding(32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    IconoUx(Icons.Outlined.ErrorOutline, Semaforo.Vencido, 56.dp)
                    Spacer(Modifier.height(12.dp))
                    Text(estado.error!!, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
                }
            }

            else -> Column(Modifier.fillMaxSize().padding(relleno)) {
                PestanasUx(
                    opciones = listOf("Hoy" to null, "Semana" to null, "PCI" to estado.pciPanel.sumOf { it.vencidos }.takeIf { it > 0 }),
                    elegida = pestana,
                    alElegir = { pestana = it },
                    modifier = Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 4.dp),
                )
                Column(
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    when (pestana) {
                        0 -> {
                            // REV3-OBS-22: lo de hoy, aparte de la semana que se consulte
                            TituloDeBloque("Resumen de hoy", pe.servicon.sigov.datos.Peru.hoy().let { "%02d/%02d/%d".format(it.dayOfMonth, it.monthValue, it.year) })
                            Cumplimiento(estado)
                            Contadores(estado, alAbrirParte, abrirEvidencias) {
                                // El acceso rápido: lo vencido primero, si no lo que vence ya
                                alAbrirPci(null, if (estado.pciPanel.any { it.vencidos > 0 }) "VENCIDO" else "UN_DIA", null)
                            }
                            if (estado.partidas.isNotEmpty()) {
                                TituloUx("Partidas de hoy")
                                estado.partidas.forEach { Partida(it) }
                            }
                            if (estado.sinFoto > 0) {
                                Aviso(
                                    if (estado.sinFoto == 1) "1 registro tuyo todavía no tiene fotografía."
                                    else "${estado.sinFoto} registros tuyos todavía no tienen fotografía.",
                                    Marca.Naranja,
                                )
                            }
                        }
                        // REV3-OBS-23: el PCI es el estado de hoy, no cambia con la semana
                        2 -> BloquePci(estado.pciPanel, alAbrirPci)
                        else -> {
                            // ─── OBS-49: el resumen de la semana ───────────────────
                            TituloDeBloque("Resumen de la semana seleccionada", "Elige la semana: estas cifras son de esos siete días")
                            SelectorDeSemana(estado, vm::moverSemana)
                            when {
                                estado.cargandoSemana && estado.resumen == null -> Box(
                                    Modifier.fillMaxWidth().padding(24.dp),
                                    contentAlignment = Alignment.Center,
                                ) { CircularProgressIndicator(color = Marca.Azul) }
                                estado.resumen == null -> Aviso(estado.errorSemana ?: "No se pudo calcular el resumen.", Marca.Naranja)
                                else -> {
                                    val r = estado.resumen!!
                                    BloqueProgramacion(r) { alAbrirProgramacion(desdeSemana.toString()) }
                                    BloqueEvidencias(r, abrirEvidencias)
                                    BloqueOtros(r, estado.porSincronizar, estado.conError, alAbrirCaja, alAbrirMateriales, alAbrirSincronizacion)
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
    }
}

@Composable
private fun Cumplimiento(estado: EstadoAvance) {
    val pct = estado.cumplimiento
    val color = when {
        pct >= 100 -> Marca.VerdeBandera
        pct >= 60 -> Marca.Azul
        else -> Marca.Naranja
    }

    TarjetaUx {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.size(92.dp)) {
                CircularProgressIndicator(
                    progress = { (pct / 100.0).coerceIn(0.0, 1.0).toFloat() },
                    modifier = Modifier.fillMaxSize(),
                    color = color,
                    trackColor = Borde,
                    strokeWidth = 9.dp,
                )
                Text(
                    "${pct.toInt()}%",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold,
                    color = color,
                )
            }
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    Peru.fechaLarga(),
                    style = MaterialTheme.typography.labelMedium,
                    color = TintaSuave,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    when {
                        estado.programadas == 0 -> "Hoy no te programaron partidas."
                        estado.culminadas == estado.programadas ->
                            "Cerraste las ${estado.programadas} partidas del día."
                        else ->
                            "${estado.culminadas} de ${estado.programadas} partidas cerradas."
                    },
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
/**
 * Cada cifra lleva a su detalle (OBS-48): los registros al reporte del día,
 * las fotos a la galería y los ítems PCI a la lista de PCI. Y cada una dice
 * lo que cuenta: «Fotos» eran los registros con al menos una foto, y «PCI
 * abiertos» eran ítems, no documentos.
 */
private fun Contadores(
    estado: EstadoAvance,
    alAbrirParte: () -> Unit,
    alAbrirEvidencias: () -> Unit,
    alAbrirPci: () -> Unit,
) {
    Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Contador("Registros", estado.registros.toString(), Marca.Azul, Modifier.weight(1f).fillMaxHeight(), alAbrirParte, Icons.Outlined.EditNote)
        Contador("Registros con foto", estado.fotos.toString(), Marca.VerdeBandera, Modifier.weight(1f).fillMaxHeight(), alAbrirEvidencias, Icons.Outlined.PhotoCamera)
        Contador("Ítems PCI pendientes de culminar · vencen ya", estado.pciUrgentes.toString(), if (estado.pciUrgentes > 0) Semaforo.Vencido else Marca.Naranja, Modifier.weight(1f).fillMaxHeight(), alAbrirPci, Icons.Outlined.Schedule)
    }
}

@Composable
private fun Contador(
    etiqueta: String,
    valor: String,
    color: Color,
    modifier: Modifier = Modifier,
    alTocar: () -> Unit = {},
    icono: androidx.compose.ui.graphics.vector.ImageVector? = null,
) {
    Surface(
        onClick = alTocar,
        color = Color.White,
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
        modifier = modifier,
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            icono?.let { IconoUx(it, color, 36.dp) }
            Text(valor, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = color)
            Text(
                etiqueta,
                style = MaterialTheme.typography.labelMedium,
                color = TintaSuave,
            )
        }
    }
}

@Composable
private fun Partida(p: AvanceDePartida) {
    val fraccion = if (p.meta > 0) (p.ejecutado / p.meta).coerceIn(0.0, 1.0).toFloat() else 0f
    val cerrada = p.meta > 0 && p.ejecutado >= p.meta

    TarjetaUx {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(
                        p.actividad,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        listOfNotNull(p.tramo, Progresiva.rango(p.progresivaInicio, p.progresivaFin))
                            .joinToString(" · ")
                            .ifBlank { "Sin ubicación indicada" },
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                EtiquetaUx(
                    if (cerrada) "Cerrada" else "${(fraccion * 100).toInt()}%",
                    if (cerrada) Marca.VerdeBandera else Marca.Azul,
                    if (cerrada) Icons.Outlined.CheckCircle else null,
                )
            }

            Spacer(Modifier.height(10.dp))
            LinearProgressIndicator(
                progress = { fraccion },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                color = if (cerrada) Marca.VerdeBandera else Marca.Azul,
                trackColor = Borde,
                drawStopIndicator = {},
            )
            Spacer(Modifier.height(6.dp))
            val u = p.unidad?.let { " $it" } ?: ""
            Text(
                "${cifra(p.ejecutado + p.enTelefono)} de ${cifra(p.meta)}$u reportados" +
                    if (!cerrada && p.meta > p.ejecutado + p.enTelefono) " · faltan ${cifra(p.meta - p.ejecutado - p.enTelefono)}" else "",
                style = MaterialTheme.typography.bodySmall,
                color = TintaSuave,
            )
            // Ronda 7 (R7-MR-03): lo reportado no es lo validado: cada estado aparte,
            // como en la web («0 m³ validados»), sin contar dos veces un parte reenviado
            if (p.desglose) {
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    MetradoDe("Registrado", p.registrado + p.enTelefono, u, Marca.Naranja, Modifier.weight(1f))
                    MetradoDe("Por validar", p.porValidar, u, Marca.Azul, Modifier.weight(1f))
                    MetradoDe("Validado", p.validado, u, Marca.VerdeBandera, Modifier.weight(1f))
                }
                listOfNotNull(
                    p.enTelefono.takeIf { it > 0 }?.let { "${cifra(it)}$u en el teléfono, por enviar" },
                    p.observado.takeIf { it > 0 }?.let { "${cifra(it)}$u en un parte observado, por corregir y reenviar" },
                    "Registrado = parte en borrador u observado; por validar = parte enviado al supervisor.",
                ).forEach {
                    Text(it, style = MaterialTheme.typography.labelMedium, color = TintaSuave)
                }
            }
        }
    }
}

/** Ronda 7 (R7-MR-03): una cifra de metrado con su estado. */
@Composable
private fun MetradoDe(etiqueta: String, valor: Double, unidad: String, color: Color, modifier: Modifier) {
    Column(
        modifier.background(color.copy(alpha = 0.10f), RoundedCornerShape(8.dp)).padding(vertical = 6.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(cifra(valor) + unidad, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = color, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, maxLines = 2, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

@Composable
private fun Aviso(texto: String, color: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier
            .fillMaxWidth()
            .background(color.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
        Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = color, modifier = Modifier.size(20.dp))
        Text(texto, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = color)
    }
}

// Ronda 7 (R7-MR-04): la precisión guardada, no 1 decimal (0,75 no es 0,8)
private fun cifra(valor: Double): String = pe.servicon.sigov.datos.Numeros.metrado(valor)

// ─── El resumen de la semana (OBS-49) ──────────────────────────────────

private val DIA_CORTO = DateTimeFormatter.ofPattern("dd/MM")

@Composable
private fun SelectorDeSemana(estado: EstadoAvance, alMover: (Int) -> Unit) {
    val r = estado.resumen
    val rango = r?.let {
        runCatching { "${LocalDate.parse(it.desde).format(DIA_CORTO)} – ${LocalDate.parse(it.hasta).format(DIA_CORTO)}" }.getOrNull()
    }
    Surface(color = Color.White, shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde), modifier = Modifier.fillMaxWidth()) {
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { alMover(-1) }) {
                Icon(Icons.Outlined.ChevronLeft, contentDescription = "Semana anterior")
            }
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    when (estado.semana) {
                        0 -> "Esta semana"
                        -1 -> "Semana pasada"
                        else -> "HACE ${-estado.semana} SEMANAS"
                    },
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = TintaSuave,
                )
                rango?.let { Text(it, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Marca.Azul) }
            }
            IconButton(onClick = { alMover(1) }, enabled = estado.semana < 0) {
                Icon(Icons.Outlined.ChevronRight, contentDescription = "Semana siguiente")
            }
        }
        estado.copiaDe?.let { cuando ->
            val hora = java.time.Instant.ofEpochMilli(cuando).atZone(Peru.zona)
                .format(DateTimeFormatter.ofPattern("dd/MM HH:mm"))
            Text(
                "Sin señal: resumen guardado el $hora",
                style = MaterialTheme.typography.labelMedium,
                color = Marca.Naranja,
                modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 6.dp),
            )
        }
    }
    }
}

/** Un bloque del resumen: título, su cifra principal y el detalle; se toca para ir al módulo. */
@Composable
private fun Bloque(
    titulo: String,
    destacado: String? = null,
    colorDestacado: Color = Marca.Azul,
    alTocar: () -> Unit,
    contenido: @Composable ColumnScope.() -> Unit,
) {
    TarjetaUx(alTocar = alTocar) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.heightIn(min = 32.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    titulo,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                destacado?.let {
                    Text(it, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colorDestacado)
                }
                Icon(
                    Icons.Outlined.ChevronRight,
                    contentDescription = null,
                    tint = TintaSuave,
                )
            }
            contenido()
        }
    }
}

/** Una fila de cifras con su etiqueta debajo. */
@Composable
private fun Cifras(vararg cifras: Triple<String, Int, Color>) {
    Row(Modifier.fillMaxWidth()) {
        cifras.forEach { (etiqueta, valor, color) ->
            Column(Modifier.weight(1f)) {
                Text(valor.toString(), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = color)
                Text(
                    etiqueta,
                    style = MaterialTheme.typography.labelMedium,
                    color = TintaSuave,
                )
            }
        }
    }
}

/** Notas cortas en una sola línea: «2 por validar · 1 atrasada». */
@Composable
private fun Notas(vararg notas: Pair<String?, Color>) {
    val vigentes = notas.filter { it.first != null }
    if (vigentes.isEmpty()) return
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        vigentes.forEach { (texto, tono) -> EtiquetaUx(texto!!, tono) }
    }
}

private fun plural(n: Int, uno: String, varios: String) = if (n == 1) "1 $uno" else "$n $varios"

@Composable
private fun BloqueProgramacion(r: ResumenAvance, alTocar: () -> Unit) {
    val s = r.semana
    val color = when {
        s.asignadas == 0 -> TintaSuave
        s.porcentaje >= 100 -> Marca.VerdeBandera
        s.porcentaje >= 60 -> Marca.Azul
        else -> Marca.Naranja
    }
    Bloque(
        "Programación semanal",
        destacado = if (s.asignadas == 0) null else "${s.porcentaje.toInt()}%",
        colorDestacado = color,
        alTocar = alTocar,
    ) {
        if (s.asignadas == 0) {
            Text(
                "No tienes partidas programadas en la semana seleccionada.",
                style = MaterialTheme.typography.bodySmall,
                color = TintaSuave,
            )
            return@Bloque
        }
        LinearProgressIndicator(
            progress = { (s.porcentaje / 100.0).coerceIn(0.0, 1.0).toFloat() },
            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
            color = color,
            trackColor = Borde,
            drawStopIndicator = {},
        )
        // Lo reportado por la cuadrilla (por validar) no se mezcla con lo validado por el supervisor
        Cifras(
            Triple("Asignadas", s.asignadas, Marca.Azul),
            Triple("Validadas", (s.ejecutadas - s.porValidar).coerceAtLeast(0), Marca.VerdeBandera),
            Triple("Por validar", s.porValidar, Marca.Azul),
            Triple("En ejecución", s.enEjecucion, Marca.Naranja),
            Triple("Pendientes", s.pendientes, MaterialTheme.colorScheme.onSurface),
        )
        Notas(
            s.atrasadas.takeIf { it > 0 }?.let { plural(it, "atrasada", "atrasadas") } to Semaforo.Vencido,
            s.suspendidas.takeIf { it > 0 }?.let { plural(it, "no ejecutada", "no ejecutadas") } to Semaforo.PorVencer,
        )
        if (r.dias.isNotEmpty()) DiasDeLaSemana(r.dias)
    }
}

/** Siete columnas, una por día: cuántas partidas tenía y cuántas cerró. */
@Composable
private fun DiasDeLaSemana(dias: List<AvanceDia>) {
    val hoy = Peru.hoy()
    val tope = (dias.maxOfOrNull { it.asignadas } ?: 0).coerceAtLeast(1)
    val letras = listOf("L", "M", "M", "J", "V", "S", "D")
    Row(Modifier.fillMaxWidth().height(70.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        dias.forEachIndexed { i, d ->
            val fecha = runCatching { LocalDate.parse(d.fecha) }.getOrNull()
            val esHoy = fecha == hoy
            Column(Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
                    if (d.asignadas > 0) {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .fillMaxHeight(d.asignadas.toFloat() / tope)
                                .background(Marca.Azul.copy(alpha = 0.15f), RoundedCornerShape(4.dp)),
                        )
                        if (d.ejecutadas > 0) {
                            Box(
                                Modifier
                                    .fillMaxWidth()
                                    .fillMaxHeight(d.ejecutadas.toFloat() / tope)
                                    .background(Marca.VerdeBandera, RoundedCornerShape(4.dp)),
                            )
                        }
                    }
                }
                Text(
                    letras.getOrElse(i) { "" },
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (esHoy) FontWeight.Bold else FontWeight.Normal,
                    color = if (esHoy) Marca.Azul else TintaSuave,
                )
            }
        }
    }
}

/**
 * El panel por PCI activo (SEG-V2-OBS-23/24): los mismos estados del módulo
 * PCI —por atender, en ejecución, conformes y observados— y los vencidos
 * como condición de plazo. Cada cifra abre la lista ya filtrada.
 */
@Composable
private fun BloquePci(panel: List<PanelDePci>, alAbrir: (estado: String?, plazo: String?, pci: String?) -> Unit) {
    val vencidos = panel.sumOf { it.vencidos }
    Bloque(
        "Estado actual de PCI activos",
        destacado = if (vencidos > 0) "$vencidos ${if (vencidos == 1) "ítem vencido" else "ítems vencidos"}" else null,
        colorDestacado = Semaforo.Vencido,
        alTocar = { alAbrir(null, null, null) },
    ) {
        if (panel.isEmpty()) {
            Text(
                "No tienes PCI activos.",
                style = MaterialTheme.typography.bodySmall,
                color = TintaSuave,
            )
            return@Bloque
        }
        panel.forEach { p ->
            Text(p.codigo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = Marca.Azul,
                modifier = Modifier.clickable { alAbrir(null, null, p.pciId) }.padding(vertical = 6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                CifraPci("Por atender", p.porAtender, pe.servicon.sigov.ui.theme.Texto3, Modifier.weight(1f)) { alAbrir("POR_ATENDER", null, p.pciId) }
                CifraPci("En ejecución", p.enEjecucion, Semaforo.PorVencer, Modifier.weight(1f)) { alAbrir("EN_EJECUCION", null, p.pciId) }
                CifraPci("Observados", p.observados, Semaforo.Vencido, Modifier.weight(1f)) { alAbrir("OBSERVADOS", null, p.pciId) }
            }
            // Ronda 7 (R7-JEF-01): la revisión SERVICON y la decisión de COVINCA, cada una aparte
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                CifraPci("Revisión\nSERVICON", p.conformes, Semaforo.Levantado, Modifier.weight(1f)) { alAbrir("CONFORMES", null, p.pciId) }
                CifraPci("Validado\nsin publicar", p.sinPublicar, pe.servicon.sigov.ui.theme.Primario, Modifier.weight(1f)) { alAbrir("SIN_PUBLICAR", null, p.pciId) }
                CifraPci("Pendiente\nCOVINCA", p.publicados, pe.servicon.sigov.ui.theme.PrimarioOscuro, Modifier.weight(1f)) { alAbrir("PUBLICADO", null, p.pciId) }
                CifraPci("Conformes\nCOVINCA", p.validados, pe.servicon.sigov.ui.theme.Estado.Verde.texto, Modifier.weight(1f)) { alAbrir("VALIDADOS", null, p.pciId) }
            }
            if (p.vencidos > 0) {
                Text(
                    "${p.vencidos} ${if (p.vencidos == 1) "ítem vencido" else "ítems vencidos"} sin terminar · ver",
                    style = MaterialTheme.typography.bodySmall,
                    color = Semaforo.Vencido,
                    modifier = Modifier.clickable { alAbrir("PENDIENTES", "VENCIDO", p.pciId) }.padding(vertical = 2.dp),
                )
            }
        }
    }
}

@Composable
private fun CifraPci(etiqueta: String, n: Int, color: Color, modifier: Modifier, alTocar: () -> Unit) {
    Column(
        modifier
            .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .background(color.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .clickable(onClick = alTocar)
            .heightIn(min = 56.dp)
            .padding(vertical = 8.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("$n", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = color)
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, maxLines = 2, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

@Composable
private fun BloqueEvidencias(r: ResumenAvance, alTocar: () -> Unit) {
    val e = r.evidencias
    Bloque(
        "Evidencias",
        destacado = if (e.registros == 0) null else "${e.completas * 100 / e.registros}%",
        colorDestacado = if (e.incompletas == 0) Marca.VerdeBandera else Marca.Naranja,
        alTocar = alTocar,
    ) {
        if (e.registros == 0) {
            Text(
                "Esta semana todavía no hay registros.",
                style = MaterialTheme.typography.bodySmall,
                color = TintaSuave,
            )
            return@Bloque
        }
        Cifras(
            Triple("Completas", e.completas, Marca.VerdeBandera),
            Triple("Incompletas", e.incompletas, if (e.incompletas > 0) Semaforo.Urgente else Marca.Azul),
            Triple("Fotos", e.fotos, Marca.Azul),
        )
        Notas(
            e.sinFotos.takeIf { it > 0 }?.let { "$it sin fotos" } to Semaforo.Vencido,
            e.faltanFotos.takeIf { it > 0 }?.let { "$it con fotos de menos" } to Semaforo.PorVencer,
            e.sinDespues.takeIf { it > 0 }?.let { "$it sin «después»" } to Semaforo.PorVencer,
        )
    }
}

@Composable
private fun BloqueOtros(
    r: ResumenAvance,
    porSincronizar: Int,
    conError: Int,
    alAbrirCaja: () -> Unit,
    alAbrirMateriales: () -> Unit,
    alAbrirSincronizacion: () -> Unit,
) {
    val g = r.gastos
    val s = r.solicitudes
    TarjetaUx {
        Column(Modifier.padding(vertical = 8.dp)) {
            Text(
                "Otros",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            )
            FilaOtro(
                "Gastos de la semana",
                soles(g.total),
                listOfNotNull(
                    plural(g.cantidad, "gasto", "gastos"),
                    g.porRevisar.takeIf { it > 0 }?.let { "$it por revisar" },
                    g.observados.takeIf { it > 0 }?.let { plural(it, "observado", "observados") },
                    g.saldo?.let { "saldo ${soles(it)}" },
                ).joinToString(" · "),
                if (g.observados > 0) Semaforo.PorVencer else Marca.Azul,
                alAbrirCaja,
            )
            FilaOtro(
                "Solicitudes de depósito",
                (s.depositosAbiertas + s.depositosObservadas).toString(),
                listOfNotNull(
                    "${s.depositosAbiertas} en trámite",
                    s.depositosObservadas.takeIf { it > 0 }?.let { "$it observada por corregir" },
                    s.depositosAtendidas.takeIf { it > 0 }?.let { "$it atendida esta semana" },
                ).joinToString(" · "),
                if (s.depositosObservadas > 0) Semaforo.PorVencer else Marca.Azul,
                alAbrirCaja,
            )
            FilaOtro(
                "Pedidos de materiales",
                s.materialesAbiertos.toString(),
                listOfNotNull(
                    "${s.materialesAbiertos} en trámite",
                    s.materialesBorrador.takeIf { it > 0 }?.let { "$it en borrador" },
                ).joinToString(" · "),
                Marca.Azul,
                alAbrirMateriales,
            )
            FilaOtro(
                "Pendientes de sincronización",
                porSincronizar.toString(),
                when {
                    conError > 0 -> "$conError con error: revisa Sincronización"
                    porSincronizar == 0 -> "Todo está en la nube"
                    else -> "Se envían al haber señal"
                },
                when {
                    conError > 0 -> Semaforo.Vencido
                    porSincronizar > 0 -> Marca.Naranja
                    else -> Marca.VerdeBandera
                },
                alAbrirSincronizacion,
            )
        }
    }
}

@Composable
private fun FilaOtro(titulo: String, valor: String, detalle: String, color: Color, alTocar: () -> Unit) {
    Surface(onClick = alTocar, color = Color.Transparent, modifier = Modifier.fillMaxWidth()) {
        Row(
            Modifier.heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(titulo, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                Text(detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave)
            }
            Text(valor, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = color)
            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = TintaSuave)
        }
    }
}

/** El título de cada bloque de Mi Avance: hoy, PCI y la semana elegida (REV3-OBS-22). */
@Composable
private fun TituloDeBloque(titulo: String, detalle: String) {
    Column(Modifier.fillMaxWidth().padding(start = 4.dp, top = 4.dp)) {
        Text(titulo, style = MaterialTheme.typography.titleMedium, color = pe.servicon.sigov.ui.theme.Texto)
        Text(detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave)
    }
}
