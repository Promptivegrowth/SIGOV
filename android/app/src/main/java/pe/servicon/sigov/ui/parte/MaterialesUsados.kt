package pe.servicon.sigov.ui.parte

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.foundation.background
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import pe.servicon.sigov.datos.Consumo
import pe.servicon.sigov.datos.Insumo
import pe.servicon.sigov.datos.Numeros
import pe.servicon.sigov.datos.StockDeCuadrilla
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave

/**
 * El material usado en el día (Formato 8, «salidas»; OBS-32 «recursos del
 * parte»). Se anota aquí, con la actividad en que se usó.
 */
@Composable
fun MaterialesUsados(
    consumos: List<Consumo>,
    alAgregar: () -> Unit,
    alQuitar: (Consumo) -> Unit,
    /** Ronda 6 (KARDEX-02): por qué no se puede anotar (parte enviado o validado). */
    cerrado: String? = null,
) {
    // Rediseño UX (12/2026): tarjeta blanca con su icono y el botón «Anotar» a mano
    TarjetaUx {
        Column(Modifier.padding(vertical = 10.dp)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                IconoUx(Icons.Outlined.Inventory2, Marca.Azul)
                Spacer(Modifier.width(12.dp))
                Text("Materiales usados", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (cerrado == null) {
                    FilledTonalButton(onClick = alAgregar, shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, modifier = Modifier.heightIn(min = 48.dp)) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Anotar")
                    }
                }
            }
            cerrado?.let {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp)
                        .background(Fondo, pe.servicon.sigov.ui.theme.FormasSigov.medium).padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.Lock, contentDescription = null, tint = TintaSuave, modifier = Modifier.size(18.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = TintaSuave)
                }
            }
            if (consumos.isEmpty() && cerrado == null) {
                Text(
                    "Anota el material que la cuadrilla usó hoy: pintura, emulsión, tachas…",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TintaSuave,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                )
            }
            // El acumulado del día por material (Elvis, 21/10: un panel por
            // señal, tres señales → «3 paneles»); cada actividad tiene el suyo
            // Ronda 6 (KARDEX-02): lo confirmado en la nube y lo anotado en el teléfono van en
            // líneas separadas: lo local no se suma al confirmado ni al saldo de la cuadrilla
            consumos.groupBy { Triple(it.insumoId, it.unidad, it.enviado) }.values
                .sortedWith(compareBy({ it.first().nombre }, { !it.first().enviado })).forEach { grupo ->
                val c = grupo.first()
                HorizontalDivider(color = Borde, modifier = Modifier.padding(horizontal = 14.dp))
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 14.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(c.nombre, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                        val detalle = if (grupo.size == 1) c.actividad
                            else "Acumulado de ${grupo.size} anotaciones · " +
                                grupo.mapNotNull { it.registroClientId ?: it.actividad }.distinct().size.let { n -> "$n actividad${if (n == 1) "" else "es"}" }
                        detalle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = TintaSuave) }
                        // La referencia es la misma que ve el residente en el kárdex (APP-…):
                        // un reintento con señal no crea otra, la nube no repite el client_id
                        val refs = grupo.joinToString(", ") { "APP-" + it.clientId.take(8).uppercase() }
                        Text(
                            (if (c.enviado) "Confirmado en la nube" else "Anotado en el teléfono · por enviar (aún no cuenta en el saldo)") + " · Ref. $refs",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (c.enviado) Marca.VerdeBandera else pe.servicon.sigov.ui.theme.NaranjaOscuro,
                        )
                    }
                    Text(
                        Numeros.tres(grupo.sumOf { it.cantidad }) + (c.unidad?.let { " $it" } ?: ""),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = Marca.Azul,
                    )
                    if (grupo.any { !it.enviado }) {
                        Icon(Icons.Outlined.CloudUpload, contentDescription = "Por enviar", tint = Marca.Naranja, modifier = Modifier.padding(start = 8.dp).size(18.dp))
                    }
                    // Uno solo se quita aquí; los acumulados, desde su actividad
                    if (grupo.size == 1 && !c.enviado && cerrado == null) {
                        IconButton(onClick = { alQuitar(c) }) { Icon(Icons.Outlined.Close, contentDescription = "Quitar", tint = TintaSuave) }
                    } else Spacer(Modifier.width(10.dp))
                }
            }
        }
    }
}

/**
 * Anotar un material: primero lo que la cuadrilla tiene (con su stock), y
 * si no está, el catálogo completo.
 */
