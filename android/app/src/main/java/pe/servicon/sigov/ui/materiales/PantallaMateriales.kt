package pe.servicon.sigov.ui.materiales

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.datos.Insumo
import pe.servicon.sigov.datos.Pedido
import pe.servicon.sigov.datos.RenglonPedido
import pe.servicon.sigov.datos.Unidad
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.TintaSuave
import java.util.Locale

/**
 * Materiales del almacén.
 *
 * Dos pestañas: lo que hay y lo que se pidió. Ver el stock antes de salir
 * evita el viaje perdido, y el pedido queda con fecha y motivo en vez de en
 * un mensaje que después nadie encuentra.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PantallaMateriales(
    vm: MaterialesViewModel = hiltViewModel(),
    alVolver: () -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()
    val avisos = remember { SnackbarHostState() }
    var pestana by remember { mutableIntStateOf(0) }
    var pidiendo by remember { mutableStateOf(false) }

    LaunchedEffect(estado.aviso, estado.error) {
        (estado.aviso ?: estado.error)?.let {
            avisos.showSnackbar(it)
            vm.avisoVisto()
        }
    }

    ArmazonDeApartado(
        titulo = "Materiales",
        seccion = "Apartado 4.10",
        alVolver = alVolver,
        cuadrilla = estado.cuadrilla.ifBlank { null },
        ayuda = "Consulta el almacén y solicita insumos para la semana.",
        avisos = avisos,
        botonFlotante = {
            if (estado.enCanasta > 0) {
                ExtendedFloatingActionButton(
                    onClick = { pidiendo = true },
                    containerColor = Marca.VerdeBandera,
                    contentColor = Color.White,
                    icon = { Icon(Icons.Outlined.Send, contentDescription = null) },
                    text = {
                        Text(
                            "Pedir ${estado.enCanasta} insumo" + if (estado.enCanasta == 1) "" else "s",
                            fontWeight = FontWeight.SemiBold,
                        )
                    },
                )
            }
        },
    ) { relleno ->
        Column(Modifier.fillMaxSize().padding(relleno)) {

            // Rediseño UX (12/2026): pestañas segmentadas en una pastilla
            Surface(
                color = Color.White,
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                border = androidx.compose.foundation.BorderStroke(1.dp, pe.servicon.sigov.ui.theme.Borde),
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
            ) {
                Row(Modifier.padding(4.dp)) {
                    listOf(
                        "En almacén",
                        "Mis pedidos" + if (estado.todosLosPedidos.isNotEmpty()) " · ${estado.todosLosPedidos.size}" else "",
                    ).forEachIndexed { i, t ->
                        val elegida = pestana == i
                        Surface(
                            onClick = { pestana = i },
                            color = if (elegida) Marca.Azul else Color.White,
                            contentColor = if (elegida) Color.White else TintaSuave,
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            modifier = Modifier.weight(1f).height(44.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(t, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }

            when {
                estado.cargando -> Box(
                    Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator() }

                estado.error != null && estado.insumos.isEmpty() -> Box(
                    Modifier.fillMaxSize().padding(32.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(estado.error!!, style = MaterialTheme.typography.bodyLarge) }

                pestana == 0 -> Almacen(estado, vm)

                else -> Pedidos(estado, vm::detalle)
            }
        }
    }

    if (pidiendo) {
        FormularioPedido(
            renglones = estado.enCanasta,
            guardando = estado.guardando,
            alCerrar = { pidiendo = false },
            alEnviar = { paraCuando, motivo ->
                vm.enviarPedido(paraCuando, motivo) { pidiendo = false }
            },
        )
    }
}

@Composable
private fun Almacen(estado: EstadoMateriales, vm: MaterialesViewModel) {
    var escribiendo by remember { mutableStateOf(false) }

    Column {
        OutlinedTextField(
            value = estado.busqueda,
            onValueChange = vm::buscar,
            placeholder = { Text("Buscar insumo por nombre o código") },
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
            modifier = Modifier.fillMaxWidth().padding(16.dp, 12.dp, 16.dp, 4.dp),
        )

        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FilterChip(
                selected = estado.categoria == null,
                onClick = { vm.filtrarPor(null) },
                label = { Text("Todo") },
            )
            estado.categorias.forEach { categoria ->
                FilterChip(
                    selected = estado.categoria == categoria,
                    onClick = { vm.filtrarPor(if (estado.categoria == categoria) null else categoria) },
                    label = { Text(categoria) },
                )
            }
        }

        LazyColumn(
            contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(estado.visibles, key = { it.id }) { insumo ->
                FilaInsumo(
                    insumo = insumo,
                    cantidad = estado.canasta[insumo.id] ?: 0.0,
                    alCambiar = { vm.poner(insumo, it) },
                )
            }

            if (estado.escritos.isNotEmpty()) {
                item {
                    Text(
                        "Pedido aparte",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = Marca.Azul,
                        modifier = Modifier.padding(top = 14.dp, bottom = 2.dp),
                    )
                }
                items(estado.escritos, key = { it.nombreEscrito.orEmpty() + it.cantidad }) { renglon ->
                    FilaEscrita(renglon) { vm.quitarEscrito(renglon) }
                }
            }

            item { PedirAparte(onClick = { escribiendo = true }) }
        }
    }

    if (escribiendo) {
        DialogoInsumoEscrito(
            unidades = estado.unidades,
            alCerrar = { escribiendo = false },
            alAgregar = { nombre, unidadId, cantidad ->
                vm.agregarEscrito(nombre, unidadId, cantidad)
                escribiendo = false
            },
        )
    }
}

/**
 * La invitación a pedir lo que no está.
 *
 * Va al final de la lista, después de que el capataz buscó y no encontró:
 * es justo el momento en que antes cerraba la aplicación y escribía por
 * WhatsApp.
 */
