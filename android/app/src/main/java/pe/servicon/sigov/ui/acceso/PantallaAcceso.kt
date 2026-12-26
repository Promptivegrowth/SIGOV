package pe.servicon.sigov.ui.acceso

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Mail
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import pe.servicon.sigov.R
import pe.servicon.sigov.ui.theme.Marca

/**
 * El acceso a SIGOV.
 *
 * Campos grandes y botón alto: esta pantalla se abre a las seis de la mañana,
 * a la intemperie y muchas veces con guantes puestos.
 */
@Composable
fun PantallaAcceso(
    vm: AccesoViewModel = hiltViewModel(),
    alEntrar: () -> Unit,
) {
    val estado by vm.estado.collectAsStateWithLifecycle()

    LaunchedEffect(estado.entro) {
        if (estado.entro) alEntrar()
    }
    ContenidoAcceso(estado, vm::correoCambio, vm::contrasenaCambio, vm::entrar)
}

/** El ingreso sin ViewModel: solo presenta (también se dibuja en las capturas). */
@Composable
fun ContenidoAcceso(
    estado: EstadoAcceso,
    alCambiarCorreo: (String) -> Unit,
    alCambiarContrasena: (String) -> Unit,
    alEntrar: () -> Unit,
) {
    val teclado = LocalSoftwareKeyboardController.current
    val foco = LocalFocusManager.current
    var verContrasena by remember { mutableStateOf(false) }

    // 26/12: el mismo acceso que la web en el celular: la vía bajo el navy de la
    // marca como cabecera, la marca y SIGOV, y la tarjeta montada encima con el
    // filete tricolor. Mismos campos, mismo flujo.
    val listo = !estado.cargando && estado.correo.isNotBlank() && estado.contrasena.isNotBlank()
    Box(Modifier.fillMaxSize().background(pe.servicon.sigov.ui.theme.Fondo)) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                // El teclado no tapa la contraseña ni el botón «Entrar»
                .imePadding()
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // ═══ Cabecera: la vía bajo el navy ═══
            Box(Modifier.fillMaxWidth().height(232.dp)) {
                Image(
                    painter = painterResource(R.drawable.via_login),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    alignment = BiasAlignment(0f, 0.76f),
                    colorFilter = ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) }),
                    modifier = Modifier.matchParentSize(),
                )
                Box(
                    Modifier.matchParentSize().background(
                        Brush.verticalGradient(listOf(Color(0xD9013D7C), Color(0xCC013266), Color(0xF2011D3D))),
                    ),
                )
                Row(
                    Modifier.statusBarsPadding().padding(start = 20.dp, top = 28.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        Modifier
                            .size(46.dp)
                            .shadow(8.dp, RoundedCornerShape(12.dp))
                            .background(Color.White, RoundedCornerShape(12.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(painterResource(R.drawable.simbolo_servicon), contentDescription = "Grupo Servicon", modifier = Modifier.size(34.dp))
                    }
                    Spacer(Modifier.width(12.dp))
                    Column {
                        pe.servicon.sigov.ui.componentes.LogotipoSigov(sobreNavy = true, tamano = 28.sp)
                        Text("Gestión Operativa Vial 4.0", color = Color.White.copy(alpha = 0.78f), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }

            // ═══ La tarjeta, montada sobre la cabecera ═══
            Column(
                Modifier
                    .padding(horizontal = 16.dp)
                    .offset(y = (-56).dp)
                    .widthIn(max = 460.dp)
                    .fillMaxWidth()
                    .shadow(18.dp, RoundedCornerShape(16.dp), ambientColor = Color(0xFF013266), spotColor = Color(0xFF013266))
                    .background(Color.White, RoundedCornerShape(16.dp)),
            ) {
                // Filete con los colores de la marca
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .background(
                            Brush.horizontalGradient(listOf(Color(0xFF014B97), Color(0xFF0B8637), Color(0xFF6BB43B))),
                            RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
                        ),
                )
                Column(Modifier.padding(horizontal = 20.dp, vertical = 22.dp)) {
                    Text("Ingresar al sistema", color = pe.servicon.sigov.ui.theme.Titulo, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(4.dp))
                    Text("Con tu cuenta de Grupo Servicon V&D EIRL.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(20.dp))
                    OutlinedTextField(
                        value = estado.correo,
                        onValueChange = alCambiarCorreo,
                        label = { Text("Usuario o correo") },
                        leadingIcon = { Icon(Icons.Outlined.Mail, contentDescription = null) },
                        singleLine = true,
                        enabled = !estado.cargando,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email,
                            imeAction = ImeAction.Next,
                        ),
                        keyboardActions = KeyboardActions(onNext = { foco.moveFocus(FocusDirection.Down) }),
                        shape = MaterialTheme.shapes.medium,
                        // Rediseño UX (12/2026): solo color; tamaño y posición, iguales
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Marca.Azul,
                            focusedLabelColor = Marca.Azul,
                            focusedLeadingIconColor = Marca.Azul,
                            unfocusedBorderColor = pe.servicon.sigov.ui.theme.BordeFuerte,
                            focusedContainerColor = androidx.compose.ui.graphics.Color.White,
                            unfocusedContainerColor = androidx.compose.ui.graphics.Color.White,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 62.dp),
                    )

                    Spacer(Modifier.height(14.dp))

                    OutlinedTextField(
                        value = estado.contrasena,
                        onValueChange = alCambiarContrasena,
                        label = { Text("Contraseña") },
                        leadingIcon = { Icon(Icons.Outlined.Lock, contentDescription = null) },
                        trailingIcon = {
                            IconButton(onClick = { verContrasena = !verContrasena }) {
                                Icon(
                                    if (verContrasena) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                    contentDescription = if (verContrasena) "Ocultar" else "Ver la contraseña",
                                )
                            }
                        },
                        singleLine = true,
                        enabled = !estado.cargando,
                        visualTransformation = if (verContrasena) VisualTransformation.None
                            else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(onDone = { teclado?.hide(); alEntrar() }),
                        shape = MaterialTheme.shapes.medium,
                        // Rediseño UX (12/2026): solo color; tamaño y posición, iguales
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Marca.Azul,
                            focusedLabelColor = Marca.Azul,
                            focusedLeadingIconColor = Marca.Azul,
                            unfocusedBorderColor = pe.servicon.sigov.ui.theme.BordeFuerte,
                            focusedContainerColor = androidx.compose.ui.graphics.Color.White,
                            unfocusedContainerColor = androidx.compose.ui.graphics.Color.White,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 62.dp),
                    )

                    if (estado.error != null) {
                        Spacer(Modifier.height(14.dp))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .background(
                                    MaterialTheme.colorScheme.errorContainer,
                                    MaterialTheme.shapes.small,
                                )
                                .padding(14.dp),
                        ) {
                            Text(
                                estado.error!!,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                            )
                        }
                    }

                    Spacer(Modifier.height(24.dp))

                    Button(
                        onClick = { teclado?.hide(); alEntrar() },
                        enabled = !estado.cargando && estado.correo.isNotBlank() && estado.contrasena.isNotBlank(),
                        shape = MaterialTheme.shapes.medium,
                        colors = ButtonDefaults.buttonColors(containerColor = Color.Transparent, disabledContainerColor = Color.Transparent),
                        contentPadding = PaddingValues(0.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .shadow(if (listo) 10.dp else 0.dp, MaterialTheme.shapes.medium, ambientColor = Marca.Azul, spotColor = Marca.Azul)
                            .background(
                                if (listo) Brush.verticalGradient(listOf(Color(0xFF1A63B4), Marca.Azul)) else SolidColor(Color(0xFF9DB7D6)),
                                MaterialTheme.shapes.medium,
                            ),
                    ) {
                        if (estado.cargando) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(22.dp),
                                strokeWidth = 2.5.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Text("Entrar", style = MaterialTheme.typography.titleMedium)
                        }
                    }
                }
            }

            // ═══ Pie: la empresa ═══
            Column(Modifier.offset(y = (-32).dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Image(painterResource(R.drawable.logo_servicon), contentDescription = "Grupo Servicon", modifier = Modifier.width(120.dp))
                Spacer(Modifier.height(8.dp))
                Text(
                    "Desarrollado por Promptive",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}
