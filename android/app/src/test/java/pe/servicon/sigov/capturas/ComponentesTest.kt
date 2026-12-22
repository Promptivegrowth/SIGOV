package pe.servicon.sigov.capturas

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import org.junit.Rule
import org.junit.Test
import pe.servicon.sigov.ui.componentes.*
import pe.servicon.sigov.ui.theme.*

class ComponentesTest {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.PIXEL_5,
        showSystemUi = false,
        maxPercentDifference = 0.1,
    )

    @Test
    fun sistema() {
        paparazzi.snapshot {
            SigovTheme {
                Column(
                    Modifier.fillMaxSize().background(Fondo).verticalScroll(rememberScrollState()),
                ) {
                    EncabezadoDeApartado(
                        titulo = "Sincronización",
                        seccion = "Lo que falta enviar",
                        cuadrilla = "CUA-03",
                        alVolver = {},
                        acciones = { IconButton(onClick = {}) { Icon(Icons.Outlined.Sync, "Sincronizar", tint = Primario) } },
                    )
                    FranjaSinConexion(visible = true, pendientes = 3)
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        FranjaKpi(
                            listOf(
                                CeldaKpi("Ejecutados", "55", "de 100 ítems", acento = Primario),
                                CeldaKpi("Por vencer", "4", "en 2 días", tono = Estado.Ambar, acento = Estado.Ambar.punto),
                                CeldaKpi("Vencidos", "2", "atender hoy", tono = Estado.Rojo, acento = Estado.Rojo.punto),
                            ),
                        )
                        Banner("Hay 3 registros esperando señal. Se envían solos.", tono = TonoBanner.Aviso, accion = "Reintentar")
                        Banner("No se pudo cargar la jornada.", tono = TonoBanner.Error, titulo = "Sin datos", accion = "Reintentar")
                        Banner("Todo lo registrado ya está en la plataforma.", tono = TonoBanner.Exito)
                        Panel {
                            FilaDeEstado("Reporte diario", meta = "Registrado · 14:32", punto = Estado.Verde.punto, insignia = "Conforme", tonoInsignia = Estado.Verde, alTocar = {})
                            HorizontalDivider(color = Borde)
                            FilaDeEstado("Charla de 5 minutos", meta = "Falta la foto", punto = Estado.Rojo.punto, insignia = "Pendiente", tonoInsignia = Estado.Rojo, alTocar = {})
                            HorizontalDivider(color = Borde)
                            FilaDeEstado("Ítem 12 · PCI 69", meta = "Observado por COVINCA", punto = Estado.Observado.punto, insignia = "Observado", tonoInsignia = Estado.Observado, alTocar = {})
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Insignia("Por validar", Estado.Info)
                            Insignia("Por vencer", Estado.Ambar, punto = true)
                            Insignia("Vencido", Estado.Vencido)
                            Insignia("Borrador")
                        }
                        BotonPrimario("Guardar", {}, Modifier.fillMaxWidth())
                        BotonExito("Enviar el reporte", {}, Modifier.fillMaxWidth())
                        BotonContorno("Ver detalle", {}, Modifier.fillMaxWidth())
                    }
                }
            }
        }
    }

    @Test
    fun barraInferior() {
        paparazzi.snapshot {
            SigovTheme {
                Column(Modifier.fillMaxSize().background(Fondo), verticalArrangement = Arrangement.Bottom) {
                    BarraInferior(
                        actual = SeccionInferior.HOY,
                        alIr = {},
                        pendientes = 3,
                        secciones = seccionesDelRol("jefe_cuadrilla"),
                    )
                    Spacer(Modifier.height(24.dp))
                    BarraInferior(
                        actual = SeccionInferior.PCI_JEFE,
                        alIr = {},
                        secciones = seccionesDelRol("jefe_cuadrilla"),
                    )
                    Spacer(Modifier.height(24.dp))
                    BarraInferior(
                        actual = SeccionInferior.INICIO,
                        alIr = {},
                        secciones = seccionesDelRol("supervisor"),
                    )
                }
            }
        }
    }
}
