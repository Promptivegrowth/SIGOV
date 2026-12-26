'use client'

import { usePuede } from '@/lib/permisos'
import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  Upload, FileSpreadsheet, ArrowRight, CircleCheck, TriangleAlert,
  Download, X, ArrowLeft, Database, Sparkles, CircleX, History, FileText, RefreshCw, ExternalLink, CalendarClock, ListChecks, Eye,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { tomarArchivo } from '@/lib/traspaso-archivo'
import { useSession } from '@/lib/hooks/use-session'
import { PageHeader, PageBody } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Persona } from '@/components/shared/celdas'
import { StatCard, StatStrip } from '@/components/shared/stat-card'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/primitives'
import { EmptyState } from '@/components/shared/misc'
import {
  IMPORT_KINDS, autoMap, coerce, normKey, filaDeEncabezados,
  type ImportKind, type RowIssue,
  actividadSugerida,
} from '@/lib/import-schemas'
import { cn, fmtDate, fmtNumber, fmtProgresiva, fmtRelative, toISODate } from '@/lib/utils'
import { toast } from 'sonner'
import Link from 'next/link'
import { usePlazosPci, etiquetaPlazo } from '@/lib/hooks/use-plazos-pci'
import { SINONIMOS_DE_LADO, ladoDesdeTexto, etiquetaDeLado } from '@/lib/lados'
import { pciDelNombre, numeroDePci } from '@/lib/oficio-plazos'
import { mensajeAmigable } from '@/lib/errores'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { FormularioPlazos, faltaEnPlazos, guardarPlazos, type ValorPlazos, type PlazoItems } from '@/components/pci/configurar-plazos'

/** «Detectar el PCI desde la columna del Excel» en vez de elegir uno. */
const PCI_DESDE_EXCEL = '__excel__'
// Pedido de Elvis (30/11): el control del PCI no trae columna de número; se crea uno nuevo con el número escrito
const PCI_NUEVO = '__nuevo__'

type Step = 'tipo' | 'archivo' | 'mapeo' | 'validacion' | 'resultado'

