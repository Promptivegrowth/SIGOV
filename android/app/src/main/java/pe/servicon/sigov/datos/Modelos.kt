package pe.servicon.sigov.datos

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Lo que la aplicación de campo necesita saber del contrato.
 *
 * Son las mismas tablas que usa la web administrativa; aquí solo se declaran
 * los campos que el capataz realmente usa, para no bajar de más por una red
 * que en carretera es cara y lenta.
 */

@Serializable
data class Actividad(
    val id: String,
    val code: String,
    val name: String,
    val category: String? = null,
    /** N.º de partida COVINCA: interno, para reportes y formatos (regla 1.3). */
    @SerialName("numero_covinca") val numeroCovinca: Int? = null,
    @SerialName("unit_id") val unidadId: String? = null,
    @SerialName("min_photos") val fotosMinimas: Int = 2,
    @SerialName("requires_photo") val exigeFoto: Boolean = true,
    val color: String? = null,
)

@Serializable
data class Tramo(
    val id: String,
    val code: String,
    val name: String,
    @SerialName("prog_start_m") val progresivaInicio: Double,
    @SerialName("prog_end_m") val progresivaFin: Double,
    /** Tramo 1 a 4, como lo nombra el contrato. */
    val numero: Int? = null,
    /** El trazado oficial (GeoJSON LineString): ubica una progresiva sin señal. */
    val geom: kotlinx.serialization.json.JsonElement? = null,
    /** Puntos [progresiva, fracción del trazo] de los hitos kilométricos (0122). */
    val calibracion: kotlinx.serialization.json.JsonElement? = null,
)

/** Un sector del contrato (1.1, 4.2…): se deduce de la progresiva y el tramo (OBS 5). */
@Serializable
data class Sector(
    val id: String,
    val code: String,
    @SerialName("section_id") val tramoId: String? = null,
    @SerialName("prog_start_m") val progresivaInicio: Double,
    @SerialName("prog_end_m") val progresivaFin: Double,
    val orden: Int? = null,
) {
    companion object {
        /** El de esa progresiva, como `sector_de` en la nube: el fin cuenta solo en el último. */
        fun de(sectores: List<Sector>, tramoId: String?, progresiva: Double): Sector? {
            val delTramo = sectores.filter { tramoId == null || it.tramoId == tramoId }.sortedBy { it.orden ?: 0 }
            val ultimo = delTramo.maxOfOrNull { it.progresivaFin }
            return delTramo.firstOrNull { s ->
                progresiva >= s.progresivaInicio && (progresiva < s.progresivaFin || (progresiva == s.progresivaFin && s.progresivaFin == ultimo))
            }
        }
    }
}

@Serializable
data class Unidad(
    val id: String,
    val code: String,
    val symbol: String,
)

