package pe.servicon.sigov.capturas

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import org.junit.Rule
import org.junit.Test
import pe.servicon.sigov.datos.DocumentoDelDia
import pe.servicon.sigov.datos.ItemPci
import pe.servicon.sigov.datos.ResumenPci
import pe.servicon.sigov.datos.SemanaPublicada
import pe.servicon.sigov.datos.local.EnvioPendiente
import pe.servicon.sigov.datos.local.ParteLocal
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.ui.acceso.ContenidoAcceso
import pe.servicon.sigov.ui.acceso.EstadoAcceso
import pe.servicon.sigov.ui.caja.EstadoCaja
import pe.servicon.sigov.ui.componentes.ArmazonDeApartado
import pe.servicon.sigov.ui.componentes.BarraInferior
import pe.servicon.sigov.ui.componentes.BotonPrimario
import pe.servicon.sigov.ui.componentes.SeccionInferior
import pe.servicon.sigov.ui.componentes.seccionesDelRol
import pe.servicon.sigov.ui.inicio.ContenidoHoy
import pe.servicon.sigov.ui.inicio.EstadoJornada
import pe.servicon.sigov.ui.parte.BarraDeAccionUx
import pe.servicon.sigov.ui.parte.BotonEnviar
import pe.servicon.sigov.ui.parte.EstadoParte
import pe.servicon.sigov.ui.pci.EstadoPci
import pe.servicon.sigov.ui.pci.ListaDeItems
import pe.servicon.sigov.ui.sync.EstadoSincronizacion
import pe.servicon.sigov.ui.theme.Fondo
import pe.servicon.sigov.ui.theme.Primario
import pe.servicon.sigov.ui.theme.SigovTheme
import java.time.LocalDate

/**
 * Capturas de las pantallas clave con datos de ejemplo (sin red ni Hilt),
 * para revisar el rediseño a tamaño de teléfono (Pixel 5, 393×851 dp).
 */
