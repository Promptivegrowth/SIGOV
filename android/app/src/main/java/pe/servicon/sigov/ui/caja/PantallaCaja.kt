package pe.servicon.sigov.ui.caja

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.SouthWest
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.datos.Caja
import pe.servicon.sigov.datos.ESTADOS_DE_DEPOSITO
import pe.servicon.sigov.datos.Movimiento
import pe.servicon.sigov.datos.PedidoDeDeposito
import pe.servicon.sigov.datos.Peru
import java.time.format.DateTimeFormatter
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.parte.BarraDeAccionUx
import pe.servicon.sigov.ui.parte.EtiquetaUx
import pe.servicon.sigov.ui.parte.IconoUx
import pe.servicon.sigov.ui.parte.PestanasUx
import pe.servicon.sigov.ui.parte.TarjetaUx
import pe.servicon.sigov.ui.parte.TituloUx
import pe.servicon.sigov.ui.theme.AzulClaro
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave
import pe.servicon.sigov.ui.theme.Semaforo
import java.util.Locale

/**
 * Mi caja.
 *
 * Cuánto queda, en qué se fue y —cuando se está acabando— el botón para pedir
 * depósito. Todo lo que aquí se anota queda con fecha, rubro y comprobante,
 * que es justo lo que después falta a la hora de rendir.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaCaja(
    vm: CajaViewModel = hiltViewModel(),
    alVolver: () -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }
    var formularioAbierto by remember { mutableStateOf(false) }
    var solicitudAbierta by remember { mutableStateOf(false) }
    var corrigiendo by remember { mutableStateOf<PedidoDeDeposito?>(null) }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.aviso ?: estado.error)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    // Rediseño UX (12/2026): movimientos y depósitos en pestañas; «Anotar
    // gasto» fijo abajo, al alcance del pulgar
    var pestana by rememberSaveable { mutableIntStateOf(0) }

    ArmazonDeApartado(
        titulo = "Mi caja",
        seccion = "Apartado 4.7",
        alVolver = alVolver,
        cuadrilla = estado.caja?.cuadrilla,
        ayuda = "Gestiona la caja operativa de tu cuadrilla.",
        avisos = avisos,
    ) { relleno ->
      Column(Modifier.fillMaxSize().padding(relleno)) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
        when {
            estado.cargando -> Box(
                Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator(color = Marca.Azul) }

            estado.caja == null -> Box(
                Modifier.fillMaxSize().padding(32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    IconoUx(Icons.Outlined.AccountBalanceWallet, Semaforo.Vencido, 56.dp)
                    Spacer(Modifier.height(12.dp))
                    Text(
                        estado.error ?: "No se pudo abrir tu caja.",
                        style = MaterialTheme.typography.bodyLarge,
                        textAlign = TextAlign.Center,
                    )
                }
            }

            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp, 12.dp, 14.dp, 24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item { Saldo(estado, alPedirDeposito = { solicitudAbierta = true }) }

                // OBS-41: lo pedido no desaparece con el aviso; queda aquí con su estado
                val conSolicitudes = estado.solicitudes.isNotEmpty()
                if (conSolicitudes) {
                    item {
                        PestanasUx(
                            opciones = listOf("Movimientos" to estado.todos.size, "Mis depósitos" to estado.solicitudes.size),
                            elegida = pestana,
                            alElegir = { pestana = it },
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }

                if (conSolicitudes && pestana == 1) {
                    item { TituloUx("Mis solicitudes de depósito") }
                    items(estado.solicitudes, key = { "dep-" + it.id }) { pedido ->
                        SolicitudFila(pedido, alCorregir = { corrigiendo = pedido })
                    }
                } else if (estado.todos.isEmpty()) {
                    item {
                        TarjetaUx {
                            Column(
                                Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 32.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                IconoUx(Icons.Outlined.ReceiptLong, Marca.Azul, 56.dp)
                                Spacer(Modifier.height(12.dp))
                                Text("Sin movimientos", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Text(
                                    "Anota el primer gasto con su boleta.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TintaSuave,
                                )
                            }
                        }
                    }
                } else {
                    item { TituloUx("Movimientos") }
                    items(estado.todos, key = { it.id }) { MovimientoFila(it) }
                }
            }
        }
        }
        if (estado.caja != null && !estado.cargando) {
            BarraDeAccionUx {
                Button(
                    onClick = { formularioAbierto = true },
                    colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                ) {
                    Icon(Icons.Outlined.Add, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Anotar gasto", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                }
            }
        }
      }
    }

    if (formularioAbierto) {
        FormularioGasto(
            guardando = estado.guardando,
            alCerrar = { formularioAbierto = false },
            alGuardar = { importe, rubro, detalle, proveedor, ruc, tipo, numero, foto, justificacion ->
                vm.registrarGasto(importe, rubro, detalle, proveedor, ruc, tipo, numero, foto, justificacion) {
                    formularioAbierto = false
                }
            },
        )
    }

    if (solicitudAbierta) {
        SolicitudDeposito(
            sugerido = estado.caja?.let { (it.saldoMinimo * 5).coerceAtLeast(500.0) } ?: 500.0,
            guardando = estado.guardando,
            alCerrar = { solicitudAbierta = false },
            alEnviar = { importe, motivo, prioridad ->
                vm.pedirDeposito(importe, motivo, prioridad) { solicitudAbierta = false }
            },
        )
    }

    corrigiendo?.let { pedido ->
        SolicitudDeposito(
            sugerido = pedido.amount,
            guardando = estado.guardando,
            alCerrar = { corrigiendo = null },
            alEnviar = { importe, motivo, prioridad ->
                vm.corregirDeposito(pedido, importe, motivo, prioridad) { corrigiendo = null }
            },
            motivoInicial = pedido.reason,
            prioridadInicial = pedido.priority,
            observacion = pedido.nota,
            corrigiendo = true,
        )
    }
}

/** El color de cada estado: lo que espera respuesta en naranja, lo cerrado en verde o rojo. */
@Composable
private fun colorDeSolicitud(estado: String): Color = when (estado) {
    "depositado" -> Marca.VerdeBandera
    "aprobado", "en_evaluacion" -> Marca.Azul
    "observado" -> Semaforo.PorVencer
    "rechazado" -> Semaforo.Vencido
    "en_cola", "corrigiendo", "solicitado" -> Marca.Naranja
    else -> TintaSuave
}

