package pe.servicon.sigov.ui.programacion

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.servicon.sigov.datos.AvanceRepositorio
import pe.servicon.sigov.datos.CampoRepositorio
import pe.servicon.sigov.datos.ItemProgramado
import pe.servicon.sigov.datos.Peru
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.SesionRepositorio
import pe.servicon.sigov.datos.enCristiano
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.parte.BarraDeAccionUx
import pe.servicon.sigov.ui.parte.EtiquetaUx
import pe.servicon.sigov.ui.parte.IconoUx
import pe.servicon.sigov.ui.parte.TarjetaUx
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave
import pe.servicon.sigov.ui.theme.Semaforo
import java.time.LocalDate
import javax.inject.Inject

data class EstadoSemana(
    val cargando: Boolean = true,
    val lunes: LocalDate = AvanceRepositorio.semanaDe(Peru.hoy()).first,
    val dias: List<Pair<LocalDate, List<ItemProgramado>>> = emptyList(),
    val cuadrilla: String = "",
    val error: String? = null,
)

/**
 * La semana de programación, día por día (SEG-V2-OBS-25): desde la tarjeta
 * semanal de Mi Avance se abre la semana elegida con sus actividades; recién
 * al tocar un día se abre la programación diaria.
 */
@HiltViewModel
class SemanaViewModel @Inject constructor(
    ruta: SavedStateHandle,
    private val campo: CampoRepositorio,
    private val sesion: SesionRepositorio,
) : ViewModel() {
    private val _estado = MutableStateFlow(
        EstadoSemana(
            lunes = ruta.get<String>("lunes")?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
                ?.let { AvanceRepositorio.semanaDe(it).first }
                ?: AvanceRepositorio.semanaDe(Peru.hoy()).first,
        )
    )
    val estado: StateFlow<EstadoSemana> = _estado.asStateFlow()

    init { cargar() }

    fun mover(semanas: Long) {
        _estado.update { it.copy(lunes = it.lunes.plusWeeks(semanas), cargando = true) }
        cargar()
    }

    private fun cargar() {
        viewModelScope.launch {
            runCatching {
                val c = sesion.cuadrilla() ?: error("Tu usuario no dirige ninguna cuadrilla.")
                val lunes = _estado.value.lunes
                val dias = (0L..6L).map { d ->
                    val dia = lunes.plusDays(d)
                    dia to campo.programacionDelDia(c.servicioId, c.id, dia)
                }
                _estado.update { it.copy(cargando = false, dias = dias, cuadrilla = c.name) }
            }.onFailure { f -> _estado.update { it.copy(cargando = false, error = f.enCristiano()) } }
        }
    }
}