export function ImportarClient() {
  const { service, profile, role } = useSession()
  const params = useSearchParams()
  const qc = useQueryClient()
  const sb = React.useMemo(() => createClient(), [])
  // Roles y permisos: «Importar» del módulo de destino (el servidor lo vuelve a exigir)
  const puede = usePuede()
  const importable = (k: string) => k === 'actividades' ? role === 'admin' : puede(k as any, 'importar')

  const initialKind = (params.get('kind') as ImportKind['key']) || null
  const [kind, setKind] = React.useState<ImportKind['key'] | null>(initialKind)
  const [step, setStep] = React.useState<Step>(initialKind ? 'archivo' : 'tipo')
  const [file, setFile] = React.useState<File | null>(null)
  const [headers, setHeaders] = React.useState<string[]>([])
  const [rows, setRows] = React.useState<any[]>([])
  const [mapping, setMapping] = React.useState<Record<string, string>>({})
  const [issues, setIssues] = React.useState<RowIssue[]>([])
  // Lo que entra igual, pero conviene revisar (el encargado que no es de ninguna cuadrilla)
  const [avisos, setAvisos] = React.useState<RowIssue[]>([])
  // Ronda 7 (R7-PCI-04): conciliación por plazo de lo leído en el Excel (válido o no)
  const [leidosPorPlazo, setLeidosPorPlazo] = React.useState<Map<number, number>>(new Map())
  // La fila del Excel donde están los encabezados (0 = la primera)
  const [filaEncabezado, setFilaEncabezado] = React.useState(0)
  const [valid, setValid] = React.useState<any[]>([])
  const [importing, setImporting] = React.useState(false)
  const [result, setResult] = React.useState<any>(null)
  const [pciId, setPciId] = React.useState<string>('')
  const [codigoNuevo, setCodigoNuevo] = React.useState('')
  // Ronda 6 (PCI-02): el número que propone el nombre del archivo y si la persona lo cambió a mano
  const [codigoEditado, setCodigoEditado] = React.useState(false)
  const [numeroDelArchivo, setNumeroDelArchivo] = React.useState<string | null>(null)
  const [discrepanciaOk, setDiscrepanciaOk] = React.useState(false)
  const sugerirCodigo = (num: string) => `PCI-${new Date().getFullYear()}-${num.padStart(3, '0')}`
  // Las filas llevan su número de PCI: el de la columna o el del PCI nuevo
  const usaCodigo = pciId === PCI_DESDE_EXCEL || pciId === PCI_NUEVO
  const { plazos } = usePlazosPci()

  const schema = kind ? IMPORT_KINDS[kind] : null
  // W2 (cambio aprobado el 19/12/2026): llegó desde «Nuevo PCI» con el N.º y el Excel
  const nuevoDeLista = kind === 'pci' ? params.get('nuevo') : null

  // ── Paso «Plazos» (maquetas 06/07): fechas oficiales del oficio o cálculo ──
  const [valorPlazos, setValorPlazos] = React.useState<ValorPlazos>({
    modo: 'oficiales', fechas: {}, fechaBase: toISODate(new Date()), contrastado: false, motivo: '',
  })
  const [cambiarPlazos, setCambiarPlazos] = React.useState(true)
  // Asistente PCI en 3 pasos (06/07): Archivo · Plazos · Vista previa
  const [oficio, setOficio] = React.useState<File | null>(null)
  const [subpaso, setSubpaso] = React.useState<'plazos' | 'vista'>('plazos')
  const [verErrores, setVerErrores] = React.useState(false)
  React.useEffect(() => { if (step === 'validacion') setSubpaso('plazos') }, [step])

  // ── Catálogos para resolver lookups ───────────────────────────────────
  const lookups = useQuery({
    queryKey: ['import-lookups', service.id],
    queryFn: async () => {
      const [acts, secs, crews, units, types, sectores] = await Promise.all([
        sb.from('activities_catalog').select('id, code, name').eq('service_id', service.id).is('deleted_at', null),
        sb.from('road_sections').select('id, code, name').eq('service_id', service.id).is('deleted_at', null),
        sb.from('crews').select('id, code, name, jefe_nombre, subjefe_nombre').eq('service_id', service.id).is('deleted_at', null),
        sb.from('units').select('id, code, symbol'),
        sb.from('asset_types').select('id, code, name'),
        // El control del PCI nombra el sector (2.1, 2.2…): su tramo
        sb.from('service_sectors').select('code, section_id, folder').eq('service_id', service.id),
      ])
      const toMap = (arr: any[], keys: string[]) => {
        const m = new Map<string, string>()
        for (const r of arr ?? []) for (const k of keys) if (r[k]) m.set(normKey(String(r[k])), r.id)
        return m
      }
      return {
        activity: toMap(acts.data ?? [], ['code', 'name']),
        section: new Map([
          ...(sectores.data ?? []).filter((x: any) => x.code && x.section_id)
            .map((x: any) => [normKey(String(x.code)), x.section_id] as [string, string]),
          // El sector también por su nombre: «LA OREJA» es el sector OA
          // (carpeta SECTOR_OBRA_ADICIONAL_LA_OREJA_0+000_1+380)
          ...(sectores.data ?? []).filter((x: any) => x.folder && x.section_id).flatMap((x: any) => {
            const nombre = String(x.folder).replace(/^SECTOR_/i, '').replace(/_\d+\+\d+_\d+\+\d+$/, '')
            return [nombre, nombre.replace(/^OBRA_ADICIONAL_/i, '')].filter((n) => !/^\d+(\.\d+)?$/.test(n))
              .map((n) => [normKey(n.replace(/_/g, ' ')), x.section_id] as [string, string])
          }),
          ...toMap(secs.data ?? [], ['code', 'name']),
        ]),
        // La cuadrilla por código, nombre o el nombre de su jefe o subjefe
        // (ENCARGADO del PCI: Augusto es el subjefe de la de José Ramos)
        crew: new Map([
          ...(crews.data ?? []).flatMap((c: any) => [c.jefe_nombre, c.subjefe_nombre].filter(Boolean).flatMap((nombre: string) => [
            [normKey(nombre), c.id] as [string, string],
            [normKey(String(nombre).trim().split(/\s+/)[0]), c.id] as [string, string],
          ])),
          ...toMap(crews.data ?? [], ['code', 'name']),
        ]),
        unit: toMap(units.data ?? [], ['code', 'symbol']),
        asset_type: toMap(types.data ?? [], ['code', 'name']),
        condition: new Map(
          ['bueno', 'regular', 'malo', 'critico', 'no_evaluado'].map((c) => [normKey(c), c])
        ),
        side: new Map<string, string>(SINONIMOS_DE_LADO),
        // Ronda 6 (PCI-04): rótulos legibles para la vista previa (no los id internos)
        etiquetas: {
          activity: new Map<string, string>((acts.data ?? []).map((a: any) => [a.id, `${a.code} · ${a.name}`])),
          section: new Map<string, string>((secs.data ?? []).map((x: any) => [x.id, x.code])),
          crew: new Map<string, string>((crews.data ?? []).map((c: any) => [c.id, c.code])),
        },
      }
    },
    staleTime: 5 * 60_000,
  })

  const pcis = useQuery({
    queryKey: ['pcis-select', service.id],
    enabled: kind === 'pci',
    queryFn: async () => {
      const { data } = await sb
        .from('pcis')
        .select('id, code, title, notified_on, received_on, default_days, published_at, plazos_version, document_path')
        .eq('service_id', service.id)
        .is('deleted_at', null)
        .order('notified_on', { ascending: false })
      return data ?? []
    },
  })

  const history = useQuery({
    queryKey: ['import-history', service.id],
    queryFn: async () => {
      const { data } = await sb
        .from('import_batches')
        .select('*')
        .eq('service_id', service.id)
        .order('created_at', { ascending: false })
        .limit(8)
      return data ?? []
    },
  })

  // ── Lectura del archivo ───────────────────────────────────────────────
  const readFile = async (f: File) => {
    setFile(f)
    // «PCI 65.xlsx» → PCI-2026-065 para el PCI nuevo (se puede corregir).
    // Ronda 6 (PCI-02): al cambiar de archivo la sugerencia cambia con él;
    // un número escrito a mano se conserva, pero se advierte si no coincide.
    const num = pciDelNombre(f.name)
    setNumeroDelArchivo(num); setDiscrepanciaOk(false)
    if (!codigoEditado) setCodigoNuevo(num ? sugerirCodigo(num) : '')
    const XLSX = await import('xlsx')
    const buf = await f.arrayBuffer()
    const wb = XLSX.read(buf, { cellDates: false })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    // Los encabezados no siempre están en la primera fila
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true })
    const desde = schema ? filaDeEncabezados(matriz, schema.fields) : 0
    const json = XLSX.utils.sheet_to_json<any>(sheet, { defval: '', raw: true, range: desde })
    setFilaEncabezado(desde)
    if (!json.length) {
      toast.error('La hoja está vacía')
      return
    }
    const hs = Object.keys(json[0])
    setHeaders(hs)
    setRows(json)
    setMapping(autoMap(hs, schema!.fields))
    setStep('mapeo')
    toast.success(`${json.length} filas leídas de "${wb.SheetNames[0]}"`)
  }

  // ── Validación fila a fila ────────────────────────────────────────────
  const validate = () => {
    if (!schema || !lookups.data) return
    const problems: RowIssue[] = []
    const advertencias: RowIssue[] = []
    const ok: any[] = []
    // El número de fila tal como se ve en el Excel
    const filaExcel = (i: number) => i + filaEncabezado + 2
    // Un PCI no puede traer dos veces el mismo ítem (el PCI 55 trae el 607 dos veces)
    const itemsVistos = new Map<string, number>()
    const porPlazo = new Map<number, number>()

    rows.forEach((raw, i) => {
      const out: any = {}
      let rowOk = true
      for (const f of schema.fields) {
        const col = mapping[f.key]
        const cell = col ? raw[col] : null
        // «Vacío es error» solo cuando la columna existe en el Excel (CP-08)
        const { value, error, aviso } = coerce(cell, col ? f : { ...f, vacioError: undefined }, lookups.data as any)
        if (error) {
          problems.push({ row: filaExcel(i), field: f.label, message: error })
          rowOk = false
        }
        if (aviso) advertencias.push({ row: filaExcel(i), field: f.label, message: aviso })
        out[f.key] = value
      }
      // El ENCARGADO tal cual (Augusto, José Ramos…): la cuadrilla no dice
      // si el ítem lo ejecutó el jefe o el subjefe (Elvis, 12/11)
      if (schema.key === 'pci' && mapping.crew_code) out.encargado = String(raw[mapping.crew_code] ?? '').trim() || null
      // Sin columna de lado, el control del PCI lo escribe en el defecto
      // («Fisuras (L.I.)») o en la observación («L.D. MENSAJE SUCIO»).
      // Ronda 6 (PCI-04): solo si es inequívoco; si se contradicen, se pide revisar.
      if (schema.key === 'pci' && !out.side) {
        const enDefecto = ladoDesdeTexto(out.description)
        const enObs = ladoDesdeTexto(out.notes)
        if (enDefecto && enObs && enDefecto !== enObs) {
          advertencias.push({ row: filaExcel(i), field: 'Lado', message: `El defecto dice ${etiquetaDeLado(enDefecto)} y la observación ${etiquetaDeLado(enObs)}: queda sin lado, elígelo en la ficha` })
        } else out.side = enDefecto ?? enObs
      }
      // El sector tal como lo escribe el Excel (3.3, LA OREJA), para mostrarlo legible
      if (schema.key === 'pci' && mapping.section_code) out._sector = String(raw[mapping.section_code] ?? '').trim() || null
      // «Hasta Km» abreviado: «734» al lado de «1186732» es 1186+734 (control del PCI 65)
      if (schema.key === 'pci' && out.prog_start_m != null && out.prog_end_m != null && out.prog_end_m < out.prog_start_m && out.prog_end_m < 1000) {
        const completo = Math.floor(out.prog_start_m / 1000) * 1000 + out.prog_end_m
        if (completo >= out.prog_start_m) {
          advertencias.push({ row: filaExcel(i), field: 'Progresiva fin', message: `«${raw[mapping.prog_end_m]}» se leyó como ${fmtProgresiva(completo)} (mismo kilómetro que el inicio)` })
          out.prog_end_m = completo
        }
      }
      if (schema.key === 'pci' && out.prog_start_m != null && out.prog_end_m != null && out.prog_end_m < out.prog_start_m) {
        problems.push({ row: filaExcel(i), field: 'Progresiva fin', message: `Termina (${fmtProgresiva(out.prog_end_m)}) antes de empezar (${fmtProgresiva(out.prog_start_m)})` })
        rowOk = false
      }
      // Sin columna de actividad: se sugiere por el defecto (SP/SR/SI de la observación)
      if (schema.key === 'pci' && !out.activity_code) {
        const cod = actividadSugerida(out.description, out.notes)
        const id = cod ? (lookups.data as any).activity.get(normKey(cod)) : null
        if (id) {
          out.activity_code = id
          advertencias.push({ row: filaExcel(i), field: 'Actividad', message: `Sugerida por el defecto: ${cod} (revísala en la ficha si no corresponde)` })
        }
      }
      if (schema.key === 'pci' && out.item_number != null) {
        const clave = `${String(out.pci_code ?? '').trim()}|${out.item_number}`
        const antes = itemsVistos.get(clave)
        if (antes != null) {
          problems.push({
            row: filaExcel(i),
            field: 'N.º de ítem',
            message: `El ítem ${out.item_number} ya está en la fila ${antes}: corrige el número en el Excel`,
          })
          rowOk = false
        } else itemsVistos.set(clave, filaExcel(i))
      }
      // OBS-08: el plazo es de la lista cerrada del contrato (las carpetas de COVINCA)
      if (schema.key === 'pci' && out.term_days != null && !plazos.includes(Number(out.term_days))) {
        problems.push({
          row: filaExcel(i),
          field: 'Plazo (días)',
          message: `${out.term_days} días no es un plazo del contrato (${plazos.map(etiquetaPlazo).join(', ')})`,
        })
        rowOk = false
      }
      if (schema.key === 'pci' && pciId === PCI_NUEVO) out.pci_code = codigoNuevo.trim() || null
      if (schema.key === 'pci' && out.longitud_km != null) out.longitud_km = Math.round(Number(out.longitud_km) * 1000) / 1000
      // Ronda 7 (R7-PCI-04): la longitud se contrasta con las progresivas sin perder la fila.
      // Punto (inicio = fin): 0.000 km es válido. Tramo sin longitud, con 0 o que no cuadra:
      // entra «Por revisar» con su número de ítem y el motivo; nunca se inventa ni se descarta.
      if (schema.key === 'pci' && mapping.longitud_km && out.prog_start_m != null) {
        const fin = out.prog_end_m ?? out.prog_start_m
        const esperado = Math.round(Math.abs(fin - out.prog_start_m)) / 1000
        const lon = out.longitud_km
        let motivo: string | null = null
        if (esperado === 0) {
          if (lon != null && lon > 0) motivo = `Ítem puntual (${fmtProgresiva(out.prog_start_m)}) con longitud ${lon.toFixed(3)} km: revisa si el fin es correcto`
        } else if (lon == null || lon === 0) {
          motivo = `Tramo de ${fmtProgresiva(out.prog_start_m)} a ${fmtProgresiva(fin)} (${esperado.toFixed(3)} km) ${lon == null ? 'sin longitud' : 'con longitud 0'}: complétala en la ficha`
        } else if (Math.abs(lon - esperado) > 0.0015) {
          motivo = `La longitud ${lon.toFixed(3)} km no cuadra con las progresivas (${esperado.toFixed(3)} km)`
        }
        if (motivo) {
          out._porRevisar = motivo
          advertencias.push({ row: filaExcel(i), field: 'Longitud (km)', message: motivo })
        }
      }
      if (schema.key === 'pci' && usaCodigo && !out.pci_code) {
        problems.push({ row: filaExcel(i), field: 'N.º de PCI', message: 'Falta el número de PCI de la fila' })
        rowOk = false
      }
      if (schema.key === 'pci' && out.term_days != null) porPlazo.set(Number(out.term_days), (porPlazo.get(Number(out.term_days)) ?? 0) + 1)
      if (rowOk) ok.push(out)
    })

    setLeidosPorPlazo(porPlazo)
    setIssues(problems)
    setAvisos(advertencias)
    setValid(ok)
    setStep('validacion')
  }

  // ── CASO 4: si el PCI ya existe, se dice qué hay y se decide ──────────
  // Nunca se duplica en silencio: cancelar, importar solo los ítems nuevos
  // (se omiten los repetidos) o, con confirmación, actualizar también los
  // existentes (solo lo que describe el Excel: estado, fotos y cuadrilla
  // asignada no se tocan).
  const [analisisPci, setAnalisisPci] = React.useState<null | { pcis: { code: string; existe: boolean; repetidos: number; nuevos: number }[] }>(null)
  const prepararImportacion = async () => {
    if (!schema) return
    if (schema.key !== 'pci') { void runImport('todo'); return }
    setImporting(true)
    const codigos = usaCodigo
      ? [...new Set(valid.map((v) => String(v.pci_code).trim()))]
      : [(pcis.data ?? []).find((p: any) => p.id === pciId)?.code].filter(Boolean)
    const filas: { code: string; existe: boolean; repetidos: number; nuevos: number }[] = []
    for (const code of codigos) {
      const pci = (pcis.data ?? []).find((p: any) => normKey(p.code) === normKey(String(code)))
      const delPci = usaCodigo ? valid.filter((v) => String(v.pci_code).trim() === code) : valid
      const existentes = pci ? await numerosDeItemExistentes(sb, pci.id).catch(() => new Set<number>()) : new Set<number>()
      const repetidos = delPci.filter((v) => existentes.has(Number(v.item_number))).length
      filas.push({ code: String(code), existe: !!pci, repetidos, nuevos: delPci.length - repetidos })
    }
    setImporting(false)
    if (filas.some((x) => x.existe && x.repetidos > 0)) setAnalisisPci({ pcis: filas })
    else void runImport('todo')
  }

  // ── Importación transaccional ─────────────────────────────────────────
  const runImport = async (accion: 'todo' | 'solo_nuevos' | 'actualizar') => {
    if (!schema) return
    setAnalisisPci(null)
    setImporting(true)

    const batch = await sb
      .from('import_batches')
      .insert({
        service_id: service.id,
        kind: schema.key,
        file_name: file?.name ?? null,
        total_rows: rows.length,
        ok_rows: 0,
        error_rows: issues.length,
        status: 'procesando',
        mapping,
        errors: issues.slice(0, 200) as any,
        created_by: profile.id,
        // Trazabilidad de la importación (4.º entregable): quién y con qué rol,
        // cuántos registros válidos, rechazados y con advertencias, qué se decidió
        rol: role,
        valid_rows: valid.length,
        warning_rows: avisos.length,
        accion,
      })
      .select('id')
      .single()

    let inserted = 0
    let updated = 0
    let failed = 0
    let duplicados = 0
    const errors: any[] = []

    const pcisTocados: { id: string; code: string; nuevo: boolean; publicado: boolean }[] = []
    try {
      // OBS-07: cada fila va al PCI elegido o al de su columna «N.º de PCI»;
      // el PCI que no existe se crea como borrador con la fecha de recepción.
      const destinoDe = new Map<any, any>()
      if (schema.key === 'pci') {
        if (usaCodigo) {
          const codigos = [...new Set(valid.map((v) => String(v.pci_code).trim()))]
          for (const code of codigos) {
            let pci = (pcis.data ?? []).find((p: any) => normKey(p.code) === normKey(code))
            const nuevo = !pci
            if (!pci) {
              const primera = valid.find((v) => String(v.pci_code).trim() === code)
              const recibido = primera?.received_on ?? toISODate(new Date())
              const { data, error } = await sb.from('pcis').insert({
                service_id: service.id,
                code,
                title: /^pci/i.test(code) ? code : `PCI ${code}`,
                notified_on: recibido,
                received_on: recibido,
                default_days: plazos.includes(7) ? 7 : plazos[plazos.length - 1],
                status: 'abierto',
                created_by: profile.id,
              }).select('id, code, title, notified_on, received_on, default_days, published_at, plazos_version, document_path').single()
              if (error) throw new Error(`No se pudo crear el PCI ${code}: ${error.message}`)
              pci = data
            }
            pcisTocados.push({ id: pci.id, code: pci.code, nuevo, publicado: !!pci.published_at })
            for (const v of valid) if (String(v.pci_code).trim() === code) destinoDe.set(v, pci)
          }
        } else {
          const pci = (pcis.data ?? []).find((p: any) => p.id === pciId)
          if (pci) pcisTocados.push({ id: pci.id, code: pci.code, nuevo: false, publicado: !!pci.published_at })
          for (const v of valid) destinoDe.set(v, pci)
        }
      }
      const payload = valid.map((v) => buildRow(schema.key, v, service.id, profile.id, destinoDe.get(v)))
      // El ítem sabe de qué importación salió (historial del ítem, CASO 45)
      if (schema.key === 'pci' && batch.data?.id) for (const r of payload) r.import_batch_id = batch.data.id

      // Tandas a escribir. Lo normal es una sola (upsert de todo). El PCI va
      // aparte: volver a subir el mismo Excel no puede devolver a «pendiente»
      // lo que la cuadrilla ya atendió, levantó o le validaron (OBS-07).
      type Tanda = {
        filas: any[]
        opciones: { onConflict: string; ignoreDuplicates?: boolean; defaultToNull?: boolean }
        nuevas: boolean
      }
      const tandas: Tanda[] = []

      if (schema.key === 'pci') for (const destino of pcisTocados) {
        const delPci = payload.filter((r) => r.pci_id === destino.id)
        const existentes = await numerosDeItemExistentes(sb, destino.id)
        const nuevos = delPci.filter((r) => !existentes.has(r.item_number))
        duplicados += delPci.length - nuevos.length
        // Del ítem que ya existe solo se refresca lo que describe el Excel, y
        // solo las columnas que se mapearon: una columna sin asignar no borra
        // lo que ya había. Estado, plazo, vencimiento, cuadrilla, fechas de
        // cierre y validación y evidencias no se tocan.
        const descriptivas = PCI_DESCRIPTIVOS.filter(
          (d) => d.campo === 'description' || mapping[d.origen]
        )
        const viejos = delPci
          .filter((r) => existentes.has(r.item_number))
          .map((r) => {
            // Las NOT NULL viajan igual: Postgres valida la fila propuesta
            // antes de ver que choca con la existente.
            const fila: any = { service_id: r.service_id, pci_id: r.pci_id, item_number: r.item_number }
            for (const d of descriptivas) fila[d.campo] = r[d.campo]
            return fila
          })
        // ignoreDuplicates: si alguien creó el mismo ítem entre la lectura y
        // la escritura, se respeta el suyo en vez de pisarle el estado.
        tandas.push({ filas: nuevos, opciones: { onConflict: 'pci_id,item_number', ignoreDuplicates: true }, nuevas: true })
        // defaultToNull=false: lo que no va en la fila no se escribe como NULL.
        // Los repetidos solo se actualizan si se eligió y confirmó (CASO 4)
        if (accion !== 'solo_nuevos') {
          tandas.push({ filas: viejos.map(({ import_batch_id: _x, ...r }) => r), opciones: { onConflict: 'pci_id,item_number', defaultToNull: false }, nuevas: false })
        }
        // La cuadrilla del Excel solo se pone a los ítems que no tenían una:
        // reimportar no le quita el trabajo a la cuadrilla que ya lo atiende.
        if (mapping.crew_code && accion !== 'solo_nuevos') {
          const porCuadrilla = new Map<string, number[]>()
          for (const r of delPci) {
            if (!existentes.has(r.item_number) || !r.assigned_crew_id) continue
            porCuadrilla.set(r.assigned_crew_id, [...(porCuadrilla.get(r.assigned_crew_id) ?? []), r.item_number])
          }
          for (const [crew, numeros] of porCuadrilla) {
            const { error } = await sb.from('pci_items').update({ assigned_crew_id: crew })
              .eq('pci_id', destino.id).in('item_number', numeros).is('assigned_crew_id', null)
            if (error) errors.push({ error: `Cuadrilla de ${destino.code}: ${error.message}` })
          }
        }
      } else {
        tandas.push({ filas: payload, opciones: { onConflict: onConflictFor(schema.key) }, nuevas: true })
      }

      // Lotes de 200 para no exceder el límite del request
      let lote = 0
      for (const t of tandas) {
        for (let i = 0; i < t.filas.length; i += 200) {
          lote++
          const chunk = t.filas.slice(i, i + 200)
          const { error, count } = await sb
            .from(schema.table as any)
            .upsert(chunk, { ...t.opciones, count: 'exact' })
          if (error) {
            failed += chunk.length
            errors.push({ lote, error: error.message })
          } else if (t.nuevas) {
            inserted += count ?? chunk.length
          } else {
            updated += count ?? chunk.length
          }
        }
      }
      // El oficio queda con el PCI (Documentos del ítem · Oficio)
      if (oficio && pcisTocados.length === 1 && !failed) {
        try {
          const limpio = oficio.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_')
          const ruta = `${service.id}/pci/${pcisTocados[0].id}/oficio_${Date.now()}_${limpio}`
          const up = await sb.storage.from('documentos').upload(ruta, oficio, { contentType: oficio.type || 'application/pdf' })
          if (up.error) throw up.error
          const { error: e2 } = await sb.from('pcis').update({ document_path: ruta }).eq('id', pcisTocados[0].id)
          if (e2) throw e2
        } catch (e: any) {
          errors.push({ error: `Oficio: ${mensajeAmigable(e)}` })
          toast.error('Los ítems se importaron, pero el oficio no se guardó', { description: mensajeAmigable(e) })
        }
      }
      // Plazos del oficio (o calculados) sobre el PCI destino, como versión
      if (aplicaPlazos && pcisTocados.length === 1 && !failed) {
        try {
          const x = await guardarPlazos(sb, pcisTocados[0].id, valorPlazos)
          toast.success(`Plazos ${valorPlazos.modo === 'oficiales' ? 'oficiales' : 'calculados'} guardados (v${x.version})`)
        } catch (e: any) {
          errors.push({ error: `Plazos: ${mensajeAmigable(e)}` })
          toast.error('Los ítems se importaron, pero los plazos no se guardaron', { description: mensajeAmigable(e) })
        }
      }
    } catch (e: any) {
      // Fallo antes o fuera de los lotes (p. ej. al leer los ítems que ya
      // existen): lo que no se llegó a escribir cuenta como fallido.
      failed = Math.max(valid.length - inserted - updated, 0)
      errors.push({ error: e?.message ?? String(e) })
    } finally {
      await sb
        .from('import_batches')
        .update({
          ok_rows: inserted,
          error_rows: issues.length + failed,
          status: failed ? 'fallido' : 'completado',
          errors: [...issues.slice(0, 100), ...errors] as any,
          finished_at: new Date().toISOString(),
          pci_ids: pcisTocados.map((p) => p.id),
          nuevos: inserted,
          duplicados,
        })
        .eq('id', batch.data!.id)

      setResult({ inserted, updated, failed, issues: issues.length, pcis: pcisTocados })
      setImporting(false)
      setStep('resultado')
      qc.invalidateQueries()
      if (!failed) {
        toast.success(
          updated
            ? `${inserted} ${inserted === 1 ? 'registro nuevo' : 'registros nuevos'} · ${updated} ${updated === 1 ? 'actualizado' : 'actualizados'}`
            : `${inserted} ${inserted === 1 ? 'registro importado' : 'registros importados'}`
        )
      } else toast.error(`${failed} registros no se pudieron guardar`)
    }
  }

  const downloadTemplate = async () => {
    if (!schema) return
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.json_to_sheet(schema.sample)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, schema.label.slice(0, 28))
    XLSX.writeFile(wb, `SIGOV_plantilla_${schema.key}.xlsx`)
  }

  const reset = () => {
    setFile(null); setHeaders([]); setRows([]); setMapping({})
    setIssues([]); setAvisos([]); setValid([]); setResult(null); setStep(kind ? 'archivo' : 'tipo')
  }

  // Un solo PCI destino: el oficio es por PCI. Con varios, cada uno se ajusta en su ficha.
  const codigosPci: string[] = schema?.key === 'pci'
    ? (usaCodigo ? [...new Set(valid.map((v) => String(v.pci_code ?? '').trim()).filter(Boolean))]
      : [(pcis.data ?? []).find((p: any) => p.id === pciId)?.code].filter((x): x is string => !!x))
    : []
  const pciUnico: any = codigosPci.length === 1 ? (pcis.data ?? []).find((p: any) => normKey(p.code) === normKey(String(codigosPci[0]))) ?? null : null
  const pciExistente = !!pciUnico
  const plazosExistentes = useQuery({
    queryKey: ['pci-plazos', pciUnico?.id],
    enabled: !!pciUnico?.id,
    queryFn: async () => ((await sb.rpc('pci_plazos_resumen' as any, { p_pci: pciUnico.id } as any)).data as any) ?? null,
  })
  const filasConAviso = React.useMemo(() => new Set(avisos.map((a) => a.row)).size, [avisos])
  const filasPorRevisar = React.useMemo(() => valid.filter((v) => v._porRevisar).length, [valid])
  const plazosImport: PlazoItems[] = React.useMemo(() => {
    const n = new Map<number, number>()
    const porDefecto = Number(pciUnico?.default_days ?? (plazos.includes(7) ? 7 : plazos[plazos.length - 1]))
    for (const v of valid) { const t = Number(v.term_days ?? porDefecto); n.set(t, (n.get(t) ?? 0) + 1) }
    // Si el PCI ya existe, sus plazos vigentes también necesitan fecha
    for (const x of (plazosExistentes.data?.plazos ?? []) as any[]) if (!n.has(Number(x.plazo))) n.set(Number(x.plazo), 0)
    return [...n.entries()].sort(([a], [b]) => a - b).map(([plazo, items]) => ({ plazo, items }))
  }, [valid, pciUnico, plazos, plazosExistentes.data])
  React.useEffect(() => {
    // Al entrar a la validación: un PCI que ya existe conserva sus plazos salvo que se pida cambiarlos
    if (step !== 'validacion') return
    setCambiarPlazos(!pciExistente)
    const vig = (plazosExistentes.data?.plazos ?? []) as any[]
    setValorPlazos((v) => ({
      ...v, contrastado: false, motivo: '',
      modo: plazosExistentes.data?.modo ?? v.modo,
      fechaBase: plazosExistentes.data?.fecha_base ?? (valid.find((x) => x.received_on)?.received_on ?? v.fechaBase),
      fechas: Object.fromEntries(vig.map((x) => [String(x.plazo), x.vencimiento ?? ''])),
    }))
  }, [step, pciExistente, plazosExistentes.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const abrirOficio = async () => {
    if (oficio) { window.open(URL.createObjectURL(oficio), '_blank', 'noopener'); return }
    const ruta = pciUnico?.document_path
    if (!ruta) return
    const { data } = await sb.storage.from('documentos').createSignedUrl(ruta, 600)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
  }
  const aplicaPlazos = schema?.key === 'pci' && codigosPci.length === 1 && cambiarPlazos
  const pideMotivoPlazos = pciExistente && Number(pciUnico?.plazos_version ?? 0) >= 1
  const faltaPlazos = aplicaPlazos ? faltaEnPlazos(valorPlazos, plazosImport, pideMotivoPlazos) : null

  // ── Ronda 6 (PCI-02): destino inequívoco ──
  // El código destino (nuevo o elegido) frente al número que trae el nombre del archivo
  const codigoDestino: string | null = schema?.key !== 'pci' ? null
    : pciId === PCI_NUEVO ? (codigoNuevo.trim() || null)
    : pciId && pciId !== PCI_DESDE_EXCEL ? ((pcis.data ?? []).find((p: any) => p.id === pciId)?.code ?? null) : null
  const discrepancia = schema?.key === 'pci' && !!numeroDelArchivo && !!codigoDestino && numeroDePci(codigoDestino) !== numeroDelArchivo
  const itemsDelDestino = useQuery({
    queryKey: ['import-destino-items', pciUnico?.id],
    enabled: !!pciUnico?.id,
    queryFn: async () => (await sb.from('pci_items').select('id', { count: 'exact', head: true }).eq('pci_id', pciUnico.id).is('deleted_at', null)).count ?? 0,
  })
  const AvisoDiscrepancia = () => (
    <div role="alert" className="bg-warning-bg basis-full space-y-1.5 rounded-md px-3 py-2 text-[13px] border-l-[3px] border-l-warning">
      <p className="text-warning-ink flex items-center gap-1.5 font-semibold"><TriangleAlert className="size-4" />El archivo «{file?.name}» indica el PCI N° {numeroDelArchivo!.padStart(3, '0')}, pero el destino es {codigoDestino}.</p>
      <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={discrepanciaOk} onChange={(e) => setDiscrepanciaOk(e.target.checked)} />
        Confirmo que estos ítems van a {codigoDestino} aunque el archivo diga otro número.</label>
    </div>
  )
  const bloqueoDestino = discrepancia && !discrepanciaOk ? `Confirma el destino ${codigoDestino} (el archivo dice PCI ${numeroDelArchivo})` : null
  /** Junto al botón final: número definitivo y si se crea o se agrega */
  const ResumenDestino = () => schema?.key !== 'pci' ? null : (
    <div className="bg-info-bg flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-info-border px-3 py-2 text-[13px]">
      <span className="text-muted-foreground">Destino:</span>
      {codigosPci.length === 0 && <span>—</span>}
      {codigosPci.map((c) => {
        const ex = (pcis.data ?? []).find((p: any) => normKey(p.code) === normKey(c))
        const n = valid.filter((v) => !usaCodigo || String(v.pci_code ?? '').trim() === c).length
        return (
          <span key={c} className="flex flex-wrap items-center gap-1.5">
            <strong className="tabular-nums">{ex?.code ?? c}</strong>
            <Badge variant={ex ? 'warning' : 'success'}>{ex ? 'Agregar al existente' : 'Nuevo'}</Badge>
            {ex && <span className="text-muted-foreground">{ex.published_at ? 'publicado' : 'borrador sin publicar'}{codigosPci.length === 1 && itemsDelDestino.data != null ? ` · tiene ${fmtNumber(itemsDelDestino.data)} ítems` : ''}</span>}
            <span className="text-muted-foreground">· {fmtNumber(n)} {n === 1 ? 'ítem' : 'ítems'} de este Excel</span>
          </span>
        )
      })}
    </div>
  )
  const etq = (lookups.data as any)?.etiquetas as { activity: Map<string, string>; section: Map<string, string>; crew: Map<string, string> } | undefined
  /** El valor de la vista previa como lo lee una persona (no ids internos) */
  const celdaVista = (f: { key: string; type: string }, r: any): string | null => {
    const v = r[f.key]
    if (f.key === 'pci_code') return v ?? codigoDestino
    if (v == null || v === '') return null
    if (f.type === 'progresiva') return fmtProgresiva(Number(v))
    if (f.key === 'section_code') return `${r._sector ? `Sector ${r._sector} · ` : ''}${etq?.section.get(v) ?? v}`
    if (f.key === 'activity_code') return etq?.activity.get(v) ?? v
    if (f.key === 'crew_code') return etq?.crew.get(v) ?? v
    if (f.key === 'side') return etiquetaDeLado(v)
    if (f.key === 'longitud_km') return `${Number(v).toLocaleString('es-PE', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} km${Number(v) === 0 && (r.prog_end_m == null || r.prog_end_m === r.prog_start_m) ? ' (puntual)' : ''}${r._porRevisar ? ' · por revisar' : ''}`
    if (f.key === 'received_on') return fmtDate(v)
    return String(v)
  }

  const requiredMissing = schema?.fields.filter(
    (f) => (f.required || (f.key === 'pci_code' && pciId === PCI_DESDE_EXCEL)) && !mapping[f.key]
  ) ?? []

  // W2: el PCI nuevo con su N.º y el Excel ya elegidos. Se lee el archivo y, si las
  // columnas se reconocieron todas, se pasa solo a revisar (plazos y vista previa).
  const arrancoNuevo = React.useRef(false)
  React.useEffect(() => {
    if (!nuevoDeLista || arrancoNuevo.current) return
    arrancoNuevo.current = true
    setPciId(PCI_NUEVO)
    const n = nuevoDeLista.trim()
    const codigo = /^\d+$/.test(n) ? sugerirCodigo(String(Number(n))) : n
    const archivo = tomarArchivo()
    void (async () => {
      if (archivo) await readFile(archivo)
      // Después de leer: el N.º escrito manda sobre el que sugiere el nombre del archivo
      setCodigoNuevo(codigo)
      setCodigoEditado(true)
    })()
  }, [nuevoDeLista]) // eslint-disable-line react-hooks/exhaustive-deps
  const autoValidado = React.useRef(false)
  React.useEffect(() => {
    if (!nuevoDeLista || autoValidado.current || step !== 'mapeo' || !lookups.data) return
    if (requiredMissing.length > 0 || pciId !== PCI_NUEVO || !codigoNuevo.trim()) return
    autoValidado.current = true
    validate()
  }, [nuevoDeLista, step, lookups.data, requiredMissing.length, pciId, codigoNuevo]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader
        icon={Upload}
        title={nuevoDeLista ? 'Nuevo PCI · Revisar ítems' : kind === 'pci' ? 'Importar PCI · Configurar plazos' : 'Importación desde Excel'}
        description={kind === 'pci' ? 'Disponible para Administrador, Supervisor y Residente según alcance' : 'Sube el archivo tal como lo maneja Grupo Servicon. El sistema detecta las columnas, valida fila a fila y muestra los errores antes de escribir nada en la base.'}
        actions={
          schema && (
            <Button variant="outline" onClick={downloadTemplate} className="max-sm:min-h-11 max-sm:w-full">
              <Download className="size-4" />
              Descargar plantilla
            </Button>
          )
        }
      >
        <Steps step={step} pci={schema?.key === 'pci'} subpaso={subpaso} />
      </PageHeader>

      <PageBody className="space-y-5">
        <AnimatePresence mode="wait">
          {/* ── 1. Tipo ───────────────────────────────────────────────── */}
          {step === 'tipo' && (
            <motion.div key="tipo" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {Object.values(IMPORT_KINDS).map((k) => (
                  <button
                    key={k.key}
                    disabled={!importable(k.key)}
                    title={importable(k.key) ? undefined : 'Tu rol no tiene habilitado «Importar» en este módulo (Roles y permisos)'}
                    onClick={() => { setKind(k.key); setStep('archivo') }}
                    className="bg-card group flex items-start gap-3.5 rounded-lg border border-border p-4 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FileSpreadsheet className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{k.label}</span>
                      <span className="text-muted-foreground mt-0.5 block text-[13px] leading-snug">
                        {k.description}
                      </span>
                      <span className="text-muted-foreground mt-1.5 block text-[12px]">
                        {k.fields.filter((f) => f.required).length} campos obligatorios
                      </span>
                    </span>
                    <ArrowRight className="text-muted-foreground mt-1 size-4 shrink-0 transition-colors group-hover:text-primary" />
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {step === 'tipo' && <HistorialDeImportaciones serviceId={service.id} />}

          {/* ── 2. Archivo ────────────────────────────────────────────── */}
          {step === 'archivo' && schema && (
            <motion.div key="archivo" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => { setKind(null); setStep('tipo') }} className="max-sm:min-h-11">
                  <ArrowLeft className="size-4" />
                  Cambiar tipo
                </Button>
                <Badge variant="secondary">{schema.label}</Badge>
              </div>

              {kind === 'pci' && (
                <Card>
                  <CardContent className="p-4">
                    <p className="mb-2 text-[13px] font-semibold">¿A qué PCI pertenecen estos ítems?</p>
                    <Select value={pciId} onValueChange={setPciId}>
                      <SelectTrigger className="w-full max-w-md max-sm:h-11">
                        <SelectValue placeholder="Selecciona el PCI…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={PCI_DESDE_EXCEL}>
                          Tomarlo de la columna «N.º de PCI» del Excel (crea los que falten)
                        </SelectItem>
                        <SelectItem value={PCI_NUEVO}>
                          Crear un PCI nuevo (el Excel no trae el número de PCI)
                        </SelectItem>
                        {(pcis.data ?? []).map((p: any) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.code} · {p.title.slice(0, 50)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {pciId === PCI_NUEVO && (
                      <label className="mt-2 block max-w-md space-y-1 text-[13px]">
                        <span className="font-medium">Número del PCI nuevo *</span>
                        <Input value={codigoNuevo} onChange={(e) => { setCodigoNuevo(e.target.value); setCodigoEditado(true); setDiscrepanciaOk(false) }} placeholder="PCI-2026-065" className="h-9" />
                        <span className="text-muted-foreground block">Se toma del nombre del archivo si lo trae («PCI 65.xlsx» → PCI-{new Date().getFullYear()}-065); corrígelo si hace falta. Si ya existe un PCI con ese número, los ítems van a ese PCI.</span>
                      </label>
                    )}
                    <div className="mt-3 border-t border-border pt-3">
                      <p className="mb-1 text-[13px] font-semibold">Oficio de notificación (PDF, opcional)</p>
                      <p className="text-muted-foreground mb-2 text-[12px]">Se guarda con el PCI para contrastar las fechas y queda en los Documentos de cada ítem.</p>
                      <input type="file" accept="application/pdf" onChange={(e) => setOficio(e.target.files?.[0] ?? null)} className="text-[13px]" />
                      {oficio && <span className="text-success-ink ml-2 text-[12px]">✓ {oficio.name}</span>}
                    </div>
                  </CardContent>
                </Card>
              )}

              <label
                className={cn(
                  'flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border-strong bg-card px-5 py-8 text-center transition-colors sm:min-h-56 sm:px-6 sm:py-10',
                  'hover:border-primary hover:bg-surface-subtle',
                  kind === 'pci' && !pciId && 'pointer-events-none opacity-50'
                )}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const f = e.dataTransfer.files?.[0]
                  if (f) void readFile(f)
                }}
              >
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
                />
                <FileSpreadsheet className="text-muted-foreground size-6" />
                <span className="text-sm font-semibold"><span className="sm:hidden">Toca para elegir el archivo</span><span className="hidden sm:inline">Arrastra el archivo o haz clic para elegirlo</span></span>
                <span className="text-muted-foreground text-[13px]">
                  Formatos .xlsx, .xls y .csv · se lee la primera hoja
                </span>
              </label>
              {kind === 'pci' && !pciId && (
                <p className="text-warning-ink -mt-2 text-center text-[13px]">Primero elige arriba a qué PCI pertenecen los ítems; luego podrás seleccionar el Excel.</p>
              )}

              {history.data && history.data.length > 0 && (
                <Card>
                  <CardContent className="p-4">
                    <p className="text-muted-foreground mb-3 flex items-center gap-1.5 text-[12px] font-semibold">
                      <History className="size-3.5" />
                      Importaciones recientes
                    </p>
                    <ul className="space-y-1.5">
                      {history.data.map((h: any) => (
                        <li key={h.id} className="flex items-center gap-3 text-[13px]">
                          {h.status === 'completado' ? (
                            <CircleCheck className="text-success-ink size-3.5 shrink-0" />
                          ) : (
                            <CircleX className="text-destructive size-3.5 shrink-0" />
                          )}
                          <span className="min-w-0 flex-1 truncate">{h.file_name ?? h.kind}</span>
                          <span className="text-muted-foreground shrink-0 tabular-nums">
                            {fmtNumber(h.ok_rows)} / {fmtNumber(h.total_rows)}
                          </span>
                          {h.error_rows > 0 && (
                            <Badge variant="destructive" className="shrink-0">{h.error_rows} err</Badge>
                          )}
                          <span className="text-muted-foreground shrink-0 text-[12px]">
                            {fmtRelative(h.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </motion.div>
          )}

          {/* ── 3. Mapeo ──────────────────────────────────────────────── */}
          {step === 'mapeo' && schema && (
            <motion.div key="mapeo" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
              <div className="bg-info-bg border-info-border flex items-start gap-3 rounded-md border px-4 py-3 border-l-[3px] border-l-primary">
                <Sparkles className="text-info-ink mt-0.5 size-4 shrink-0" />
                <p className="text-[13px] leading-snug">
                  Se detectaron <strong>{headers.length} columnas</strong> y{' '}
                  <strong>{fmtNumber(rows.length)} filas</strong> en <em>{file?.name}</em>. El sistema
                  mapeó automáticamente lo que reconoció; corrige lo que haga falta.
                </p>
              </div>
              {kind === 'pci' && pciId === PCI_NUEVO && (
                <Card>
                  <CardContent className="flex flex-wrap items-end gap-3 p-4">
                    <label className="space-y-1 text-[13px]">
                      <span className="block font-semibold">Número del PCI nuevo *</span>
                      <Input value={codigoNuevo} onChange={(e) => { setCodigoNuevo(e.target.value); setCodigoEditado(true); setDiscrepanciaOk(false) }} placeholder="PCI-2026-065" className="h-9 w-full max-sm:h-11 sm:w-56" />
                    </label>
                    {discrepancia && (
                      <Button size="sm" variant="outline" onClick={() => { setCodigoNuevo(sugerirCodigo(numeroDelArchivo!)); setCodigoEditado(false) }}>
                        Usar el del archivo ({sugerirCodigo(numeroDelArchivo!)})
                      </Button>
                    )}
                    <p className="text-muted-foreground min-w-[220px] flex-1 basis-full text-[12px] sm:basis-0">Tomado del nombre del archivo; corrígelo si hace falta. Todos los ítems de este Excel van a ese PCI (si ya existe, se agregan a él).</p>
                    {discrepancia && <AvisoDiscrepancia />}
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardContent className="p-0">
                  <ul className="divide-y divide-border">
                    {schema.fields.map((f) => (
                      <li key={f.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 text-[13px] font-medium">
                            {f.label}
                            {f.required && <span className="text-destructive">*</span>}
                          </p>
                          {f.hint && <p className="text-muted-foreground text-[12px] leading-snug">{f.hint}</p>}
                        </div>
                        <ArrowRight className="text-muted-foreground hidden size-3.5 shrink-0 sm:block" />
                        <Select
                          value={mapping[f.key] ?? '__none__'}
                          onValueChange={(v) =>
                            setMapping((m) => ({ ...m, [f.key]: v === '__none__' ? '' : v }))
                          }
                        >
                          <SelectTrigger className={cn('w-full max-sm:h-11 sm:w-64', f.required && !mapping[f.key] && 'border-destructive')}>
                            <SelectValue placeholder="Sin asignar" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">Sin asignar</SelectItem>
                            {headers.map((h) => (
                              <SelectItem key={h} value={h}>{h}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {mapping[f.key] && (
                          <span className="text-muted-foreground hidden w-40 truncate text-[12px] lg:block">
                            ej. {String(rows[0]?.[mapping[f.key]] ?? '—')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center [&>button]:max-sm:min-h-11">
                <Button variant="ghost" onClick={reset}>
                  <ArrowLeft className="size-4" />
                  Otro archivo
                </Button>
                <Button onClick={validate} disabled={requiredMissing.length > 0 || (kind === 'pci' && pciId === PCI_NUEVO && !codigoNuevo.trim())} className="ml-auto">
                  Validar {fmtNumber(rows.length)} filas
                  <ArrowRight className="size-4" />
                </Button>
              </div>
              {requiredMissing.length > 0 && (
                <p className="text-destructive text-[13px] sm:text-right">
                  Falta asignar: {requiredMissing.map((f) => f.label).join(', ')}
                </p>
              )}
            </motion.div>
          )}

          {/* ── 4. Validación ─────────────────────────────────────────── */}
          {step === 'validacion' && schema?.key === 'pci' && subpaso === 'plazos' && (
            <motion.div key="plazos" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
                <div className="space-y-4">
                  <Card><CardContent className="space-y-2 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold"><FileText className="size-4" />Archivo de origen</p>
                    <div className="bg-success-bg flex flex-wrap items-center gap-3 rounded-md px-3 py-2.5 border-l-[3px] border-l-success">
                      <FileSpreadsheet className="text-success-ink size-5" />
                      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{file?.name ?? 'Archivo'}</p>
                        <p className="text-muted-foreground text-[12px]">PCI: {codigosPci.join(', ') || '—'} | {fmtNumber(valid.length)} ítems</p></div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={reset}><RefreshCw className="size-3.5" />Cambiar archivo</Button>
                      <Button size="sm" variant="outline" onClick={() => void abrirOficio()} disabled={!oficio && !pciUnico?.document_path}
                        title={!oficio && !pciUnico?.document_path ? 'Adjunta el oficio en el paso Archivo' : 'Abrir el oficio'}><ExternalLink className="size-3.5" />Abrir oficio</Button>
                    </div>
                  </CardContent></Card>
                  <Card><CardContent className="space-y-3 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4" />Configuración de plazos</p>
                    {codigosPci.length !== 1 ? (
                      <p className="text-muted-foreground text-[13px]">El Excel trae {codigosPci.length} PCI. Los plazos van por oficio: configúralos en la ficha de cada PCI después de importar.</p>
                    ) : (
                      <>
                        {pciExistente && (
                          <label className="flex items-center gap-2 text-[13px]">
                            <input type="checkbox" className="size-4" checked={cambiarPlazos} onChange={(e) => setCambiarPlazos(e.target.checked)} />
                            Cambiar los plazos de {pciUnico.code} con esta importación (si no, conserva la versión vigente v{pciUnico.plazos_version ?? 1})
                          </label>
                        )}
                        {aplicaPlazos && <FormularioPlazos valor={valorPlazos} cambiar={setValorPlazos} plazos={plazosImport} pideMotivo={pideMotivoPlazos} archivoOficio={oficio} pciCodigo={pciUnico?.code ?? codigosPci[0] ?? null} alLeerArchivo={(f) => setOficio((o) => o ?? f)} />}
                      </>
                    )}
                  </CardContent></Card>
                </div>
                <Card className="h-fit"><CardContent className="space-y-3 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="size-4" />Vista previa de importación</p>
                  {/* Ronda 7 (R7-PCI-04): leídos = válidos + con error; «por revisar» son filas que sí entran; los avisos se cuentan aparte */}
                  <p className={cn('flex items-center gap-2 rounded-md border-l-[3px] px-3 py-2.5 text-[13px]', rows.length - valid.length ? 'bg-warning-bg border-l-warning' : 'bg-success-bg border-l-success')}>
                    <CircleCheck className="text-success-ink size-5" /><span>{fmtNumber(rows.length)} leídas · <strong>{fmtNumber(valid.length)} entran</strong>
                      {filasPorRevisar > 0 && <> (de ellas {fmtNumber(filasPorRevisar)} por revisar)</>} · <strong className={rows.length - valid.length ? 'text-destructive' : 'text-success-ink'}>{fmtNumber(rows.length - valid.length)} con error</strong>
                      {avisos.length > 0 && <span className="text-muted-foreground"> · {fmtNumber(avisos.length)} avisos</span>}</span>
                  </p>
                  <div className="text-muted-foreground space-y-1 text-[13px]">
                    {plazosImport.map((p) => {
                      const leidos = leidosPorPlazo.get(p.plazo)
                      return <p key={p.plazo} className="flex justify-between"><span>{p.plazo} {p.plazo === 1 ? 'día' : 'días'}</span><span>{fmtNumber(p.items)} ítems{leidos != null && leidos !== p.items ? <span className="text-destructive"> de {fmtNumber(leidos)} en el Excel</span> : ''}</span></p>
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setVerErrores(true)} disabled={!issues.length && !avisos.length}><Eye className="size-4" />Ver errores</Button>
                    <Button variant="outline" onClick={() => setSubpaso('vista')}><RefreshCw className="size-4" />Revisar vista previa</Button>
                  </div>
                </CardContent></Card>
              </div>
              {discrepancia && <AvisoDiscrepancia />}
              <ResumenDestino />
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center [&>button]:max-sm:min-h-11">
                <span className="text-warning-ink flex items-start gap-1.5 text-[13px] leading-snug"><TriangleAlert className="mt-0.5 size-4 shrink-0" />No sobrescribir ítems existentes sin revisar diferencias.</span>
                {(bloqueoDestino ?? faltaPlazos) && <span className="text-muted-foreground text-[12px]">{bloqueoDestino ?? faltaPlazos}</span>}
                <Button variant="outline" className="max-sm:order-last sm:ml-auto" onClick={reset}>Cancelar</Button>
                <Button onClick={() => void prepararImportacion()} loading={importing} disabled={!valid.length || !!faltaPlazos || !!bloqueoDestino}>
                  <Database className="size-4" />{pciId === PCI_NUEVO ? `Crear PCI con ${fmtNumber(valid.length)} ${valid.length === 1 ? 'ítem' : 'ítems'}` : `Confirmar importación (${fmtNumber(valid.length)})`}
                </Button>
              </div>
              <Dialog open={verErrores} onOpenChange={setVerErrores}>
                <DialogContent className="max-w-2xl">
                  <DialogHeader><DialogTitle>Errores y datos por revisar</DialogTitle><DialogDescription>Las filas con error se omiten; corrígelas en el Excel y vuelve a subirlo si las necesitas.</DialogDescription></DialogHeader>
                  <ul className="max-h-[calc(var(--vh)_*_60)] divide-y divide-border overflow-y-auto text-[12px]">
                    {[...issues.map((i) => ({ ...i, t: 'error' })), ...avisos.map((i) => ({ ...i, t: 'aviso' }))].slice(0, 300).map((i, k) => (
                      <li key={k} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 sm:flex-nowrap sm:items-center"><span className="text-muted-foreground w-16 shrink-0 font-mono">fila {i.row}</span>
                        <span className="w-32 shrink-0 truncate font-medium">{i.field}</span><span className={cn('w-full min-w-0 sm:w-auto sm:flex-1', i.t === 'error' ? 'text-destructive' : 'text-warning-ink')}>{i.message}</span></li>
                    ))}
                  </ul>
                </DialogContent>
              </Dialog>
            </motion.div>
          )}

          {step === 'validacion' && (schema?.key !== 'pci' || subpaso === 'vista') && (
            <motion.div key="validacion" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
              <StatStrip columnas={3}>
                {[
                  { label: 'Filas leídas', value: rows.length, tone: 'default' },
                  { label: filasPorRevisar ? `Entran (${fmtNumber(filasPorRevisar)} por revisar)` : 'Válidas para importar', value: valid.length, tone: 'success' },
                  { label: 'Con errores (se omiten)', value: rows.length - valid.length, tone: 'danger' },
                ].map((s) => (
                  <StatCard key={s.label} label={s.label} value={s.value} tone={s.tone === 'danger' && s.value > 0 ? 'danger' : 'default'} />
                ))}
              </StatStrip>

              {issues.length > 0 && (
                <Card>
                  <CardContent className="p-0">
                    <div className="border-b border-border px-4 py-3">
                      <p className="flex items-center gap-2 text-[13px] font-semibold">
                        <TriangleAlert className="text-destructive size-4" />
                        {issues.length} problemas encontrados
                      </p>
                      <p className="text-muted-foreground text-[12px]">
                        Estas filas se omitirán. Corrígelas en el Excel y vuelve a subirlo si las necesitas.
                      </p>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      <ul className="divide-y divide-border">
                        {issues.slice(0, 200).map((i, idx) => (
                          <li key={idx} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-[13px] sm:flex-nowrap sm:items-center">
                            <span className="text-muted-foreground w-16 shrink-0 font-mono text-[12px]">
                              fila {i.row}
                            </span>
                            <span className="w-32 shrink-0 truncate font-medium">{i.field}</span>
                            <span className="text-destructive w-full min-w-0 sm:w-auto sm:flex-1 sm:truncate">{i.message}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </CardContent>
                </Card>
              )}

              {avisos.length > 0 && (
                <Card>
                  <CardContent className="p-0">
                    <div className="border-b border-border px-4 py-3">
                      <p className="flex items-center gap-2 text-[13px] font-semibold">
                        <TriangleAlert className="text-warning-ink size-4" />
                        {filasConAviso} {filasConAviso === 1 ? 'fila entra' : 'filas entran'} con un dato por revisar ({avisos.length} {avisos.length === 1 ? 'aviso' : 'avisos'})
                      </p>
                      <p className="text-muted-foreground text-[12px]">
                        Se importan igual. Asígnalas después desde el detalle del PCI.
                      </p>
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      <ul className="divide-y divide-border">
                        {avisos.slice(0, 200).map((i, idx) => (
                          <li key={idx} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-[13px] sm:flex-nowrap sm:items-center">
                            <span className="text-muted-foreground w-16 shrink-0 font-mono text-[12px]">fila {i.row}</span>
                            <span className="w-32 shrink-0 truncate font-medium">{i.field}</span>
                            <span className="w-full min-w-0 sm:w-auto sm:flex-1 sm:truncate">{i.message}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Plazos (paso 2 de la maqueta) */}
              {schema?.key === 'pci' && valid.length > 0 && subpaso !== 'vista' && (
                <Card>
                  <CardContent className="space-y-3 p-4">
                    <p className="text-sm font-semibold">Configuración de plazos</p>
                    {codigosPci.length !== 1 ? (
                      <p className="text-muted-foreground text-[13px]">
                        El Excel trae {codigosPci.length} PCI. Los plazos van por oficio: configúralos en la ficha de cada PCI después de importar.
                      </p>
                    ) : (
                      <>
                        {pciExistente && (
                          <label className="flex items-center gap-2 text-[13px]">
                            <input type="checkbox" className="size-4" checked={cambiarPlazos} onChange={(e) => setCambiarPlazos(e.target.checked)} />
                            Cambiar los plazos de {pciUnico.code} con esta importación (si no, conserva la versión vigente v{pciUnico.plazos_version ?? 1})
                          </label>
                        )}
                        {aplicaPlazos && (
                          <FormularioPlazos valor={valorPlazos} cambiar={setValorPlazos} plazos={plazosImport} pideMotivo={pideMotivoPlazos} archivoOficio={oficio} pciCodigo={pciUnico?.code ?? codigosPci[0] ?? null} alLeerArchivo={(f) => setOficio((o) => o ?? f)} />
                        )}
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Previsualización */}
              {valid.length > 0 && (
                <Card>
                  <CardContent className="p-0">
                    <p className="border-b border-border px-4 py-3 text-[13px] font-semibold">
                      {schema?.key === 'pci' ? `Vista previa de las ${fmtNumber(Math.min(valid.length, 500))} filas válidas, tal como quedarán` : 'Previsualización de las primeras filas válidas'}
                    </p>
                    <div className={cn('overflow-x-auto', schema?.key === 'pci' && 'max-h-[calc(var(--vh)_*_60)] overflow-y-auto')}>
                      <table className="w-full text-[12px]">
                        <thead className="bg-surface-subtle text-text-secondary text-xs sticky top-0 z-[1]">
                          <tr>
                            {schema!.fields.map((f) => (
                              <th key={f.key} className="h-10 px-3 text-left whitespace-nowrap font-semibold">
                                {f.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {valid.slice(0, schema?.key === 'pci' ? 500 : 8).map((r, i) => (
                            <tr key={i}>
                              {schema!.fields.map((f) => {
                                const t = schema?.key === 'pci' ? celdaVista(f, r) : (r[f.key] == null ? null : String(r[f.key]).slice(0, 40))
                                const largo = f.key === 'description' || f.key === 'notes' || f.key === 'activity_code'
                                return (
                                  <td key={f.key} className={cn('px-3 py-1.5 align-top', largo ? 'min-w-[200px] max-w-[320px] whitespace-normal' : 'whitespace-nowrap', f.type === 'progresiva' && 'tabular-nums')}>
                                    {t == null ? <span className="text-muted-foreground">—</span> : t}
                                  </td>
                                )
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {discrepancia && <AvisoDiscrepancia />}
              <ResumenDestino />
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center [&>button]:max-sm:min-h-11">
                {schema?.key === 'pci' ? (
                  <Button variant="ghost" onClick={() => setSubpaso('plazos')}><ArrowLeft className="size-4" />Volver a plazos</Button>
                ) : (
                  <Button variant="ghost" onClick={() => setStep('mapeo')}>
                    <ArrowLeft className="size-4" />
                    Ajustar mapeo
                  </Button>
                )}
                {schema?.key === 'pci' && (
                  <span className="text-warning-ink flex items-start gap-1.5 text-[13px] leading-snug sm:ml-auto sm:items-center">
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0 sm:mt-0" />No sobrescribir ítems existentes sin revisar diferencias.
                  </span>
                )}
                {(bloqueoDestino ?? faltaPlazos) && <span className="text-muted-foreground text-[12px]">{bloqueoDestino ?? faltaPlazos}</span>}
                <Button onClick={() => void prepararImportacion()} loading={importing} disabled={!valid.length || !!faltaPlazos || !!bloqueoDestino}
                  className={schema?.key === 'pci' ? '' : 'ml-auto'}>
                  <Database className="size-4" />
                  {schema?.key === 'pci' && pciId === PCI_NUEVO
                    ? `Crear PCI con ${fmtNumber(valid.length)} ${valid.length === 1 ? 'ítem' : 'ítems'}`
                    : schema?.key === 'pci' ? `Confirmar importación (${fmtNumber(valid.length)})` : `Importar ${fmtNumber(valid.length)} registros`}
                </Button>
              </div>
            </motion.div>
          )}

          {analisisPci && (
            <Card className="border-warning/40">
              <CardContent className="space-y-3 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <TriangleAlert className="text-warning-ink size-4" />
                  Este PCI ya existe en SIGOV
                </p>
                <ul className="space-y-1 text-[13px]">
                  {analisisPci.pcis.map((x) => (
                    <li key={x.code}>
                      <strong>{x.code}</strong>: {x.existe ? `${fmtNumber(x.repetidos)} ítems ya existen · ${fmtNumber(x.nuevos)} ítems nuevos` : `nuevo · ${fmtNumber(x.nuevos)} ítems`}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground text-[12px]">
                  Nada se duplica. Elige qué hacer con los ítems que ya existen. Actualizar solo cambia lo que describe el Excel:
                  estado, fotos, metrado y cuadrilla asignada se conservan.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap [&>button]:max-sm:min-h-11 [&>button]:max-sm:h-auto [&>button]:max-sm:whitespace-normal">
                  <Button variant="ghost" onClick={() => setAnalisisPci(null)} className="max-sm:order-last">Cancelar</Button>
                  <Button variant="outline" onClick={() => void runImport('solo_nuevos')} loading={importing}>
                    Importar solo los nuevos (omitir repetidos)
                  </Button>
                  <Button onClick={() => { if (confirm('¿Actualizar también la descripción de los ítems que ya existen?')) void runImport('actualizar') }} loading={importing}>
                    Nuevos y actualizar existentes
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── 5. Resultado ──────────────────────────────────────────── */}
          {step === 'resultado' && result && (
            <motion.div key="resultado" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
              <Card>
                <CardContent className="flex flex-col items-center py-12 text-center">
                  <span className={cn(
                    'flex items-center justify-center',
                    result.failed ? 'text-danger-ink' : 'text-success-ink'
                  )}>
                    {result.failed ? <CircleX className="size-6" /> : <CircleCheck className="size-6" />}
                  </span>
                  <h3 className="mt-3 text-base font-semibold">
                    {result.failed ? 'Importación con errores' : 'Importación completada'}
                  </h3>
                  <p className="text-muted-foreground mt-1.5 max-w-md text-[13px]">
                    {result.inserted === 1 ? 'Se importó ' : 'Se importaron '}
                    <strong className="text-foreground">{fmtNumber(result.inserted)}</strong>
                    {result.inserted === 1 ? ' registro nuevo.' : ' registros nuevos.'}
                    {result.updated > 0 && (
                      <>
                        {' '}<strong className="text-foreground">{fmtNumber(result.updated)}</strong>
                        {result.updated === 1 ? ' ítem ya existía' : ' ítems ya existían'}: se actualizó su
                        descripción y se conservaron su estado, plazo y evidencias. La cuadrilla del Excel
                        solo se asignó a los que no tenían una.
                      </>
                    )}
                    {result.issues > 0 && ` ${fmtNumber(result.issues)} filas se omitieron por errores de validación.`}
                  </p>
                  {result.pcis?.length > 0 && (
                    <div className="mt-5 w-full max-w-md space-y-2 text-left">
                      <p className="text-muted-foreground text-[12px]">
                        Revisa los ítems, asígnalos a las cuadrillas y publica cada PCI: hasta entonces las
                        cuadrillas no lo ven.
                      </p>
                      {result.pcis.map((p: any) => (
                        <Link
                          key={p.id}
                          href={`/pci/${p.id}`}
                          className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-[13px] hover:border-primary/40"
                        >
                          <span className="font-mono font-semibold">{p.code}</span>
                          <span className="flex items-center gap-2">
                            {p.nuevo && <Badge variant="secondary">Nuevo</Badge>}
                            <Badge variant={p.publicado ? 'success' : 'warning'}>
                              {p.publicado ? 'Publicado' : 'Borrador: revisar y publicar'}
                            </Badge>
                            <ArrowRight className="size-3.5" />
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  <div className="mt-6 flex gap-2">
                    <Button variant="outline" onClick={reset}>
                      <Upload className="size-4" />
                      Importar otro archivo
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </PageBody>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
function Steps({ step, pci, subpaso }: { step: Step; pci?: boolean; subpaso?: 'plazos' | 'vista' }) {
  // El PCI sigue el asistente de la maqueta 06/07: Archivo · Plazos · Vista previa
  const steps: { key: string; label: string }[] = pci
    ? [{ key: 'archivo', label: 'Archivo' }, { key: 'plazos', label: 'Plazos' }, { key: 'vista', label: 'Vista previa' }]
    : [
      { key: 'tipo', label: 'Tipo' },
      { key: 'archivo', label: 'Archivo' },
      { key: 'mapeo', label: 'Mapeo de columnas' },
      { key: 'validacion', label: 'Validación' },
      { key: 'resultado', label: 'Resultado' },
    ]
  const actual = pci ? (step === 'validacion' ? subpaso ?? 'plazos' : step === 'resultado' ? 'fin' : 'archivo') : step
  const idx = actual === 'fin' ? steps.length : steps.findIndex((s) => s.key === actual)

  const enCurso = steps[Math.min(idx, steps.length - 1)]
  return (
    <>
    {/* Celular: «Paso n de N» y una barra; la lista completa desde sm */}
    <div className="sm:hidden">
      <p className="text-[13px] font-semibold">
        {idx >= steps.length ? 'Terminado' : <>Paso {idx + 1} de {steps.length} · <span className="text-primary">{enCurso.label}</span></>}
      </p>
      <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <span key={s.key} className={cn('h-1 rounded-sm', i <= idx ? 'bg-primary' : 'bg-border')} />
        ))}
      </div>
    </div>
    <ol className="hidden flex-wrap items-center gap-2 sm:flex">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-2">
          <span
            className={cn(
              'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors',
              i < idx && 'text-text-secondary',
              i === idx && 'text-primary font-semibold',
              i > idx && 'text-muted-foreground'
            )}
          >
            <span className={cn(
              'flex size-5 items-center justify-center rounded-full text-[12px] font-semibold',
              i < idx && 'border border-border-strong',
              i === idx && 'bg-primary text-primary-foreground',
              i > idx && 'border border-border'
            )}>
              {i < idx ? <CircleCheck className="size-3" /> : i + 1}
            </span>
            {s.label}
          </span>
          {i < steps.length - 1 && <span className="bg-border h-px w-4" />}
        </li>
      ))}
    </ol>
    </>
  )
}

// Columnas del ítem PCI que el Excel «describe» y que una reimportación puede
// refrescar: `campo` es la columna de pci_items y `origen` el campo del
// esquema de importación del que sale (lo que el usuario mapea).
const PCI_DESCRIPTIVOS = [
  { campo: 'description', origen: 'description' },
  { campo: 'section_id', origen: 'section_code' },
  { campo: 'prog_start_m', origen: 'prog_start_m' },
  { campo: 'prog_end_m', origen: 'prog_end_m' },
  { campo: 'side', origen: 'side' },
  { campo: 'activity_id', origen: 'activity_code' },
  { campo: 'quantity', origen: 'quantity' },
  { campo: 'notes', origen: 'notes' },
] as const

// N.º de los ítems que el PCI ya tiene (borrados incluidos: la llave única
// pci_id+item_number también los cuenta). Se pide por páginas porque un PCI
// puede pasar de las 1000 filas que devuelve la API de una vez.
async function numerosDeItemExistentes(
  sb: ReturnType<typeof createClient>,
  pciId: string
): Promise<Set<number>> {
  const numeros = new Set<number>()
  const pagina = 1000
  for (let desde = 0; ; desde += pagina) {
    const { data, error } = await sb
      .from('pci_items')
      .select('item_number')
      .eq('pci_id', pciId)
      .order('item_number')
      .range(desde, desde + pagina - 1)
    // Si no se puede saber qué existe, mejor no escribir nada que arriesgarse
    // a tratar como nuevo un ítem que ya se atendió.
    if (error) throw error
    for (const r of data ?? []) numeros.add(Number(r.item_number))
    if (!data || data.length < pagina) break
  }
  return numeros
}

function onConflictFor(kind: ImportKind['key']): string {
  switch (kind) {
    case 'inventario': return 'service_id,code'
    case 'actividades': return 'service_id,code'
    case 'pci': return 'pci_id,item_number'
    default: return 'client_id'
  }
}

function buildRow(
  kind: ImportKind['key'],
  v: any,
  serviceId: string,
  userId: string,
  pci?: any
): any {
  const base = { service_id: serviceId, created_by: userId }

  switch (kind) {
    case 'programacion':
      return {
        ...base,
        activity_id: v.activity_code,
        section_id: v.section_code,
        crew_id: v.crew_code ?? null,
        scheduled_on: v.scheduled_on,
        prog_start_m: v.prog_start_m,
        prog_end_m: v.prog_end_m ?? v.prog_start_m,
        target_qty: v.target_qty ?? 0,
        status: 'programado',
      }
    case 'pci': {
      // El vencimiento lo pone la base: el registro del PCI + el plazo, o la
      // fecha fijada para ese plazo (Elvis, P2; vencimiento_pci)
      const term = v.term_days ?? pci?.default_days ?? 7
      return {
        ...base,
        pci_id: pci?.id,
        item_number: v.item_number,
        description: v.description,
        section_id: v.section_code ?? null,
        prog_start_m: v.prog_start_m ?? null,
        // Ronda 6 (PCI-04): sin «Hasta» en el Excel, el fin queda vacío (no se inventa)
        prog_end_m: v.prog_end_m ?? null,
        side: v.side ?? null,
        activity_id: v.activity_code ?? null,
        // La longitud del expediente («Total (km)») no es la cantidad por ejecutar
        longitud_km: v.longitud_km ?? null,
        quantity: v.quantity ?? null,
        notes: v.notes ?? null,
        assigned_crew_id: v.crew_code ?? null,
        encargado: v.encargado ?? null,
        term_days: term,
        status: 'pendiente',
      }
    }
    case 'inventario':
      return {
        ...base,
        code: v.code,
        name: v.name ?? null,
        type_id: v.type_code,
        section_id: v.section_code,
        progresiva_m: v.progresiva_m,
        side: v.side ?? 'derecho',
        condition: v.condition ?? 'no_evaluado',
        lat: v.lat ?? null,
        lng: v.lng ?? null,
      }
    case 'actividades':
      return {
        ...base,
        code: v.code,
        name: v.name,
        category: v.category ?? null,
        unit_id: v.unit_code,
        yield_per_day: v.yield_per_day ?? null,
      }
  }
}

/**
 * Las últimas importaciones: archivo, quién y con qué rol, cuándo, cuántos
 * registros válidos, rechazados y con advertencias, y qué se decidió con los
 * repetidos (4.º entregable: registro de importación).
 */
function HistorialDeImportaciones({ serviceId }: { serviceId: string }) {
  const sb = React.useMemo(() => createClient(), [])
  const q = useQuery({
    queryKey: ['import-batches', serviceId],
    queryFn: async () => (await sb.from('import_batches')
      .select('id, kind, file_name, total_rows, valid_rows, error_rows, warning_rows, nuevos, duplicados, accion, rol, status, created_at, quien:profiles!import_batches_created_by_fkey(full_name)')
      .eq('service_id', serviceId).order('created_at', { ascending: false }).limit(10)).data ?? [],
  })
  if (!q.data?.length) return null
  const ACCION: Record<string, string> = { todo: 'todo', solo_nuevos: 'solo nuevos', actualizar: 'nuevos y actualizados' }
  return (
    <Card className="mt-4">
      <CardContent className="p-0">
        <p className="border-b border-border px-4 py-3 text-sm font-semibold">Últimas importaciones</p>
        {/* Celular y tableta: una tarjeta por importación */}
        <ul className="divide-y divide-border lg:hidden">
          {q.data.map((b: any) => (
            <li key={b.id} className="space-y-1 px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 text-sm leading-snug font-semibold break-words">{b.file_name ?? '—'}</span>
                <Badge variant={b.status === 'completado' ? 'success' : 'default'}>{b.status}</Badge>
              </div>
              <p className="text-muted-foreground text-[12px]">
                {IMPORT_KINDS[b.kind as ImportKind['key']]?.label ?? b.kind} · {new Date(b.created_at).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                {' · '}{b.quien?.full_name ?? '—'}{b.rol ? ` · ${b.rol}` : ''}
              </p>
              <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] tabular-nums">
                <span>{fmtNumber(b.total_rows ?? 0)} filas</span>
                <span className="text-success-ink">{b.valid_rows != null ? fmtNumber(b.valid_rows) : '—'} válidas</span>
                {Number(b.error_rows ?? 0) > 0 && <span className="text-destructive">{fmtNumber(b.error_rows)} rechazadas</span>}
                {Number(b.warning_rows ?? 0) > 0 && <span className="text-warning-ink">{fmtNumber(b.warning_rows)} advertencias</span>}
                {b.nuevos != null && <span>{fmtNumber(b.nuevos)} nuevos</span>}
                {b.duplicados != null && <span>{fmtNumber(b.duplicados)} repetidos</span>}
                {b.accion && <span className="text-muted-foreground">Acción: {ACCION[b.accion] ?? b.accion}</span>}
              </p>
            </li>
          ))}
        </ul>
        {/* Escritorio: tabla */}
        <div className="hidden overflow-x-auto lg:block">
          {/* 26/12: ocho columnas que entran enteras; los conteos van juntos en
              «Resultado» como chips (solo los que tienen dato) y el estado, fijo a la derecha */}
          <table className="sigov-tabla w-full text-[13px]">
            <thead className="text-text-secondary text-xs text-left">
              <tr>
                {['Fecha', 'Archivo · tipo', 'Importó', 'Filas', 'Resultado'].map((h) => (
                  <th key={h} className={cn('h-11 px-3 font-semibold whitespace-nowrap', h === 'Filas' && 'text-right')}>{h}</th>
                ))}
                <th className="bg-surface-subtle sticky right-0 z-10 h-11 px-3 font-semibold shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">Estado</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((b: any) => (
                <tr key={b.id} className="group border-t border-border">
                  <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{new Date(b.created_at).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  {/* El tipo va bajo el archivo (antes era otra columna y a 1366 px no entraba) */}
                  <td className="px-3 py-2.5">
                    <span className="flex max-w-[220px] min-w-0 items-center gap-2" title={b.file_name ?? undefined}>
                      <FileSpreadsheet aria-hidden className="text-success size-4 shrink-0" />
                      <span className="truncate">{b.file_name ?? '—'}</span>
                    </span>
                    <span className="bg-info-bg text-info-ink border-info-border mt-1 inline-block rounded-md border px-1.5 py-0.5 text-[12px] leading-4 font-semibold whitespace-nowrap">{IMPORT_KINDS[b.kind as ImportKind['key']]?.label ?? b.kind}</span>
                  </td>
                  <td className="px-3 py-2.5"><Persona nombre={b.quien?.full_name} meta={b.rol ?? undefined} className="max-w-[160px]" /></td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{fmtNumber(b.total_rows ?? 0)}</td>
                  <td className="min-w-[16rem] px-3 py-2.5">
                    <span className="flex flex-wrap gap-1">
                      {b.valid_rows != null && <span className="bg-success-bg text-success-ink rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums">{fmtNumber(b.valid_rows)} válidas</span>}
                      <span className={cn('rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums', Number(b.error_rows ?? 0) > 0 ? 'bg-danger-bg text-danger-ink' : 'bg-neutral-bg text-neutral-ink')}>{fmtNumber(b.error_rows ?? 0)} rechazadas</span>
                      {Number(b.warning_rows ?? 0) > 0 && <span className="bg-warning-bg text-warning-ink rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums">{fmtNumber(b.warning_rows)} advertencias</span>}
                      {b.nuevos != null && <span className="bg-info-bg text-info-ink rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums">{fmtNumber(b.nuevos)} nuevos</span>}
                      {b.duplicados != null && <span className="bg-neutral-bg text-neutral-ink rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums">{fmtNumber(b.duplicados)} repetidos</span>}
                    </span>
                  </td>
                  <td className="bg-card group-hover:bg-surface-subtle sticky right-0 z-[1] px-3 py-2.5 shadow-[-8px_0_12px_-10px_rgb(15_27_45/.35)]">
                    <Badge variant={b.status === 'completado' ? 'success' : b.status === 'error' || b.status === 'fallido' ? 'danger' : 'default'} className="capitalize">{b.status}</Badge>
                    {/* La acción tomada, bajo el estado (antes era otra columna y no entraba) */}
                    {b.accion && <span className="text-muted-foreground mt-1 block text-xs whitespace-nowrap">{ACCION[b.accion] ?? b.accion}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