/** Una actividad programada para la cuadrilla en una fecha. */
@Serializable
data class ItemProgramado(
    val id: String,
    @SerialName("service_id") val servicioId: String,
    @SerialName("activity_id") val actividadId: String? = null,
    @SerialName("activity_name") val actividad: String? = null,
    @SerialName("section_id") val tramoId: String? = null,
    @SerialName("section_name") val tramo: String? = null,
    @SerialName("prog_start_m") val progresivaInicio: Double? = null,
    @SerialName("prog_end_m") val progresivaFin: Double? = null,
    @SerialName("crew_id") val cuadrillaId: String? = null,
    @SerialName("scheduled_on") val fecha: String,
    @SerialName("crew_name") val cuadrilla: String? = null,
    @SerialName("target_qty") val meta: Double? = null,
    @SerialName("executed_qty") val ejecutado: Double? = null,
    @SerialName("progress_pct") val avance: Double? = null,
    @SerialName("unit_symbol") val unidad: String? = null,
    @SerialName("activity_color") val color: String? = null,
    val priority: Int? = null,
    val status: String = "programado",
    val notes: String? = null,
    @SerialName("pci_code") val pciOrigen: String? = null,
    @SerialName("activity_code") val actividadCodigo: String? = null,
    @SerialName("activity_numero") val actividadNumero: Int? = null,
    /** Lado como lo escribe el supervisor: LI, LD, LD/LI, LD/EJE/LI… */
    val lado: String? = null,
    /** MR, PCI o E. */
    val origen: String? = null,
    @SerialName("pci_item_id") val pciItemId: String? = null,
    @SerialName("pci_item_number") val pciItemNumero: Int? = null,
    @SerialName("pci_item_pci_code") val pciItemCodigo: String? = null,
    @SerialName("supervisor_name") val supervisor: String? = null,
    /** La foto de la ubicación que cargó el supervisor al programar. */
    @SerialName("foto_referencia_path") val fotoReferencia: String? = null,
    /** Las fotos por fase que ya están en la nube, de cualquier teléfono. */
    @SerialName("fotos_antes") val fotosAntes: Int = 0,
    @SerialName("fotos_durante") val fotosDurante: Int = 0,
    @SerialName("fotos_despues") val fotosDespues: Int = 0,
    @SerialName("fotos_general") val fotosGeneral: Int = 0,
    @SerialName("sector_code") val sector: String? = null,
    @SerialName("prog_start_txt") val progresivaInicioTexto: String? = null,
    @SerialName("prog_end_txt") val progresivaFinTexto: String? = null,
    // El ciclo de vida: qué se puede hacer con la partida ahora mismo
    @SerialName("started_at") val iniciadaEn: String? = null,
    @SerialName("finished_at") val cerradaEn: String? = null,
    @SerialName("validated_at") val validadaEn: String? = null,
    val impedimento: String? = null,
) {
    val estaPendiente: Boolean get() = status == "programado"
    val estaEnCurso: Boolean get() = status == "en_curso"
    val esperaValidacion: Boolean get() = status == "por_validar"
    val estaObservada: Boolean get() = status == "suspendido"
    val estaCerrada: Boolean get() = status in setOf("ejecutado", "cancelado", "reprogramado")
}

/**
 * «PCI-2026-044» → «PCI 44»: en la app el año se sobreentiende (Elvis, video
 * del 13/10). El código completo sigue en la base, la foto y la entrega.
 */
fun codigoCortoDePci(codigo: String?): String? = codigo?.trim()?.let { c ->
    Regex("""^PCI-\d{4}-0*(\d+)$""", RegexOption.IGNORE_CASE).find(c)?.let { "PCI " + it.groupValues[1] } ?: c
}

