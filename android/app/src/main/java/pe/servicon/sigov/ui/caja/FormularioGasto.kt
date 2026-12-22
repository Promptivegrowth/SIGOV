package pe.servicon.sigov.ui.caja

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.ui.graphics.Color
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import pe.servicon.sigov.datos.COMPROBANTES
import pe.servicon.sigov.datos.RUBROS_DE_GASTO
import pe.servicon.sigov.ui.parte.IconoUx
import pe.servicon.sigov.ui.theme.Borde
import pe.servicon.sigov.ui.theme.Marca
import pe.servicon.sigov.ui.theme.TintaSuave
import pe.servicon.sigov.ui.theme.Semaforo
import java.io.File

/**
 * El gasto, anotado donde ocurre.
 *
 * El orden de los campos es el de la boleta en la mano: cuánto, de qué,
 * a quién y con qué comprobante. La foto se toma aquí mismo porque si se deja
 * para después no se toma nunca.
 */
@Composable
fun FormularioGasto(
    guardando: Boolean,
    alCerrar: () -> Unit,
    alGuardar: (
        importe: Double,
        rubro: String,
        descripcion: String,
        proveedor: String?,
        ruc: String?,
        tipoComprobante: String,
        numeroComprobante: String?,
        foto: File?,
        justificacion: String?,
    ) -> Unit,
) {
    val contexto = LocalContext.current

    var importe by remember { mutableStateOf("") }
    var rubro by remember { mutableStateOf(RUBROS_DE_GASTO.first()) }
    var detalle by remember { mutableStateOf("") }
    var proveedor by remember { mutableStateOf("") }
    var ruc by remember { mutableStateOf("") }
    var tipo by remember { mutableStateOf(COMPROBANTES.first().first) }
    var numero by remember { mutableStateOf("") }
    var justificacion by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    // El archivo donde la cámara va a escribir, y aparte el aviso de que ya
    // escribió: sin ese segundo estado la pantalla no se entera de que la
    // foto llegó, porque el archivo es el mismo objeto de antes.
    var destino by remember { mutableStateOf<File?>(null) }
    var foto by remember { mutableStateOf<File?>(null) }

    // La cámara de SIGOV, como en todo lo demás (REV3-OBS-25): con flash y
    // en vertical, que es como se fotografía una boleta
    var camaraAbierta by remember { mutableStateOf(false) }
    if (camaraAbierta) {
        pe.servicon.sigov.ui.evidencia.CamaraSimple(
            titulo = "Foto del comprobante",
            destino = {
                File(File(contexto.filesDir, "comprobantes").apply { mkdirs() }, "boleta-${System.currentTimeMillis()}.jpg")
                    .also { destino = it }
            },
            alTomar = { f -> foto = f.takeIf { it.exists() && it.length() > 0 }; if (foto != null) error = null; camaraAbierta = false },
            alCerrar = { camaraAbierta = false },
            soloHorizontal = false,
        )
    }

    fun tomarFoto() { camaraAbierta = true }

    Dialog(
        onDismissRequest = alCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        // El teclado no tapa los campos: el cuadro se acomoda sobre él
        Box(Modifier.fillMaxSize().systemBarsPadding().imePadding(), contentAlignment = Alignment.Center) {
        Surface(
            modifier = Modifier.fillMaxWidth(0.96f).fillMaxHeight(0.92f),
            shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
            color = Color.White,
        ) {
            Column(Modifier.fillMaxSize()) {
                // Rediseño UX (12/2026): cabecera con icono y la X para salir
                Row(
                    Modifier.fillMaxWidth().padding(start = 18.dp, end = 6.dp, top = 14.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconoUx(Icons.Outlined.ReceiptLong, Marca.Azul)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            "Gasto de caja",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = Marca.Azul,
                        )
                        Text(
                            "Con su comprobante, para que administración lo apruebe",
                            style = MaterialTheme.typography.bodySmall,
                            color = TintaSuave,
                        )
                    }
                    IconButton(onClick = alCerrar) { Icon(Icons.Outlined.Close, contentDescription = "Cerrar", tint = TintaSuave) }
                }
                HorizontalDivider(color = Borde)

                Column(
                    Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    OutlinedTextField(
                        value = importe,
                        onValueChange = { importe = it },
                        label = { Text("Importe") },
                        placeholder = { Text("120.50") },
                        prefix = { Text("S/ ", style = MaterialTheme.typography.headlineSmall) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        textStyle = MaterialTheme.typography.headlineSmall,
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Selector("Rubro", rubro, RUBROS_DE_GASTO) { rubro = RUBROS_DE_GASTO[it] }

                    OutlinedTextField(
                        value = detalle,
                        onValueChange = { detalle = it },
                        label = { Text("En qué se gastó") },
                        placeholder = { Text("Petróleo para la camioneta de la cuadrilla") },
                        minLines = 2,
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = proveedor,
                        onValueChange = { proveedor = it },
                        label = { Text("Proveedor") },
                        placeholder = { Text("Grifo Repsol El Pedregal") },
                        singleLine = true,
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(
                            value = ruc,
                            onValueChange = { ruc = it.filter(Char::isDigit).take(11) },
                            label = { Text("RUC") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = numero,
                            onValueChange = { numero = it },
                            label = { Text("N.º comprobante") },
                            placeholder = { Text("B001-0001234") },
                            singleLine = true,
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            modifier = Modifier.weight(1f),
                        )
                    }

                    Selector(
                        "Tipo de comprobante",
                        COMPROBANTES.first { it.first == tipo }.second,
                        COMPROBANTES.map { it.second },
                    ) { tipo = COMPROBANTES[it].first }

                    // OBS-40: sin comprobante, el porqué va aparte y es obligatorio
                    if (tipo == "sin_comprobante") {
                        OutlinedTextField(
                            value = justificacion,
                            onValueChange = { justificacion = it },
                            label = { Text("¿Por qué no hay comprobante?") },
                            placeholder = { Text("Mercado sin boleta en la zona; se pagó en efectivo") },
                            minLines = 2,
                            shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                            modifier = Modifier.fillMaxWidth(),
                            supportingText = { Text("Va a revisión de administración. La foto es opcional.") },
                        )
                    }

                    BotonDeFoto(
                        hayFoto = foto != null,
                        obligatoria = tipo != "sin_comprobante",
                        alTocar = ::tomarFoto,
                    )

                    error?.let {
                        Row(
                            Modifier.fillMaxWidth()
                                .background(MaterialTheme.colorScheme.error.copy(alpha = 0.08f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(20.dp))
                            Text(
                                it,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.error,
                            )
                        }
                    }
                }

                HorizontalDivider(color = Borde)
                Row(
                    Modifier.fillMaxWidth().padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    OutlinedButton(
                        onClick = alCerrar,
                        modifier = Modifier.weight(1f).height(52.dp),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    ) { Text("Cancelar", color = Marca.Azul) }

                    Button(
                        onClick = {
                            val adjunta = foto
                            error = validar(importe, detalle, tipo, adjunta, justificacion)
                            if (error == null) {
                                alGuardar(
                                    importe.replace(",", ".").toDouble(),
                                    rubro,
                                    detalle.trim(),
                                    proveedor.ifBlank { null },
                                    ruc.ifBlank { null },
                                    tipo,
                                    numero.ifBlank { null },
                                    adjunta,
                                    justificacion.trim().takeIf { tipo == "sin_comprobante" && it.isNotBlank() },
                                )
                            }
                        },
                        enabled = !guardando,
                        colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                        modifier = Modifier.weight(1.4f).height(52.dp),
                        shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    ) {
                        if (guardando) {
                            CircularProgressIndicator(
                                Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = Color.White,
                            )
                        } else {
                            Icon(Icons.Outlined.Check, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Guardar", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
        }
    }
}

/**
 * Pedir plata, con motivo, monto y prioridad, para que quede constancia.
 * Con [observacion] es la corrección de una solicitud observada.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SolicitudDeposito(
    sugerido: Double,
    guardando: Boolean,
    alCerrar: () -> Unit,
    alEnviar: (importe: Double, motivo: String, prioridad: String) -> Unit,
    motivoInicial: String = "",
    prioridadInicial: String = "normal",
    observacion: String? = null,
    corrigiendo: Boolean = false,
) {
    var importe by remember {
        mutableStateOf(if (sugerido % 1.0 == 0.0) sugerido.toInt().toString() else sugerido.toString())
    }
    var motivo by remember { mutableStateOf(motivoInicial) }
    var prioridad by remember { mutableStateOf(prioridadInicial) }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text(if (corrigiendo) "Corregir solicitud" else "Pedir depósito") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (observacion != null) {
                    Text(
                        "Administración observó: «$observacion»",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Marca.Naranja,
                        modifier = Modifier.fillMaxWidth()
                            .background(Marca.Naranja.copy(alpha = 0.10f), pe.servicon.sigov.ui.theme.FormasSigov.medium)
                            .padding(12.dp),
                    )
                } else {
                    Text(
                        "Administración la verá en la web. Sigue su estado en «Mis solicitudes».",
                        style = MaterialTheme.typography.bodySmall,
                        color = TintaSuave,
                    )
                }
                OutlinedTextField(
                    value = importe,
                    onValueChange = { importe = it },
                    label = { Text("Cuánto necesitas") },
                    prefix = { Text("S/ ") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    label = { Text("Para qué") },
                    placeholder = { Text("Combustible y peajes de la semana") },
                    minLines = 2,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text("Prioridad", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = prioridad == "normal",
                        onClick = { prioridad = "normal" },
                        label = { Text("Normal") },
                    )
                    FilterChip(
                        selected = prioridad == "urgente",
                        onClick = { prioridad = "urgente" },
                        label = { Text("Urgente") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = Semaforo.Urgente.copy(alpha = 0.15f),
                            selectedLabelColor = Semaforo.Urgente,
                        ),
                    )
                }
                error?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !guardando,
                onClick = {
                    val monto = importe.replace(",", ".").toDoubleOrNull()
                    error = when {
                        monto == null || monto <= 0 -> "Escribe cuánto necesitas."
                        motivo.isBlank() -> "Di para qué es el depósito."
                        else -> null
                    }
                    if (error == null) alEnviar(monto!!, motivo.trim(), prioridad)
                },
                colors = ButtonDefaults.buttonColors(containerColor = Marca.Azul),
                shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text(if (corrigiendo) "Enviar corrección" else "Enviar solicitud", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = { TextButton(onClick = alCerrar) { Text("Cancelar") } },
    )
}

@Composable
private fun BotonDeFoto(hayFoto: Boolean, obligatoria: Boolean, alTocar: () -> Unit) {
    val color = when {
        hayFoto -> Marca.VerdeBandera
        obligatoria -> Semaforo.Urgente
        else -> TintaSuave
    }

    Surface(
        onClick = alTocar,
        shape = pe.servicon.sigov.ui.theme.FormasSigov.large,
        color = color.copy(alpha = 0.06f),
        border = BorderStroke(1.5.dp, color.copy(alpha = 0.45f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            IconoUx(if (hayFoto) Icons.Outlined.CheckCircle else Icons.Outlined.PhotoCamera, color, 48.dp)
            Column(Modifier.weight(1f)) {
                Text(
                    if (hayFoto) "Comprobante fotografiado" else "Fotografiar el comprobante",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    when {
                        hayFoto -> "Toca para volver a tomarla"
                        obligatoria -> "Sin la foto el gasto no se aprueba"
                        else -> "Opcional cuando no hay comprobante"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = color,
                )
            }
            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = color)
        }
    }
}

/**
 * Rediseño UX (12/2026): las opciones a la vista, de un toque, en vez de una
 * lista desplegable (son pocas: rubros y tipos de comprobante).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Selector(
    etiqueta: String,
    valor: String,
    opciones: List<String>,
    alElegir: (Int) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(etiqueta, style = MaterialTheme.typography.labelLarge, color = TintaSuave)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            opciones.forEachIndexed { i, texto ->
                val elegida = texto == valor
                FilterChip(
                    selected = elegida,
                    onClick = { alElegir(i) },
                    label = { Text(texto, style = MaterialTheme.typography.bodyMedium) },
                    leadingIcon = if (elegida) {
                        { Icon(Icons.Outlined.Check, contentDescription = null, modifier = Modifier.size(18.dp)) }
                    } else null,
                    shape = pe.servicon.sigov.ui.theme.FormasSigov.medium,
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = Marca.Azul.copy(alpha = 0.10f),
                        selectedLabelColor = Marca.Azul,
                        selectedLeadingIconColor = Marca.Azul,
                    ),
                    modifier = Modifier.heightIn(min = 40.dp),
                )
            }
        }
    }
}

private fun uriDe(contexto: android.content.Context, archivo: File): Uri =
    FileProvider.getUriForFile(contexto, "${contexto.packageName}.fileprovider", archivo)

/**
 * La política de caja: no hay monto mínimo (Elvis, P48: «de lo que se
 * tenga, si hay comprobante, que se pueda adjuntar»). Con comprobante, su
 * foto; sin él, la explicación de por qué no lo hay (OBS-39/40). Los dos
 * van a revisión como cualquier gasto.
 */
private fun validar(
    importe: String,
    detalle: String,
    tipoComprobante: String,
    foto: File?,
    justificacion: String,
): String? {
    val monto = importe.replace(",", ".").toDoubleOrNull()
    return when {
        monto == null || monto <= 0 -> "Escribe el importe del gasto."
        detalle.isBlank() -> "Di en qué se gastó."
        tipoComprobante == "sin_comprobante" && justificacion.trim().length < 10 ->
            "Sin comprobante hay que justificarlo: di por qué no hay boleta o factura."
        tipoComprobante != "sin_comprobante" && foto == null ->
            "Falta la foto del comprobante. Si de verdad no hay, elige «Sin comprobante»."
        else -> null
    }
}
