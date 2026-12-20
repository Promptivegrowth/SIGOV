package pe.servicon.sigov.datos

import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.gotrue.SessionStatus
import io.github.jan.supabase.gotrue.SignOutScope
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.gotrue.providers.builtin.Email
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import io.github.jan.supabase.postgrest.rpc
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.SerialName
import kotlinx.serialization.encodeToString
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import pe.servicon.sigov.datos.local.CatalogoDao
import pe.servicon.sigov.datos.local.FilaCatalogo
import javax.inject.Inject
import javax.inject.Singleton

/** El usuario tal como lo necesita la aplicación de campo. */
@Serializable
data class Perfil(
    val id: String,
    @SerialName("full_name") val nombre: String,
    val email: String? = null,
    val role: String? = null,
    val position: String? = null,
)

/** El contrato en el que trabaja, con su cuadrilla si la lidera. */
@Serializable
data class Servicio(
    val id: String,
    val code: String,
    val name: String,
    @SerialName("client_name") val cliente: String? = null,
    @SerialName("contract_code") val contrato: String? = null,
)

@Serializable
data class Cuadrilla(
    val id: String,
    val code: String,
    val name: String,
    @SerialName("service_id") val servicioId: String,
    /** El subtramo al que pertenece: se precarga en el reporte diario. */
    @SerialName("section_id") val tramoId: String? = null,
    /** Número y sede con que la nombra la estructura documental COVINCA. */
    val numero: Int? = null,
    val sede: String? = null,
    /** El jefe y el subjefe, que comparten la cuenta de la cuadrilla. */
    @SerialName("jefe_nombre") val jefeNombre: String? = null,
    @SerialName("subjefe_nombre") val subjefeNombre: String? = null,
)

/**
 * Quién está usando la aplicación y a qué tiene acceso.
 *
 * La sesión la mantiene Supabase en el equipo; aquí se agrega lo que la
 * aplicación necesita saber además del correo: el nombre de la persona, su
 * rol y la cuadrilla que dirige.
 *
 * Y se agrega una cosa más, que en carretera resultó no ser un detalle:
 * **quién eres se recuerda aunque no haya señal**. Supabase renueva el
 * permiso de acceso cada hora contra su servidor; si en ese momento el
 * equipo está en una quebrada sin cobertura, la renovación falla y la
 * librería deja la sesión en «error de red», donde no hay usuario. La
 * aplicación leía eso como «nadie ha entrado» y mandaba al supervisor a la
 * pantalla de contraseña —contraseña que tampoco podía validar, porque no
 * había señal—. Pasó en campo: se salió el aplicativo en plena vía y la
 * cuadrilla se quedó sin poder registrar.
 *
 * Desde aquí, a quien entró se lo recuerda en el equipo. Si Supabase no
 * puede confirmar la sesión **y no hay conexión**, se lo da por dentro con
 * lo recordado: lo que ve son los datos que él mismo descargó y lo que
 * registre entra a la cola de envío como siempre. En cuanto vuelve la señal
 * manda el servidor: si dice que esa sesión ya no vale —contraseña
 * cambiada, cuenta dada de baja—, ahí sí se cierra y se olvida.
 */
