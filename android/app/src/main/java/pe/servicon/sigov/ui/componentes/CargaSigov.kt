package pe.servicon.sigov.ui.componentes

import android.graphics.Matrix
import android.graphics.SweepGradient
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import pe.servicon.sigov.R
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * La pantalla de carga de SIGOV, nativa (26/12: «el preloading también sale
 * doble; debería quedar como el sistema en web, tal cual»).
 *
 * Es la réplica de la web (`components/shared/boot-screen.tsx`, clases
 * `.sgc-*`): fondo navy con luces que derivan y partículas que suben; las
 * tres piezas del isotipo Servicon llegan girando y encajan, y luego la marca
 * gira por tercios mientras las piezas toman aire; un aro con los colores de
 * la marca gira alrededor de la placa y tres puntos orbitan por detrás; la
 * palabra, la regla de progresivas con su cometa y el mensaje por etapas
 * entran después. Mismos tiempos y curvas que la web.
 *
 * Se usa en el arranque de la app y mientras se abre el portal web: ahí cubre
 * hasta que la web avisa que terminó (la web no pinta otra encima dentro de
 * la app). Todo sale de un reloj compartido: si el portal releva al arranque,
 * la animación sigue donde iba, sin rearmarse. Una sola espera, continua.
 */

/**
 * Un solo reloj para todas las pantallas de carga de la app. Si ninguna se
 * pintó en 6 s, la próxima espera empieza de cero (margen holgado: al crear
 * la vista web el celular se congela un instante y no debe reiniciarse).
 */
private object RelojDeCarga {
    var inicio = 0L
    var ultimo = 0L
}

/** Milisegundos desde que empezó la espera actual (compartidos entre pantallas). */
@Composable
private fun tiempoDeCarga(): Long {
    var t by remember { mutableLongStateOf(RelojDeCarga.ultimo - RelojDeCarga.inicio) }
    LaunchedEffect(Unit) {
        while (true) {
            withFrameMillis { ahora ->
                if (RelojDeCarga.inicio == 0L || ahora - RelojDeCarga.ultimo > 6000) RelojDeCarga.inicio = ahora
                RelojDeCarga.ultimo = ahora
                t = ahora - RelojDeCarga.inicio
            }
        }
    }
    return t
}

private val ETAPAS = listOf("Verificando tu sesión", "Cargando tu contrato", "Preparando tu panel")

private val Azul1 = Color(0xFF2F80D0)
private val VerdeB = Color(0xFF0B8637)
private val LimaM = Color(0xFF6BB43B)
private val Naranja = Color(0xFFF08A4B)

private val Entra = CubicBezierEasing(0.22f, 0.9f, 0.3f, 1f)
private val Rebote = CubicBezierEasing(0.3f, 1.3f, 0.5f, 1f)
private val Paso = CubicBezierEasing(0.65f, 0f, 0.25f, 1f)
private val Suave = CubicBezierEasing(0.2f, 0.7f, 0.2f, 1f)
private val Vaiven = CubicBezierEasing(0.45f, 0f, 0.55f, 1f)
private val Cometa = CubicBezierEasing(0.65f, 0f, 0.35f, 1f)

/** Avance 0→1 de un tramo que empieza en `desde` ms y dura `dura` ms */
private fun tramo(t: Long, desde: Int, dura: Int, curva: CubicBezierEasing = Suave): Float =
    curva.transform(((t - desde).toFloat() / dura).coerceIn(0f, 1f))

// Partículas: posición horizontal (%), retraso y duración (s) — las mismas de la web
private val PARTICULAS = listOf(
    Triple(8f, 0f, 9f), Triple(17f, 3.5f, 11f), Triple(26f, 1.2f, 8f), Triple(38f, 5f, 12f), Triple(47f, 2.2f, 10f),
    Triple(58f, 6.4f, 9f), Triple(66f, 0.8f, 13f), Triple(77f, 4.1f, 10f), Triple(86f, 2.8f, 11f), Triple(94f, 5.6f, 9f),
)

