package pe.servicon.sigov.ui.componentes

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.BordeFuerte
import pe.servicon.sigov.ui.theme.Destructivo
import pe.servicon.sigov.ui.theme.Estado
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Primario
import pe.servicon.sigov.ui.theme.SuperficieSutil
import pe.servicon.sigov.ui.theme.Texto
import pe.servicon.sigov.ui.theme.Texto2
import pe.servicon.sigov.ui.theme.Texto3
import pe.servicon.sigov.ui.theme.TonoDeEstado

/*
 * Las piezas del sistema visual, las mismas de la web (docs/DESIGN.md):
 * franja de indicadores, fila de estado, insignia, aviso y botones. Solo
 * presentan; ninguna guarda ni cambia datos.
 */

// ─── Insignia ────────────────────────────────────────────────────────────

/** Una insignia de estado: radio 4, 12/500, borde de 1 px; con punto opcional. */
@Composable
fun Insignia(
    texto: String,
    tono: TonoDeEstado = Estado.Neutro,
    modifier: Modifier = Modifier,
    punto: Boolean = false,
) {
    Surface(
        color = tono.fondo,
        shape = MaterialTheme.shapes.extraSmall,
        border = BorderStroke(1.dp, tono.borde),
        modifier = modifier,
    ) {
        Row(
            Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (punto) {
                Box(Modifier.size(6.dp).background(tono.punto, CircleShape))
                Spacer(Modifier.width(5.dp))
            }
            Text(
                texto,
                style = MaterialTheme.typography.labelSmall,
                color = tono.texto,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

// ─── Aviso (banner) ──────────────────────────────────────────────────────

enum class TonoBanner(val tono: TonoDeEstado, val icono: ImageVector) {
    Info(Estado.Info, Icons.Outlined.Info),
    Exito(Estado.Verde, Icons.Outlined.CheckCircle),
    Aviso(Estado.Ambar, Icons.Outlined.WarningAmber),
    Error(Estado.Rojo, Icons.Outlined.ErrorOutline),
    Observado(Estado.Observado, Icons.Outlined.WarningAmber),
}

/**
 * Un aviso: fondo tenue del estado y filete izquierdo de 3 px, ícono en
 * línea (sin recuadro) y, si hace falta, una acción contorneada.
 */
@Composable
fun Banner(
    texto: String,
    modifier: Modifier = Modifier,
    tono: TonoBanner = TonoBanner.Info,
    titulo: String? = null,
    icono: ImageVector? = tono.icono,
    accion: String? = null,
    alAccion: () -> Unit = {},
) {
    val t = tono.tono
    Row(
        modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.small)
            .background(t.fondo)
            .height(IntrinsicSize.Min),
    ) {
        Box(Modifier.width(3.dp).fillMaxHeight().background(t.punto))
        Row(
            Modifier.weight(1f).padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icono != null) {
                Icon(icono, contentDescription = null, tint = t.texto, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
            }
            Column(Modifier.weight(1f)) {
                if (titulo != null) {
                    Text(titulo, style = MaterialTheme.typography.titleSmall, color = t.texto)
                }
                Text(texto, style = MaterialTheme.typography.bodySmall, color = if (titulo != null) Texto2 else t.texto)
            }
            if (accion != null) {
                Spacer(Modifier.width(8.dp))
                OutlinedButton(
                    onClick = alAccion,
                    shape = MaterialTheme.shapes.small,
                    border = BorderStroke(1.dp, t.borde),
                    colors = ButtonDefaults.outlinedButtonColors(containerColor = Color.White, contentColor = t.texto),
                    contentPadding = PaddingValues(horizontal = 12.dp),
                    modifier = Modifier.heightIn(min = 40.dp),
                ) { Text(accion, style = MaterialTheme.typography.labelLarge) }
            }
        }
    }
}

// ─── Franja de indicadores ──────────────────────────────────────────────

/** Una celda de la franja: etiqueta 13 → valor → meta 12. */
data class CeldaKpi(
    val etiqueta: String,
    val valor: String,
    val meta: String? = null,
    /** Solo si el valor es un estado (vencidos en rojo): punto y valor en ese tono. */
    val tono: TonoDeEstado? = null,
    /** Filete superior de 3 px en un tono de marca: un toque de vida. */
    val acento: Color? = null,
    val alTocar: (() -> Unit)? = null,
)

/** Una sola franja con borde y celdas separadas por divisores de 1 px. */
@Composable
fun FranjaKpi(celdas: List<CeldaKpi>, modifier: Modifier = Modifier, valorGrande: Boolean = true) {
    Surface(
        color = Color.White,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, Borde),
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(Modifier.height(IntrinsicSize.Min)) {
            celdas.forEachIndexed { i, c ->
                if (i > 0) VerticalDivider(color = Borde)
                Column(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .then(if (c.alTocar != null) Modifier.clickable(onClick = c.alTocar) else Modifier),
                ) {
                    Column(Modifier.padding(start = 12.dp, end = 8.dp, top = 0.dp, bottom = 12.dp)) {
                        // Vida y color: un filete de 3 × 20 en el tono de la celda
                        Box(Modifier.size(width = 20.dp, height = 3.dp).background(c.acento ?: c.tono?.punto ?: Primario))
                        Spacer(Modifier.height(9.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (c.tono != null) {
                                Box(Modifier.size(8.dp).background(c.tono.punto, CircleShape))
                                Spacer(Modifier.width(6.dp))
                            }
                            Text(
                                c.etiqueta,
                                style = MaterialTheme.typography.labelMedium,
                                color = Texto2,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            c.valor,
                            style = if (valorGrande) MaterialTheme.typography.displayMedium else MaterialTheme.typography.titleLarge,
                            color = if (c.tono == Estado.Rojo) Estado.Rojo.texto else Texto,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (c.meta != null) {
                            Text(
                                c.meta,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Normal,
                                color = Texto3,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}

// ─── Fila de estado ─────────────────────────────────────────────────────

/** Una fila de lista: punto de estado, título 14/600, meta 13, una insignia. */
@Composable
fun FilaDeEstado(
    titulo: String,
    modifier: Modifier = Modifier,
    meta: String? = null,
    punto: Color? = null,
    insignia: String? = null,
    tonoInsignia: TonoDeEstado = Estado.Neutro,
    chevron: Boolean = true,
    alTocar: (() -> Unit)? = null,
) {
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .then(if (alTocar != null) Modifier.clickable(onClick = alTocar) else Modifier)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (punto != null) {
            Box(Modifier.size(8.dp).background(punto, CircleShape))
            Spacer(Modifier.width(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.titleSmall, color = Texto, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (meta != null) {
                Text(meta, style = MaterialTheme.typography.bodySmall, color = Texto3, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        if (insignia != null) {
            Spacer(Modifier.width(8.dp))
            Insignia(insignia, tonoInsignia)
        }
        if (chevron && alTocar != null) {
            Icon(
                Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null,
                tint = Texto3,
                modifier = Modifier.padding(start = 4.dp).size(20.dp),
            )
        }
    }
}

/** Un panel blanco con borde de 1 px: el contenedor de filas y bloques. */
@Composable
fun Panel(modifier: Modifier = Modifier, contenido: @Composable ColumnScope.() -> Unit) {
    Surface(
        color = Color.White,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, Borde),
        modifier = modifier.fillMaxWidth(),
    ) { Column(content = contenido) }
}

/** Título de sección 16/600 en sentence case, con su acción a la derecha. */
@Composable
fun TituloDeSeccion(texto: String, modifier: Modifier = Modifier, accion: String? = null, alAccion: () -> Unit = {}) {
    Row(
        modifier.fillMaxWidth().padding(top = 8.dp).heightIn(min = 40.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(width = 3.dp, height = 16.dp).background(Primario))
        Spacer(Modifier.width(8.dp))
        Text(texto, style = MaterialTheme.typography.titleMedium, color = Texto, modifier = Modifier.weight(1f))
        if (accion != null) {
            TextButton(onClick = alAccion, contentPadding = PaddingValues(horizontal = 8.dp), modifier = Modifier.heightIn(min = 48.dp)) {
                Text(accion, style = MaterialTheme.typography.labelLarge, color = Primario)
            }
        }
    }
}

/** El ícono de un módulo sobre un círculo tenue del color de la marca. */
@Composable
fun IconoTintado(icono: ImageVector, color: Color = Primario, modifier: Modifier = Modifier, tamano: Dp = 40.dp) {
    Box(
        modifier.size(tamano).background(color.copy(alpha = 0.10f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icono, contentDescription = null, tint = color, modifier = Modifier.size(tamano * 0.5f))
    }
}

// ─── Botones ─────────────────────────────────────────────────────────────

private val AltoBoton = 48.dp

@Composable
private fun ContenidoBoton(texto: String, icono: ImageVector?, cargando: Boolean, colorCarga: Color) {
    if (cargando) {
        CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = colorCarga)
    } else {
        if (icono != null) {
            Icon(icono, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(texto, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** La acción principal (#014B97): una por pantalla o bloque. */
@Composable
fun BotonPrimario(
    texto: String,
    alTocar: () -> Unit,
    modifier: Modifier = Modifier,
    icono: ImageVector? = null,
    habilitado: Boolean = true,
    cargando: Boolean = false,
) {
    Button(
        onClick = alTocar,
        enabled = habilitado && !cargando,
        shape = MaterialTheme.shapes.medium,
        colors = ButtonDefaults.buttonColors(containerColor = Primario, contentColor = Color.White),
        modifier = modifier.heightIn(min = AltoBoton),
    ) { ContenidoBoton(texto, icono, cargando, Color.White) }
}

/** Confirmaciones positivas (validar, enviar, cerrar el parte): verde bandera. */
@Composable
fun BotonExito(
    texto: String,
    alTocar: () -> Unit,
    modifier: Modifier = Modifier,
    icono: ImageVector? = null,
    habilitado: Boolean = true,
    cargando: Boolean = false,
) {
    Button(
        onClick = alTocar,
        enabled = habilitado && !cargando,
        shape = MaterialTheme.shapes.medium,
        colors = ButtonDefaults.buttonColors(containerColor = Marca.VerdeBandera, contentColor = Color.White),
        modifier = modifier.heightIn(min = AltoBoton),
    ) { ContenidoBoton(texto, icono, cargando, Color.White) }
}

/** Acción secundaria: fondo blanco, borde fuerte. */
@Composable
fun BotonContorno(
    texto: String,
    alTocar: () -> Unit,
    modifier: Modifier = Modifier,
    icono: ImageVector? = null,
    habilitado: Boolean = true,
    color: Color = Primario,
) {
    OutlinedButton(
        onClick = alTocar,
        enabled = habilitado,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, BordeFuerte),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = Color.White, contentColor = color),
        modifier = modifier.heightIn(min = AltoBoton),
    ) { ContenidoBoton(texto, icono, false, color) }
}

/** Acción destructiva (#B42318). */
@Composable
fun BotonDestructivo(texto: String, alTocar: () -> Unit, modifier: Modifier = Modifier, icono: ImageVector? = null) {
    Button(
        onClick = alTocar,
        shape = MaterialTheme.shapes.medium,
        colors = ButtonDefaults.buttonColors(containerColor = Destructivo, contentColor = Color.White),
        modifier = modifier.heightIn(min = AltoBoton),
    ) { ContenidoBoton(texto, icono, false, Color.White) }
}

// ─── Carga ──────────────────────────────────────────────────────────────

/** Esqueleto estático (sin brillo): bloques del tamaño del contenido que llega. */
@Composable
fun Esqueleto(modifier: Modifier = Modifier, bloques: List<Dp> = listOf(96.dp, 64.dp, 140.dp, 64.dp)) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        LinearProgressIndicator(
            Modifier.fillMaxWidth().height(2.dp),
            color = Primario,
            trackColor = Borde,
        )
        bloques.forEach { alto ->
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(alto)
                    .clip(MaterialTheme.shapes.medium)
                    .background(Color(0xFFE6EBF1)),
            )
        }
    }
}

/** Una espera que ocupa toda la pantalla: el isotipo girando y una frase. */
@Composable
fun PantallaDeEspera(texto: String = "Cargando…", modifier: Modifier = Modifier, fondo: Color = pe.servicon.sigov.ui.theme.Fondo) {
    Box(modifier.fillMaxSize().background(fondo), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            LogoEnMovimiento(tamano = 56.dp)
            Spacer(Modifier.height(16.dp))
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = Texto2)
        }
    }
}
