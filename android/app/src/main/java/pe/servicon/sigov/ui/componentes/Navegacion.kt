package pe.servicon.sigov.ui.componentes

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.ripple
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import pe.servicon.sigov.ui.theme.Primario
import pe.servicon.sigov.ui.theme.Texto3
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Work
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave

/**
 * Las cuatro secciones de la barra inferior.
 *
 * Son las que dibujó Elvis. No son todos los módulos —serían demasiados para
 * el pulgar— sino los cuatro sitios a los que se vuelve todo el día.
 */
enum class SeccionInferior(
    val ruta: String,
    val etiqueta: String,
    val icono: ImageVector,
    /** El botón grande del centro (la cámara del jefe). */
    val destacada: Boolean = false,
) {
    INICIO("jornada", "Inicio", Icons.Outlined.Home),
    // Rediseño UX (12/2026, llamada con Elvis): el jefe tiene cinco destinos
    // y la cámara siempre a un toque, en el centro.
    HOY("jornada", "Hoy", Icons.Outlined.Home),
    PCI_JEFE("pci", "PCI", Icons.Outlined.Checklist),
    FOTO("foto", "Foto", Icons.Outlined.PhotoCamera, destacada = true),
    REPORTE("parte", "Reporte", Icons.Outlined.Description),
    MAS("mas", "Más", Icons.Outlined.GridView),
    TRABAJOS("trabajos", "Trabajos", Icons.Outlined.Work),
    FOTOS("evidencias", "Fotos", Icons.Outlined.CameraAlt),
    PERFIL("perfil", "Perfil", Icons.Outlined.Person),
    // Roles de gestión y consulta (revisión visual 18/11): módulos web dentro de la app
    GESTION("portal/gestion", "Gestión", Icons.Outlined.Layers),
    ALERTAS("portal/alertas", "Alertas", Icons.Outlined.Notifications),
    REPORTES("portal/reportes", "Reportes", Icons.Outlined.BarChart),
    PCI("portal/pci", "PCI", Icons.Outlined.Flag),
    OBSERVACIONES("portal/observaciones", "Observaciones", Icons.Outlined.ChatBubbleOutline),
    INSPECCIONES("portal/inspecciones", "Inspecciones", Icons.Outlined.Assignment),
    HALLAZGOS("portal/hallazgos", "Hallazgos", Icons.Outlined.WarningAmber),
}

/** La barra de cada rol, como en sus maquetas móviles. */
fun seccionesDelRol(rol: String?): List<SeccionInferior> = when (rol) {
    null, "jefe_cuadrilla" -> listOf(SeccionInferior.HOY, SeccionInferior.PCI_JEFE, SeccionInferior.FOTO, SeccionInferior.REPORTE, SeccionInferior.MAS)
    "visor" -> listOf(SeccionInferior.INICIO, SeccionInferior.PCI, SeccionInferior.OBSERVACIONES, SeccionInferior.REPORTES, SeccionInferior.PERFIL)
    "ing_seguridad" -> listOf(SeccionInferior.INICIO, SeccionInferior.INSPECCIONES, SeccionInferior.HALLAZGOS, SeccionInferior.REPORTES, SeccionInferior.PERFIL)
    else -> listOf(SeccionInferior.INICIO, SeccionInferior.GESTION, SeccionInferior.ALERTAS, SeccionInferior.REPORTES, SeccionInferior.PERFIL)
}

/** La pantalla web que abre cada sección para ese rol. */
fun rutaWeb(seccion: SeccionInferior, rol: String?): String = when (seccion) {
    SeccionInferior.GESTION -> if (rol == "admin") "/gestion/usuarios" else "/revision-reportes"
    SeccionInferior.ALERTAS -> if (rol == "admin") "/alertas" else "/notificaciones"
    SeccionInferior.REPORTES -> "/reportes"
    SeccionInferior.PCI -> "/pci"
    SeccionInferior.OBSERVACIONES -> "/revision"
    SeccionInferior.INSPECCIONES -> "/ssoma/inspecciones"
    SeccionInferior.HALLAZGOS -> "/ssoma/hallazgos"
    else -> "/dashboard"
}

/**
 * La barra inferior.
 *
 * Objetivos táctiles grandes: se usa de pie, con guantes y con una sola mano,
 * así que cada destino ocupa todo su ancho y toda la altura de la barra. El
 * activo lleva una píldora tenue del azul de acción detrás del ícono.
 */
@Composable
fun BarraInferior(
    actual: SeccionInferior,
    alIr: (SeccionInferior) -> Unit,
    pendientes: Int = 0,
    secciones: List<SeccionInferior> = SeccionInferior.entries,
) {
    Surface(color = Color.White) {
        Column {
            HorizontalDivider(color = Borde)
            Row(
                Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .height(68.dp)
                    .selectableGroup(),
            ) {
                secciones.forEach { seccion ->
                    val activa = seccion == actual
                    val color = if (activa) Primario else Texto3
                    val contador = if ((seccion == SeccionInferior.INICIO || seccion == SeccionInferior.HOY) && pendientes > 0) pendientes else 0
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .selectable(
                                selected = activa,
                                onClick = { alIr(seccion) },
                                role = Role.Tab,
                                interactionSource = remember { MutableInteractionSource() },
                                indication = ripple(bounded = false, radius = 36.dp),
                            )
                            .semantics(mergeDescendants = true) {
                                if (contador > 0) stateDescription = "$contador por enviar"
                            },
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Box(
                                Modifier
                                    .size(width = 56.dp, height = 32.dp)
                                    .background(
                                        when {
                                            seccion.destacada -> Primario
                                            activa -> pe.servicon.sigov.ui.theme.PildoraNav
                                            else -> Color.Transparent
                                        },
                                        pe.servicon.sigov.ui.theme.FormasSigov.large,
                                    ),
                            )
                            Icon(
                                seccion.icono,
                                contentDescription = null,
                                tint = if (seccion.destacada) Color.White else color,
                                modifier = Modifier.size(22.dp),
                            )
                            // Lo pendiente de enviar se avisa donde el capataz
                            // mira, no escondido en un menú.
                            if (contador > 0) {
                                Box(
                                    Modifier
                                        .align(Alignment.TopEnd)
                                        .offset(x = (-6).dp, y = (-4).dp)
                                        .background(Primario, RoundedCornerShape(8.dp))
                                        .border(1.5.dp, Color.White, RoundedCornerShape(8.dp))
                                        .padding(horizontal = 5.dp),
                                ) {
                                    Text(
                                        if (contador > 9) "9+" else "$contador",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = Color.White,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            seccion.etiqueta,
                            style = MaterialTheme.typography.labelSmall,
                            // El rótulo de Foto sigue al resto: en azul solo si está activa.
                            // Antes iba siempre en azul y parecía haber dos pestañas activas.
                            color = color,
                            fontWeight = if (activa) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}
