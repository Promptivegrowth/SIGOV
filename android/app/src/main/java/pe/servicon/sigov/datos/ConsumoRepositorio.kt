package pe.servicon.sigov.datos

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import pe.servicon.sigov.datos.local.CatalogoDao
import pe.servicon.sigov.datos.local.ColaDao
import pe.servicon.sigov.datos.local.FilaCatalogo
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.datos.sync.ColaRepositorio
import java.time.LocalDate
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/** Lo que la cuadrilla tiene de un insumo. */
@Serializable
data class StockDeCuadrilla(
    @SerialName("supply_id") val insumoId: String,
    @SerialName("supply_name") val nombre: String,
    @SerialName("supply_code") val codigo: String? = null,
    @SerialName("unit_symbol") val unidad: String? = null,
    val stock: Double = 0.0,
)

/** Un material usado en el día. */
data class Consumo(
    val clientId: String,
    val insumoId: String,
    val nombre: String,
    val unidad: String?,
    val cantidad: Double,
    val actividad: String?,
    val enviado: Boolean,
    /** La actividad del parte en que se usó (para acumular y editarla ahí). */
    val registroClientId: String? = null,
)

/**
 * El material que la cuadrilla usa en campo (Formato 8, «salidas»).
 *
 * El capataz lo anota en el reporte diario, con la actividad en que lo usó.
 * Como todo lo de campo, se guarda en el teléfono y sale con la cola.
 */