/** Un ítem de PCI asignado a la cuadrilla, con su plazo. */
@Serializable
data class ItemPci(
    val id: String,
    @SerialName("pci_id") val pciId: String,
    @SerialName("pci_code") val pciCodigo: String? = null,
    @SerialName("item_number") val numero: Int? = null,
    val description: String? = null,
    @SerialName("pci_title") val pciTitulo: String? = null,
    @SerialName("section_name") val tramo: String? = null,
    @SerialName("section_id") val tramoId: String? = null,
    @SerialName("prog_start_m") val progresiva: Double? = null,
    @SerialName("prog_end_m") val progresivaFin: Double? = null,
    val side: String? = null,
    @SerialName("activity_id") val actividadId: String? = null,
    @SerialName("activity_name") val actividad: String? = null,
    val quantity: Double? = null,
    @SerialName("unit_symbol") val unidad: String? = null,
    @SerialName("due_date") val vence: String? = null,
    @SerialName("days_left") val diasRestantes: Int? = null,
    /** El plazo oficial del ítem en días (1, 2, 3, 7, 14…), el mismo que filtra la web. */
    @SerialName("term_days") val plazoDias: Int? = null,
    val semaforo: String? = null,
    val status: String = "pendiente",
    @SerialName("assigned_crew_id") val cuadrillaId: String? = null,
    /** Ítem de otra cuadrilla que esta atiende por apoyo temporal (y hasta cuándo). */
    @SerialName("de_apoyo") val deApoyo: Boolean = false,
    @SerialName("apoyo_hasta") val apoyoHasta: String? = null,
    @SerialName("requires_evidence") val exigeEvidencia: Boolean = true,
    @SerialName("evidence_count") val fotos: Int = 0,
    @SerialName("fotos_antes") val fotosAntes: Int = 0,
    @SerialName("fotos_despues") val fotosDespues: Int = 0,
    @SerialName("fotos_durante") val fotosDurante: Int = 0,
    @SerialName("metrado_registrado") val metradoRegistrado: Double = 0.0,
    /** Lo que observó COVINCA, si lo devolvió. */
    val observacion: String? = null,
    @SerialName("activity_code") val actividadCodigo: String? = null,
    @SerialName("started_at") val atendidoDesde: String? = null,
    val notes: String? = null,
    /** La foto de la ubicación que cargó el supervisor o el visor COVINCA. */
    @SerialName("foto_referencia_path") val fotoReferencia: String? = null,
    /** El supervisor puede pausar un PCI para la cuadrilla. */
    @SerialName("activo_para_cuadrilla") val activoParaCuadrilla: Boolean = true,
    /** Dos revisiones (4.º entregable): SERVICON valida, COVINCA da la conformidad. */
    @SerialName("validado_servicon_at") val validadoServiconEn: String? = null,
    /** Quién observó: «SERVICON» o «COVINCA», con su nombre y la fecha (CASO 40). */
    @SerialName("observado_entidad") val observadoEntidad: String? = null,
    @SerialName("observado_por_nombre") val observadoPorNombre: String? = null,
    @SerialName("observado_at") val observadoEn: String? = null,
    /** Ronda 6 (PCI-03): versión publicada a COVINCA (0 = sin publicar) y su decisión. */
    @SerialName("publicacion_version") val versionPublicada: Int? = 0,
    @SerialName("publicacion_pendiente") val publicacionPendiente: Boolean? = false,
    @SerialName("covinca_estado") val covincaEstado: String? = null,
) {
    val estaPendiente: Boolean get() = status == "pendiente"
    val estaEnAtencion: Boolean get() = status == "en_atencion"
    val estaObservado: Boolean get() = status == "observado"
    /** Ya salió de la cuadrilla: espera a COVINCA o ya está conforme. */
    val estaLevantado: Boolean get() = status in setOf("levantado", "validado", "subsanado")
    val esperaValidacion: Boolean get() = status in setOf("levantado", "subsanado")
    val esConforme: Boolean get() = status == "validado"
    /** SERVICON ya lo validó; falta la conformidad de COVINCA. */
    val validadoServicon: Boolean get() = esperaValidacion && validadoServiconEn != null
    /** «Visor COVINCA» o «Supervisor SERVICON». */
    val observadoPor: String? get() = when (observadoEntidad) {
        "COVINCA" -> "Visor COVINCA"
        "SERVICON" -> "Supervisor SERVICON"
        else -> null
    }
    /** Lo que sigue en manos de la cuadrilla. */
    val estaAbierto: Boolean get() = status in setOf("pendiente", "en_atencion", "observado")

    val pciCorto: String? get() = codigoCortoDePci(pciCodigo)

    /**
     * «Reposición de señal R-30 (Señal vertical 194+722). Retroreflectividad…»
     * → «Reposición de señal R-30»: en la tarjeta, lo que hay que hacer; la
     * descripción completa, al abrir el ítem.
     */
    val tituloCorto: String
        get() {
            val texto = description?.trim().orEmpty()
            if (texto.isBlank()) return actividad ?: "Ítem sin descripción"
            val corte = texto.split(Regex("""\s*\(|[.;]\s|\s+[—–-]\s+""")).first().trim().trimEnd('.', ',', ';', ':')
            val titulo = corte.ifBlank { texto }
            return if (titulo.length > 70) titulo.take(67).trimEnd() + "…" else titulo
        }

    /** Las tres fotos que pide COVINCA para un ítem: antes, durante y después. */
    val fotosCompletas: Boolean get() = fotosAntes > 0 && fotosDurante > 0 && fotosDespues > 0

    /**
     * Si se puede dar por levantado ahora mismo: con la foto del antes, la
     * del después y el metrado registrado (OBS-13). Lo mismo exige la base;
     * comprobarlo aquí evita que el capataz se entere del rechazo después.
     */
    val puedeLevantarse: Boolean
        get() = (!exigeEvidencia || (fotosAntes > 0 && fotosDespues > 0)) && metradoRegistrado > 0

    /** El estado dicho con palabras, como lo pide el consolidado (OBS-10). */
    val estadoLegible: String
        get() = when (status) {
            "pendiente" -> "Pendiente"
            "en_atencion" -> when {
                exigeEvidencia && (fotosAntes == 0 || fotosDespues == 0) -> "En ejecución · faltan fotos"
                metradoRegistrado <= 0 -> "En ejecución · falta el metrado"
                else -> "Pendiente de cierre"
            }
            "levantado" -> "Pendiente de validación COVINCA"
            "subsanado" -> "Subsanado · por validar"
            "observado" -> "Observado por COVINCA"
            "validado" -> "Conforme"
            else -> status
        }
}

