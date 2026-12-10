package pe.servicon.sigov.datos

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.LocalDate
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Ronda 7 (R7-MR-05 y MR-02 C4): el día que el jefe eligió mirar, compartido
 * entre Mi Jornada y Programación. Antes, elegir el 23/11 en Mi Jornada
 * dejaba el aviso de la semana de hoy, Programación abría en hoy y, al
 * volver, la portada seguía con la semana anterior.
 *
 * Vive mientras la app está abierta. Si se eligió un día anterior y al otro
 * día se sigue con la app abierta, vuelve a hoy: lo de ayer no se queda
 * pegado como si fuera la jornada actual.
 */
@Singleton
class DiaElegido @Inject constructor() {
    private var fijadoEl: LocalDate = Peru.hoy()
    private val _dia = MutableStateFlow(Peru.hoy())
    val dia: StateFlow<LocalDate> = _dia.asStateFlow()

    /** El día vigente: el elegido, o hoy si se eligió en una jornada anterior. */
    fun actual(): LocalDate {
        val hoy = Peru.hoy()
        if (fijadoEl != hoy) {
            fijadoEl = hoy
            _dia.value = hoy
        }
        return _dia.value
    }

    fun fijar(dia: LocalDate) {
        fijadoEl = Peru.hoy()
        _dia.value = dia
    }
}
