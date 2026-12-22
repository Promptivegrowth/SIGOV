package pe.servicon.sigov.ui.parte

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.Construction
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.Straighten
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.clip
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import pe.servicon.sigov.datos.Consumo
import pe.servicon.sigov.datos.Numeros
import pe.servicon.sigov.datos.Progresiva
import pe.servicon.sigov.datos.RecursoDelDia
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.AzulClaro
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Semaforo
import pe.servicon.sigov.ui.theme.TintaSuave
import androidx.compose.ui.graphics.Color

/**
 * Una actividad del reporte, completa en un solo lugar (Elvis, 21/10): lo
 * que se ejecutó en el PCI o en la partida llega al reporte, y aquí se le
 * pone el metrado, los materiales, los equipos y la observación —«es
 * simple: metrado, materiales, equipos»—, sin volver a «Registrar
 * actividad». El metrado siempre se puede corregir, también en un ítem PCI.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DetalleDelRegistro(
    registro: RegistroLocal,
    codigo: String?,
    item: Int?,
    fases: Map<String, Int>,
    /** La meta de la partida, si viene de la programación (REV3-OBS-10). */
    meta: Double? = null,
    /** Las fotos de la actividad que siguen en el teléfono, para verlas por fase (REV3-OBS-16). */
    fotos: List<pe.servicon.sigov.datos.local.EvidenciaLocal> = emptyList(),
    consumos: List<Consumo>,
    recursos: List<RecursoDelDia>,
    editable: Boolean,
    alGuardar: (cantidad: Double, observacion: String?) -> Unit,
    alAgregarMaterial: () -> Unit,
    alAgregarEquipo: () -> Unit,
    alQuitarConsumo: (Consumo) -> Unit,
    alQuitarRecurso: (RecursoDelDia) -> Unit,
    alTomarFoto: () -> Unit,
    alCerrar: () -> Unit,
) {
    var galeria by remember { mutableStateOf<String?>(null) }
    var ampliada by remember { mutableStateOf<java.io.File?>(null) }
    galeria?.let { fase ->
        val deLaFase = fotos.filter { f ->
            if (fase in setOf("antes", "durante", "despues")) f.fase == fase else f.fase !in setOf("antes", "durante", "despues")
        }
        AlertDialog(
            onDismissRequest = { galeria = null },
            title = { Text(when (fase) { "antes" -> "Antes"; "durante" -> "Durante"; "despues" -> "Después"; else -> "General" } + " · ${deLaFase.size}") },
            text = {
                if (deLaFase.isEmpty()) Text("Las fotos de esta etapa ya subieron desde otro teléfono o se ven en «Fotos».")
                else androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(deLaFase.size) { k ->
                        val f = java.io.File(deLaFase[k].rutaLocal)
                        coil.compose.AsyncImage(
                            model = f, contentDescription = null,
                            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                            modifier = Modifier.size(140.dp, 105.dp).clip(pe.servicon.sigov.ui.theme.FormasSigov.medium).clickable { ampliada = f },
                        )
                    }
                }
            },
            confirmButton = { TextButton(onClick = { galeria = null }) { Text("Cerrar") } },
        )
    }
    ampliada?.let { pe.servicon.sigov.ui.componentes.VisorConZoom(modelo = it, descripcion = null, alCerrar = { ampliada = null }) }
    var metrado by remember(registro.clientId) {
        mutableStateOf(if (registro.cantidad > 0) Numeros.tres(registro.cantidad) else "")
    }
    var observacion by remember(registro.clientId) { mutableStateOf(registro.observacion.orEmpty()) }
    val cantidad = metrado.replace(',', '.').toDoubleOrNull()
    // Ronda 5 (CP-15): no negativo y con 2 decimales como máximo
    val cantidadValida = cantidad != null && cantidad >= 0 && Math.round(cantidad * 100) / 100.0 == cantidad
    val cambio = cantidadValida && (cantidad != registro.cantidad || observacion.trim() != registro.observacion.orEmpty())

    ModalBottomSheet(
        onDismissRequest = alCerrar,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color.White,
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Rediseño UX (12/2026): cabecera con la actividad, dónde y sus fotos
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(
                        listOfNotNull(codigo, registro.pciCodigo?.let { pe.servicon.sigov.datos.codigoCortoDePci(it) }, item?.let { "Ítem $it" })
                            .joinToString(" · "),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = AzulClaro,
                    )
                    Text(registro.actividadNombre, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = Marca.Azul)
                    Text(
                        listOfNotNull(
                            registro.tramoNombre,
                            Progresiva.rango(registro.progresivaInicio, registro.progresivaFin),
                            pe.servicon.sigov.datos.Lados.etiqueta(registro.lado),
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium,
                        color = TintaSuave,
                    )
                }
                IconButton(onClick = alCerrar) { Icon(Icons.Outlined.Close, contentDescription = "Cerrar", tint = TintaSuave) }
            }

            // Fotos por etapa, como en el módulo PCI
            Surface(color = Fondo, shape = pe.servicon.sigov.ui.theme.FormasSigov.medium, modifier = Modifier.fillMaxWidth()) {
                Row(
                    Modifier.padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.PhotoLibrary, contentDescription = null, tint = Marca.Azul, modifier = Modifier.size(20.dp))
                    // Cada etapa abre sus fotos (REV3-OBS-16: «con acceso a cada galería»)
                    Box(Modifier.weight(1f)) {
                        ContadorPorEtapa(fases, exigeLasTres = registro.origen == "pci" || registro.planItemId != null,
                            alTocar = { f -> galeria = f })
                    }
                    FilledTonalButton(
                        onClick = alTomarFoto,
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Outlined.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Fotos")
                    }
                }
            }

            // 1 · Metrado
            Seccion(Icons.Outlined.Straighten, "Metrado")
            OutlinedTextField(
                value = metrado,
                onValueChange = { v -> metrado = v.filter { it.isDigit() || it == '.' || it == ',' }.take(10) },
                label = { Text("Metrado ejecutado") },
                suffix = registro.unidad?.let { u -> { Text(u) } },
                isError = editable && (cantidad == null || cantidad <= 0.0),
                supportingText = when {
                    editable && (cantidad == null || cantidad <= 0.0) -> { { Text("Falta el metrado: sin él la actividad no se valoriza.") } }
                    // Pasar la meta no se bloquea, pero se advierte y se explica (REV3-OBS-10)
                    editable && meta != null && cantidad != null && cantidad > meta + 1e-9 -> {
                        { Text("Supera la meta programada (${Numeros.tres(meta)} ${registro.unidad.orEmpty()}). Anota el porqué en la observación.",
                            color = Semaforo.PorVencer) }
                    }
                    else -> null
                },
                enabled = editable,
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = if (registro.unidad == "und") KeyboardType.Number else KeyboardType.Decimal),
                textStyle = MaterialTheme.typography.titleLarge,
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                modifier = Modifier.fillMaxWidth(),
            )

            // 2 · Materiales
            Seccion(Icons.Outlined.Inventory2, "Materiales", if (editable) alAgregarMaterial else null)
            if (consumos.isEmpty()) Vacio("Sin materiales en esta actividad.")
            consumos.forEach { c ->
                Linea(
                    c.nombre,
                    Numeros.tres(c.cantidad) + (c.unidad?.let { " $it" } ?: ""),
                    porEnviar = !c.enviado,
                    alQuitar = if (editable) ({ alQuitarConsumo(c) }) else null,
                )
            }

            // 3 · Equipos
            Seccion(Icons.Outlined.Construction, "Equipos y otros recursos", if (editable) alAgregarEquipo else null)
            if (recursos.isEmpty()) Vacio("Sin equipos en esta actividad.")
            recursos.forEach { r ->
                Linea(
                    listOfNotNull(r.codigo, r.descripcion).joinToString(" · "),
                    listOfNotNull(
                        r.cantidad?.let { Numeros.tres(it) + (r.unidad?.let { u -> " $u" } ?: "") },
                        r.horasUso?.let { Numeros.tres(it) + " h" },
                        r.participacionPct?.let { Numeros.tres(it) + " %" },
                    ).joinToString(" · "),
                    porEnviar = !r.enviado,
                    alQuitar = if (editable) ({ alQuitarRecurso(r) }) else null,
                )
            }

            // 4 · Observación
            OutlinedTextField(
                value = observacion,
                onValueChange = { observacion = it.take(300) },
                label = { Text("Observación (opcional)") },
                enabled = editable,
                minLines = 2,
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                modifier = Modifier.fillMaxWidth(),
            )

            if (editable) {
                Button(
                    onClick = { alGuardar(cantidad ?: 0.0, observacion) },
                    enabled = cambio,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                ) {
                    Icon(Icons.Outlined.Check, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Guardar metrado y observación", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

/** A · D · DP con cuántas fotos lleva cada etapa; lo que falta, en rojo. */
@Composable
fun ContadorPorEtapa(fases: Map<String, Int>, exigeLasTres: Boolean, alTocar: ((String) -> Unit)? = null) {
    val etapas = listOf("antes" to "A", "durante" to "D", "despues" to "DP")
        .filter { (f, _) -> exigeLasTres || (fases[f] ?: 0) > 0 }
    val generales = fases.filterKeys { it !in setOf("antes", "durante", "despues") }.values.sum()
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        etapas.forEach { (f, letra) ->
            val n = fases[f] ?: 0
            val color = if (n > 0) Semaforo.EnPlazo else Semaforo.Vencido
            Text(
                "$letra $n",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = color,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .then(if (alTocar != null && n > 0) Modifier.clickable { alTocar(f) } else Modifier)
                    .background(color.copy(alpha = 0.12f), RoundedCornerShape(8.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }
        if (generales > 0) {
            Text(
                "General $generales",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = Marca.Azul,
                modifier = Modifier
                    .background(Marca.Azul.copy(alpha = 0.10f), RoundedCornerShape(8.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }
    }
}

@Composable
private fun Seccion(icono: ImageVector, titulo: String, alAgregar: (() -> Unit)? = null) {
    Row(Modifier.padding(top = 4.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        IconoUx(icono, Marca.Azul, 36.dp)
        Spacer(Modifier.width(10.dp))
        Text(titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        alAgregar?.let {
            TextButton(onClick = it) {
                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Agregar")
            }
        }
    }
}

@Composable
private fun Vacio(texto: String) {
    Text(texto, style = MaterialTheme.typography.bodySmall, color = TintaSuave, modifier = Modifier.padding(start = 46.dp))
}

@Composable
private fun Linea(nombre: String, cantidad: String, porEnviar: Boolean, alQuitar: (() -> Unit)?) {
    Row(
        Modifier.fillMaxWidth().background(Fondo, pe.servicon.sigov.ui.theme.FormasSigov.medium).heightIn(min = 48.dp).padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(nombre, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f).padding(vertical = 8.dp))
        Text(cantidad, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        if (porEnviar) {
            Icon(Icons.Outlined.CloudUpload, contentDescription = "Por enviar", tint = Marca.Naranja, modifier = Modifier.padding(start = 8.dp).size(18.dp))
        }
        alQuitar?.let { IconButton(onClick = it) { Icon(Icons.Outlined.Close, contentDescription = "Quitar", tint = TintaSuave) } }
        if (alQuitar == null) Spacer(Modifier.width(12.dp))
    }
}