@Composable
internal fun SolicitudFila(pedido: PedidoDeDeposito, alCorregir: () -> Unit) {
    val tono = colorDeSolicitud(pedido.status)
    val fecha = runCatching {
        java.time.OffsetDateTime.parse(pedido.creado.replace(" ", "T"))
            .atZoneSameInstant(Peru.zona).format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
    }.getOrElse {
        runCatching {
            java.time.Instant.parse(pedido.creado).atZone(Peru.zona)
                .format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
        }.getOrDefault(pedido.creado.take(10))
    }

    TarjetaUx {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                IconoUx(Icons.Outlined.AccountBalance, tono)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(pedido.reason, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text(
                        listOfNotNull(fecha, pedido.paraCuando?.let { "para el $it" }).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(soles(pedido.amount), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Marca.Azul)
                    pedido.montoAprobado?.takeIf { it != pedido.amount }?.let {
                        Text(
                            (if (pedido.status == "depositado") "depositado " else "aprobado ") + soles(it),
                            style = MaterialTheme.typography.labelMedium,
                            color = tono,
                        )
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.padding(start = 56.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Etiqueta(ESTADOS_DE_DEPOSITO[pedido.status] ?: pedido.status, tono)
                Etiqueta(
                    if (pedido.urgente) "Urgente" else "Normal",
                    if (pedido.urgente) Semaforo.Urgente else TintaSuave,
                )
            }
            val detalle = listOfNotNull(
                pedido.nota?.takeIf { pedido.status != "solicitado" && pedido.status != "corrigiendo" },
                pedido.operacion?.let { "Operación $it" },
            )
            if (detalle.isNotEmpty()) {
                Spacer(Modifier.height(6.dp))
                Text(
                    detalle.joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (pedido.status == "observado" || pedido.status == "rechazado") tono
                    else TintaSuave,
                )
            }
            if (pedido.corregible) {
                Spacer(Modifier.height(8.dp))
                Button(
                    onClick = alCorregir,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) {
                    Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Corregir y reenviar", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun Etiqueta(texto: String, tono: Color) = EtiquetaUx(texto, tono)

@Composable
internal fun Saldo(estado: EstadoCaja, alPedirDeposito: () -> Unit) {
    val caja = estado.caja ?: return
    val color = if (estado.saldoBajo) Semaforo.Urgente else Marca.Azul

    TarjetaUx {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconoUx(Icons.Outlined.AccountBalanceWallet, color, 52.dp)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "Saldo disponible",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = TintaSuave,
                    )
                    Text(
                        soles(estado.saldo),
                        style = MaterialTheme.typography.displaySmall,
                        fontWeight = FontWeight.Bold,
                        color = color,
                        maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    )
                }
            }

            val notas = listOfNotNull(
                estado.enCola.size.takeIf { it > 0 }?.let { "$it esperando señal" },
                caja.porRevisar.takeIf { it > 0 }?.let { "$it por revisar" },
                caja.observed.takeIf { it > 0 }?.let { "$it observado" },
            )
            if (notas.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    notas.forEach { EtiquetaUx(it, Marca.Naranja) }
                }
            }

            if (estado.saldoBajo) {
                Spacer(Modifier.height(14.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Semaforo.Urgente.copy(alpha = 0.12f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                ) {
                    Icon(
                        Icons.Outlined.WarningAmber,
                        contentDescription = null,
                        tint = Semaforo.Urgente,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        "Te estás quedando sin fondo",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = Semaforo.Urgente,
                    )
                }
            }

            Spacer(Modifier.height(14.dp))
            OutlinedButton(
                onClick = alPedirDeposito,
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                border = BorderStroke(1.dp, AzulClaro.copy(alpha = 0.5f)),
            ) {
                Icon(
                    Icons.Outlined.AccountBalance,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(8.dp))
                Text("Pedir depósito", color = AzulClaro)
            }
        }
    }
}

@Composable
internal fun MovimientoFila(movimiento: Movimiento) {
    val entra = movimiento.importeConSigno >= 0
    val color = when (movimiento.status) {
        "observado" -> Semaforo.PorVencer
        "anulado" -> TintaSuave
        else -> if (entra) Marca.VerdeBandera else Marca.Azul
    }

    TarjetaUx {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                IconoUx(if (entra) Icons.Outlined.SouthWest else Icons.Outlined.ReceiptLong, color)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        movimiento.description,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        listOfNotNull(
                            movimiento.fecha,
                            movimiento.category,
                            movimiento.supplier,
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                Text(
                    (if (entra) "+" else "−") + soles(kotlin.math.abs(movimiento.importeConSigno)),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = color,
                )
            }

            val avisos = buildList {
                if (movimiento.comprobante == "sin_comprobante") {
                    add(("Sin comprobante" + (movimiento.justificacion?.let { " · $it" } ?: "")) to Marca.Naranja)
                } else if (movimiento.kind == "gasto" && movimiento.rutaFoto == null) {
                    add("Sin comprobante adjunto" to Semaforo.Urgente)
                }
                when (movimiento.status) {
                    "en_cola" -> add("Esperando señal" to Marca.Naranja)
                    "registrado" -> add("Por revisar" to Marca.Naranja)
                    "observado" -> add(
                        (movimiento.observacion ?: "Observado por administración") to Semaforo.PorVencer
                    )
                    "anulado" -> add("Anulado" to Semaforo.Vencido)
                }
            }

            avisos.forEach { (texto, tono) ->
                Spacer(Modifier.height(8.dp))
                Text(
                    texto,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold,
                    color = tono,
                    modifier = Modifier
                        .padding(start = 56.dp)
                        .background(tono.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
        }
    }
}

/** En soles y con dos decimales, como se rinde. */
internal fun soles(monto: Double): String =
    "S/ " + String.format(Locale("es", "PE"), "%,.2f", monto)
