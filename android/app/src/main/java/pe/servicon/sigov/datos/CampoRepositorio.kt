package pe.servicon.sigov.datos

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.postgrest.rpc
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import pe.servicon.sigov.datos.local.CatalogoDao
import pe.servicon.sigov.datos.local.FilaCatalogo
import pe.servicon.sigov.datos.local.ParteDao
import pe.servicon.sigov.datos.local.ParteLocal
import pe.servicon.sigov.datos.local.RegistroLocal
import pe.servicon.sigov.datos.sync.ColaRepositorio
import java.time.LocalDate
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

/**
 * El trabajo de campo: lo que se consulta y lo que se registra.
 *
 * La regla de la casa: **se lee de la copia local y se escribe a la cola**.
 * Nunca se hace depender al capataz de que haya señal en el momento exacto en
 * que termina una partida.
 */
@Singleton
class CampoRepositorio @Inject constructor(
    private val supabase: SupabaseClient,
    private val catalogo: CatalogoDao,
    private val partes: ParteDao,
    private val cola: ColaRepositorio,
    private val ubicacion: Ubicacion,
) {

    // ─── Catálogos ────────────────────────────────────────────────────────

    /**
     * Baja al equipo lo que hace falta para llenar formularios sin señal:
     * las partidas del contrato, los tramos, las cuadrillas y las unidades.
     * Se llama al entrar y, de ahí en más, cuando hay conexión.
     */
    suspend fun bajarCatalogos(servicioId: String) = withContext(Dispatchers.IO) {
        suspend fun guardar(tabla: String, filas: List<JsonObject>, conServicio: Boolean = true) =
            espejar(tabla, if (conServicio) servicioId else null, filas)

        guardar(
            "activities_catalog",
            supabase.postgrest.from("activities_catalog")
                .select {
                    // Solo las vigentes: las de demostración se desactivaron al
                    // cargar el catálogo oficial COVINCA
                    filter { eq("service_id", servicioId); exact("deleted_at", null); eq("is_active", true) }
                    order("code", Order.ASCENDING)
                }
                .decodeList<JsonObject>()
        )

        guardar(
            "road_sections",
            supabase.postgrest.from("road_sections")
                .select {
                    filter { eq("service_id", servicioId); exact("deleted_at", null) }
                    order("prog_start_m", Order.ASCENDING)
                }
                .decodeList<JsonObject>()
        )

        // Los sectores: el reporte los deduce de la progresiva (OBS 5)
        runCatching {
            guardar(
                "service_sectors",
                supabase.postgrest.from("service_sectors")
                    .select { filter { eq("service_id", servicioId) }; order("orden", Order.ASCENDING) }
                    .decodeList<JsonObject>()
            )
        }

        guardar(
            "crews",
            supabase.postgrest.from("crews")
                .select { filter { eq("service_id", servicioId); exact("deleted_at", null) } }
                .decodeList<JsonObject>()
        )

        // El contrato: su nombre, el cliente y el número van en la cabecera
        // de todo formato que el equipo imprima en campo.
        guardar(
            "services",
            supabase.postgrest.from("services")
                .select { filter { eq("id", servicioId) } }
                .decodeList<JsonObject>()
        )

        guardar(
            "units",
            supabase.postgrest.from("units").select().decodeList<JsonObject>(),
            conServicio = false,
        )

        // Los ajustes del contrato bajan con los catálogos: sellar una foto
        // en la quebrada no puede depender de que haya señal para preguntar
        // qué campos lleva el sello.
        runCatching {
            val fila: JsonObject = supabase.postgrest
                .rpc("ajustes_del_servicio", buildJsonObject { put("p_service_id", servicioId) })
                .decodeAs()
            catalogo.guardar(
                listOf(
                    FilaCatalogo(
                        tabla = "ajustes",
                        id = servicioId,
                        servicioId = servicioId,
                        datos = fila.toString(),
                    )
                )
            )
        }
    }

    /**
     * Cómo está configurado el contrato.
     *
     * Si nunca se bajó, responde con los valores de siempre: es preferible
     * sellar con el formato por omisión que dejar al capataz sin poder
     * fotografiar.
     */
    suspend fun ajustes(servicioId: String): AjustesDelServicio =
        catalogo.de("ajustes", servicioId)
            .firstOrNull()
            ?.let { runCatching { json.decodeFromString<AjustesDelServicio>(it.datos) }.getOrNull() }
            ?: AjustesDelServicio()

    suspend fun actividades(servicioId: String): List<Actividad> =
        catalogo.de("activities_catalog", servicioId)
            .mapNotNull { runCatching { json.decodeFromString<Actividad>(it.datos) }.getOrNull() }

    suspend fun sectores(servicioId: String): List<Sector> =
        catalogo.de("service_sectors", servicioId)
            .mapNotNull { runCatching { json.decodeFromString<Sector>(it.datos) }.getOrNull() }

    suspend fun tramos(servicioId: String): List<Tramo> =
        catalogo.de("road_sections", servicioId)
            .mapNotNull { runCatching { json.decodeFromString<Tramo>(it.datos) }.getOrNull() }
            // Por código, que es como están rotulados en el contrato: cada
            // corredor lleva su propio kilometraje y ordenarlos por progresiva
            // los mezclaba.
            .sortedBy { it.code }

    /** El contrato, para la cabecera de los formatos impresos en campo. */
    suspend fun contrato(servicioId: String): Servicio? =
        catalogo.de("services", servicioId)
            .firstOrNull()
            ?.let { runCatching { json.decodeFromString<Servicio>(it.datos) }.getOrNull() }

    suspend fun unidades(): List<Unidad> =
        catalogo.de("units", null)
            .mapNotNull { runCatching { json.decodeFromString<Unidad>(it.datos) }.getOrNull() }

    // ─── Lo programado y los PCI ──────────────────────────────────────────

    /**
     * Lo que le toca hoy a la cuadrilla, según la programación del supervisor.
     *
     * Se intenta refrescar; si no hay señal se responde con la última copia
     * bajada. Salir a trabajar sin saber qué toca no es una opción.
     */
    suspend fun programacionDelDia(
        servicioId: String,
        cuadrillaId: String?,
        fecha: LocalDate = Peru.hoy(),
    ): List<ItemProgramado> = programacionConOrigen(servicioId, cuadrillaId, fecha).first

    /**
     * Ronda 7 (MR-02 C4): la programación del día y, si salió de la copia del
     * teléfono porque no hubo conexión, cuándo se guardó esa copia (null =
     * vino de la nube ahora). Así la pantalla dice «Último dato guardado el…».
     */
    suspend fun programacionConOrigen(
        servicioId: String,
        cuadrillaId: String?,
        fecha: LocalDate = Peru.hoy(),
    ): Pair<List<ItemProgramado>, Long?> = withContext(Dispatchers.IO) {
        runCatching {
            val filas = todasLasPaginas { desde, hasta ->
                supabase.postgrest.from("v_plan_items")
                    .select {
                        filter {
                            eq("service_id", servicioId)
                            eq("scheduled_on", fecha.toString())
                            cuadrillaId?.let { eq("crew_id", it) }
                        }
                        // Orden fijo: al iniciar o finalizar una partida, la
                        // fila cambia y sin desempate saltaba de lugar (OBS-09)
                        order("sort_order", Order.ASCENDING)
                        order("prog_start_m", Order.ASCENDING)
                        order("id", Order.ASCENDING)
                        range(desde, hasta)
                    }
                    .decodeList<JsonObject>()
            }
            espejar("plan_items", servicioId, filas)
            filas.map { fila -> json.decodeFromString<ItemProgramado>(fila.toString()) } to null
        }.getOrElse {
            val copia = catalogo.de("plan_items", servicioId)
            copia.mapNotNull { runCatching { json.decodeFromString<ItemProgramado>(it.datos) }.getOrNull() }
                .filter { it.fecha == fecha.toString() }
                .filter { cuadrillaId == null || it.cuadrillaId == cuadrillaId }
                .sortedWith(compareBy({ it.priority ?: 0 }, { it.progresivaInicio ?: 0.0 }, { it.id })) to
                (copia.maxOfOrNull { it.bajadoEn } ?: 0L)
        }
    }

    /**
     * Ronda 7 (R7-MR-03): el metrado de cada partida según el estado de su
     * parte (vista v_plan_item_metrado, 0220): registrado (borrador u
     * observado), enviado por validar y validado. Sin señal, la última copia.
     */
    suspend fun metradoPorEstado(servicioId: String, partidas: List<String>): Map<String, MetradoPorEstado> = withContext(Dispatchers.IO) {
        if (partidas.isEmpty()) return@withContext emptyMap()
        fun num(o: JsonObject, k: String) = o[k]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull() ?: 0.0
        fun leer(o: JsonObject): MetradoPorEstado? {
            val id = o["plan_item_id"]?.jsonPrimitive?.contentOrNull ?: return null
            return MetradoPorEstado(id, num(o, "registrado"), num(o, "observado"), num(o, "por_validar"), num(o, "validado"))
        }
        runCatching {
            val filas = supabase.postgrest.from("v_plan_item_metrado")
                .select { filter { isIn("plan_item_id", partidas) } }
                .decodeList<JsonObject>()
            catalogo.guardar(filas.mapNotNull { f ->
                f["plan_item_id"]?.jsonPrimitive?.contentOrNull?.let { FilaCatalogo("plan_metrado", it, servicioId, f.toString()) }
            })
            filas.mapNotNull(::leer)
        }.getOrElse {
            catalogo.de("plan_metrado", servicioId).filter { it.id in partidas }
                .mapNotNull { runCatching { json.parseToJsonElement(it.datos) as JsonObject }.getOrNull()?.let(::leer) }
        }.associateBy { it.partidaId }
    }

    /**
     * La semana publicada que rige hoy (revisión visual 18/11, MRPCI_04 y
     * T6): su versión, cuándo se publicó, cuántas partidas tiene la
     * cuadrilla y el motivo del último cambio. Solo lo publicado: un
     * borrador no se ve desde el teléfono del jefe.
     */
    /**
     * Ronda 6 (MR-02): null = la semana de esa fecha NO está publicada. Si no se
     * pudo consultar (sin señal), lanza el error: quien llama no debe decir
     * «sin publicar» por una falla de conexión.
     */
    suspend fun semanaPublicada(servicioId: String, cuadrillaId: String?, fecha: java.time.LocalDate = Peru.hoy()): SemanaPublicada? = withContext(Dispatchers.IO) {
        run {
            val hoy = fecha.toString()
            val plan = supabase.postgrest.from("weekly_plans")
                .select(Columns.list("id", "week", "year", "semana_contrato", "version_publicada", "published_at", "starts_on", "ends_on")) {
                    filter {
                        eq("service_id", servicioId)
                        lte("starts_on", hoy)
                        gte("ends_on", hoy)
                        isIn("status", listOf("publicado", "cerrado"))
                        exact("deleted_at", null)
                    }
                    limit(1)
                }
                .decodeList<JsonObject>().firstOrNull() ?: return@run null
            val planId = plan["id"]?.jsonPrimitive?.contentOrNull ?: return@run null
            val partidas = supabase.postgrest.from("plan_items")
                .select(Columns.list("id")) {
                    filter {
                        eq("plan_id", planId)
                        cuadrillaId?.let { eq("crew_id", it) }
                        exact("deleted_at", null)
                    }
                }
                .decodeList<JsonObject>().size
            val ultima = runCatching {
                supabase.postgrest.from("weekly_plan_versiones")
                    .select(Columns.list("version", "motivo", "cuando")) {
                        filter { eq("plan_id", planId); eq("tipo", "publicada") }
                        order("version", Order.DESCENDING)
                        limit(1)
                    }
                    .decodeList<JsonObject>().firstOrNull()
            }.getOrNull()
            val n = plan["semana_contrato"]?.jsonPrimitive?.contentOrNull?.toIntOrNull()
                ?: plan["week"]?.jsonPrimitive?.contentOrNull?.toIntOrNull() ?: 0
            SemanaPublicada(
                semana = n,
                version = plan["version_publicada"]?.jsonPrimitive?.contentOrNull?.toIntOrNull() ?: 1,
                publicadaEl = plan["published_at"]?.jsonPrimitive?.contentOrNull,
                desde = plan["starts_on"]?.jsonPrimitive?.contentOrNull,
                hasta = plan["ends_on"]?.jsonPrimitive?.contentOrNull,
                partidas = partidas,
                motivo = ultima?.get("motivo")?.jsonPrimitive?.contentOrNull,
            )
        }
    }

    /**
     * Los requerimientos con plazo que tiene encima la cuadrilla.
     *
     * Van ordenados por vencimiento: lo que primero se vence es lo primero
     * que hay que atender, y el semáforo lo dice de un vistazo.
     */
    suspend fun pciAsignados(
        servicioId: String,
        cuadrillaId: String?,
    ): List<ItemPci> = withContext(Dispatchers.IO) {
        runCatching {
            val filas = todasLasPaginas { desde, hasta ->
                supabase.postgrest.from("v_pci_items")
                    .select {
                        filter {
                            eq("service_id", servicioId)
                            // Lo observado vuelve a la cuadrilla para subsanarlo
                            isIn("status", listOf("pendiente", "en_atencion", "observado"))
                            // La vista llama a esta columna assigned_crew_id
                            cuadrillaId?.let { eq("assigned_crew_id", it) }
                            // Los PCI que el supervisor pausó no se le muestran
                            if (cuadrillaId != null) eq("activo_para_cuadrilla", true)
                        }
                        order("due_date", Order.ASCENDING)
                        order("item_number", Order.ASCENDING)
                        order("id", Order.ASCENDING)
                        range(desde, hasta)
                    }
                    .decodeList<JsonObject>()
            }
            // Apoyo temporal (T5): ítems de otra cuadrilla que esta puede consultar y fotografiar hasta que caduque
            val deApoyo = if (cuadrillaId == null) emptyList() else runCatching {
                val ids = supabase.postgrest.rpc("apoyo_items_ids").decodeList<String>()
                if (ids.isEmpty()) emptyList() else supabase.postgrest.from("v_pci_items").select {
                    filter { isIn("id", ids); isIn("status", listOf("pendiente", "en_atencion", "observado")) }
                }.decodeList<JsonObject>()
            }.getOrDefault(emptyList())
            // Se marcan como apoyo, con la hora en que vence, para no confundirlos con los propios (guía Jefe F1.2)
            val apoyoHasta = if (deApoyo.isEmpty() || cuadrillaId == null) null else runCatching {
                supabase.postgrest.from("apoyos_temporales").select {
                    filter { eq("crew_destino", cuadrillaId); eq("estado", "vigente") }
                    order("hasta", Order.ASCENDING)
                    limit(1)
                }.decodeList<JsonObject>().firstOrNull()?.get("hasta")?.jsonPrimitive?.content
            }.getOrNull()
            val marcadas = deApoyo.map { f -> JsonObject(f + mapOf("de_apoyo" to kotlinx.serialization.json.JsonPrimitive(true),
                "apoyo_hasta" to kotlinx.serialization.json.JsonPrimitive(apoyoHasta))) }
            val todas = filas + marcadas.filter { a -> filas.none { it["id"] == a["id"] } }
            espejar("pci_items", servicioId, todas)
            todas.map { fila -> json.decodeFromString<ItemPci>(fila.toString()) }
        }.getOrElse {
            deLaCopia<ItemPci>("pci_items", servicioId)
                .filter { it.estaAbierto }
                .filter { cuadrillaId == null || it.cuadrillaId == cuadrillaId }
                .sortedWith(compareBy({ it.vence ?: "9999-12-31" }, { it.numero ?: 0 }, { it.id }))
        }
    }

    /**
     * Una partida programada por su id, de cualquier día: al registrar el
     * avance de una partida atrasada, el formulario la trae ya elegida.
     */
    /**
     * Las horas, el personal y las medidas de cada actividad para el FOR:001.
     * Viajan en el envío de la actividad: se leen de la cola mientras siga
     * en el teléfono y, si ya se limpió, de la nube.
     */
    suspend fun detallesFor001(registros: List<RegistroLocal>): Map<String, JsonObject> = withContext(Dispatchers.IO) {
        val enCola = registros.mapNotNull { r ->
            cola.envio(r.clientId)?.let { e -> runCatching { json.parseToJsonElement(e.cuerpo) as JsonObject }.getOrNull() }
                ?.let { r.clientId to it }
        }.toMap()
        val faltan = registros.map { it.clientId }.filter { it !in enCola }
        val deLaNube = if (faltan.isEmpty()) emptyMap() else runCatching {
            supabase.postgrest.from("work_entries")
                .select(Columns.list("client_id", "hora_inicio", "hora_fin", "personas", "longitud_m", "ancho_m", "espesor_m")) {
                    filter { isIn("client_id", faltan) }
                }
                .decodeList<JsonObject>()
                .mapNotNull { o -> o["client_id"]?.jsonPrimitive?.contentOrNull?.let { it to o } }
                .toMap()
        }.getOrDefault(emptyMap())
        enCola + deLaNube
    }

    suspend fun itemProgramado(id: String): ItemProgramado? = withContext(Dispatchers.IO) {
        runCatching {
            supabase.postgrest.from("v_plan_items")
                .select { filter { eq("id", id) } }
                .decodeList<JsonObject>()
                .firstOrNull()
                ?.let { json.decodeFromString<ItemProgramado>(it.toString()) }
        }.getOrNull()
    }

    /**
     * Los PCI de la cuadrilla, uno por fila, con sus cuentas (OBS-05).
     *
     * Antes la pantalla mostraba cientos de ítems uno debajo de otro; ahora
     * se elige primero el PCI —puede haber varios en paralelo— y recién se
     * ven sus ítems.
     */
    suspend fun pciDeLaCuadrilla(servicioId: String, cuadrillaId: String?): List<ResumenPci> =
        withContext(Dispatchers.IO) {
            runCatching {
                val filas = supabase.postgrest.from("v_pci_resumen")
                    .select {
                        filter {
                            eq("service_id", servicioId)
                            cuadrillaId?.let { eq("crew_id", it) }
                            if (cuadrillaId != null) eq("activo", true)
                        }
                        order("code", Order.DESCENDING)
                    }
                    .decodeList<JsonObject>()
                espejar("pci_resumen", servicioId, filas)
                filas.map { json.decodeFromString<ResumenPci>(it.toString()) }
            }.getOrElse {
                deLaCopia<ResumenPci>("pci_resumen", servicioId)
                    .filter { cuadrillaId == null || it.cuadrillaId == cuadrillaId }
            }
        }

    /**
     * Todos los ítems de la cuadrilla, en cualquier estado: los abiertos para
     * trabajarlos y los levantados para ver si COVINCA los dio conformes.
     */
    suspend fun itemsPciDeLaCuadrilla(servicioId: String, cuadrillaId: String?): List<ItemPci> =
        withContext(Dispatchers.IO) {
            runCatching {
                val filas = todasLasPaginas { desde, hasta ->
                    supabase.postgrest.from("v_pci_items")
                        .select {
                            filter {
                                eq("service_id", servicioId)
                                cuadrillaId?.let { eq("assigned_crew_id", it) }
                                if (cuadrillaId != null) eq("activo_para_cuadrilla", true)
                            }
                            order("due_date", Order.ASCENDING)
                            order("item_number", Order.ASCENDING)
                            order("id", Order.ASCENDING)
                            range(desde, hasta)
                        }
                        .decodeList<JsonObject>()
                }
                espejar("pci_items_cuadrilla", servicioId, filas)
                filas.map { json.decodeFromString<ItemPci>(it.toString()) }
            }.getOrElse {
                deLaCopia<ItemPci>("pci_items_cuadrilla", servicioId)
                    .filter { cuadrillaId == null || it.cuadrillaId == cuadrillaId }
                    .sortedWith(compareBy({ it.vence ?: "9999-12-31" }, { it.numero ?: 0 }, { it.id }))
            }
        }

    /**
     * Unos ítems PCI por su id, en cualquier estado: los del reporte del día,
     * para imprimir su n.º de ítem y su partida aunque ya estén atendidos.
     */
    suspend fun itemsPciPorId(servicioId: String, ids: Collection<String>): List<ItemPci> =
        withContext(Dispatchers.IO) {
            if (ids.isEmpty()) return@withContext emptyList()
            runCatching {
                ids.chunked(150).flatMap { lote ->
                    supabase.postgrest.from("v_pci_items")
                        .select { filter { isIn("id", lote) } }
                        .decodeList<JsonObject>()
                        .map { json.decodeFromString<ItemPci>(it.toString()) }
                }
            }.getOrElse {
                (deLaCopia<ItemPci>("pci_items_cuadrilla", servicioId) + deLaCopia<ItemPci>("pci_items", servicioId))
                    .filter { it.id in ids }
                    .distinctBy { it.id }
            }
        }

    /**
     * El registro de hoy que sostiene las fotos y el metrado de un ítem PCI.
     *
     * Se crea la primera vez que se toma una foto del ítem, con el metrado en
     * cero: la foto del antes se toma antes de saber cuánto se va a hacer.
     * Todo se guarda en el equipo y sale con la cola, como el resto.
     */
    /**
     * «Conforme COVINCA» u «Observar» un ítem (Visor COVINCA, CASOS 8 y 39).
     * Necesita señal: la conformidad no se deja en cola.
     */
    suspend fun revisarItemPci(itemId: String, conforme: Boolean, nota: String?) = withContext(Dispatchers.IO) {
        supabase.postgrest.rpc("pci_validar", buildJsonObject {
            put("p_item", itemId)
            put("p_conforme", conforme)
            nota?.trim()?.takeIf { it.isNotEmpty() }?.let { put("p_nota", it) }
        })
    }

    suspend fun registroDelItemPci(servicioId: String, cuadrillaId: String?, item: ItemPci, clientId: String? = null): RegistroLocal {
        val parte = abrirParteDeHoy(servicioId, cuadrillaId).also(::exigirParteAbierto)
        partes.registroDePci(parte.clientId, item.id)?.let { return it }
        val actividad = actividadDelItemPci(servicioId, item)
        return registrarActividad(
            clientId = clientId ?: UUID.randomUUID().toString(),
            parte = parte,
            actividad = actividad,
            tramo = tramos(servicioId).firstOrNull { it.id == item.tramoId || it.name == item.tramo },
            progresivaInicio = item.progresiva,
            progresivaFin = item.progresivaFin,
            lado = item.side ?: "derecho",
            cantidad = 0.0,
            unidad = item.unidad,
            observacion = null,
            origen = OrigenDelTrabajo.Pci(item),
        )
    }

    private suspend fun actividadDelItemPci(servicioId: String, item: ItemPci): Actividad =
        actividades(servicioId).firstOrNull { it.id == item.actividadId }
            ?: Actividad(
                id = item.actividadId ?: error("El ítem no tiene actividad. Avisa al supervisor."),
                code = item.actividadCodigo ?: "",
                name = item.actividad ?: item.description?.take(60) ?: "Ítem PCI",
            )

    /**
     * Ítems cuya cámara está abierta y que todavía no tienen foto. Para cada uno
     * se guarda una muestra del registro (solo en memoria) y la forma de crearlo
     * de verdad.
     */
    private class CamaraSinFoto(val muestra: RegistroLocal, val crear: suspend () -> RegistroLocal)
    private val camarasSinFoto = java.util.concurrent.ConcurrentHashMap<String, CamaraSinFoto>()

    /**
     * Abre la cámara de un ítem PCI sin crear nada. Cambio aprobado por Luigi
     * el 19/12/2026.
     *
     * Antes, «Tomar fotos» ya iniciaba la atención del ítem y creaba el
     * reporte del día en borrador y una actividad con metrado 0, aunque no se
     * tomara ninguna foto. Ahora eso pasa con la primera foto
     * ([crearRegistroConLaPrimeraFoto]); si el capataz sale sin fotos, no
     * queda nada. Si el ítem ya tiene su registro hoy, se usa ese.
     *
     * Devuelve el clientId que recibe la cámara.
     */
    suspend fun registroParaLaCamaraDelItemPci(servicioId: String, cuadrillaId: String?, item: ItemPci): String {
        val parte = abrirParteDeHoy(servicioId, cuadrillaId).also(::exigirParteAbierto)
        partes.registroDePci(parte.clientId, item.id)?.let { return it.clientId }
        val origen = OrigenDelTrabajo.Pci(item)
        val actividad = actividadDelItemPci(servicioId, item)
        val tramo = runCatching { tramos(servicioId).firstOrNull { it.id == item.tramoId || it.name == item.tramo } }.getOrNull()
        val muestra = RegistroLocal(
            clientId = UUID.randomUUID().toString(),
            parteClientId = parte.clientId,
            servicioId = parte.servicioId,
            actividadId = actividad.id,
            actividadNombre = actividad.name,
            tramoId = tramo?.id ?: item.tramoId,
            tramoNombre = tramo?.name ?: item.tramo,
            progresivaInicio = item.progresiva,
            progresivaFin = item.progresivaFin,
            lado = item.side ?: "derecho",
            cantidad = 0.0,
            unidad = item.unidad,
            origen = origen.clave,
            pciItemId = origen.pciItemId,
            pciCodigo = origen.pciCodigo,
        )
        camarasSinFoto[muestra.clientId] = CamaraSinFoto(muestra) {
            if (item.status == "pendiente") runCatching { iniciarAtencionPci(item.id) }
            registroDelItemPci(servicioId, cuadrillaId, item, clientId = muestra.clientId)
        }
        return muestra.clientId
    }

    /** La muestra de una cámara que todavía no tiene foto (o null si el registro ya existe). */
    fun muestraDeCamaraSinFoto(clientId: String): RegistroLocal? = camarasSinFoto[clientId]?.muestra

    /** Con la primera foto: inicia la atención del ítem y crea el registro de verdad. */
    suspend fun crearRegistroConLaPrimeraFoto(clientId: String): RegistroLocal? {
        val pendiente = camarasSinFoto[clientId] ?: return null
        return pendiente.crear().also { camarasSinFoto.remove(clientId) }
    }

    /**
     * El registro de una partida en el reporte de hoy, para tomarle fotos
     * desde la tarjeta («Tomar fotos», Elvis, video del 13/10). Si no lo
     * tiene, se abre en cero; «Registrar avance» lo completa después.
     */
    suspend fun registroDeLaPartida(servicioId: String, cuadrillaId: String?, item: ItemProgramado): RegistroLocal {
        val parte = abrirParteDeHoy(servicioId, cuadrillaId).also(::exigirParteAbierto)
        partes.registroDePartida(parte.clientId, item.id)?.let { return it }
        val actividad = actividades(servicioId).firstOrNull { it.id == item.actividadId }
            ?: Actividad(
                id = item.actividadId ?: error("La partida no tiene actividad. Avisa al supervisor."),
                code = item.actividadCodigo ?: "",
                name = item.actividad ?: "Partida",
            )
        return registrarActividad(
            parte = parte,
            actividad = actividad,
            tramo = tramos(servicioId).firstOrNull { it.id == item.tramoId },
            progresivaInicio = item.progresivaInicio,
            progresivaFin = item.progresivaFin,
            lado = pe.servicon.sigov.ui.parte.ladoDesdeProgramacion(item.lado) ?: "derecho",
            cantidad = 0.0,
            unidad = item.unidad,
            observacion = null,
            origen = OrigenDelTrabajo.Programado(item),
        )
    }

    /**
     * Completa un registro que ya existe (el que abrieron las fotos de la
     * partida o del ítem PCI) con lo que se anotó en «Registrar avance». La
     * nube lo actualiza por su llave: no aparece una segunda línea.
     */
    suspend fun completarRegistro(
        registro: RegistroLocal,
        tramo: Tramo?,
        progresivaInicio: Double?,
        progresivaFin: Double?,
        lado: String,
        cantidad: Double,
        observacion: String?,
        detalle: DetalleFor001,
    ): RegistroLocal = withContext(Dispatchers.IO) {
        val nuevo = registro.copy(
            tramoId = tramo?.id ?: registro.tramoId,
            tramoNombre = tramo?.name ?: registro.tramoNombre,
            progresivaInicio = progresivaInicio,
            progresivaFin = progresivaFin,
            lado = lado,
            cantidad = cantidad,
            observacion = observacion,
        )
        partes.guardarRegistro(nuevo)
        val anterior = cola.envio(registro.clientId)
            ?.let { runCatching { json.parseToJsonElement(it.cuerpo) as JsonObject }.getOrNull() }
        cola.encolar(
            tabla = "work_entries",
            clientId = registro.clientId,
            dependeDe = registro.parteClientId,
            etiqueta = pe.servicon.sigov.datos.local.etiquetaDeRegistro(nuevo, partes.parteDe(registro.parteClientId)?.fecha),
            cuerpo = buildJsonObject {
                anterior?.forEach { (k, v) -> if (k != "client_id" && k != "work_order_id") put(k, v) }
                if (anterior == null) {
                    put("service_id", registro.servicioId)
                    put("activity_id", registro.actividadId)
                    put("origen", registro.origen)
                    registro.pciItemId?.let { put("pci_item_id", it) }
                    registro.planItemId?.let { put("plan_item_id", it) }
                }
                nuevo.tramoId?.let { put("section_id", it) }
                progresivaInicio?.let { put("prog_start_m", it) }
                progresivaFin?.let { put("prog_end_m", it) }
                put("side", lado)
                put("quantity", cantidad)
                observacion?.takeIf { it.isNotBlank() }?.let { put("observation", it) }
                detalle.horaInicio?.let { put("hora_inicio", it.toString()) }
                detalle.horaFin?.let { put("hora_fin", it.toString()) }
                detalle.personas?.let { put("personas", it) }
                detalle.longitud?.let { put("longitud_m", it) }
                detalle.ancho?.let { put("ancho_m", it) }
                detalle.espesor?.let { put("espesor_m", it) }
            },
        )
        nuevo
    }

    /**
     * El metrado ejecutado de un ítem PCI (OBS-13). Se corrige el mismo
     * registro: la nube lo actualiza por su llave, no crea otro.
     */
    suspend fun fijarMetrado(
        registro: RegistroLocal,
        cantidad: Double,
        observacion: String? = registro.observacion,
        /** Por qué se ejecutó más de lo solicitado (OBS 1): queda en el avance. */
        excesoMotivo: String? = null,
    ): RegistroLocal = withContext(Dispatchers.IO) {
        val nuevo = registro.copy(cantidad = cantidad, observacion = observacion)
        partes.guardarRegistro(nuevo)
        val anterior = cola.envio(registro.clientId)
            ?.let { runCatching { json.parseToJsonElement(it.cuerpo) as JsonObject }.getOrNull() }
        cola.encolar(
            tabla = "work_entries",
            clientId = registro.clientId,
            dependeDe = registro.parteClientId,
            etiqueta = pe.servicon.sigov.datos.local.etiquetaDeRegistro(nuevo, partes.parteDe(registro.parteClientId)?.fecha),
            cuerpo = buildJsonObject {
                if (anterior != null) {
                    anterior.forEach { (k, v) -> if (k != "client_id" && k != "work_order_id") put(k, v) }
                } else {
                    put("service_id", registro.servicioId)
                    put("activity_id", registro.actividadId)
                    registro.tramoId?.let { put("section_id", it) }
                    registro.progresivaInicio?.let { put("prog_start_m", it) }
                    registro.progresivaFin?.let { put("prog_end_m", it) }
                    put("side", registro.lado)
                    put("origen", registro.origen)
                    registro.pciItemId?.let { put("pci_item_id", it) }
                    registro.planItemId?.let { put("plan_item_id", it) }
                }
                put("quantity", cantidad)
                observacion?.takeIf { it.isNotBlank() }?.let { put("observation", it) }
                excesoMotivo?.takeIf { it.isNotBlank() }?.let { put("exceso_motivo", it) }
            },
        )
        nuevo
    }

    /**
     * La situación de un PCI con todas sus cuadrillas (CASO 6): cada jefe
     * ejecuta lo suyo, pero ve cómo va el PCI entero. Null sin señal.
     */
    suspend fun situacionPci(pciId: String): JsonObject? = withContext(Dispatchers.IO) {
        runCatching {
            supabase.postgrest.rpc("pci_situacion", buildJsonObject { put("p_pci", pciId) }).decodeAs<JsonObject>()
        }.getOrNull()
    }

    suspend fun validarPci(itemId: String, conforme: Boolean, nota: String?) = withContext(Dispatchers.IO) {
        supabase.postgrest.rpc(
            "pci_validar",
            buildJsonObject {
                put("p_item", itemId)
                put("p_conforme", conforme)
                nota?.takeIf { it.isNotBlank() }?.let { put("p_nota", it) }
            },
        )
        Unit
    }

    // ─── El ciclo de la partida ───────────────────────────────────────────
    //
    // Estas cuatro acciones sí necesitan señal, a diferencia del resto de la
    // aplicación. No es un descuido: el servidor comprueba reglas —no se
    // finaliza lo que no se empezó, no se cierra sin avance registrado— y
    // encolarlas significaría que el capataz cree haber cerrado la partida y
    // tres días después descubre que se rechazó. El metrado, que es el dato
    // que no se puede perder, sí se registra sin señal.

    suspend fun iniciarPartida(itemId: String) = accionDePartida("partida_iniciar", itemId)

    suspend fun finalizarPartida(itemId: String) = accionDePartida("partida_finalizar", itemId)

    suspend fun reportarImpedimento(itemId: String, motivo: String) = withContext(Dispatchers.IO) {
        supabase.postgrest.rpc(
            "partida_impedimento",
            buildJsonObject {
                put("p_item", itemId)
                put("p_motivo", motivo)
            },
        )
        Unit
    }

    suspend fun iniciarAtencionPci(itemId: String) = withContext(Dispatchers.IO) {
        supabase.postgrest.rpc("pci_iniciar_atencion", buildJsonObject { put("p_item", itemId) })
        Unit
    }

    suspend fun levantarPci(itemId: String, nota: String?) = withContext(Dispatchers.IO) {
        supabase.postgrest.rpc(
            "pci_levantar",
            buildJsonObject {
                put("p_item", itemId)
                nota?.takeIf { it.isNotBlank() }?.let { put("p_nota", it) }
            },
        )
        Unit
    }

    private suspend fun accionDePartida(funcion: String, itemId: String) = withContext(Dispatchers.IO) {
        supabase.postgrest.rpc(funcion, buildJsonObject { put("p_item", itemId) })
        Unit
    }

    /** Guarda una bajada en el espejo local, reemplazando la anterior. */
    private suspend fun espejar(tabla: String, servicioId: String?, filas: List<JsonObject>) {
        val vigentes = filas.mapNotNull { fila ->
            val id = fila["id"]?.toString()?.trim('"') ?: return@mapNotNull null
            FilaCatalogo(tabla = tabla, id = id, servicioId = servicioId, datos = fila.toString())
        }
        catalogo.guardar(vigentes)
        if (vigentes.isNotEmpty()) {
            catalogo.borrarLosQueYaNoEstan(tabla, vigentes.map { it.id })
        }
    }

    private suspend inline fun <reified T> deLaCopia(tabla: String, servicioId: String?): List<T> =
        catalogo.de(tabla, servicioId).mapNotNull {
            runCatching { json.decodeFromString<T>(it.datos) }.getOrNull()
        }

    /**
     * Trae todas las filas, no las primeras mil.
     *
     * PostgREST corta la respuesta en mil filas sin avisar. Un contrato con
     * más PCI abiertos que eso mostraría un número corto y nadie se enteraría,
     * así que se pide por páginas hasta que deja de venir nada.
     */
    private suspend fun todasLasPaginas(
        tamano: Int = 500,
        tope: Int = 20_000,
        pedir: suspend (desde: Long, hasta: Long) -> List<JsonObject>,
    ): List<JsonObject> {
        val todas = mutableListOf<JsonObject>()
        var desde = 0L
        while (todas.size < tope) {
            val pagina = pedir(desde, desde + tamano - 1)
            todas += pagina
            if (pagina.size < tamano) break
            desde += tamano
        }
        return todas
    }

    // ─── El parte del día ─────────────────────────────────────────────────

    /**
     * Abre el parte de hoy, o lo crea si todavía no existe.
     *
     * Se crea siempre en el equipo y se encola: el capataz puede empezar a
     * registrar aunque esté en una quebrada sin señal.
     */
    /**
     * Ronda 6 (REP-03, KARDEX-02): un parte enviado o validado no se cambia
     * desde el teléfono (fotos, metrado, material) sin revisión: el
     * supervisor lo observa con su motivo y queda una nueva versión. La nube
     * aplica la misma regla (t_evidencia_parte_cerrado, t_consumo_parte_cerrado).
     */
    fun exigirParteAbierto(parte: ParteLocal) {
        when (parte.estado) {
            "validado" -> error("El reporte de hoy ya está validado: no se le agregan fotos ni metrados directamente. Pide al supervisor que lo observe con el motivo (queda una nueva versión) y agrégalo al corregirlo.")
            "enviado" -> error("El reporte de hoy está enviado al supervisor: no se le agregan fotos ni metrados hasta que lo valide u observe.")
        }
    }

    suspend fun abrirParteDeHoy(
        servicioId: String,
        cuadrillaId: String?,
        fecha: LocalDate = Peru.hoy(),
    ): ParteLocal = withContext(Dispatchers.IO) {
        partes.delDia(fecha.toString(), cuadrillaId)?.let { return@withContext it }

        val clientId = UUID.randomUUID().toString()
        val parte = ParteLocal(
            clientId = clientId,
            servicioId = servicioId,
            cuadrillaId = cuadrillaId,
            fecha = fecha.toString(),
        )
        partes.guardar(parte)
        // Ronda 5: el parte sube recién con lo primero que se registre en él
        // (ColaRepositorio.asegurarParte). Abrir una fecha para mirarla ya no
        // crea un borrador vacío en la nube.
        parte
    }

    /**
     * El parte de la fecha tal como está en la nube (JEF-01): su estado, lo
     * observado y sus actividades, aunque se hayan registrado desde otro
     * equipo o en la carga del sistema. Las actividades bajan al teléfono
     * con su client_id (una corrección actualiza la misma fila) y quedan
     * marcadas como ya enviadas. Devuelve las fotos por fase de la nube.
     * Sin señal o sin parte en la nube, null.
     */
    suspend fun traerParteDeLaNube(parte: ParteLocal): ParteDelJefe? = withContext(Dispatchers.IO) {
        val cuadrilla = parte.cuadrillaId ?: return@withContext null
        val remoto = runCatching {
            supabase.postgrest.rpc("parte_del_jefe", buildJsonObject {
                put("p_crew", cuadrilla); put("p_fecha", parte.fecha)
            }).data.takeIf { d -> d.isNotBlank() && d.trim() != "null" }?.let { d -> json.decodeFromString<ParteDelJefe>(d) }
        }.getOrNull() ?: return@withContext null
        // El parte local queda amarrado al de la nube
        cola.registrarEnNube("work_orders", parte.clientId, remoto.id, "Parte del ${parte.fecha}")
        val actual = partes.parteDe(parte.clientId) ?: parte
        partes.guardar(actual.copy(idEnServidor = remoto.id, estado = remoto.status))
        val locales = partes.registrosDelParte(parte.clientId).map { it.clientId }.toSet()
        for (e in remoto.entradas) {
            if (e.clientId in locales) continue
            partes.guardarRegistro(
                pe.servicon.sigov.datos.local.RegistroLocal(
                    clientId = e.clientId, idEnServidor = e.id, parteClientId = parte.clientId, servicioId = parte.servicioId,
                    actividadId = e.actividadId, actividadNombre = e.actividad ?: "Actividad", tramoId = e.tramoId, tramoNombre = e.tramo,
                    progresivaInicio = e.progresivaInicio, progresivaFin = e.progresivaFin, lado = e.lado ?: "sin_indicar",
                    cantidad = e.cantidad ?: 0.0, unidad = e.unidad, observacion = e.observacion,
                    origen = e.origen ?: if (e.pciItemId != null) "pci" else if (e.planItemId != null) "programacion" else "emergencia",
                    planItemId = e.planItemId, pciItemId = e.pciItemId, pciCodigo = e.pciCodigo,
                )
            )
            cola.registrarEnNube("work_entries", e.clientId, e.id, e.actividad ?: "Actividad")
        }
        remoto
    }

    fun registrosDe(parteClientId: String) = partes.registrosDe(parteClientId)

    /**
     * El parte como está en la nube: su estado (enviado, validado,
     * observado) y lo que observó el supervisor. Se busca por cuadrilla y
     * fecha: el teléfono pudo abrirlo con su propio id. Sin señal, null.
     */
    suspend fun parteEnLaNube(parte: ParteLocal): ParteRemoto? = withContext(Dispatchers.IO) {
        val cuadrilla = parte.cuadrillaId ?: return@withContext null
        runCatching {
            supabase.postgrest.from("work_orders")
                .select {
                    filter {
                        eq("service_id", parte.servicioId)
                        eq("crew_id", cuadrilla)
                        eq("work_date", parte.fecha)
                        exact("deleted_at", null)
                    }
                    limit(1)
                }
                .decodeList<ParteRemoto>()
                .firstOrNull()
        }.getOrNull()?.also { remoto ->
            // El estado de la nube manda; los datos del día, si el teléfono no los tiene
            partes.guardar(
                parte.copy(
                    estado = remoto.status,
                    clima = parte.clima ?: remoto.weather,
                    horaInicio = parte.horaInicio ?: remoto.horaInicio?.take(5),
                    horaFin = parte.horaFin ?: remoto.horaFin?.take(5),
                    personal = parte.personal ?: remoto.headcount,
                    notas = parte.notas ?: remoto.notes,
                )
            )
        }
    }

    /** Las versiones del reporte en la nube: cada envío, observación y validación (CASO 14). */
    suspend fun historialDelParte(idEnLaNube: String): List<VersionDelParte> = withContext(Dispatchers.IO) {
        runCatching {
            supabase.postgrest.rpc("parte_historial", buildJsonObject { put("p_id", idEnLaNube) })
                .decodeAs<List<VersionDelParte>>()
        }.getOrDefault(emptyList())
    }

    /** Clima, horario, personal y notas del día (OBS-27/33). */
    suspend fun guardarDatosDelDia(
        parte: ParteLocal, clima: String?, horaInicio: String?, horaFin: String?, personal: Int?, notas: String?,
    ): ParteLocal = withContext(Dispatchers.IO) {
        val nuevo = parte.copy(
            clima = clima, horaInicio = horaInicio, horaFin = horaFin, personal = personal, notas = notas,
            actualizadoEn = System.currentTimeMillis(),
        )
        partes.guardar(nuevo)
        cola.encolar(
            tabla = "rpc:actualizar_parte",
            dependeDe = parte.clientId,
            etiqueta = "Datos del parte ${parte.fecha}",
            cuerpo = buildJsonObject {
                put("p_id", parte.clientId)
                parte.cuadrillaId?.let { put("p_crew_id", it) }
                put("p_fecha", parte.fecha)
                clima?.let { put("p_clima", it) }
                horaInicio?.let { put("p_hora_inicio", it) }
                horaFin?.let { put("p_hora_fin", it) }
                personal?.let { put("p_personal", it) }
                notas?.let { put("p_notas", it) }
            },
        )
        nuevo
    }

    /**
     * Cierra el parte y lo manda al supervisor (OBS-34). Sale con la cola,
     * detrás de las actividades que se anotaron antes.
     */
    suspend fun enviarParte(parte: ParteLocal): ParteLocal = withContext(Dispatchers.IO) {
        val nuevo = parte.copy(estado = "enviado", actualizadoEn = System.currentTimeMillis())
        partes.guardar(nuevo)
        cola.encolar(
            tabla = "rpc:enviar_parte",
            dependeDe = parte.clientId,
            etiqueta = "Enviar parte ${parte.fecha}",
            cuerpo = buildJsonObject {
                put("p_id", parte.clientId)
                parte.cuadrillaId?.let { put("p_crew_id", it) }
                put("p_fecha", parte.fecha)
            },
        )
        nuevo
    }

    fun partesRecientes() = partes.recientes()

    /**
     * Anota una actividad ejecutada. Queda guardada y encolada.
     *
     * El origen no es un adorno: si el metrado no dice de qué partida
     * programada o de qué ítem de PCI sale, el avance de esa partida se
     * queda en cero en el panel del supervisor aunque la cuadrilla la haya
     * terminado, y el levantamiento del PCI no queda sustentado.
     */
    suspend fun registrarActividad(
        parte: ParteLocal,
        actividad: Actividad,
        tramo: Tramo?,
        progresivaInicio: Double?,
        progresivaFin: Double?,
        lado: String,
        cantidad: Double,
        unidad: String?,
        observacion: String?,
        origen: OrigenDelTrabajo = OrigenDelTrabajo.Emergencia,
        detalle: DetalleFor001 = DetalleFor001(),
        /** El de la muestra que usó la cámara, para que las fotos y el registro coincidan. */
        clientId: String = UUID.randomUUID().toString(),
    ): RegistroLocal = withContext(Dispatchers.IO) {
        // Dónde se registró el trabajo. Si el GPS no engancha se manda sin
        // punto y el servidor lo sitúa por la progresiva declarada.
        val punto = runCatching { ubicacion.actual() }.getOrNull()
        // El símbolo de la unidad, para que el metrado se lea en el equipo:
        // «300 m²» y no «300» a secas. En la nube ya lo resuelve el
        // disparador a partir de la actividad.
        val simbolo = unidad ?: actividad.unidadId?.let { id ->
            runCatching { unidades().firstOrNull { it.id == id }?.symbol }.getOrNull()
        }
        val registro = RegistroLocal(
            clientId = clientId,
            parteClientId = parte.clientId,
            servicioId = parte.servicioId,
            actividadId = actividad.id,
            actividadNombre = actividad.name,
            tramoId = tramo?.id,
            tramoNombre = tramo?.name,
            progresivaInicio = progresivaInicio,
            progresivaFin = progresivaFin,
            lado = lado,
            cantidad = cantidad,
            unidad = simbolo,
            observacion = observacion,
            origen = origen.clave,
            planItemId = origen.planItemId,
            pciItemId = origen.pciItemId,
            pciCodigo = origen.pciCodigo,
        )
        partes.guardarRegistro(registro)

        cola.encolar(
            tabla = "work_entries",
            clientId = clientId,
            // El registro espera a que su parte exista en la nube
            dependeDe = parte.clientId,
            etiqueta = pe.servicon.sigov.datos.local.etiquetaDeRegistro(registro, parte.fecha),
            cuerpo = buildJsonObject {
                put("service_id", parte.servicioId)
                put("activity_id", actividad.id)
                tramo?.let { put("section_id", it.id) }
                progresivaInicio?.let { put("prog_start_m", it) }
                progresivaFin?.let { put("prog_end_m", it) }
                put("side", lado)
                put("quantity", cantidad)
                // La unidad viene de la actividad: «limpieza de cunetas» se
                // mide en metros siempre, y sin ella el metrado llega al
                // panel como una cifra suelta que no se sabe leer.
                actividad.unidadId?.let { put("unit_id", it) }
                put("origen", origen.clave)
                origen.planItemId?.let { put("plan_item_id", it) }
                origen.pciItemId?.let { put("pci_item_id", it) }
                punto?.let {
                    put("lat", it.latitud)
                    put("lng", it.longitud)
                    put("accuracy_m", it.precision)
                }
                observacion?.takeIf { it.isNotBlank() }?.let { put("observation", it) }
                // FOR:001
                detalle.horaInicio?.let { put("hora_inicio", it.toString()) }
                detalle.horaFin?.let { put("hora_fin", it.toString()) }
                detalle.personas?.let { put("personas", it) }
                detalle.longitud?.let { put("longitud_m", it) }
                detalle.ancho?.let { put("ancho_m", it) }
                detalle.espesor?.let { put("espesor_m", it) }
                supabase.usuarioActual()?.let { put("created_by", it) }
            },
        )
        registro
    }
}

/** La semana publicada que rige hoy, como la ve el jefe en su jornada. */
/** Ronda 7 (R7-MR-03): el metrado de una partida según el estado del parte. */
data class MetradoPorEstado(
    val partidaId: String,
    /** En partes en borrador u observados (en manos de la cuadrilla). */
    val registrado: Double = 0.0,
    /** La parte de [registrado] que está en un parte observado (devuelto). */
    val observado: Double = 0.0,
    /** En partes enviados, esperando al Supervisor. */
    val porValidar: Double = 0.0,
    /** En partes validados. */
    val validado: Double = 0.0,
)

data class SemanaPublicada(
    val semana: Int,
    val version: Int,
    val publicadaEl: String?,
    val desde: String?,
    val hasta: String?,
    val partidas: Int,
    val motivo: String?,
)