@Singleton
class SesionRepositorio @Inject constructor(
    private val supabase: SupabaseClient,
    private val catalogo: CatalogoDao,
    private val conexion: Conexion,
    @ApplicationContext private val contextoApp: Context,
) {

    private val json = Json { ignoreUnknownKeys = true }
    val estado: StateFlow<SessionStatus> = supabase.auth.sessionStatus

    val autenticado: Flow<Boolean> = estado.map { it is SessionStatus.Authenticated }

    /** Lo que sobrevive a quedarse sin señal: quién entró la última vez. */
    private val recuerdo =
        contextoApp.getSharedPreferences("sesion", Context.MODE_PRIVATE)

    private var usuarioRecordado: String?
        get() = recuerdo.getString("usuario_id", null)
        set(v) {
            recuerdo.edit().apply {
                if (v == null) remove("usuario_id") else putString("usuario_id", v)
            }.apply()
            RecuerdoDeSesion.usuario = v
        }

    /**
     * Ronda 6 (TR-09): el servidor rechazó la sesión (venció y no se pudo
     * renovar). No es falta de permiso: la app lleva a «Entrar» con ese aviso
     * y, al reingresar con el mismo usuario, retoma su contrato.
     */
    private val _vencida = kotlinx.coroutines.flow.MutableStateFlow(recuerdo.getBoolean("vencida", false))
    val vencida: StateFlow<Boolean> = _vencida
    private fun marcarVencida(v: Boolean) {
        recuerdo.edit().putBoolean("vencida", v).apply()
        _vencida.value = v
    }

    /** Por qué no hay contrato, sin disfrazar una sesión vencida o la falta de señal de permiso. */
    suspend fun motivoSinContrato(): String = when {
        usuarioId() == null ->
            "Tu sesión venció. Vuelve a entrar con tu usuario: lo guardado en el teléfono no se pierde y se retoma tu contrato."
        !conexion.ahora() ->
            "Sin señal no se pudo confirmar tu contrato. Conéctate un momento y vuelve a intentarlo: no es un problema de permisos."
        else -> "Tu usuario no está asignado a ningún contrato. Pide al Administrador que te agregue en Gestión › Usuarios."
    }

    /** El contrato del usuario, o el motivo exacto por el que no se sabe. */
    suspend fun exigirServicio(): String = servicioId() ?: error(motivoSinContrato())

    init {
        // Antes de que nadie pregunte nada: lo que el equipo ya sabía.
        RecuerdoDeSesion.usuario = recuerdo.getString("usuario_id", null)
    }

    /** El correo de quien entró, para no hacérselo escribir de nuevo. */
    val correoRecordado: String? get() = recuerdo.getString("correo", null)

    /**
     * Espera a que Supabase termine de leer del equipo la sesión guardada y
     * responde si hay alguien dentro.
     *
     * Hace falta porque el estado de la sesión arranca en «no autenticado» y
     * recién después de cargar pasa a «autenticado»: preguntarle antes de
     * tiempo mandaba al capataz a la pantalla de contraseña aunque su sesión
     * estuviera guardada.
     */
    suspend fun haySesion(): Boolean = usuarioId() != null

    /**
     * Quién está dentro, esperando a que Supabase termine de leer del equipo
     * la sesión guardada.
     *
     * El estado arranca en «no autenticado» y solo después pasa a
     * «autenticado». Preguntar antes de tiempo devolvía null, y como null no
     * es un error, la pantalla se quedaba en blanco sin decir por qué: sin
     * nombre, sin cuadrilla y sin saldo, como si el usuario no tuviera nada
     * asignado. Toda consulta que dependa de quién eres pasa por aquí.
     *
     * Cuando Supabase no puede confirmar la sesión, decide la señal: con
     * conexión manda el servidor —si dice que no, es que no— y sin conexión
     * vale lo que el equipo recuerda.
     */
    suspend fun usuarioId(): String? {
        // Un tope a la espera. Leer la sesión del equipo es instantáneo; lo
        // que tarda es renovar el permiso contra el servidor, y con media
        // barra de señal esa renovación se reintenta sola durante casi un
        // minuto. Sin el tope, la pantalla de arranque se quedaba todo ese
        // rato diciendo «preparando tu jornada» sin explicar nada.
        withTimeoutOrNull(6_000) { supabase.auth.awaitInitialization() }

        supabase.auth.currentUserOrNull()?.id?.let { confirmado ->
            if (usuarioRecordado != confirmado) usuarioRecordado = confirmado
            return confirmado
        }

        val recordado = usuarioRecordado ?: return null

        // A alguien solo lo echa el servidor, con señal y habiendo contestado
        // que esa sesión ya no vale. Sin señal, o mientras la librería sigue
        // peleando por renovar el permiso, manda lo que el equipo recuerda.
        val rechazado = conexion.ahora() &&
            supabase.auth.sessionStatus.value is SessionStatus.NotAuthenticated
        if (!rechazado) return recordado

        olvidar()
        marcarVencida(true)
        return null
    }

    suspend fun entrar(correo: String, contrasena: String) {
        try {
            supabase.auth.signInWith(Email) {
                this.email = Usuario.correo(correo)
                this.password = contrasena
            }
        } catch (e: Exception) {
            // Historial de accesos: el servidor verifica el intento y bloquea tras 5 fallos en 15 minutos
            reportarAcceso(org.json.JSONObject().put("evento", "fallido").put("usuario", correo.trim()).put("password", contrasena)
                .put("plataforma", "android").put("dispositivo", dispositivo()), null)
            throw e
        }
        supabase.auth.currentUserOrNull()?.id?.let { usuarioRecordado = it }
        recuerdo.edit().putString("correo", correo.trim()).apply()
        marcarVencida(false)
        reportarAcceso(org.json.JSONObject().put("evento", "ingreso").put("plataforma", "android").put("dispositivo", dispositivo()),
            supabase.auth.currentSessionOrNull()?.accessToken)
        // El latido del equipo al entrar: el panel de sincronización lo ve desde el primer momento
        pe.servicon.sigov.datos.sync.pedirSincronizacion(contextoApp, ahora = true)
    }

    /** Las llaves de la sesión para abrir los módulos web dentro de la app (T9). */
    suspend fun llavesDeSesion(): Pair<String, String>? {
        withTimeoutOrNull(6_000) { supabase.auth.awaitInitialization() }
        val s = supabase.auth.currentSessionOrNull() ?: return null
        return s.accessToken to s.refreshToken
    }

    private fun dispositivo(): String =
        if (android.os.Build.FINGERPRINT.contains("generic") || android.os.Build.MODEL.contains("sdk", true)) "Android (emulador)"
        else "Android físico · " + android.os.Build.MODEL

    /** Anota el acceso en /api/accesos; si no hay señal, no bloquea el ingreso. */
    private suspend fun reportarAcceso(cuerpo: org.json.JSONObject, token: String?) = withContext(Dispatchers.IO) {
        runCatching {
            val c = java.net.URL(pe.servicon.sigov.BuildConfig.WEB_URL + "/api/accesos").openConnection() as java.net.HttpURLConnection
            c.requestMethod = "POST"; c.connectTimeout = 5000; c.readTimeout = 8000; c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            if (token != null) c.setRequestProperty("Authorization", "Bearer " + token)
            c.outputStream.use { it.write(cuerpo.toString().toByteArray()) }
            c.responseCode; c.disconnect()
        }
    }

    suspend fun salir() {
        reportarAcceso(org.json.JSONObject().put("evento", "salida").put("plataforma", "android").put("dispositivo", dispositivo()),
            supabase.auth.currentSessionOrNull()?.accessToken)
        olvidar()
        // Solo este celular: el jefe y el subjefe comparten la cuenta
        supabase.auth.signOut(SignOutScope.LOCAL)
        // La web interna tiene su propia sesión: también se borra, para que el
        // siguiente que entre en este celular no herede la anterior
        withContext(Dispatchers.Main) {
            runCatching {
                android.webkit.CookieManager.getInstance().removeAllCookies(null)
                android.webkit.WebStorage.getInstance().deleteAllData()
            }
        }
    }

    /**
     * Borra el recuerdo y la copia local de quién es.
     *
     * Se llama al salir a propósito y cuando el servidor rechaza la sesión.
     * No se llama por un fallo de red: eso es justo lo que se quiere evitar.
     */
    private suspend fun olvidar() {
        val quien = usuarioRecordado ?: return
        usuarioRecordado = null
        // El correo se queda: no es un secreto y ahorra escribirlo con
        // guantes a las seis de la mañana.
        runCatching {
            listOf("mi_perfil", "mi_supervisor", "mi_cuadrilla").forEach {
                catalogo.borrarTabla(it, null)
            }
        }
    }

    /**
     * Los datos de la persona que entró, leídos de la misma tabla que la web.
     *
     * Quedan copiados en el equipo: quién eres y qué cuadrilla diriges no
     * cambia de un día para otro, y sin esa copia toda la aplicación se caía
     * al entrar a una zona sin señal.
     */
    suspend fun perfil(): Perfil? = recordando("mi_perfil") {
        val usuario = usuarioId() ?: return@recordando null
        supabase.postgrest
            .from("profiles")
            .select { filter { eq("id", usuario) } }
            .decodeSingleOrNull<Perfil>()
    }

    /**
     * El supervisor de la cuadrilla (OBS-33): el que tiene asignado en
     * `crews.supervisor_id`. Si la cuadrilla todavía no tiene uno, el
     * supervisor del contrato.
     */
    suspend fun supervisor(servicioId: String, cuadrillaId: String? = null): String? = recordando("mi_supervisor") {
        val asignado = cuadrillaId?.let { id ->
            runCatching {
                supabase.postgrest.from("crews")
                    .select(Columns.raw("supervisor_id")) { filter { eq("id", id) } }
                    .decodeList<JsonObject>()
                    .firstOrNull()?.get("supervisor_id")?.jsonPrimitive?.contentOrNull
            }.getOrNull()
        }
        supabase.postgrest
            .from("service_members")
            .select(Columns.raw("profiles(full_name)")) {
                filter {
                    eq("service_id", servicioId)
                    if (asignado != null) eq("profile_id", asignado) else eq("role", "supervisor")
                }
                limit(1)
            }
            .decodeList<JsonObject>()
            .firstOrNull()
            ?.get("profiles")
            ?.jsonObject?.get("full_name")?.jsonPrimitive?.contentOrNull
    }

    /**
     * El contrato del usuario: el de su cuadrilla, o el primero en que es
     * miembro. El supervisor y SSOMA no lideran cuadrilla y registran
     * observaciones e inspecciones desde el campo (matriz, 14/11).
     */
    suspend fun servicioId(): String? = cuadrilla()?.servicioId ?: recordando("mi_servicio") {
        val usuario = usuarioId() ?: return@recordando null
        supabase.postgrest
            .from("service_members")
            .select(Columns.list("service_id")) {
                filter { eq("profile_id", usuario) }
                limit(1)
            }
            .decodeList<JsonObject>()
            .firstOrNull()
            ?.get("service_id")?.jsonPrimitive?.contentOrNull
    }

    /** La cuadrilla que lidera, que es la que va a registrar trabajo. */
    suspend fun cuadrilla(): Cuadrilla? = recordando("mi_cuadrilla") {
        val usuario = usuarioId() ?: return@recordando null
        supabase.postgrest
            .from("crews")
            .select { filter { eq("leader_id", usuario) } }
            .decodeList<Cuadrilla>()
            .firstOrNull()
    }

    /**
     * Lo que el rol tiene habilitado en el contrato según Roles y permisos
     * (rpc mis_permisos, 0159): módulo → acciones. Sin señal, lo último que
     * se supo; sin dato, nada se bloquea aquí (el servidor decide).
     */
    suspend fun misPermisos(): Map<String, List<String>>? = recordando("mis_permisos") {
        val servicio = servicioId() ?: return@recordando null
        val o = supabase.postgrest.rpc("mis_permisos", buildJsonObject { put("p_service", servicio) }).decodeAs<JsonObject>()
        o.mapValues { (_, v) -> (v as? kotlinx.serialization.json.JsonArray)?.map { it.jsonPrimitive.content } ?: emptyList() }
    }

    /**
     * Formatos del día que el contrato exige con al menos un adjunto para
     * enviar el reporte (Configuración › Evidencias; rpc reglas_adjuntos).
     * Sin señal, lo último que se supo; sin dato, los tres de la guía.
     */
    suspend fun adjuntosRequeridos(): List<String> = recordando("adjuntos_requeridos") {
        val servicio = servicioId() ?: return@recordando null
        supabase.postgrest.rpc("reglas_adjuntos", buildJsonObject { put("p_service", servicio) }).decodeAs<List<String>>()
    } ?: listOf("ats", "charla", "checklist_vehicular")

    /** ¿El Administrador dejó habilitada esta acción para el rol? */
    suspend fun puede(modulo: String, accion: String): Boolean {
        val p = misPermisos() ?: return true
        val lista = p[modulo] ?: return !p.containsKey(modulo)
        return accion in lista
    }

    /**
     * Pregunta a la nube y guarda la respuesta; si no hay red, responde con
     * lo último que se guardó.
     */
    private suspend inline fun <reified T> recordando(
        clave: String,
        bajar: suspend () -> T?,
    ): T? {
        val usuario = usuarioId() ?: return null
        val fresco = runCatching { bajar() }.getOrNull()
        if (fresco != null) {
            catalogo.guardar(
                listOf(
                    FilaCatalogo(
                        tabla = clave,
                        id = usuario,
                        servicioId = null,
                        datos = json.encodeToString<T>(fresco),
                    )
                )
            )
            return fresco
        }
        return catalogo.de(clave, null)
            .firstOrNull { it.id == usuario }
            ?.let { runCatching { json.decodeFromString<T>(it.datos) }.getOrNull() }
    }
}

