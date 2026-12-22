package pe.servicon.sigov.ui.inicio

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.TintaSuave

/**
 * Rediseño UX (12/2026, llamada con Elvis): las pantallas de acceso del jefe.
 *
 * «Foto» es el botón verde del centro: pregunta qué se va a fotografiar y
 * lleva a la pantalla de siempre (cada una abre su misma cámara). «Más» junta,
 * agrupado y corto, todo lo que antes eran dieciséis azulejos iguales. Solo
 * navegan: no guardan ni cambian nada por sí mismas.
 */

/** Una fila de acceso: icono en pastilla de color, título, detalle y flecha. */
data class Acceso(
    val icono: ImageVector,
    val titulo: String,
    val detalle: String,
    val color: Color,
    val insignia: String? = null,
    val alTocar: () -> Unit,
)

@Composable
fun GrupoDeAccesos(titulo: String, accesos: List<Acceso>, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(
            titulo,
            style = MaterialTheme.typography.titleMedium,
            color = pe.servicon.sigov.ui.theme.Texto,
            modifier = Modifier.padding(start = 4.dp, top = 14.dp, bottom = 8.dp),
        )
        Surface(
            color = Color.White,
            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
            border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column {
                accesos.forEachIndexed { i, a ->
                    FilaDeAcceso(a)
                    if (i < accesos.lastIndex) HorizontalDivider(color = Borde, modifier = Modifier.padding(start = 68.dp))
                }
            }
        }
    }
}

@Composable
fun FilaDeAcceso(a: Acceso) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(onClick = a.alTocar)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(
            Modifier.size(40.dp).background(a.color.copy(alpha = 0.12f), pe.servicon.sigov.ui.theme.FormasSigov.medium),
            contentAlignment = Alignment.Center,
        ) { Icon(a.icono, contentDescription = null, tint = a.color, modifier = Modifier.size(22.dp)) }
        Column(Modifier.weight(1f)) {
            Text(a.titulo, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(a.detalle, style = MaterialTheme.typography.bodySmall, color = TintaSuave, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        a.insignia?.let {
            Surface(color = Marca.Naranja, shape = pe.servicon.sigov.ui.theme.FormasSigov.medium) {
                Text(it, style = MaterialTheme.typography.labelSmall, color = Color.White, fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp))
            }
        }
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = TintaSuave)
    }
}

/** «Foto»: qué se va a fotografiar, y a su pantalla. */
@Composable
fun PantallaFoto(
    alAbrirPci: () -> Unit,
    alAbrirProgramacion: () -> Unit,
    alAbrirAst: () -> Unit,
    alAbrirCharla: () -> Unit,
    alAbrirHigiene: () -> Unit,
    alAbrirVehiculos: () -> Unit,
    alAbrirObservaciones: () -> Unit,
    alAbrirGaleria: () -> Unit,
) {
    ArmazonDeApartado(titulo = "Tomar foto", seccion = "¿Qué vas a fotografiar?") {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 14.dp).padding(bottom = 16.dp),
        ) {
            GrupoDeAccesos(
                "Trabajo",
                listOf(
                    Acceso(Icons.Outlined.Checklist, "Un ítem PCI", "Antes, durante y después del ítem", Marca.VerdeBandera, alTocar = alAbrirPci),
                    Acceso(Icons.Outlined.CalendarMonth, "Un trabajo programado", "Lo que te toca hoy", Marca.Azul, alTocar = alAbrirProgramacion),
                    Acceso(Icons.Outlined.ReportProblem, "Una observación de campo", "Algo en la vía, con GPS", Marca.Naranja, alTocar = alAbrirObservaciones),
                ),
            )
            GrupoDeAccesos(
                "Formatos SSOMA del día",
                listOf(
                    Acceso(Icons.Outlined.HealthAndSafety, "ATS", "Análisis de Trabajo Seguro firmado", Marca.Azul, alTocar = alAbrirAst),
                    Acceso(Icons.Outlined.Campaign, "Charla de 5 minutos", "El formato firmado", Marca.Azul, alTocar = alAbrirCharla),
                    Acceso(Icons.Outlined.CleanHands, "Checklist de higiene", "El formato del día", Marca.Azul, alTocar = alAbrirHigiene),
                    Acceso(Icons.Outlined.DirectionsCar, "Checklist vehicular", "Por vehículo", Marca.Azul, alTocar = alAbrirVehiculos),
                ),
            )
            GrupoDeAccesos(
                "Mis fotos",
                listOf(Acceso(Icons.Outlined.PhotoLibrary, "Ver las fotos tomadas", "De la programación y de tus PCI", TintaSuave, alTocar = alAbrirGaleria)),
            )
        }
    }
}

