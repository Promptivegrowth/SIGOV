package pe.servicon.sigov.ui.ast

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import pe.servicon.sigov.ui.documentos.AccesoAFoto
import pe.servicon.sigov.ui.documentos.CajaDeAviso
import pe.servicon.sigov.ui.documentos.IconoEnCuadro
import pe.servicon.sigov.ui.documentos.TarjetaBlanca
import pe.servicon.sigov.ui.documentos.TituloSeccion
import pe.servicon.sigov.ui.documentos.colorDelEstado
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Tinta
import pe.servicon.sigov.ui.theme.TintaSuave

/**
 * El ATS del día, todo por foto del formato llenado en papel (Elvis, P43):
 * el de la cuadrilla y el del conductor de cada vehículo asignado. Abajo, el
 * PETAR, que solo se sube si ese día hubo un trabajo que lo pide (P44).
 */
@Composable
fun PantallaAst(
    vm: AstViewModel = hiltViewModel(),
    alVolver: () -> Unit,
    alFotografiar: () -> Unit = {},
    alFotografiarConductor: (vehiculoId: String) -> Unit = {},
    alFotografiarPetar: () -> Unit = {},
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }

    // Al volver de tomar una foto, el estado de cada ATS se actualiza
    val ciclo = LocalLifecycleOwner.current
    DisposableEffect(ciclo) {
        // Sin «la primera vez no»: al volver, esta pantalla se compone de
        // nuevo y esa marca se reiniciaba, así que nunca recargaba
        val observador = LifecycleEventObserver { _, evento ->
            if (evento == Lifecycle.Event.ON_RESUME) vm.cargar()
        }
        ciclo.lifecycle.addObserver(observador)
        onDispose { ciclo.lifecycle.removeObserver(observador) }
    }

    ArmazonDeApartado(
        titulo = "ATS",
        seccion = "Apartado 4.9",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "El análisis de seguridad del día: la foto del formato llenado en papel.",
        avisos = avisos,
    ) { relleno ->
        if (estado.cargando) {
            Box(Modifier.fillMaxSize().padding(relleno), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
            return@ArmazonDeApartado
        }

        // Rediseño UX (12/2026): cada formato es una tarjeta con su estado y
        // un botón verde grande «Tomar foto», que es lo que el jefe viene a hacer.
        Column(
            Modifier
                .fillMaxSize()
                .padding(relleno)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            estado.error?.let { CajaDeAviso(it, MaterialTheme.colorScheme.error, icono = Icons.Outlined.ErrorOutline) }

            TituloSeccion("Formatos de hoy")
            AccesoAFoto(
                titulo = "ATS de la cuadrilla",
                detalle = "La foto del ATS de hoy, con la firma de cada uno.",
                estado = estado.deCuadrilla?.let { "Hoy: " + it.estadoLegible },
                colorEstado = estado.deCuadrilla?.let { colorDelEstado(it) } ?: TintaSuave,
                icono = Icons.Outlined.Groups,
                alTocar = alFotografiar,
            )

            if (estado.deConductores.isEmpty()) {
                CajaDeAviso(
                    "Tu cuadrilla no tiene vehículo asignado hoy: no hay ATS del conductor que tomar.",
                    Marca.Azul,
                    icono = Icons.Outlined.DirectionsCar,
                )
            }
            estado.deConductores.forEach { d ->
                AccesoAFoto(
                    titulo = "ATS del conductor · " + (d.placa ?: "vehículo"),
                    detalle = "Antes de mover el vehículo.",
                    estado = "Hoy: " + d.estadoLegible,
                    colorEstado = colorDelEstado(d),
                    icono = Icons.Outlined.DirectionsCar,
                    alTocar = { d.vehiculoId?.let(alFotografiarConductor) },
                )
            }

            TituloSeccion("Solo si hubo trabajo de alto riesgo", Modifier.padding(top = 6.dp))
            AccesoAFoto(
                titulo = "PETAR (si hubo trabajo de alto riesgo)",
                detalle = "Opcional: la foto del permiso firmado.",
                estado = estado.petar?.let { "Hoy: " + it.estadoLegible },
                colorEstado = estado.petar?.let { colorDelEstado(it) } ?: TintaSuave,
                icono = Icons.Outlined.ReportProblem,
                alTocar = alFotografiarPetar,
            )

            if (estado.hechosHoy.isNotEmpty()) {
                TituloSeccion("Llenados en el celular", Modifier.padding(top = 6.dp))
                TarjetaBlanca {
                    Column(Modifier.padding(vertical = 6.dp)) {
                        estado.hechosHoy.forEachIndexed { i, a ->
                            val noApto = a.kind == "conductor" && a.apto == false
                            val color = if (noApto) MaterialTheme.colorScheme.error else Marca.VerdeBandera
                            if (i > 0) HorizontalDivider(color = Borde, modifier = Modifier.padding(horizontal = 16.dp))
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                IconoEnCuadro(
                                    if (noApto) Icons.Outlined.Block else Icons.Outlined.TaskAlt,
                                    color,
                                    36.dp,
                                )
                                Spacer(Modifier.width(12.dp))
                                Text(
                                    buildString {
                                        append(if (a.kind == "conductor") "Conductor" else "Cuadrilla")
                                        a.placa?.let { append(" · $it") }
                                        append(" · ${a.firmas} ")
                                        append(if (a.firmas == 1) "firma" else "firmas")
                                        if (noApto) append(" · NO APTO")
                                    },
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = if (noApto) FontWeight.Bold else FontWeight.Normal,
                                    color = if (noApto) color else Tinta,
                                )
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
internal fun Aviso(texto: String, color: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .background(color.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Text(texto, style = MaterialTheme.typography.bodySmall, color = color)
    }
}