/**
 * Quién entró la última vez, al alcance de la extensión de abajo.
 *
 * `usuarioActual()` es una extensión del cliente de Supabase y no puede
 * inyectarse nada, pero necesita el mismo respaldo que el repositorio: sin
 * señal, quién eres lo dice el equipo. El repositorio —que sí es único y se
 * crea al arrancar— mantiene este valor al día desde las preferencias.
 */
internal object RecuerdoDeSesion {
    @Volatile var usuario: String? = null
}

/**
 * El identificador de quien está usando la aplicación, esperando a que
 * Supabase termine de cargar la sesión guardada en el equipo.
 *
 * Existe como extensión y no solo dentro del repositorio porque media
 * docena de repositorios lo necesitan para firmar lo que registran. Sin la
 * espera, un registro hecho en los primeros segundos tras abrir la app
 * llegaba a la nube sin autor: nadie sabía quién lo había anotado.
 *
 * Y sin el respaldo pasaba lo mismo cuatro horas después, en la quebrada:
 * caducado el permiso de acceso y sin señal para renovarlo, `currentUser`
 * se queda en nada y el parte del día entero entraba a la cola sin firmar.
 * Los registros de campo se hacen justo donde no hay cobertura; el autor no
 * puede depender de ella.
 */
suspend fun SupabaseClient.usuarioActual(): String? {
    auth.awaitInitialization()
    return auth.currentUserOrNull()?.id ?: RecuerdoDeSesion.usuario
}