@Composable
fun PantallaDeCargaSigov(mensaje: String = "Abriendo SIGOV", modifier: Modifier = Modifier) {
    val t = tiempoDeCarga()
    val etapas = remember(mensaje) { listOf(mensaje) + ETAPAS.filter { it != mensaje } }
    val paso = (t / 1700).toInt().coerceAtMost(etapas.lastIndex)
    val seg = t / 1000f
    // La luz que deriva: ida y vuelta de 14 s, suave en los extremos
    val ida = (t % 28_000) / 14_000f
    val deriva = Vaiven.transform(if (ida <= 1f) ida else 2f - ida)

    Box(
        modifier
            .fillMaxSize()
            .drawBehind {
                // Navy de la marca con caída, la luz azul arriba a la derecha y la lima tenue abajo a la izquierda
                drawRect(Brush.linearGradient(listOf(Color(0xFF013D7C), Color(0xFF013266), Color(0xFF011D3D)), Offset(0f, 0f), Offset(size.width * 0.6f, size.height)))
                drawRect(Brush.radialGradient(listOf(Azul1.copy(alpha = 0.5f), Color.Transparent), Offset(size.width * 0.88f, -size.height * 0.08f), size.maxDimension * 0.6f))
                drawRect(Brush.radialGradient(listOf(LimaM.copy(alpha = 0.2f), Color.Transparent), Offset(-size.width * 0.08f, size.height * 1.08f), size.maxDimension * 0.5f))
                val c = Offset(size.width * (0.26f + 0.12f * deriva), size.height * (0.31f + 0.09f * deriva))
                drawRect(Brush.radialGradient(listOf(Color(0xFF5B9BE0).copy(alpha = 0.22f), Color.Transparent), c, size.minDimension * (0.45f + 0.05f * deriva)))
                // Partículas de luz que suben
                PARTICULAS.forEachIndexed { k, (x, retraso, dura) ->
                    if (seg < retraso) return@forEachIndexed
                    val f = ((seg - retraso) % dura) / dura
                    val a = when { f < 0.12f -> f / 0.12f * 0.9f; f > 0.85f -> (1f - f) / 0.15f * 0.5f; else -> 0.9f - (f - 0.12f) * 0.55f }
                    val color = when { k % 4 == 3 -> Naranja; k % 3 == 2 -> LimaM; else -> Color.White }
                    val p = Offset(size.width * x / 100f, size.height + 12f - f * size.height * 1.05f)
                    drawCircle(color.copy(alpha = a * 0.35f), radius = 5.dp.toPx(), center = p)
                    drawCircle(color.copy(alpha = a), radius = 2.dp.toPx(), center = p)
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            LogoArmandose(t)
            Spacer(Modifier.height(30.dp))
            val palabra = tramo(t, 900, 700)
            Box(Modifier.graphicsLayer { alpha = palabra; translationY = (1f - palabra) * 10.dp.toPx() }) {
                LogotipoSigov(sobreNavy = true, tamano = 32.sp)
            }
            Spacer(Modifier.height(6.dp))
            val bajada = tramo(t, 1000, 700)
            Text(
                "Gestión Operativa Vial 4.0",
                color = Color.White.copy(alpha = 0.75f),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.graphicsLayer { alpha = bajada; translationY = (1f - bajada) * 10.dp.toPx() },
            )
            Spacer(Modifier.height(32.dp))
            val regla = tramo(t, 1150, 700)
            ReglaDeProgresivas(t, Modifier.graphicsLayer { alpha = regla; translationY = (1f - regla) * 10.dp.toPx() })
            Spacer(Modifier.height(14.dp))
            val texto = tramo(t, 1250, 700)
            val puntos = ((t / 300) % 4).toInt()
            Text(
                etapas[paso] + ".".repeat(puntos) + " ".repeat(3 - puntos),
                color = Color.White.copy(alpha = 0.8f),
                fontSize = 12.sp,
                modifier = Modifier.graphicsLayer { alpha = texto; translationY = (1f - texto) * 10.dp.toPx() },
            )
        }
        Text(
            "Grupo Servicon V&D EIRL · Promptive",
            color = Color.White.copy(alpha = 0.6f),
            fontSize = 12.sp,
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 24.dp),
        )
    }
}