@Composable
private fun PedirAparte(onClick: () -> Unit) {
    pe.servicon.sigov.ui.documentos.TarjetaBlanca(
        alTocar = onClick,
        modifier = Modifier.padding(top = 14.dp),
    ) {
        Row(
            Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            pe.servicon.sigov.ui.documentos.IconoEnCuadro(Icons.Outlined.Add, Marca.VerdeBandera)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    "¿No está en la lista?",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    "Escríbelo y va en el mismo pedido.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
            }
        }
    }
}

/** Un renglón que el capataz escribió, con el botón de quitarlo. */
@Composable
private fun FilaEscrita(renglon: RenglonPedido, alQuitar: () -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = Marca.Verde.copy(alpha = 0.08f)),
        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    renglon.descripcion,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    "${cifra(renglon.cantidad)} ${renglon.simbolo.orEmpty()} · fuera del catálogo",
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
            }
            IconButton(onClick = alQuitar) {
                Icon(Icons.Outlined.Close, contentDescription = "Quitar")
            }
        }
    }
}

/**
 * Lo que hace falta para pedir algo que no está en el catálogo: qué es,
 * en qué se mide y cuánto.
 *
 * La unidad importa más de lo que parece: «tres de manguera» no le dice al
 * almacén si son tres metros o tres rollos.
 */
@Composable
private fun DialogoInsumoEscrito(
    unidades: List<Unidad>,
    alCerrar: () -> Unit,
    alAgregar: (String, String?, Double) -> Unit,
) {
    var nombre by remember { mutableStateOf("") }
    var cantidad by remember { mutableStateOf("") }
    var unidadId by remember { mutableStateOf<String?>(null) }

    val cantidadValida = cantidad.replace(',', '.').toDoubleOrNull()?.takeIf { it > 0 }

    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text("Pedir algo que no está en la lista") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    "Administración lo verá en la web y decide si lo incorpora al catálogo.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TintaSuave,
                )
                OutlinedTextField(
                    value = nombre,
                    onValueChange = { nombre = it },
                    label = { Text("Qué necesitas") },
                    placeholder = { Text("Manguera reforzada de media") },
                    singleLine = true,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = cantidad,
                    onValueChange = { cantidad = it.filter { c -> c.isDigit() || c == '.' || c == ',' } },
                    label = { Text("Cuánto") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    "En qué se mide",
                    style = MaterialTheme.typography.labelMedium,
                    color = TintaSuave,
                )
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    unidades.forEach { unidad ->
                        FilterChip(
                            selected = unidadId == unidad.id,
                            onClick = { unidadId = if (unidadId == unidad.id) null else unidad.id },
                            label = { Text(unidad.symbol) },
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { cantidadValida?.let { alAgregar(nombre, unidadId, it) } },
                enabled = nombre.isNotBlank() && cantidadValida != null,
            ) { Text("Agregar al pedido") }
        },
        dismissButton = { TextButton(onClick = alCerrar) { Text("Cancelar") } },
    )
}

