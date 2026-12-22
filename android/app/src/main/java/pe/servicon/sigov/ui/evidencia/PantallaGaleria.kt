package pe.servicon.sigov.ui.evidencia

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import pe.servicon.sigov.datos.EvidenciaEnGaleria
import pe.servicon.sigov.datos.Fase
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.codigoCortoDePci
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.runtime.saveable.rememberSaveable
import pe.servicon.sigov.ui.documentos.CajaDeAviso
import pe.servicon.sigov.ui.documentos.EtiquetaColor
import pe.servicon.sigov.ui.documentos.IconoEnCuadro
import pe.servicon.sigov.ui.documentos.TarjetaBlanca
import pe.servicon.sigov.ui.documentos.VacioConIcono
import pe.servicon.sigov.ui.theme.AzulClaro
import pe.servicon.sigov.ui.theme.AzulSuave
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave
import pe.servicon.sigov.ui.theme.Semaforo
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Evidencias del jefe de cuadrilla, según el boceto de Elvis (13/10/2026).
 *
 * Fecha inicio y fecha final con calendario (y los atajos Hoy, 7, 15 y 30
 * días), origen MR o PCI, un buscador que sugiere actividades y PCI, y las
 * fotos agrupadas por trabajo: cada actividad de la programación en su día y
 * cada ítem de PCI, con sus miniaturas. Solo visualización: exportar es del
 * supervisor y de COVINCA, desde la web.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaGaleria(
    vm: GaleriaViewModel = hiltViewModel(),
    alVolver: () -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    var grupo by remember { mutableStateOf<GrupoDeFotos?>(null) }
    var abierta by remember { mutableStateOf<EvidenciaEnGaleria?>(null) }
    var verFiltros by rememberSaveable { mutableStateOf(false) }

    ArmazonDeApartado(
        titulo = "Evidencias",
        seccion = "Apartado 4.13",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = if (estado.cuadrilla == "Todas las cuadrillas") "Las fotos de todas las cuadrillas: de la programación y de los PCI. Solo visualización."
            else "Las fotos de tu cuadrilla: de la programación y de tus PCI. Solo visualización.",
    ) { relleno ->
        LazyColumn(
            Modifier.fillMaxSize().padding(relleno),
            contentPadding = PaddingValues(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Rediseño UX (12/2026): arriba solo el buscador y los atajos de
            // periodo; las fechas exactas, el origen y los PCI van plegados en
            // «Más filtros» para que las fotos se vean sin bajar.

            // ─── Buscador con sugerencias ───────────────────────────────
            item {
                Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp)) {
                    OutlinedTextField(
                        value = estado.busqueda,
                        onValueChange = vm::buscar,
                        placeholder = { Text("Buscar por actividad o PCI") },
                        leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                        trailingIcon = {
                            if (estado.busqueda.isNotEmpty()) {
                                IconButton(onClick = { vm.buscar("") }) {
                                    Icon(Icons.Outlined.Close, contentDescription = "Limpiar")
                                }
                            }
                        },
                        singleLine = true,
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        colors = OutlinedTextFieldDefaults.colors(
                            unfocusedContainerColor = Color.White,
                            focusedContainerColor = Color.White,
                            unfocusedBorderColor = Borde,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (estado.sugerencias.isNotEmpty()) {
                        Surface(
                            color = Color.White,
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
                            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                        ) {
                            Column {
                                estado.sugerencias.forEach { s ->
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .clickable { vm.buscar(s) }
                                            .heightIn(min = 48.dp)
                                            .padding(horizontal = 14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(Icons.Outlined.Search, contentDescription = null, tint = TintaSuave, modifier = Modifier.size(18.dp))
                                        Spacer(Modifier.width(10.dp))
                                        Text(s, style = MaterialTheme.typography.bodyMedium)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // ─── Periodo ────────────────────────────────────────────────
            item {
                Fichas {
                    Periodo.entries.forEach { p ->
                        FilterChip(
                            selected = estado.periodo == p,
                            onClick = { vm.cambiarPeriodo(p) },
                            label = { Text(p.etiqueta) },
                            colors = verde(),
                            modifier = Modifier.height(40.dp),
                        )
                    }
                }
            }

            // ─── Más filtros (plegable): fechas, origen y PCI ───────────
            item {
                val filtrosActivos = (if (estado.origen != OrigenDeFoto.entries.first()) 1 else 0) + estado.pcis.size
                Surface(
                    color = Color.White,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
                    border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                ) {
                    Column {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable { verFiltros = !verFiltros }
                                .heightIn(min = 56.dp)
                                .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Outlined.Tune, contentDescription = null, tint = Marca.Azul, modifier = Modifier.size(22.dp))
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                Text("Más filtros", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                                Text(
                                    "${estado.desde.format(DD_MM_AAAA)} – ${estado.hasta.format(DD_MM_AAAA)} · ${estado.origen.etiqueta}" +
                                        if (estado.pcis.isNotEmpty()) " · ${estado.pcis.size} PCI" else "",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TintaSuave,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (filtrosActivos > 0) {
                                Badge(containerColor = Marca.VerdeBandera) { Text("$filtrosActivos") }
                                Spacer(Modifier.width(8.dp))
                            }
                            Icon(
                                if (verFiltros) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                                contentDescription = if (verFiltros) "Ocultar filtros" else "Ver filtros",
                                tint = TintaSuave,
                            )
                        }
                        if (verFiltros) {
                            HorizontalDivider(color = Borde)
                            Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    CampoDeFecha("Fecha inicio", estado.desde, Modifier.weight(1f), vm::cambiarDesde)
                                    CampoDeFecha("Fecha final", estado.hasta, Modifier.weight(1f), vm::cambiarHasta)
                                }
                                Text(
                                    "Origen",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = TintaSuave,
                                    modifier = Modifier.padding(horizontal = 14.dp),
                                )
                                Fichas {
                                    OrigenDeFoto.entries.forEach { o ->
                                        FilterChip(
                                            selected = estado.origen == o,
                                            onClick = { vm.cambiarOrigen(o) },
                                            label = { Text(o.etiqueta) },
                                            colors = verde(),
                                            modifier = Modifier.height(40.dp),
                                        )
                                    }
                                    if (estado.origen != OrigenDeFoto.MR) {
                                        estado.pcisDelRango.forEach { codigo ->
                                            FilterChip(
                                                selected = codigo in estado.pcis,
                                                onClick = { vm.alternarPci(codigo) },
                                                label = { Text(codigoCortoDePci(codigo) ?: codigo) },
                                                colors = verde(),
                                                modifier = Modifier.height(40.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item {
                Row(
                    Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Evidencias encontradas: ${estado.visibles.size}",
                        style = MaterialTheme.typography.titleSmall,
                        color = TintaSuave,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = vm::alternarOrden, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(if (estado.masRecientes) "Ordenar" else "Más antiguas", color = AzulClaro)
                        Spacer(Modifier.width(4.dp))
                        Icon(Icons.Outlined.SwapVert, contentDescription = "Cambiar el orden", modifier = Modifier.size(18.dp), tint = AzulClaro)
                    }
                }
            }

            when {
                estado.cargando -> item {
                    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }

                estado.error != null -> item {
                    CajaDeAviso(
                        estado.error!!,
                        MaterialTheme.colorScheme.error,
                        Modifier.padding(horizontal = 16.dp),
                        icono = Icons.Outlined.ErrorOutline,
                    )
                }

                estado.grupos.isEmpty() -> item {
                    VacioConIcono(
                        icono = Icons.Outlined.PhotoLibrary,
                        titulo = "Sin fotos en esas fechas",
                        detalle = "Amplía las fechas o quita algún filtro.",
                        modifier = Modifier.padding(horizontal = 16.dp),
                    )
                }

                else -> items(estado.grupos, key = { it.clave }) { g ->
                    TarjetaDeGrupo(
                        grupo = g,
                        alAbrir = { grupo = g },
                        alAbrirFoto = { abierta = it },
                    )
                }
            }

            item {
                Row(
                    Modifier.fillMaxWidth().padding(16.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Visibility, contentDescription = null, tint = TintaSuave, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Solo visualización · Sin exportar", style = MaterialTheme.typography.labelLarge, color = TintaSuave)
                }
            }
        }
    }

    grupo?.let { g ->
        ModalBottomSheet(onDismissRequest = { grupo = null }, containerColor = Color.White) {
            Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
                EtiquetaColor(g.origen, Marca.Azul)
                Spacer(Modifier.height(6.dp))
                Text(g.titulo, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text(
                    listOf(fechaCorta(g.fecha), g.ubicacion).filter { it.isNotBlank() }.joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
                Spacer(Modifier.height(10.dp))
                LazyVerticalGrid(
                    columns = GridCells.Fixed(3),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.heightIn(max = 520.dp),
                ) {
                    items(g.fotos, key = { it.id }) { foto -> Miniatura(foto, alTocar = { abierta = foto }) }
                }
            }
        }
    }

    abierta?.let { foto ->
        VisorDeFoto(foto = foto, alCerrar = { abierta = null })
    }
}

@Composable
private fun TarjetaDeGrupo(grupo: GrupoDeFotos, alAbrir: () -> Unit, alAbrirFoto: (EvidenciaEnGaleria) -> Unit) {
    TarjetaBlanca(modifier = Modifier.padding(horizontal = 16.dp), alTocar = alAbrir) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoEnCuadro(
                    if (grupo.esPci) Icons.Outlined.Description else Icons.Outlined.Event,
                    if (grupo.esPci) Marca.Naranja else Marca.Azul,
                    40.dp,
                )
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        grupo.origen,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (grupo.esPci) Marca.Naranja else Marca.Azul,
                    )
                    Text(grupo.titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold,
                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                Text(fechaCorta(grupo.fecha), style = MaterialTheme.typography.labelMedium,
                    color = TintaSuave)
            }
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (grupo.ubicacion.isNotBlank()) {
                    Icon(Icons.Outlined.Place, contentDescription = null, modifier = Modifier.size(15.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(3.dp))
                }
                Text(
                    grupo.ubicacion,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    "${grupo.fotos.size} ${if (grupo.fotos.size == 1) "foto" else "fotos"}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                grupo.fotos.take(4).forEach { foto ->
                    Box(Modifier.weight(1f)) { Miniatura(foto, alTocar = { alAbrirFoto(foto) }, conEtapa = false) }
                }
                if (grupo.fotos.size > 4) {
                    Box(
                        Modifier
                            .weight(1f)
                            .aspectRatio(1f)
                            .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
                            .background(AzulSuave)
                            .clickable(onClick = alAbrir),
                        contentAlignment = Alignment.Center,
                    ) { Text("+${grupo.fotos.size - 4}", style = MaterialTheme.typography.titleSmall, color = Marca.Azul, fontWeight = FontWeight.Bold) }
                } else repeat(5 - grupo.fotos.size.coerceAtMost(4)) { Spacer(Modifier.weight(1f)) }
                Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = TintaSuave)
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (grupo.antes + grupo.durante + grupo.despues == 0 && grupo.generales > 0) {
                    // Solo complementarias: «General: N foto(s)» (OBS 6)
                    Etapa("General:", grupo.generales, if (grupo.generales == 1) " foto" else " fotos")
                } else {
                    Etapa("A", grupo.antes)
                    Etapa("D", grupo.durante)
                    Etapa("DP", grupo.despues)
                    if (grupo.generales > 0) Etapa("General", grupo.generales)
                }
            }
        }
    }
}

@Composable
private fun Etapa(letra: String, n: Int, sufijo: String = "") {
    val color = if (n > 0) Semaforo.EnPlazo else TintaSuave
    Text(
        "$letra $n$sufijo",
        style = MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.SemiBold,
        color = color,
        modifier = Modifier
            .background(color.copy(alpha = 0.10f), RoundedCornerShape(50))
            .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/** Un campo de fecha que abre el calendario (Elvis: «presiono y me sale un calendario»). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CampoDeFecha(etiqueta: String, fecha: LocalDate, modifier: Modifier, alElegir: (LocalDate) -> Unit) {
    var abierto by remember { mutableStateOf(false) }
    OutlinedCard(
        onClick = { abierto = true },
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        colors = CardDefaults.outlinedCardColors(containerColor = Color.White),
        border = androidx.compose.foundation.BorderStroke(1.dp, Borde),
        modifier = modifier.heightIn(min = 56.dp),
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = Marca.Azul, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Column {
                Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = TintaSuave)
                Text(fecha.format(DD_MM_AAAA), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            }
        }
    }
    if (abierto) {
        val hoy = Peru.hoy()
        val estadoFecha = rememberDatePickerState(
            initialSelectedDateMillis = fecha.atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                    !Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate().isAfter(hoy)
            },
        )
        DatePickerDialog(
            onDismissRequest = { abierto = false },
            confirmButton = {
                TextButton(onClick = {
                    estadoFecha.selectedDateMillis?.let { alElegir(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()) }
                    abierto = false
                }) { Text("Aceptar") }
            },
            dismissButton = { TextButton(onClick = { abierto = false }) { Text("Cancelar") } },
        ) { DatePicker(state = estadoFecha) }
    }
}

@Composable
private fun Fichas(contenido: @Composable RowScope.() -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 14.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        content = contenido,
    )
}

@Composable
private fun verde() = FilterChipDefaults.filterChipColors(
    selectedContainerColor = Marca.VerdeBandera,
    selectedLabelColor = Color.White,
    containerColor = Color.White,
)

@Composable
private fun Miniatura(foto: EvidenciaEnGaleria, alTocar: () -> Unit, conEtapa: Boolean = true) {
    Box(
        Modifier
            .aspectRatio(1f)
            .clip(pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        AsyncImage(
            model = foto.rutaLocal?.let { File(it) } ?: foto.url,
            contentDescription = foto.actividad,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().clickable(onClick = alTocar),
        )
        if (conEtapa) {
            Text(
                Fase.entries.firstOrNull { it.valor == foto.phase }?.etiqueta ?: foto.phase,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = Color.White,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(4.dp)
                    .background(Marca.Azul.copy(alpha = 0.85f), RoundedCornerShape(6.dp))
                    .padding(horizontal = 6.dp, vertical = 1.dp),
            )
        }
        // Una foto que todavía no subió no sustenta nada todavía
        if (foto.rutaLocal != null && foto.url == null && foto.sha256 == null) {
            Text(
                "Por enviar",
                style = MaterialTheme.typography.labelMedium,
                color = Color.White,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(3.dp)
                    .background(Marca.Naranja, RoundedCornerShape(5.dp))
                    .padding(horizontal = 4.dp, vertical = 1.dp),
            )
        }
    }
}

private val DD_MM_AAAA = DateTimeFormatter.ofPattern("dd/MM/yyyy")

private fun fechaCorta(iso: String): String =
    runCatching { LocalDate.parse(iso.take(10)).format(DD_MM_AAAA) }.getOrDefault(iso)

/** Lo que ubica la foto: dónde, cuándo y de qué trabajo es. */
internal fun detalleDe(foto: EvidenciaEnGaleria): String =
    listOfNotNull(
        foto.actividad,
        foto.tramo,
        foto.progresiva?.let { Progresiva.aTexto(it) },
        codigoCortoDePci(foto.pciCodigo)?.let { c -> foto.pciItem?.let { "$c · ítem $it" } ?: c },
    ).joinToString(" · ")