@Singleton
class ConsumoRepositorio @Inject constructor(
    private val supabase: SupabaseClient,
    private val catalogo: CatalogoDao,
    private val cola: ColaRepositorio,
    private val colaDao: ColaDao,
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    /** Lo que hoy tiene la cuadrilla, con la última copia si no hay señal. */
    suspend fun stock(servicioId: String, cuadrillaId: String): List<StockDeCuadrilla> = withContext(Dispatchers.IO) {
        val tabla = "stock_cuadrilla:$cuadrillaId"
        runCatching {
            val filas = supabase.postgrest.from("v_stock_cuadrilla")
                .select {
                    filter { eq("service_id", servicioId); eq("crew_id", cuadrillaId) }
                    order("supply_name", Order.ASCENDING)
                }
                .decodeList<JsonObject>()
            catalogo.guardar(filas.mapIndexed { i, f -> FilaCatalogo(tabla = tabla, id = f["supply_id"]?.jsonPrimitive?.content ?: i.toString(), servicioId = servicioId, datos = f.toString()) })
            filas.map { json.decodeFromString<StockDeCuadrilla>(it.toString()) }
        }.getOrElse {
            catalogo.de(tabla, servicioId).mapNotNull { runCatching { json.decodeFromString<StockDeCuadrilla>(it.datos) }.getOrNull() }
        }
    }

    /** Lo usado ese día: lo que ya está en la nube y lo que espera señal. */
    suspend fun delDia(servicioId: String, cuadrillaId: String, fecha: LocalDate, registros: List<RegistroLocal>): List<Consumo> =
        withContext(Dispatchers.IO) {
            val nombres = registros.associate { it.clientId to it.actividadNombre }
            val porServidor = actividadesPorId(supabase, colaDao, registros)
            val locales = colaDao.sinConfirmarDe(TABLA).mapNotNull { envio ->
                val o = runCatching { json.parseToJsonElement(envio.cuerpo) as JsonObject }.getOrNull() ?: return@mapNotNull null
                if (o["crew_id"]?.jsonPrimitive?.content != cuadrillaId || o["occurred_on"]?.jsonPrimitive?.content != fecha.toString()) return@mapNotNull null
                Consumo(
                    clientId = envio.clientId,
                    insumoId = o["supply_id"]?.jsonPrimitive?.content ?: "",
                    nombre = o["_nombre"]?.jsonPrimitive?.content ?: "Material",
                    unidad = o["_unidad"]?.jsonPrimitive?.contentOrNull,
                    cantidad = o["qty"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 0.0,
                    actividad = envio.dependeDe?.let { nombres[it] }
                        ?: o["_registro"]?.jsonPrimitive?.contentOrNull?.let { nombres[it] },
                    enviado = false,
                    registroClientId = o["_registro"]?.jsonPrimitive?.contentOrNull
                        ?: envio.dependeDe?.takeIf { it in nombres }
                        ?: o["work_entry_id"]?.jsonPrimitive?.contentOrNull?.let { porServidor[it] },
                )
            }
            // El client_id de lo que ya llegó a la nube: lo que sube entre una
            // lectura y otra no se muestra dos veces (SEG-V2-OBS-15)
            val filasDeLaNube = runCatching {
                supabase.postgrest.from("movimientos_cuadrilla")
                    .select(io.github.jan.supabase.postgrest.query.Columns.list("id", "client_id", "work_entry_id")) {
                        filter { eq("crew_id", cuadrillaId); eq("occurred_on", fecha.toString()) }
                    }
                    .decodeList<JsonObject>()
            }.getOrDefault(emptyList())
            val llaves = filasDeLaNube.associate { it["id"]?.jsonPrimitive?.contentOrNull to it["client_id"]?.jsonPrimitive?.contentOrNull }
            val actividadDe = filasDeLaNube.associate {
                it["id"]?.jsonPrimitive?.contentOrNull to it["work_entry_id"]?.jsonPrimitive?.contentOrNull?.let { w -> porServidor[w] }
            }
            // Ronda 6 (KARDEX-02): sin señal se muestran los confirmados de la última consulta
            // (antes desaparecían al reabrir); la copia se guarda solo si la nube respondió
            val copia = "consumos_dia:$cuadrillaId:$fecha"
            val remotos = runCatching {
                supabase.postgrest.from("v_kardex_cuadrilla")
                    .select {
                        filter {
                            eq("service_id", servicioId); eq("crew_id", cuadrillaId)
                            eq("occurred_on", fecha.toString()); eq("tipo", "consumo")
                        }
                    }
                    .decodeList<JsonObject>()
                    .map { o ->
                        val id = o["id"]?.jsonPrimitive?.contentOrNull ?: ""
                        Consumo(
                            clientId = llaves[id] ?: id,
                            insumoId = o["supply_id"]?.jsonPrimitive?.contentOrNull ?: "",
                            nombre = o["supply_name"]?.jsonPrimitive?.contentOrNull ?: "Material",
                            // Un vacío de la nube es JsonNull: con «content» salía el texto «null»
                            unidad = o["unit_symbol"]?.jsonPrimitive?.contentOrNull,
                            cantidad = o["salida"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull() ?: 0.0,
                            actividad = o["notes"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                            enviado = true,
                            registroClientId = actividadDe[id],
                        )
                    }
                    .also { lista ->
                        // La copia es exactamente lo que respondió la nube (lo retirado se borra)
                        catalogo.borrarLosQueYaNoEstan(copia, lista.map { it.clientId })
                        catalogo.guardar(lista.map { c ->
                            FilaCatalogo(tabla = copia, id = c.clientId, servicioId = servicioId, datos = buildJsonObject {
                                put("clientId", c.clientId); put("insumoId", c.insumoId); put("nombre", c.nombre)
                                c.unidad?.let { put("unidad", it) }; put("cantidad", c.cantidad)
                                c.actividad?.let { put("actividad", it) }; c.registroClientId?.let { put("registro", it) }
                            }.toString())
                        })
                    }
            }.getOrElse {
                catalogo.de(copia, servicioId).mapNotNull { f ->
                    runCatching {
                        val o = json.parseToJsonElement(f.datos) as JsonObject
                        Consumo(
                            clientId = o["clientId"]!!.jsonPrimitive.content,
                            insumoId = o["insumoId"]?.jsonPrimitive?.content ?: "",
                            nombre = o["nombre"]?.jsonPrimitive?.content ?: "Material",
                            unidad = o["unidad"]?.jsonPrimitive?.contentOrNull,
                            cantidad = o["cantidad"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 0.0,
                            actividad = o["actividad"]?.jsonPrimitive?.contentOrNull,
                            enviado = true,
                            registroClientId = o["registro"]?.jsonPrimitive?.contentOrNull,
                        )
                    }.getOrNull()
                }
            }
            val subidos = remotos.map { it.clientId }.toSet()
            locales.filter { it.clientId !in subidos } + remotos
        }

    /**
     * Anota material usado. Si se dice en qué actividad, el consumo espera a
     * que esa actividad exista en la nube y queda amarrado a ella.
     */
    suspend fun registrar(
        servicioId: String,
        cuadrillaId: String,
        fecha: LocalDate,
        insumoId: String,
        nombre: String,
        unidad: String?,
        cantidad: Double,
        registro: RegistroLocal?,
        parteClientId: String?,
    ) {
        require(cantidad > 0) { "La cantidad tiene que ser mayor que cero." }
        val clientId = UUID.randomUUID().toString()
        // Se espera al padre solo si todavía está en la cola; si ya subió y la
        // cola lo olvidó, se amarra directo con su id de la nube
        val padre = registro?.clientId ?: parteClientId
        val padreEnCola = padre != null && colaDao.porId(padre) != null
        cola.encolar(
            tabla = TABLA,
            clientId = clientId,
            dependeDe = if (padreEnCola) padre else null,
            etiqueta = listOfNotNull("Material", nombre, Numeros.tres(cantidad) + (unidad?.let { " $it" } ?: ""),
                registro?.actividadNombre?.let { "para $it" }, "${"%02d/%02d".format(fecha.dayOfMonth, fecha.monthValue)}").joinToString(" · "),
            cuerpo = buildJsonObject {
                put("service_id", servicioId)
                put("crew_id", cuadrillaId)
                put("supply_id", insumoId)
                put("tipo", "consumo")
                put("qty", cantidad)
                put("occurred_on", fecha.toString())
                // Ronda 6 (KARDEX-02): cuándo se anotó; si la cola lo sube después del envío del parte, la nube lo acepta
                put("anotado_at", java.time.Instant.now().toString())
                if (!padreEnCola) registro?.idEnServidor?.let { put("work_entry_id", it) }
                registro?.let { put("notes", listOfNotNull(it.actividadNombre, Progresiva.rango(it.progresivaInicio, it.progresivaFin)).joinToString(" · ")) }
                // Solo para mostrarlo sin señal; la nube los ignora
                put("_nombre", nombre)
                registro?.let { put("_registro", it.clientId) }
                unidad?.let { put("_unidad", it) }
            },
        )
    }

    /** Quita un material anotado por error, si todavía no salió del teléfono. */
    /**
     * Quita lo anotado por error. Si no salió del teléfono, se descarta; si
     * ya está en la nube, se le pide a la nube que lo dé de baja (Elvis, 22/10).
     */
    suspend fun descartar(clientId: String) {
        val envio = colaDao.porId(clientId)
        if (envio != null && envio.estado != pe.servicon.sigov.datos.local.EstadoEnvio.ENVIADO) cola.descartar(clientId)
        else cola.encolar(
            tabla = "rpc:quitar_del_parte",
            etiqueta = "Quitado del parte",
            cuerpo = buildJsonObject {
                put("p_tabla", "movimientos_cuadrilla")
                put("p_client_id", clientId)
            },
        )
    }

    companion object {
        const val TABLA = "movimientos_cuadrilla"
    }
}

/** Cifras con hasta tres decimales: 0,125 gal es habitual. */
object Numeros {
    fun tres(n: Double): String =
        if (n % 1.0 == 0.0) n.toLong().toString()
        else "%.3f".format(java.util.Locale.US, n).trimEnd('0').trimEnd('.')

    /**
     * Ronda 7 (R7-MR-04): un metrado o una meta con la precisión guardada
     * (hasta 3 decimales, sin ceros de sobra), con el separador de la app
     * (es-PE). Antes se redondeaba a 1 decimal y una meta de 0,75 m³ se veía
     * «0,8 m³». Los porcentajes siguen con su propio formato.
     */
    fun metrado(n: Double): String {
        if (n % 1.0 == 0.0) return n.toLong().toString()
        val t = String.format(java.util.Locale("es", "PE"), "%.3f", n)
        return t.trimEnd('0').trimEnd('.', ',')
    }
}

/**
 * El id de la nube de cada actividad del parte → su llave en el teléfono. El
 * id queda en la cola al enviarse; si la cola ya lo olvidó, se pregunta a la
 * nube (la llave de la actividad es su client_id).
 */
internal suspend fun actividadesPorId(
    supabase: io.github.jan.supabase.SupabaseClient,
    colaDao: pe.servicon.sigov.datos.local.ColaDao,
    registros: List<RegistroLocal>,
): Map<String, String> {
    val mapa = registros.mapNotNull { r -> (r.idEnServidor ?: colaDao.porId(r.clientId)?.idEnServidor)?.let { it to r.clientId } }
        .toMap().toMutableMap()
    val faltan = registros.map { it.clientId }.filter { it !in mapa.values }
    if (faltan.isNotEmpty()) runCatching {
        supabase.postgrest.from("work_entries")
            .select(io.github.jan.supabase.postgrest.query.Columns.list("id", "client_id")) { filter { isIn("client_id", faltan) } }
            .decodeList<JsonObject>()
            .forEach { o ->
                val id = o["id"]?.jsonPrimitive?.contentOrNull
                val llave = o["client_id"]?.jsonPrimitive?.contentOrNull
                if (id != null && llave != null) mapa[id] = llave
            }
    }
    return mapa
}
