package pe.servicon.sigov

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import android.app.Activity
import androidx.activity.SystemBarStyle
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import androidx.navigation.compose.rememberNavController
import dagger.hilt.android.AndroidEntryPoint
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.runtime.setValue
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.currentBackStackEntryAsState
import pe.servicon.sigov.ui.acceso.PantallaAcceso
import pe.servicon.sigov.ui.inventario.PantallaInventario
import pe.servicon.sigov.ui.componentes.BarraInferior
import pe.servicon.sigov.ui.componentes.BarraViewModel
import pe.servicon.sigov.ui.componentes.SeccionInferior
import pe.servicon.sigov.ui.perfil.PantallaPerfil
import pe.servicon.sigov.ui.sync.PantallaSincronizacion
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.acceso.PantallaArranque
import pe.servicon.sigov.ui.ast.PantallaAst
import pe.servicon.sigov.ui.avance.PantallaAvance
import pe.servicon.sigov.ui.caja.PantallaCaja
import pe.servicon.sigov.ui.charlas.PantallaCharlas
import pe.servicon.sigov.ui.evidencia.PantallaCamara
import pe.servicon.sigov.ui.evidencia.PantallaGaleria
import pe.servicon.sigov.ui.inicio.PantallaJornada
import pe.servicon.sigov.ui.materiales.PantallaMateriales
import pe.servicon.sigov.ui.parte.PantallaParte
import pe.servicon.sigov.ui.ssoma.PantallaEquipos
import pe.servicon.sigov.ui.ssoma.PantallaVehiculos
import pe.servicon.sigov.ui.pci.PantallaPci
import pe.servicon.sigov.ui.programacion.PantallaProgramacion
import pe.servicon.sigov.ui.theme.SigovTheme

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    /** A dónde pidió ir una notificación del teléfono. */
    private val destinoPedido = androidx.compose.runtime.mutableStateOf<String?>(null)

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        intent.getStringExtra("destino")?.let { destinoPedido.value = it }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // La cabecera de marca es blanca: los iconos del sistema tienen que
        // ir en oscuro o desaparecen.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(
                android.graphics.Color.TRANSPARENT,
                android.graphics.Color.TRANSPARENT,
            ),
            // La barra inferior también es blanca y la app es siempre clara:
            // sin esto, con el teléfono en modo oscuro salen iconos claros sobre blanco.
            navigationBarStyle = SystemBarStyle.light(
                android.graphics.Color.WHITE,
                android.graphics.Color.WHITE,
            ),
        )
        destinoPedido.value = intent?.getStringExtra("destino")
        setContent {
            SigovTheme {
                val nav = rememberNavController()
                val pila by nav.currentBackStackEntryAsState()
                val ruta = pila?.destination?.route
                // La notificación del teléfono abre el registro exacto
                // (REV3-OBS-49), una vez que la sesión ya entró
                val pedido by destinoPedido
                LaunchedEffect(pedido, ruta) {
                    val d = pedido ?: return@LaunchedEffect
                    if (ruta != null && ruta != "arranque" && ruta != "acceso") {
                        destinoPedido.value = null
                        runCatching { nav.navigate(d) }
                    }
                }
                val barra: BarraViewModel = hiltViewModel()
                val pendientes by barra.pendientes.collectAsStateWithLifecycle(0)
                // Ronda 6 (TR-09): sesión vencida → a «Entrar» con el aviso (no un falso «sin permiso»)
                val vencida by barra.sesionVencida.collectAsStateWithLifecycle()
                LaunchedEffect(vencida, ruta) {
                    if (vencida && ruta != null && ruta != "arranque" && ruta != "acceso") {
                        runCatching { nav.navigate("acceso") { popUpTo(nav.graph.id) { inclusive = true } } }
                    }
                }
                // Trabajos es de la cuadrilla; el Visor COVINCA tiene sus fotos
                // y los demás roles, solo Inicio y Perfil (Elvis, 17/11)
                // Hasta saber el rol no se dibuja ni la barra ni el inicio: así
                // el supervisor no ve por un instante la Jornada del jefe.
                var rolConocido by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
                val rol by androidx.compose.runtime.produceState<String?>(null, ruta) {
                    if (ruta == "acceso") { rolConocido = false; return@produceState }
                    value = barra.rol(); rolConocido = true
                }
                // Cada rol con la barra de su maqueta móvil (revisión visual 18/11)
                val secciones = pe.servicon.sigov.ui.componentes.seccionesDelRol(rol)
                val conPortal = rol != null && rol != "jefe_cuadrilla"

                // La barra inferior solo aparece en las cuatro secciones que
                // dibujó Elvis; en las pantallas de detalle estorba, porque
                // ahí lo que hace falta es volver.
                // Rediseño UX (12/2026): se compara sin los parámetros
                // («pci?estado=…», «parte?fecha=…»), y con la barra del rol.
                val rutaBase = ruta?.substringBefore("?")
                val seccion = secciones.firstOrNull { it.ruta == rutaBase }?.takeIf { rolConocido }

                // La franja de la barra de estado acompaña al encabezado de
                // cada pantalla: navy en el arranque y en «Hoy», negro en la
                // cámara, blanco en el resto. Así no queda una franja clara
                // suelta sobre un encabezado oscuro.
                val esInicioJefe = rutaBase == "jornada" && rolConocido && !conPortal
                val colorBarraEstado = when {
                    rutaBase == null || rutaBase == "arranque" -> pe.servicon.sigov.ui.theme.PrimarioOscuro
                    esInicioJefe -> pe.servicon.sigov.ui.theme.PrimarioOscuro
                    rutaBase.startsWith("evidencia") -> androidx.compose.ui.graphics.Color.Black
                    rutaBase == "jornada" && !rolConocido -> Fondo
                    // La web dentro de la app tiene su propia barra blanca
                    conPortal && (rutaBase == "jornada" || rutaBase.startsWith("portal") || rutaBase == "web") -> androidx.compose.ui.graphics.Color.White
                    rutaBase == "web" -> androidx.compose.ui.graphics.Color.White
                    // El velo azul leve de la cabecera de cada apartado
                    else -> pe.servicon.sigov.ui.theme.CabeceraFondo
                }
                val iconosOscuros = colorBarraEstado != pe.servicon.sigov.ui.theme.PrimarioOscuro && colorBarraEstado != androidx.compose.ui.graphics.Color.Black
                val ventana = (LocalView.current.context as Activity).window
                SideEffect {
                    WindowCompat.getInsetsController(ventana, ventana.decorView)
                        .isAppearanceLightStatusBars = iconosOscuros
                }
                // Una pestaña de la barra inferior se abre sin apilar.
                fun irAPestana(destino: String) {
                    nav.navigate(destino) {
                        popUpTo("jornada") { inclusive = false }
                        launchSingleTop = true
                    }
                }
                // Sin flecha si se entró como pestaña (desde el inicio).
                fun comoPestana(): Boolean =
                    nav.previousBackStackEntry?.destination?.route == "jornada" && !conPortal

                Scaffold(
                    bottomBar = {
                        if (seccion != null) {
                            BarraInferior(
                                actual = seccion,
                                pendientes = pendientes,
                                secciones = secciones,
                                alIr = { destino ->
                                    if (destino != seccion) {
                                        nav.navigate(destino.ruta) {
                                            // Sin apilar: se salta entre
                                            // secciones, no se entra en ellas.
                                            popUpTo("jornada") { inclusive = false }
                                            launchSingleTop = true
                                        }
                                    }
                                },
                            )
                        }
                    },
                    containerColor = Fondo,
                    // Arriba la franja propia; abajo la barra de navegación.
                    // El teclado lo resuelve cada pantalla con imePadding.
                    contentWindowInsets = WindowInsets.navigationBars,
                ) { relleno ->
                Column(Modifier.padding(relleno).consumeWindowInsets(relleno)) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .windowInsetsTopHeight(WindowInsets.statusBars)
                        .background(colorBarraEstado),
                )
                NavHost(
                    navController = nav,
                    startDestination = "arranque",
                    modifier = Modifier.weight(1f).consumeWindowInsets(WindowInsets.statusBars),
                ) {
                    composable("arranque") {
                        PantallaArranque(
                            alEntrar = {
                                nav.navigate("jornada") {
                                    popUpTo("arranque") { inclusive = true }
                                }
                            },
                            alPedirAcceso = {
                                nav.navigate("acceso") {
                                    popUpTo("arranque") { inclusive = true }
                                }
                            },
                        )
                    }
                    composable("acceso") {
                        PantallaAcceso(
                            alEntrar = {
                                nav.navigate("jornada") {
                                    popUpTo("acceso") { inclusive = true }
                                }
                            },
                        )
                    }
                    // Módulos web de cada rol dentro de la app (T9: paridad web/móvil)
                    listOf(SeccionInferior.GESTION, SeccionInferior.ALERTAS, SeccionInferior.REPORTES, SeccionInferior.PCI,
                        SeccionInferior.OBSERVACIONES, SeccionInferior.INSPECCIONES, SeccionInferior.HALLAZGOS).forEach { sec ->
                        composable(sec.ruta) { pe.servicon.sigov.ui.portal.PantallaPortal(pe.servicon.sigov.ui.componentes.rutaWeb(sec, rol)) }
                    }
                    composable("jornada") {
                        if (!rolConocido) pe.servicon.sigov.ui.componentes.PantallaDeEspera("Preparando tu inicio…")
                        else if (conPortal) pe.servicon.sigov.ui.portal.PantallaPortal("/dashboard") else PantallaJornada(
                            alSalir = {
                                nav.navigate("acceso") {
                                    popUpTo("jornada") { inclusive = true }
                                }
                            },
                            alAbrirParte = { irAPestana("parte") },
                            alAbrirProgramacion = { nav.navigate("programacion") },
                            alAbrirPci = { irAPestana("pci") },
                            alAbrirCaja = { nav.navigate("caja") },
                            alAbrirEvidencias = { nav.navigate("evidencias") },
                            alAbrirMateriales = { nav.navigate("materiales") },
                            alAbrirEquipos = { nav.navigate("equipos") },
                            alAbrirInventario = { nav.navigate("inventario") },
                            alAbrirObservaciones = { nav.navigate("observaciones") },
                            alAbrirVehiculos = { nav.navigate("vehiculos") },
                            alAbrirHallazgos = { nav.navigate("web?ruta=" + java.net.URLEncoder.encode("/ssoma/hallazgos", "UTF-8")) },
                            alAbrirCharlas = { nav.navigate("charlas") },
                            alAbrirHigiene = { nav.navigate("higiene") },
                            alAbrirParteDelDia = { dia -> nav.navigate("parte?fecha=$dia") },
                            alAbrirHigieneDelDia = { dia -> nav.navigate("higiene?fecha=$dia") },
                            alAbrirAst = { nav.navigate("ast") },
                            alAbrirAvance = { nav.navigate("avance") },
                            alAbrirSincronizacion = { nav.navigate("sincronizacion") },
                            alAbrirConfiguracion = { nav.navigate("configuracion") },
                            alAbrirAvisos = { nav.navigate("avisos") },
                            alAbrirItemPci = { pciId, itemId -> irAPestana("pci?pci=$pciId&item=$itemId") },
                            alAbrirProgramacionDelDia = { dia -> nav.navigate("programacion?fecha=$dia") },
                            alAbrirDocumento = { d ->
                                nav.navigate(
                                    "documento/${d.tipo}?vehiculo=${d.vehiculoId.orEmpty()}" +
                                        "&titulo=${android.net.Uri.encode(d.titulo.orEmpty())}&fecha=${d.fecha}",
                                )
                            },
                        )
                    }
                    // Rediseño UX (12/2026): el botón verde del centro y «Más»
                    composable("foto") {
                        pe.servicon.sigov.ui.inicio.PantallaFoto(
                            alAbrirPci = { irAPestana("pci") },
                            alAbrirProgramacion = { nav.navigate("programacion") },
                            alAbrirAst = { nav.navigate("ast") },
                            alAbrirCharla = { nav.navigate("documento/charla") },
                            alAbrirHigiene = { nav.navigate("higiene") },
                            alAbrirVehiculos = { nav.navigate("vehiculos") },
                            alAbrirObservaciones = { nav.navigate("observaciones") },
                            alAbrirGaleria = { nav.navigate("evidencias") },
                        )
                    }
                    composable("mas") {
                        // Los datos de la jornada ya cargados (sin volver a bajarlos)
                        val jornada = androidx.compose.runtime.remember(it) { runCatching { nav.getBackStackEntry("jornada") }.getOrNull() }
                        val vmJornada: pe.servicon.sigov.ui.inicio.JornadaViewModel =
                            if (jornada != null) hiltViewModel(jornada) else hiltViewModel()
                        pe.servicon.sigov.ui.inicio.PantallaMas(
                            vm = vmJornada,
                            alAbrir = { destino ->
                                when (destino) {
                                    "hallazgos" -> nav.navigate("web?ruta=" + java.net.URLEncoder.encode("/ssoma/hallazgos", "UTF-8"))
                                    else -> nav.navigate(destino)
                                }
                            },
                        )
                    }
                    composable(
                        "programacion?fecha={fecha}",
                        arguments = listOf(navArgument("fecha") { type = NavType.StringType; nullable = true; defaultValue = null }),
                    ) {
                        PantallaProgramacion(
                            alVolver = { nav.popBackStack() },
                            alRegistrarAvance = { nav.navigate("parte?partida=" + it.id) },
                            alTomarFoto = { registroId, fase -> nav.navigate("evidencia/$registroId?fase=${fase.valor}") },
                        )
                    }
                    composable(
                        "pci?estado={estado}&plazo={plazo}&pci={pci}&item={item}",
                        arguments = listOf(
                            navArgument("estado") { type = NavType.StringType; nullable = true; defaultValue = null },
                            navArgument("plazo") { type = NavType.StringType; nullable = true; defaultValue = null },
                            navArgument("pci") { type = NavType.StringType; nullable = true; defaultValue = null },
                            navArgument("item") { type = NavType.StringType; nullable = true; defaultValue = null },
                        ),
                    ) {
                        PantallaPci(
                            alVolver = { nav.popBackStack() },
                            conVolver = !comoPestana(),
                            alTomarFoto = { registroId, fase -> nav.navigate("evidencia/$registroId?fase=${fase.valor}") },
                        )
                    }
                    composable("charlas") {
                        PantallaCharlas(
                            alVolver = { nav.popBackStack() },
                            alFotografiar = { nav.navigate("documento/charla") },
                        )
                    }
                    composable("vehiculos") {
                        PantallaVehiculos(
                            alVolver = { nav.popBackStack() },
                            alFotografiar = { v -> nav.navigate("documento/checklist_vehicular?vehiculo=" + v.id) },
                        )
                    }
                    composable("inventario") {
                        PantallaInventario(
                            alVolver = { nav.popBackStack() },
                            alVerPciEnMapa = { nav.navigate("pci-en-mapa") },
                            alVerObservaciones = { nav.navigate("observaciones") },
                        )
                    }
                    composable("observaciones") {
                        pe.servicon.sigov.ui.inventario.PantallaObservaciones(alVolver = { nav.popBackStack() })
                    }
                    composable("pci-en-mapa") {
                        pe.servicon.sigov.ui.inventario.PantallaPciEnMapa(
                            alVolver = { nav.popBackStack() },
                            alVerFicha = { item -> nav.navigate("pci?pci=${item.pciId}&item=${item.id}") },
                            alTomarFoto = { registroId, fase -> nav.navigate("evidencia/$registroId?fase=${fase.valor}") },
                        )
                    }
                    composable("equipos") {
                        PantallaEquipos(alVolver = { nav.popBackStack() })
                    }
                    composable("materiales") {
                        PantallaMateriales(alVolver = { nav.popBackStack() })
                    }
                    composable(
                        "evidencias?desde={desde}&hasta={hasta}",
                        arguments = listOf(
                            navArgument("desde") { type = NavType.StringType; nullable = true; defaultValue = null },
                            navArgument("hasta") { type = NavType.StringType; nullable = true; defaultValue = null },
                        ),
                    ) {
                        PantallaGaleria(alVolver = { nav.popBackStack() })
                    }
                    composable(
                        "semana?lunes={lunes}",
                        arguments = listOf(navArgument("lunes") { type = NavType.StringType; nullable = true; defaultValue = null }),
                    ) {
                        pe.servicon.sigov.ui.programacion.PantallaSemana(
                            alVolver = { nav.popBackStack() },
                            alAbrirDia = { dia -> nav.navigate("programacion?fecha=$dia") },
                        )
                    }
                    composable("trabajos") {
                        PantallaProgramacion(
                            alVolver = { nav.popBackStack() },
                            alRegistrarAvance = { nav.navigate("parte?partida=" + it.id) },
                            alTomarFoto = { registroId, fase -> nav.navigate("evidencia/$registroId?fase=${fase.valor}") },
                        )
                    }
                    composable("perfil") {
                        PantallaPerfil(
                            alSalir = {
                                nav.navigate("acceso") {
                                    popUpTo(0) { inclusive = true }
                                }
                            },
                        )
                    }
                    composable("caja") {
                        PantallaCaja(alVolver = { nav.popBackStack() })
                    }
                    composable("ast") {
                        PantallaAst(
                            alVolver = { nav.popBackStack() },
                            alFotografiar = { nav.navigate("documento/ats") },
                            alFotografiarConductor = { v -> nav.navigate("documento/ats_conductor?vehiculo=$v") },
                            alFotografiarPetar = { nav.navigate("documento/petar") },
                        )
                    }
                    composable("avance") {
                        PantallaAvance(
                            alVolver = { nav.popBackStack() },
                            alAbrirParte = { nav.navigate("parte") },
                            alAbrirEvidencias = { desde, hasta -> nav.navigate("evidencias?desde=$desde&hasta=$hasta") },
                            alAbrirPci = { estado, plazo, pci ->
                                nav.navigate("pci?" + listOfNotNull(estado?.let { "estado=$it" }, plazo?.let { "plazo=$it" }, pci?.let { "pci=$it" }).joinToString("&"))
                            },
                            alAbrirProgramacion = { lunes -> nav.navigate("semana?lunes=$lunes") },
                            alAbrirCaja = { nav.navigate("caja") },
                            alAbrirMateriales = { nav.navigate("materiales") },
                            alAbrirSincronizacion = { nav.navigate("sincronizacion") },
                        )
                    }
                    composable(
                        "documento/{tipo}?vehiculo={vehiculo}&titulo={titulo}&fecha={fecha}",
                        arguments = listOf(
                            navArgument("tipo") { type = NavType.StringType },
                            navArgument("vehiculo") { type = NavType.StringType; nullable = true; defaultValue = null },
                            navArgument("titulo") { type = NavType.StringType; nullable = true; defaultValue = null },
                            navArgument("fecha") { type = NavType.StringType; nullable = true; defaultValue = null },
                        ),
                    ) {
                        pe.servicon.sigov.ui.documentos.PantallaDocumento(
                            alVolver = { nav.popBackStack() },
                            // Ronda 7 (R7-JEF-05): el reporte diario observado se corrige en el parte
                            alAbrirReporte = { f -> nav.popBackStack(); nav.navigate("parte?fecha=$f") },
                        )
                    }
                    composable(
                        "higiene?fecha={fecha}",
                        arguments = listOf(androidx.navigation.navArgument("fecha") { nullable = true; defaultValue = null }),
                    ) {
                        pe.servicon.sigov.ui.higiene.PantallaHigiene(alVolver = { nav.popBackStack() })
                    }
                    composable("avisos") {
                        pe.servicon.sigov.ui.avisos.PantallaAvisos(
                            alVolver = { nav.popBackStack() },
                            alIr = { destino -> if (destino != "jornada") nav.navigate(destino) else nav.popBackStack() },
                        )
                    }
                    // Una pantalla web puntual dentro de la app (hallazgo SSOMA, documentos): misma sesión y reglas
                    composable(
                        "web?ruta={ruta}",
                        arguments = listOf(navArgument("ruta") { type = NavType.StringType; defaultValue = "/dashboard" }),
                    ) { entrada ->
                        pe.servicon.sigov.ui.portal.PantallaPortal(entrada.arguments?.getString("ruta") ?: "/dashboard")
                    }
                    composable("configuracion") {
                        pe.servicon.sigov.ui.configuracion.PantallaConfiguracion(alVolver = { nav.popBackStack() })
                    }
                    composable("sincronizacion") {
                        PantallaSincronizacion(alVolver = { nav.popBackStack() })
                    }
                    composable(
                        "parte?partida={partida}&fecha={fecha}",
                        arguments = listOf(
                            androidx.navigation.navArgument("partida") { nullable = true; defaultValue = null },
                            androidx.navigation.navArgument("fecha") { nullable = true; defaultValue = null },
                        ),
                    ) {
                        PantallaParte(
                            alVolver = { nav.popBackStack() },
                            conVolver = !comoPestana(),
                            alTomarEvidencia = { registroId -> nav.navigate("evidencia/" + registroId) },
                            // Ronda 6 (SSOMA-01): el formato se abre en la fecha de la jornada del parte
                            alAbrirDocumento = { d ->
                                nav.navigate(
                                    "documento/${d.tipo}?vehiculo=${d.vehiculoId.orEmpty()}" +
                                        "&titulo=${android.net.Uri.encode(d.titulo.orEmpty())}&fecha=${d.fecha}",
                                )
                            },
                        )
                    }
                    composable(
                        "evidencia/{registro}?fase={fase}",
                        arguments = listOf(
                            navArgument("registro") { type = NavType.StringType },
                            navArgument("fase") { type = NavType.StringType; nullable = true; defaultValue = null },
                        ),
                    ) { entrada ->
                        val fase = entrada.arguments?.getString("fase")
                        PantallaCamara(
                            registroClientId = entrada.arguments?.getString("registro").orEmpty(),
                            faseInicial = pe.servicon.sigov.datos.Fase.entries.firstOrNull { it.valor == fase },
                            alVolver = { nav.popBackStack() },
                        )
                    }
                }
                }
                }
            }
        }
    }
}