/** «Más»: lo que no se usa todo el día, agrupado. */
@Composable
fun PantallaMas(
    vm: JornadaViewModel,
    alAbrir: (String) -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    ArmazonDeApartado(
        titulo = "Más",
        seccion = listOf(estado.cuadrillaCodigo, estado.nombre).filter { it.isNotBlank() }.joinToString(" · "),
    ) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 14.dp).padding(bottom = 16.dp),
        ) {
            GrupoDeAccesos(
                "Registrar",
                listOf(
                    Acceso(Icons.Outlined.AccountBalanceWallet, "Mi caja", if (estado.saldo == "—") "Saldo y gastos" else "Saldo ${estado.saldo}", Marca.VerdeBandera) { alAbrir("caja") },
                    Acceso(Icons.Outlined.ReportProblem, "Observaciones de campo", "Lo que no está en el inventario", Marca.Naranja) { alAbrir("observaciones") },
                    Acceso(Icons.Outlined.PhotoLibrary, "Fotos / Evidencias", "Todas las fotos de la cuadrilla", Marca.Azul) { alAbrir("evidencias") },
                ),
            )
            GrupoDeAccesos(
                "Consultar",
                listOf(
                    Acceso(Icons.Outlined.CalendarMonth, "Programación de la semana", "Lunes a sábado", Marca.Azul) { alAbrir("semana") },
                    Acceso(Icons.Outlined.BarChart, "Mi avance", "Cumplimiento del día y de la semana", Marca.VerdeBandera) { alAbrir("avance") },
                    Acceso(Icons.Outlined.Map, "Inventario vial", "Qué hay en tu tramo, en el mapa", Marca.Azul) { alAbrir("inventario") },
                ),
            )
            GrupoDeAccesos(
                "SSOMA",
                listOf(
                    Acceso(Icons.Outlined.HealthAndSafety, "ATS", "Análisis de Trabajo Seguro", Marca.Azul) { alAbrir("ast") },
                    Acceso(Icons.Outlined.Campaign, "Charlas", "Charla de 5 minutos", Marca.Azul) { alAbrir("charlas") },
                    Acceso(Icons.Outlined.CleanHands, "Higiene", "Checklist del día", Marca.Azul) { alAbrir("higiene") },
                    Acceso(Icons.Outlined.MedicalServices, "Equipos SSOMA", "Extintores, botiquines", Marca.Azul) { alAbrir("equipos") },
                    Acceso(Icons.Outlined.DirectionsCar, "Vehículos", "Papeles y revisión", Marca.Azul) { alAbrir("vehiculos") },
                    Acceso(Icons.Outlined.WarningAmber, "Hallazgos SSOMA", "Responder con evidencia", Semaforo.Vencido) { alAbrir("hallazgos") },
                ),
            )
            GrupoDeAccesos(
                "App",
                listOf(
                    Acceso(Icons.Outlined.Notifications, "Avisos", "PCI, observaciones y SSOMA", Marca.Azul,
                        insignia = estado.avisos.takeIf { it > 0 }?.let { if (it > 99) "99+" else "$it" }) { alAbrir("avisos") },
                    Acceso(
                        Icons.Outlined.CloudSync, "Sincronización",
                        when {
                            estado.rechazados > 0 -> "${estado.rechazados} rechazado(s) · revisa"
                            estado.pendientes > 0 -> "${estado.pendientes} por enviar"
                            else -> "Todo enviado"
                        },
                        if (estado.pendientes > 0 || estado.rechazados > 0) Marca.Naranja else Marca.VerdeBandera,
                    ) { alAbrir("sincronizacion") },
                    Acceso(Icons.Outlined.Settings, "Configuración", "Sello y envío de fotos", TintaSuave) { alAbrir("configuracion") },
                    Acceso(Icons.Outlined.Person, "Mi perfil y sesión", "Tu cuenta en este celular", TintaSuave) { alAbrir("perfil") },
                ),
            )
        }
    }
}