@Composable
fun DialogoMaterialUsado(
    stock: List<StockDeCuadrilla>,
    insumos: List<Insumo>,
    registros: List<RegistroLocal>,
    rendimientos: List<pe.servicon.sigov.datos.Rendimiento> = emptyList(),
    /** Lo ya anotado: no se vuelve a sugerir (REV3-OBS-18). */
    yaAnotados: List<pe.servicon.sigov.datos.Consumo> = emptyList(),
    alCerrar: () -> Unit,
    alGuardar: (insumoId: String, nombre: String, unidad: String?, cantidad: Double, registro: RegistroLocal?) -> Unit,
) {
    data class Opcion(val id: String, val nombre: String, val unidad: String?, val tiene: Double?)
    // El material de las actividades registradas hoy, según los rendimientos
    // del maestro (Elvis: «que jale qué insumos se necesitan para esas
    // actividades… y solo colocar la cantidad»). La cantidad estimada es la
    // que sale del metrado; se escribe la real.
    data class Sugerido(val opcion: Opcion, val estimado: Double, val registro: RegistroLocal)
    val sugeridos = remember(rendimientos, registros, stock, insumos, yaAnotados) {
        // El material que ya se anotó en una actividad no se vuelve a ofrecer
        // para ella: así un mismo consumo no se suma dos veces (REV3-OBS-18)
        val anotado = yaAnotados.mapNotNull { c -> c.registroClientId?.let { it to c.insumoId } }.toSet()
        registros.flatMap { r ->
            rendimientos.filter { it.actividadId == r.actividadId && (r.clientId to it.insumoId) !in anotado }.mapNotNull { rend ->
                val insumo = insumos.firstOrNull { it.id == rend.insumoId }
                val propio = stock.firstOrNull { it.insumoId == rend.insumoId }
                val nombre = insumo?.name ?: propio?.nombre ?: return@mapNotNull null
                Sugerido(Opcion(rend.insumoId, nombre, insumo?.unidad ?: propio?.unidad, propio?.stock), rend.cantidad * r.cantidad, r)
            }
        }
    }
    var estimado by remember { mutableStateOf<Double?>(null) }
    val opciones = remember(stock, insumos) {
        val propios = stock.filter { it.stock > 0 }.map { Opcion(it.insumoId, it.nombre, it.unidad, it.stock) }
        val ids = propios.map { it.id }.toSet()
        propios + insumos.filter { it.id !in ids }.map { Opcion(it.id, it.name, it.unidad, null) }
    }
    var buscar by remember { mutableStateOf("") }
    var elegido by remember { mutableStateOf<Opcion?>(null) }
    var cantidad by remember { mutableStateOf("") }
    var registro by remember { mutableStateOf<RegistroLocal?>(registros.singleOrNull()) }
    val sinTildes = { t: String -> java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase() }
    val filtradas = remember(buscar, opciones) {
        val t = sinTildes(buscar)
        opciones.filter { t.isBlank() || sinTildes(it.nombre).contains(t) }.take(40)
    }
    val qty = cantidad.replace(',', '.').toDoubleOrNull()

    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text("Material usado") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (elegido == null) {
                    OutlinedTextField(
                        value = buscar, onValueChange = { buscar = it },
                        label = { Text("Buscar material") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LazyColumn(Modifier.heightIn(max = 320.dp)) {
                        if (buscar.isBlank() && sugeridos.isNotEmpty()) {
                            item {
                                Text("Para las actividades de hoy", style = MaterialTheme.typography.labelLarge,
                                    color = Marca.Azul, modifier = Modifier.padding(top = 4.dp, bottom = 2.dp))
                            }
                            items(sugeridos, key = { "s" + it.opcion.id + it.registro.clientId }) { sg ->
                                Column(
                                    Modifier.fillMaxWidth().clickable {
                                        elegido = sg.opcion; registro = sg.registro; estimado = sg.estimado
                                    }.padding(vertical = 8.dp),
                                ) {
                                    Text(sg.opcion.nombre, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                    Text(
                                        "${sg.registro.actividadNombre} · aprox. ${Numeros.tres(sg.estimado)} ${sg.opcion.unidad.orEmpty()}",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = Marca.Azul,
                                    )
                                }
                                HorizontalDivider()
                            }
                            item {
                                Text("Todo el catálogo", style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp, bottom = 2.dp))
                            }
                        }
                        items(filtradas, key = { it.id }) { o ->
                            Column(Modifier.fillMaxWidth().clickable { elegido = o }.padding(vertical = 8.dp)) {
                                Text(o.nombre, style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    o.tiene?.let { "La cuadrilla tiene ${Numeros.tres(it)} ${o.unidad.orEmpty()}" } ?: (o.unidad ?: ""),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (o.tiene != null) Marca.VerdeBandera else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            HorizontalDivider()
                        }
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(elegido!!.nombre, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                            elegido!!.tiene?.let { Text("Tiene ${Numeros.tres(it)} ${elegido!!.unidad.orEmpty()}", style = MaterialTheme.typography.labelMedium) }
                        }
                        TextButton(onClick = { elegido = null; estimado = null }) { Text("Cambiar") }
                    }
                    OutlinedTextField(
                        value = cantidad,
                        onValueChange = { v -> cantidad = v.filter { it.isDigit() || it == '.' || it == ',' } },
                        label = { Text("Cantidad") },
                        suffix = { elegido!!.unidad?.let { Text(it) } },
                        placeholder = estimado?.let { e -> { Text("aprox. ${Numeros.tres(e)}") } },
                        supportingText = { Text(estimado?.let { "Según el rendimiento, unos ${Numeros.tres(it)}. Escribe lo que se usó." } ?: "Hasta 3 decimales: 0,125") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (registros.isNotEmpty()) {
                        Text("¿En qué actividad?", style = MaterialTheme.typography.labelLarge)
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            registros.forEach { r ->
                                FilterChip(
                                    selected = registro?.clientId == r.clientId,
                                    onClick = { registro = if (registro?.clientId == r.clientId) null else r },
                                    label = { Text(r.actividadNombre, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) },
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = elegido != null && qty != null && qty > 0,
                onClick = { elegido?.let { o -> alGuardar(o.id, o.nombre, o.unidad, qty!!, registro) } },
            ) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = alCerrar) { Text("Cancelar") } },
    )
}