/** El parte del día tal como lo devuelve la nube. */
@Serializable
data class ParteRemoto(
    val id: String,
    @SerialName("client_id") val clientId: String? = null,
    @SerialName("service_id") val servicioId: String,
    @SerialName("crew_id") val cuadrillaId: String? = null,
    @SerialName("work_date") val fecha: String,
    val status: String = "borrador",
    val weather: String? = null,
    val notes: String? = null,
    @SerialName("start_time") val horaInicio: String? = null,
    @SerialName("end_time") val horaFin: String? = null,
    val headcount: Int? = null,
    /** Lo que observó el supervisor, si lo devolvió. */
    @SerialName("review_notes") val observacion: String? = null,
)

/** El parte del día como está en la nube, para el Jefe (JEF-01). */
@Serializable
data class ParteDelJefe(
    val id: String,
    @SerialName("client_id") val clientId: String? = null,
    val status: String = "borrador",
    @SerialName("review_notes") val observacion: String? = null,
    @SerialName("reviewed_at") val revisadoEn: String? = null,
    val revisor: String? = null,
    @SerialName("publicacion_version") val versionPublicada: Int? = null,
    @SerialName("entries") val entradas: List<EntradaDelJefe> = emptyList(),
)

@Serializable
data class EntradaDelJefe(
    val id: String,
    @SerialName("client_id") val clientId: String,
    @SerialName("activity_id") val actividadId: String,
    @SerialName("activity_name") val actividad: String? = null,
    @SerialName("section_id") val tramoId: String? = null,
    @SerialName("section_name") val tramo: String? = null,
    @SerialName("prog_start_m") val progresivaInicio: Double? = null,
    @SerialName("prog_end_m") val progresivaFin: Double? = null,
    val side: String? = null,
    val quantity: Double? = null,
    @SerialName("unit") val unidad: String? = null,
    val observation: String? = null,
    val origen: String? = null,
    @SerialName("plan_item_id") val planItemId: String? = null,
    @SerialName("pci_item_id") val pciItemId: String? = null,
    @SerialName("pci_code") val pciCodigo: String? = null,
    val antes: Int = 0,
    val durante: Int = 0,
    val despues: Int = 0,
    val general: Int = 0,
) {
    val lado: String? get() = side
    val cantidad: Double? get() = quantity
    val observacion: String? get() = observation
}

/** Un PCI visto por la cuadrilla: cuántos ítems suyos tiene y cómo van. */
@Serializable
data class ResumenPci(
    @SerialName("pci_id") val pciId: String,
    val code: String,
    val title: String? = null,
    @SerialName("pci_status") val estado: String? = null,
    @SerialName("crew_id") val cuadrillaId: String? = null,
    val items: Int = 0,
    val pendientes: Int = 0,
    @SerialName("en_atencion") val enAtencion: Int = 0,
    @SerialName("por_validar") val porValidar: Int = 0,
    val observados: Int = 0,
    val conformes: Int = 0,
    val vencidos: Int = 0,
    val urgentes: Int = 0,
    @SerialName("proximo_vencimiento") val proximoVencimiento: String? = null,
    /** El supervisor puede pausar un PCI para la cuadrilla. */
    val activo: Boolean = true,
) {
    /** Lo que todavía depende de la cuadrilla. */
    val abiertos: Int get() = pendientes + enAtencion + observados
    val completado: Boolean get() = items > 0 && conformes == items
}


/** Una versión del reporte diario: enviado, observado o validado (CASO 14). */
@Serializable
data class VersionDelParte(
    val version: Int = 1,
    val accion: String,
    val nota: String? = null,
    val at: String,
    val por: String? = null,
    val actividades: Int? = null,
    @SerialName("metrado_total") val metradoTotal: Double? = null,
)