/** Giro por tercios con pausa (mismos tramos que sgc-ciclo: 12 %, 30–45 %, 63–78 %, 96 %) */
private fun giroPorTercios(t: Long): Float {
    if (t < 1600) return 0f
    val f = ((t - 1600) % 5400).toInt()
    fun mover(desde: Int, hasta: Int, a: Float) = a + 120f * Paso.transform(((f - desde).toFloat() / (hasta - desde)).coerceIn(0f, 1f))
    return when {
        f < 648 -> 0f
        f < 1620 -> mover(648, 1620, 0f)
        f < 2430 -> 120f
        f < 3402 -> mover(2430, 3402, 120f)
        f < 4212 -> 240f
        f < 5184 -> mover(4212, 5184, 240f)
        else -> 360f
    }
}

/** Las piezas toman aire a mitad de cada tercio (0 → 0,16 → 0) */
private fun aireDeLasPiezas(t: Long): Float {
    if (t < 1600) return 0f
    val f = ((t - 1600) % 5400).toInt()
    for (ini in intArrayOf(648, 2430, 4212)) {
        if (f in ini until ini + 972) return 0.16f * sin((f - ini) / 972f * PI.toFloat())
    }
    return 0f
}

/** La placa blanca con el aro de colores, la órbita y las tres piezas armándose y girando por tercios. */
@Composable
private fun LogoArmandose(t: Long) {
    val giroAro = (t % 3600) / 3600f * 360f
    val orbita = (t % 7000) / 7000f * 360f
    val giro = giroPorTercios(t)
    val aire = aireDeLasPiezas(t)
    val placa = tramo(t, 0, 600, Rebote)
    val aparicion = tramo(t, 400, 700)

    val lado = 88.dp
    Box(Modifier.size(lado + 84.dp), contentAlignment = Alignment.Center) {
        // Órbita (detrás de la placa): elipse girada −18°, tres puntos de la marca
        Canvas(Modifier.size(lado + 76.dp).alpha(aparicion)) {
            val rx = size.width / 2f
            val ry = rx * 0.42f
            val c = Offset(size.width / 2f, size.height / 2f)
            rotate(-18f, c) {
                drawOval(Color.White.copy(alpha = 0.10f), Offset(c.x - rx, c.y - ry), Size(rx * 2, ry * 2), style = Stroke(1.dp.toPx()))
                listOf(Azul1, LimaM, Naranja).forEachIndexed { k, col ->
                    val ang = ((orbita + k * 120f) - 90f) * PI.toFloat() / 180f
                    val p = Offset(c.x + rx * cos(ang), c.y + ry * sin(ang))
                    drawCircle(col.copy(alpha = 0.35f), 9.dp.toPx(), p)
                    drawCircle(col, 5.dp.toPx(), p)
                }
            }
        }
        // Aro con los colores de la marca, girando alrededor de la placa
        Canvas(Modifier.size(lado + 10.dp).alpha(aparicion)) {
            val r = 26.dp.toPx()
            val brocha = object : ShaderBrush() {
                override fun createShader(size: Size) = SweepGradient(
                    size.width / 2f, size.height / 2f,
                    intArrayOf(Azul1.toArgb(), VerdeB.toArgb(), LimaM.toArgb(), Naranja.toArgb(), Color.Transparent.toArgb(), Azul1.toArgb()),
                    floatArrayOf(0f, 0.25f, 0.45f, 0.62f, 0.78f, 1f),
                ).apply { setLocalMatrix(Matrix().apply { setRotate(giroAro - 90f, size.width / 2f, size.height / 2f) }) }
            }
            // Halo difuso y aro nítido
            drawRoundRect(brocha, Offset(-4.dp.toPx(), -4.dp.toPx()), Size(size.width + 8.dp.toPx(), size.height + 8.dp.toPx()), CornerRadius(r + 6.dp.toPx()), alpha = 0.22f, style = Stroke(8.dp.toPx()))
            drawRoundRect(brocha, Offset(1.25.dp.toPx(), 1.25.dp.toPx()), Size(size.width - 2.5.dp.toPx(), size.height - 2.5.dp.toPx()), CornerRadius(r), style = Stroke(2.5.dp.toPx()))
        }
        // La placa blanca
        Box(
            Modifier
                .size(lado)
                .graphicsLayer { scaleX = 0.6f + 0.4f * placa; scaleY = scaleX; alpha = placa.coerceIn(0f, 1f) }
                .shadow(16.dp, RoundedCornerShape(21.dp))
                .background(Color.White, RoundedCornerShape(21.dp)),
        )
        // Las tres piezas: mismo marco, giran sobre el centro de la marca
        Box(Modifier.width(66.dp).height(59.dp).graphicsLayer { rotationZ = giro }) {
            val dirs = listOf(Offset(-0.46f, 0.06f), Offset(0.30f, -0.44f), Offset(0.30f, 0.44f))
            listOf(R.drawable.pieza_azul, R.drawable.pieza_verde, R.drawable.pieza_naranja).forEachIndexed { i, res ->
                val p = ((t - i * 180L).toFloat() / 1400f).coerceIn(0f, 1f)
                val e = Entra.transform(p)
                val d = dirs[i]
                Image(
                    painter = painterResource(res),
                    contentDescription = null,
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            val falta = 1f - e
                            translationX = (d.x * falta + d.x * aire) * size.width
                            translationY = (d.y * falta + d.y * aire) * size.height
                            rotationZ = -140f * falta
                            val s = 0.4f + 0.6f * e
                            scaleX = s; scaleY = s
                            alpha = (p / 0.55f).coerceIn(0f, 1f)
                        },
                )
            }
        }
    }
}