class PantallasTest {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.PIXEL_5,
        showSystemUi = false,
        maxPercentDifference = 0.1,
    )

    private val hoy = LocalDate.now()
    private fun dia(n: Long) = hoy.plusDays(n).toString()

    private val items = listOf(
        ItemPci(id = "i1", pciId = "p1", pciCodigo = "PCI-069", numero = 12, description = "Bacheo superficial en calzada derecha",
            actividad = "Bacheo superficial", progresiva = 12340.0, progresivaFin = 12360.0, quantity = 18.5, unidad = "m²",
            vence = dia(1), plazoDias = 2, status = "observado", observacion = "La foto del después no muestra el bache sellado.",
            fotosAntes = 1, fotosDurante = 1, fotosDespues = 1, observadoEntidad = "COVINCA", observadoPorNombre = "Ing. Rosales"),
        ItemPci(id = "i2", pciId = "p1", pciCodigo = "PCI-069", numero = 13, description = "Limpieza de cuneta revestida",
            actividad = "Limpieza de cuneta", progresiva = 12500.0, progresivaFin = 12800.0, quantity = 300.0, unidad = "m",
            vence = dia(0), plazoDias = 1, status = "pendiente"),
        ItemPci(id = "i3", pciId = "p1", pciCodigo = "PCI-069", numero = 14, description = "Reposición de señal preventiva P-2A",
            actividad = "Señalización vertical", progresiva = 13020.0, quantity = 1.0, unidad = "und",
            vence = dia(-1), plazoDias = 3, status = "en_atencion", fotosAntes = 1),
        ItemPci(id = "i4", pciId = "p2", pciCodigo = "PCI-071", numero = 3, description = "Sello asfáltico de fisuras",
            actividad = "Sellado de fisuras", progresiva = 15100.0, progresivaFin = 15180.0, quantity = 80.0, unidad = "m",
            vence = dia(5), plazoDias = 7, status = "pendiente"),
        ItemPci(id = "i5", pciId = "p2", pciCodigo = "PCI-071", numero = 4, description = "Roce y limpieza de berma",
            actividad = "Roce de berma", progresiva = 15200.0, quantity = 200.0, unidad = "m",
            vence = dia(3), status = "levantado", fotosAntes = 1, fotosDurante = 1, fotosDespues = 1),
    )

    @Composable
    private fun ConBarra(actual: SeccionInferior, rol: String = "jefe_cuadrilla", contenido: @Composable () -> Unit) {
        SigovTheme {
            Column(Modifier.fillMaxSize().background(Fondo)) {
                Box(Modifier.weight(1f)) { contenido() }
                BarraInferior(actual = actual, alIr = {}, pendientes = 2, secciones = seccionesDelRol(rol))
            }
        }
    }

    @Test
    fun acceso() {
        paparazzi.snapshot {
            SigovTheme {
                ContenidoAcceso(EstadoAcceso(correo = "jefe.cua03@servicon.pe", contrasena = "clave1234"), {}, {}, {})
            }
        }
    }

    @Test
    fun hoy() {
        val estado = EstadoJornada(
            nombre = "Juan Pérez Quispe", cuadrilla = "Cuadrilla 03", cuadrillaCodigo = "CUA-03", sector = "Tramo 2",
            saldo = "S/ 420.00", saludo = "Buenos días", programadas = 4, pendientes = 2, avisos = 3,
            rol = "jefe_cuadrilla", cargando = false, semanaConfirmada = true,
            semana = SemanaPublicada(51, 1, dia(-2), dia(-2), dia(4), 12, null),
            documentos = listOf(
                DocumentoDelDia("c", hoy.toString(), "reporte_diario", titulo = "Reporte diario", estado = "borrador"),
                DocumentoDelDia("c", hoy.toString(), "charla", titulo = "Charla de 5 minutos", estado = "conforme", paginas = 1),
                DocumentoDelDia("c", hoy.toString(), "ats", titulo = "ATS", estado = "pendiente"),
            ),
        )
        paparazzi.snapshot {
            ConBarra(SeccionInferior.HOY) {
                ContenidoHoy(estado, pciItems = items, pciTotal = 2, pciCargando = false)
            }
        }
    }

    @Test
    fun hoyCargando() {
        paparazzi.snapshot {
            ConBarra(SeccionInferior.HOY) {
                ContenidoHoy(
                    EstadoJornada(saludo = "Buenos días", nombre = "Juan Pérez", cargando = true, error = "No hay conexión con el servidor. Lo guardado en el teléfono sigue disponible."),
                    pciItems = emptyList(), pciTotal = 0, pciCargando = true,
                )
            }
        }
    }

    @Test
    fun pci() {
        val estado = EstadoPci(
            cargando = false, cuadrilla = "CUA-03",
            pcis = listOf(
                ResumenPci("p1", "PCI-069", items = 3, pendientes = 1, enAtencion = 1, observados = 1, vencidos = 1),
                ResumenPci("p2", "PCI-071", items = 2, pendientes = 1, porValidar = 1),
            ),
            items = items,
        )
        paparazzi.snapshot {
            ConBarra(SeccionInferior.PCI_JEFE) {
                ArmazonDeApartado(titulo = "Mis PCI", seccion = "5 ítems · 2 PCI activos", cuadrilla = "CUA-03", ayuda = "x") {
                    Box(Modifier.padding(horizontal = 14.dp)) { ListaDeItems(estado, null) {} }
                }
            }
        }
    }

    @Test
    fun parte() {
        val parte = ParteLocal("pt1", servicioId = "s", cuadrillaId = "c", fecha = hoy.toString(), estado = "borrador", personal = 8)
        fun reg(id: String, nombre: String, cant: Double, und: String, origen: String) = RegistroLocal(
            clientId = id, parteClientId = "pt1", servicioId = "s", actividadId = "a", actividadNombre = nombre,
            tramoId = "t", tramoNombre = "Tramo 2", progresivaInicio = 12340.0, progresivaFin = 12360.0,
            cantidad = cant, unidad = und, origen = origen, pciCodigo = if (origen == "pci") "PCI-069" else null,
        )
        val registros = listOf(
            reg("r1", "Bacheo superficial", 18.5, "m²", "pci"),
            reg("r2", "Limpieza de cuneta revestida", 300.0, "m", "programacion"),
            reg("r3", "Retiro de derrumbe menor", 0.0, "m³", "emergencia"),
        )
        val estado = EstadoParte(cargando = false, parte = parte, registros = registros, cuadrilla = "CUA-03")
        paparazzi.snapshot {
            ConBarra(SeccionInferior.REPORTE) {
                ArmazonDeApartado(titulo = "Reporte diario", seccion = "", cuadrilla = "CUA-03", ayuda = "x") {
                    Column(Modifier.fillMaxSize()) {
                        Column(
                            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            pe.servicon.sigov.ui.parte.Resumen(estado)
                            pe.servicon.sigov.ui.parte.PasosDelReporte("borrador")
                            registros.forEachIndexed { i, r ->
                                pe.servicon.sigov.ui.parte.Registro(
                                    registro = r, item = if (r.origen == "pci") 12 else null,
                                    fases = if (i == 0) mapOf("antes" to 1, "durante" to 1, "despues" to 1) else if (i == 1) mapOf("antes" to 1) else emptyMap(),
                                    materiales = if (i == 0) 2 else 0, equipos = 1, editable = true,
                                    porEnviar = i == 1, alAbrir = {}, alTomarEvidencia = {},
                                )
                            }
                        }
                        BarraDeAccionUx { BotonEnviar(reenviar = false) {} }
                    }
                }
            }
        }
    }

    @Test
    fun caja() {
        val caja = pe.servicon.sigov.datos.Caja(
            id = "k", servicioId = "s", cuadrilla = "CUA-03", responsable = "Juan Pérez", code = "CCH-03",
            name = "Caja chica CUA-03", saldoMinimo = 100.0, balance = 420.0, saldoAprobado = 380.0, porRevisar = 2,
        )
        fun mov(id: String, desc: String, monto: Double, estado: String, cat: String) = pe.servicon.sigov.datos.Movimiento(
            id = id, kind = "gasto", status = estado, amount = monto, importeConSigno = -monto, fecha = hoy.toString(),
            category = cat, description = desc, supplier = "Ferretería El Inca",
        )
        val estado = EstadoCaja(
            cargando = false, caja = caja,
            movimientos = listOf(
                mov("m1", "Combustible camioneta", 120.0, "aprobado", "combustible"),
                mov("m2", "Cemento y arena para bacheo", 86.5, "registrado", "materiales"),
                mov("m3", "Almuerzo de la cuadrilla", 64.0, "observado", "alimentacion"),
            ),
        )
        paparazzi.snapshot {
            SigovTheme {
                ArmazonDeApartado(titulo = "Caja chica", seccion = "Saldo y gastos", cuadrilla = "CUA-03", alVolver = {}) {
                    Column(Modifier.fillMaxSize()) {
                        Column(
                            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            pe.servicon.sigov.ui.caja.Saldo(estado) {}
                            estado.movimientos.forEach { pe.servicon.sigov.ui.caja.MovimientoFila(it) }
                        }
                        BarraDeAccionUx {
                            BotonPrimario("Anotar gasto", {}, Modifier.fillMaxWidth(), icono = Icons.Outlined.Add)
                        }
                    }
                }
            }
        }
    }

    @Test
    fun sincronizacion() {
        val envios = listOf(
            EnvioPendiente("e1", "registros", "{}", "Bacheo superficial · 18.5 m²"),
            EnvioPendiente("e2", "evidencias", "{}", "Foto del después · PCI-069 ítem 12", intentos = 2, ultimoError = "Sin conexión"),
            EnvioPendiente("e3", "movimientos_caja", "{}", "Gasto · Combustible S/ 120.00"),
        )
        val estado = EstadoSincronizacion(enEspera = envios, fotosPendientes = 1, bandeja = envios, ultimoEnvio = System.currentTimeMillis() - 3_600_000)
        paparazzi.snapshot {
            SigovTheme {
                ArmazonDeApartado(
                    titulo = "Sincronización", seccion = "Lo que falta enviar", alVolver = {},
                    acciones = { IconButton(onClick = {}) { Icon(Icons.Outlined.Sync, "Sincronizar", tint = Primario) } },
                ) {
                    Column(
                        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        pe.servicon.sigov.ui.sync.Resumen(3, estado)
                        pe.servicon.sigov.ui.sync.FiltroDeGrupos(null, { 1 }, {})
                        envios.forEach { pe.servicon.sigov.ui.sync.Envio(it, faltaArchivo = it.tabla == "evidencias") }
                    }
                }
            }
        }
    }
}