@Composable
private fun FilaInsumo(insumo: Insumo, cantidad: Double, alCambiar: (Double) -> Unit) {
    var texto by remember(insumo.id, cantidad == 0.0) {
        mutableStateOf(if (cantidad > 0) cifra(cantidad) else "")
    }

    pe.servicon.sigov.ui.documentos.TarjetaBlanca(
        borde = if (cantidad > 0) Marca.VerdeBandera.copy(alpha = 0.5f) else null,
    ) {
        Column(Modifier.padding(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(
                        insumo.name,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        insumo.code,
                        style = MaterialTheme.typography.labelMedium,
                        color = TintaSuave,
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        cifra(insumo.disponible) + (insumo.unidad?.let { " $it" } ?: ""),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = if (insumo.escaso) Semaforo.Urgente else Marca.Azul,
                    )
                    Text(
                        if (insumo.committed > 0) {
                            "de ${cifra(insumo.stock)} · ${cifra(insumo.committed)} comprometido"
                        } else {
                            "disponible"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = TintaSuave,
                    )
                }
            }

            if (insumo.escaso) {
                Spacer(Modifier.height(8.dp))
                Text(
                    "Por debajo del mínimo · avisa a administración",
                    style = MaterialTheme.typography.bodySmall,
                    color = Semaforo.Urgente,
                    modifier = Modifier
                        .background(Semaforo.Urgente.copy(alpha = 0.10f), RoundedCornerShape(8.dp))
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }

            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = texto,
                onValueChange = { nuevo ->
                    texto = nuevo
                    alCambiar(nuevo.replace(",", ".").toDoubleOrNull() ?: 0.0)
                },
                label = { Text("Cuánto necesitas") },
                placeholder = { Text("0") },
                suffix = { insumo.unidad?.let { Text(it) } },
                singleLine = true,
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                    keyboardType = androidx.compose.ui.text.input.KeyboardType.Decimal,
                ),
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun Pedidos(estado: EstadoMateriales, cargarDetalle: suspend (Pedido) -> pe.servicon.sigov.datos.DetallePedido) {
    var abierto by remember { mutableStateOf<Pedido?>(null) }
    if (estado.todosLosPedidos.isEmpty()) {
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                Icons.Outlined.Inventory2,
                contentDescription = null,
                modifier = Modifier.size(44.dp),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(12.dp))
            Text("Sin pedidos", style = MaterialTheme.typography.titleMedium)
            Text(
                "Marca lo que necesitas en «En almacén» y envíalo.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items(estado.todosLosPedidos, key = { it.id }) { FilaPedido(it, alTocar = { abierto = it }) }
    }

    abierto?.let { pedido ->
        DetalleDePedido(pedido, cargar = cargarDetalle, alCerrar = { abierto = null })
    }
}

/** Lo que trae el pedido y lo que pasó con él (OBS-46). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DetalleDePedido(
    pedido: Pedido,
    cargar: suspend (Pedido) -> pe.servicon.sigov.datos.DetallePedido,
    alCerrar: () -> Unit,
) {
    var detalle by remember(pedido.id) { mutableStateOf<pe.servicon.sigov.datos.DetallePedido?>(null) }
    LaunchedEffect(pedido.id) { detalle = runCatching { cargar(pedido) }.getOrNull() ?: pe.servicon.sigov.datos.DetallePedido(emptyList(), emptyList()) }
    ModalBottomSheet(onDismissRequest = alCerrar) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 32.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(pedido.code ?: "Pedido sin número", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                listOfNotNull("para el ${pedido.paraCuando}", pedido.actividad, pedido.tramo).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            pedido.reason?.takeIf { it.isNotBlank() }?.let { Text("«$it»", style = MaterialTheme.typography.bodyMedium) }
            pedido.respuesta?.takeIf { it.isNotBlank() }?.let { Text("Respuesta: $it", color = Semaforo.PorVencer, style = MaterialTheme.typography.bodyMedium) }

            Text("Insumos", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
            val d = detalle
            when {
                d == null -> CircularProgressIndicator(Modifier.size(24.dp))
                d.renglones.isEmpty() -> Text(
                    "Sin señal para ver los insumos de este pedido.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                else -> d.renglones.forEach { r ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                        Text(r.nombre, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        Text(
                            buildString {
                                append(cifra(r.pedido)); r.unidad?.let { append(" $it") }
                                r.aprobado?.let { append(" · aprob. ${cifra(it)}") }
                                if (r.entregado > 0) append(" · entreg. ${cifra(r.entregado)}")
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    HorizontalDivider()
                }
            }

            if (!d?.historial.isNullOrEmpty()) {
                Text("Historial", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
                d!!.historial.forEach { h ->
                    Column {
                        Text(
                            listOfNotNull(h.paso.replaceFirstChar { it.uppercase() }, h.quien).joinToString(" · "),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            listOfNotNull(h.cuando.take(16).replace('T', ' '), h.detalle).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FilaPedido(pedido: Pedido, alTocar: () -> Unit) {
    val (etiqueta, color) = when (pedido.status) {
        "en_cola" -> "Esperando señal" to Marca.Naranja
        "solicitado" -> "Por aprobar · residente" to Marca.Naranja
        "aprobado_residente" -> "Por aprobar · COVINCA" to Marca.Naranja
        "observado" -> "Observado por COVINCA" to Semaforo.Vencido
        "aprobado" -> "Aprobado" to Semaforo.EnPlazo
        "parcial" -> "Entregado en parte" to Semaforo.PorVencer
        "entregado" -> "Entregado" to Marca.VerdeBandera
        "rechazado" -> "Rechazado" to Semaforo.Vencido
        "anulado" -> "Anulado" to Semaforo.Vencido
        else -> pedido.status to MaterialTheme.colorScheme.onSurfaceVariant
    }

    pe.servicon.sigov.ui.documentos.TarjetaBlanca(alTocar = alTocar) {
        Column(Modifier.padding(16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(
                        pedido.code ?: "Pedido sin número",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        listOfNotNull(
                            "para el ${pedido.paraCuando}",
                            "${pedido.renglones} insumo" + if (pedido.renglones == 1) "" else "s",
                            pedido.actividad,
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.width(8.dp))
                pe.servicon.sigov.ui.documentos.EtiquetaColor(etiqueta, color)
            }

            pedido.reason?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(8.dp))
                Text(
                    "«$it»",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            pedido.respuesta?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(8.dp))
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = Semaforo.PorVencer,
                )
            }
        }
    }
}

/** Fecha y motivo: sin eso el almacén no sabe para cuándo ni para qué. */
@Composable
private fun FormularioPedido(
    renglones: Int,
    guardando: Boolean,
    alCerrar: () -> Unit,
    alEnviar: (paraCuando: String, motivo: String) -> Unit,
) {
    var paraCuando by remember { mutableStateOf(pe.servicon.sigov.datos.Peru.hoy().plusDays(2).toString()) }
    var motivo by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text("Enviar pedido") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    "$renglones insumo" + (if (renglones == 1) "" else "s") +
                        ". Administración lo revisa y aprueba en la web.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    value = paraCuando,
                    onValueChange = { paraCuando = it },
                    label = { Text("Para cuándo") },
                    placeholder = { Text("2026-09-24") },
                    singleLine = true,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    label = { Text("Para qué") },
                    placeholder = { Text("Sellado de fisuras en Camaná – La Joya") },
                    minLines = 2,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                error?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            Button(shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, 
                enabled = !guardando,
                onClick = {
                    error = when {
                        !Regex("""^\d{4}-\d{2}-\d{2}$""").matches(paraCuando.trim()) ->
                            "La fecha va como 2026-09-24."
                        motivo.isBlank() -> "Di para qué partida es el material."
                        else -> null
                    }
                    if (error == null) alEnviar(paraCuando.trim(), motivo.trim())
                },
            ) { Text("Enviar") }
        },
        dismissButton = { TextButton(onClick = alCerrar) { Text("Cancelar") } },
    )
}

// Ronda 7 (R7-MR-04): la precisión guardada, no 1 decimal
private fun cifra(valor: Double): String = pe.servicon.sigov.datos.Numeros.metrado(valor)