/** La regla de progresivas con el cometa de la marca que la recorre (vuelta de 2,4 s). */
@Composable
private fun ReglaDeProgresivas(t: Long, modifier: Modifier = Modifier) {
    val viaje = Cometa.transform((t % 2400) / 2400f)
    Canvas(modifier.width(240.dp).height(28.dp)) {
        val w = size.width
        val cy = size.height / 2f
        fun borde(x: Float) = (minOf(x, w - x) / (w * 0.08f)).coerceIn(0f, 1f)
        // Marcas: fina cada 12 dp, mayor cada 48 dp
        var x = 0f
        val paso = 12.dp.toPx()
        var k = 0
        while (x <= w) {
            val mayor = k % 4 == 0
            val alto = if (mayor) 6.dp.toPx() else 3.dp.toPx()
            drawLine(Color.White.copy(alpha = (if (mayor) 0.28f else 0.14f) * borde(x)), Offset(x, cy - alto / 2), Offset(x, cy + alto / 2), strokeWidth = 1.dp.toPx())
            x += paso; k++
        }
        drawLine(Color.White.copy(alpha = 0.15f), Offset(0f, cy), Offset(w, cy), strokeWidth = 2.dp.toPx())
        // El cometa: estela de la marca y núcleo blanco con halo lima
        val largo = w * 0.38f
        val fin = viaje * (w + largo)
        val ini = fin - largo
        drawRect(
            Brush.horizontalGradient(listOf(Color.Transparent, Azul1, LimaM, Color.White), startX = ini, endX = fin),
            Offset(maxOf(ini, 0f), cy - 1.5.dp.toPx()),
            Size((minOf(fin, w) - maxOf(ini, 0f)).coerceAtLeast(0f), 3.dp.toPx()),
        )
        if (fin in 0f..w) {
            drawCircle(LimaM.copy(alpha = 0.45f), 9.dp.toPx(), Offset(fin, cy))
            drawCircle(Color.White, 4.5.dp.toPx(), Offset(fin, cy))
        }
    }
}