@Composable
fun PantallaSemana(
    vm: SemanaViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alAbrirDia: (String) -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val domingo = estado.lunes.plusDays(6)
    // Rediseño UX (12/2026): la semana como checklist de lunes a sábado; el
    // día elegido muestra sus partidas y abajo se abre su programación
    var elegido by rememberSaveable(estado.lunes) {
        mutableStateOf(Peru.hoy().takeIf { !it.isBefore(estado.lunes) && !it.isAfter(domingo) }?.toString() ?: estado.lunes.toString())
    }
    ArmazonDeApartado(
        titulo = "Programación semanal",
        seccion = "Semana del ${Peru.fechaCorta(estado.lunes)} al ${Peru.fechaCorta(domingo)}",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Toca un día para abrir su programación.",
    ) { relleno ->
        Column(Modifier.fillMaxSize().padding(relleno)) {
            Surface(color = Color.White) {
                Column {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { vm.mover(-1) }, modifier = Modifier.heightIn(min = 48.dp)) {
                            Icon(Icons.Outlined.ChevronLeft, contentDescription = "Semana anterior", modifier = Modifier.size(20.dp))
                            // Una línea siempre, también con la letra grande del celular (26/12)
                            Text("Anterior", maxLines = 1, softWrap = false)
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = { vm.mover(1) }, modifier = Modifier.heightIn(min = 48.dp)) {
                            Text("Siguiente", maxLines = 1, softWrap = false)
                            Icon(Icons.Outlined.ChevronRight, contentDescription = "Semana siguiente", modifier = Modifier.size(20.dp))
                        }
                    }
                    if (!estado.cargando && estado.error == null) {
                        // Lunes a sábado; el domingo solo si tiene partidas
                        val visibles = estado.dias.filter { (d, p) -> d.dayOfWeek != java.time.DayOfWeek.SUNDAY || p.isNotEmpty() }
                        Row(
                            Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            visibles.forEach { (dia, partidas) ->
                                DiaDeLaSemana(dia, partidas, dia.toString() == elegido, Modifier.weight(1f)) { elegido = dia.toString() }
                            }
                        }
                    }
                    HorizontalDivider(color = Borde)
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                when {
                    estado.cargando -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = Marca.Azul) }
                    estado.error != null -> Column(
                        Modifier.fillMaxSize().padding(24.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        IconoUx(Icons.Outlined.ErrorOutline, Semaforo.Vencido, 56.dp)
                        Spacer(Modifier.height(12.dp))
                        Text(estado.error!!, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
                    }
                    else -> {
                        val (dia, partidas) = estado.dias.firstOrNull { it.first.toString() == elegido } ?: estado.dias.firstOrNull() ?: return@Box
                        LazyColumn(
                            contentPadding = PaddingValues(14.dp, 12.dp, 14.dp, 24.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            item { CabeceraDelDia(dia, partidas) }
                            if (partidas.isEmpty()) {
                                item {
                                    TarjetaUx {
                                        Column(
                                            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 28.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                        ) {
                                            IconoUx(Icons.Outlined.EventAvailable, Marca.Azul, 52.dp)
                                            Spacer(Modifier.height(10.dp))
                                            Text("Sin partidas", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            } else {
                                item {
                                    TarjetaUx {
                                        Column {
                                            partidas.forEachIndexed { i, p ->
                                                if (i > 0) HorizontalDivider(color = Borde, modifier = Modifier.padding(start = 58.dp))
                                                FilaDePartida(p) { alAbrirDia(dia.toString()) }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (!estado.cargando && estado.error == null && estado.dias.isNotEmpty()) {
                BarraDeAccionUx {
                    val dia = estado.dias.firstOrNull { it.first.toString() == elegido }?.first ?: estado.lunes
                    Button(
                        onClick = { alAbrirDia(dia.toString()) },
                        colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                    ) {
                        Icon(Icons.Outlined.Checklist, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            "Abrir la programación del " + letraDelDia(dia).lowercase() + " " + dia.dayOfMonth,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}

private fun hechas(partidas: List<ItemProgramado>) = partidas.count { it.status in setOf("ejecutado", "validado", "por_validar") }

/** Un día de la tira: nombre, número, barrita y «hechas de total». */
@Composable
private fun DiaDeLaSemana(dia: LocalDate, partidas: List<ItemProgramado>, elegido: Boolean, modifier: Modifier, alTocar: () -> Unit) {
    val esHoy = dia == Peru.hoy()
    val total = partidas.size
    val ejecutadas = hechas(partidas)
    val completo = total > 0 && ejecutadas == total
    val tinta = if (elegido) Color.White else Marca.Azul
    Surface(
        onClick = alTocar,
        color = if (elegido) Marca.Azul else Color.White,
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        border = if (elegido) null else androidx.compose.foundation.BorderStroke(1.dp, if (esHoy) Marca.Azul else Borde),
        modifier = modifier,
    ) {
        Column(
            Modifier.padding(vertical = 6.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(letraDelDia(dia), style = MaterialTheme.typography.labelMedium, color = if (elegido) Color.White else TintaSuave)
            Text(dia.dayOfMonth.toString(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = tinta)
            Box(
                Modifier.fillMaxWidth(0.8f).height(4.dp)
                    .background(if (elegido) Color.White.copy(alpha = 0.3f) else Borde, RoundedCornerShape(2.dp)),
            ) {
                if (total > 0) {
                    Box(
                        Modifier.fillMaxWidth(ejecutadas.toFloat() / total).fillMaxHeight()
                            .background(Marca.Verde, RoundedCornerShape(2.dp)),
                    )
                }
            }
            Text(
                if (total == 0) "—" else "$ejecutadas/$total",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = when {
                    elegido -> Color.White
                    completo -> Marca.VerdeBandera
                    total == 0 -> TintaSuave
                    else -> Marca.Naranja
                },
            )
        }
    }
}

/** El día elegido: su nombre, si es hoy y cuánto va hecho. */
@Composable
private fun CabeceraDelDia(dia: LocalDate, partidas: List<ItemProgramado>) {
    val esHoy = dia == Peru.hoy()
    val ejecutadas = hechas(partidas)
    val noEjecutadas = partidas.count { it.status == "suspendido" }
    Row(Modifier.padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    Peru.fechaLarga(dia),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = Marca.Azul,
                )
                if (esHoy) {
                    Text(
                        " · HOY",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = Marca.VerdeBandera,
                        modifier = Modifier.padding(bottom = 2.dp),
                    )
                }
            }
            Text(
                if (partidas.isEmpty()) "Sin partidas" else "$ejecutadas de ${partidas.size} ejecutadas",
                style = MaterialTheme.typography.bodyMedium,
                color = TintaSuave,
            )
            if (noEjecutadas > 0) {
                Text("$noEjecutadas no ejecutada${if (noEjecutadas == 1) "" else "s"}", style = MaterialTheme.typography.labelMedium, color = Semaforo.PorVencer)
            }
        }
        if (partidas.isNotEmpty() && ejecutadas == partidas.size) {
            EtiquetaUx("Día completo", Marca.VerdeBandera, Icons.Outlined.CheckCircle)
        }
    }
}

/** Una partida del día como línea de checklist; tocarla abre el día. */
@Composable
private fun FilaDePartida(p: ItemProgramado, alTocar: () -> Unit) {
    val cerrada = p.status == "ejecutado"
    Row(
        Modifier.fillMaxWidth().clickable(onClick = alTocar).heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CasillaDeEstado(p.status)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                p.actividad ?: "Partida sin nombre",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = if (cerrada) TintaSuave else MaterialTheme.colorScheme.onSurface,
                textDecoration = if (cerrada) TextDecoration.LineThrough else null,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Progresiva.rango(p.progresivaInicio, p.progresivaFin)?.let {
                Text(
                    listOfNotNull(it, p.lado?.takeIf { l -> l.isNotBlank() }?.let { l -> pe.servicon.sigov.datos.Lados.codigo(l) ?: l }).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
            }
            EtiquetaDeEstado(p.status)
        }
        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = TintaSuave)
    }
}
