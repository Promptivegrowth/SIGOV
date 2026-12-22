# SIGOV · Dirección visual (22/12/2026)

Sobrio e institucional. La jerarquía la hacen la tipografía, el espacio y los filetes de 1 px; no los degradados, las burbujas de ícono ni las píldoras. La pantalla se lee como un expediente técnico bien diagramado. La marca Servicon vive en un marco constante (barra lateral navy plana, logotipo, tinta navy en títulos); el resto es neutro y el color aparece solo cuando es dato (semáforo, estados) o la acción principal.

Solo presentación: no se toca data ni lógica, se mantiene la API de props, el foco visible, «reducir movimiento» y el modo oscuro.

> **Ajuste «Vida y color» (22/12, a pedido del cliente: «dale alguito más de vida y/o color… los brandeados y jerarquías sí van, pero no tan fuertes»).** Se conserva la estructura sobria; donde una regla de abajo choque con la sección [Vida y color](#vida-y-color-2212), manda esta última.

## Color (claro / oscuro)

| Rol | Claro | Oscuro |
|---|---|---|
| Fondo de página `--background` | #F4F6F9 | #0B1524 |
| Superficie `--card`, `--popover` | #FFFFFF | #111D2E |
| Superficie sutil `--surface-subtle` (cabecera de tabla, hover) | #F3F5F8 | #16243A |
| Borde `--border` | #DDE3EA | #24344B |
| Borde fuerte `--border-strong` / `--input` (inputs, outline) | #C5CED9 | #33455F |
| Texto primario `--foreground` | #0F1B2D | #E6ECF3 |
| Texto secundario `--text-secondary` | #3D4B5F | #A9B6C7 |
| Texto terciario `--muted-foreground` / `--text-tertiary` | #5E6B7E | #8292A8 |
| Tinta de títulos `--heading` | #013266 | #E6ECF3 |
| Primario `--primary` (acciones, links, tab activo) | #014B97 (hover #013266, active #01294F), texto blanco | #5B9BE0, texto #04172E |
| Foco `--ring` | #014B97, 2 px, offset 2 (en la barra lateral #FFFFFF) | #5B9BE0 |
| Barra lateral | #013266 plano, separadores rgba(255,255,255,.10) | #0A1A30 |
| Destructivo | #B42318 (hover #912018) | #FF8A80 texto |

Uso de la marca:
- **Navy #013266**: barra lateral, tinta de títulos, cabecera de la tabla formato COVINCA.
- **Azul #014B97**: acciones primarias, links, tab activo, ítem activo del menú inferior, contadores.
- **Verde #0B8637**: semáforo verde/éxito, logo, caption de la cabecera (tinta #0B6B2E) y el botón `success` (confirmar algo positivo).
- **Lima #6BB43B**: sobre navy (barra e ícono del ítem activo, la «V» de SIGOV), logo y, como acento pequeño, filetes de KPI y series de gráfico (tinta #4E8F24 sobre blanco). Nunca de fondo en botones ni como texto sobre fondo claro.
- **Naranja #E8590C**: logo y el estado «Observado / Por corregir» (texto #B5450B sobre #FDF0E8). Nunca en contadores, CTAs ni decoración.
- Ningún degradado en la app.

Semáforo (texto / fondo / borde / punto; en oscuro: texto indicado, fondo = punto al 14 %):

| Estado | Claro | Oscuro texto |
|---|---|---|
| Verde | #0B6B2E / #E8F3EC / #B9DCC5 / #0B8637 | #6FD08F |
| Ámbar | #8A5A00 / #FDF4E1 / #EED7A1 / #C98A00 | #F2C14E |
| Rojo | #B42318 / #FDECEA / #F4C1BC / #D92D20 | #FF8A80 |
| Vencido | relleno sólido #7A1F1F, texto blanco (único estado relleno) | fondo #8E2A2A |
| Info / Por validar | #014B97 sobre #EAF1FA | #8FBAEB |
| Neutro | #3D4B5F / #F1F4F7 / #DDE3EA | #A9B6C7 |

## Tipografía

- **Inter** para toda la UI. **Saira** solo en el logotipo «SIGOV» (700). **Geist Mono** para códigos (PCI 69, COV-BER-002, progresivas). `tabular-nums` en todas las cifras.
- Nada en mayúsculas con tracking salvo códigos y siglas. Sentence case en títulos, tabs, cabeceras de tabla y grupos del menú.

| Uso | Tamaño/interlineado peso |
|---|---|
| Título de página (H1) | 24/32 600, tracking -0.01em, color `--heading` (móvil 20/28) |
| Caption sobre el H1 (grupo del menú) | 13/16 500, secundario |
| Título de sección (H2) | 16/24 600 |
| Título de panel/card | 14/20 600 |
| Cuerpo | 14/20 400 (móvil 15/22) |
| Meta | 12/16 400 terciario (mínimo absoluto 12) |
| Cabecera de tabla | 12/16 600 secundario, sin mayúsculas |
| KPI | 28/32 600 tabular; unidad 14/20 400 secundaria; KPI secundario 20/28 600 |
| Códigos | Geist Mono 13/20 500 |

Escala permitida: 12 / 13 / 14 / 16 / 20 / 24 / 28 px. Evitar tamaños arbitrarios (`text-[12.5px]`, `[11.5px]`…): redondear al paso más cercano.

## Layout y jerarquía

- **Cabecera de página** (reemplaza la banda azul animada): sin fondo, sobre el fondo de página. Caption (grupo del menú) → H1 → una línea de meta → acciones a la derecha (máximo 1 primaria + 2 outline; el resto en «Más acciones») → tabs al pie, cerrados por borde inferior de 1 px. Padding 24/16 escritorio, 16/12 móvil. Sin ícono-sello, marca de agua ni filete. Sin «·» en el H1.
- **Secciones**: H2 + link «Ver detalle» a la derecha; 32 px entre secciones, 16 px dentro.
- **Indicadores (KPI)**: una sola franja con borde y celdas separadas por divisores de 1 px (`StatStrip`), no tarjetas sueltas. Celda: etiqueta 13/500 → valor → meta 12. Sin ícono, burbuja, riel de color, count-up ni elevación. Color en el valor solo si el valor es un estado (vencidos en rojo), con punto de 8 px junto a la etiqueta. Celda clicable: hover en superficie sutil. Sparkline solo si es tendencia: trazo neutro 1.5 px sin relleno.
- **Tablas**: cabecera en superficie sutil, filas de 40 px (44 táctil), divisores de 1 px, sin cebra. Números a la derecha y tabulares; códigos en mono. La grilla formato COVINCA conserva su cabecera navy (replica el impreso), con títulos en sentence case.
- **Filas de lista** («Requiere tu acción»): punto de estado, título 14/600, meta 12, máximo un badge y un botón outline. Solo una fila por bloque lleva botón primario. Sin rieles laterales de color ni íconos en cuadro.
- **Avisos/banners**: fondo tenue de estado, borde izquierdo de 3 px del color de estado, sin ícono enmarcado, acción outline.
- **Densidad**: controles de 36 px en escritorio, 44 en móvil. Espaciado base 4: 4/8/12/16/24/32. Margen de página 32 escritorio, 16 móvil.
- **Radio**: 6 px (`--radius: 0.375rem`) para paneles, inputs y botones; 4 px para badges y chips. Nada de `rounded-2xl` ni píldoras `rounded-full` en chips de estado.
- **Sombras**: ninguna en paneles. Solo en overlays (popover, dialog, menú): `0 8px 24px -8px rgb(15 27 45 / .18)`. La separación la hacen los bordes.

## Componentes

- **Barra lateral**: navy plano, 248 px. Isotipo en placa blanca de 32 px radio 4, sin halo; «SIGOV» en Saira con la V lima. Grupos 12/16 600 sentence case #9FB3CC, sin tracking ni «+N», solo chevron. Ítems de 36 px, ícono 18 px trazo 1.75 #B8C7DA, texto #E6ECF3. Hover rgba(255,255,255,.06). Activo: fondo rgba(255,255,255,.10), texto blanco 600, barra izquierda de 3 px lima, sin glow. Contadores neutros: fondo rgba(255,255,255,.14), blanco 12/600 tabular; si hay vencidos, punto rojo de 6 px antes del número (sin píldora roja). Estado de sincronización legible sobre navy (blanco/80 o lima), nunca verde oscuro.
- **Topbar**: superficie blanca sólida de 56 px, borde inferior 1 px; sin `glass` ni hairline en degradado. Código de contrato en chip outline neutro mono (el contrato se muestra una vez en el selector de la barra lateral; el modo prueba, como una franja fina). Buscador con borde. Contador de notificaciones #014B97. Avatar: iniciales navy sobre #E6EDF5.
- **Botones**: primario #014B97; outline fondo blanco, borde fuerte, hover superficie sutil; ghost texto secundario; destructivo #B42318. Sin degradado, sombra, translate ni scale. Peso 500, radio 6. Las variantes `accent` y `success` se conservan en la API pero se ven como el primario.
- **Badges**: radio 4, 12/16 500, borde 1 px, neutros por defecto. Tono solo para estados reales; el semáforo con punto de 6 px. Prioridad Alta/Media/Baja: neutro; Alta suma punto rojo. Máximo 2 badges por fila.
- **Tabs**: subrayado de 2 px #014B97 en el activo (14/600 primario); inactivos 14/500 secundario. Selectores de vista: grupo segmentado con borde, 32 px, activo en blanco con borde.
- **Estados vacíos**: panel con borde, ícono gris de 16 px en línea, título 14/600, una frase y una acción outline. Sin ilustraciones.
- **Menú inferior móvil**: fondo blanco, borde superior 1 px, sin sombra ni blur. Activo: ícono y etiqueta #014B97 600 + línea superior de 2 px; sin burbuja. Badge = contador #014B97.

## Movimiento

Se elimina: entradas escalonadas (`sigov-entrada`, `stagger`), deriva, filete, sello, marca de agua, count-up, hover-lift, brillo, pulso, flotar, acercar, shimmer. Se mantiene: transiciones de color/fondo de 150 ms ease-out; overlays de Radix con opacidad + escala .98 en 150–200 ms; skeleton estático; barra indeterminada del arranque. Con «reducir movimiento», todo instantáneo.

## Copy

Sentence case. Títulos con sustantivos, sin separadores decorativos. Ej.: «Inicio · Situación de mis cuadrillas» → caption «Inicio» + H1 «Situación de mis cuadrillas».

## Vida y color (22/12)

El cliente pidió «alguito más de vida y color, nada más». La regla: **color en acentos pequeños y deliberados, nunca en superficies grandes ni en los números**. Sigue sin haber degradados, burbujas de ícono en cada tarjeta, números de colores ni motivos viales.

Tokens nuevos (`app/globals.css`, claro / oscuro): `--tone-blue` #014B97 / #5B9BE0, `--tone-green` #0B8637 / #3FB96A, `--tone-navy` #013266 / #A9C4E6, `--tone-lima` #4E8F24 / #8CCB5E (el lima de marca #6BB43B queda en `--tone-lima-vivo`), `--tone-orange` #E8590C / #F08A4B, `--header-surface` #EAF0F8 / #0F1D33, `--header-caption` #0B6B2E / #6FD08F, `--nav-pill` #DCE8F7 / azul al 18 %, `--success-solid` #0B8637 (texto blanco 4.7:1) / #3FB96A (texto #04170B).

| Pieza | Qué cambia |
|---|---|
| Cabecera de página (`PageHeader`) | Velo azul muy leve `--header-surface` a todo el ancho, cerrado por filete de 1 px; caption en verde de marca 13/600. Las pestañas van dentro (también las de Gestión). Sin banda ni degradado. |
| Franja de KPI (`StatStrip` + `StatCard`) | Cada celda lleva arriba un filete de 3 × 20 px en su tono (`--kpi`); el ícono (16 px, trazo 1.75), si lo hay, va junto a la etiqueta en el mismo tono. Tono por posición: azul, verde, navy, lima (cada 4). `tone` lo fija: `primary`/`info` azul, `success` verde, `warning` ámbar, `danger` rojo, `navy`, `lima`, `orange`. Ámbar y rojo solo si el valor es > 0. El número sigue oscuro; solo `danger` lo pinta rojo. Sparkline en el tono de la celda. |
| Títulos de sección y de panel | Un solo sistema: filete vertical de 3 × 14 px (16 en H2 de 16 px) azul de marca antes del texto. Automático en `CardTitle` dentro de `CardHeader`; en H2 sueltos, clase `.sigov-titulo`. |
| Barra lateral | Ícono del ítem activo en lima; inactivos #C3D2E4 con tinte lima al pasar. Grupo plegado con pendientes: punto naranja #F59E5B de 8 px. |
| Botones | `success` vuelve a ser verde de marca, solo para confirmar algo positivo (Validar, Aprobar, Conforme, Incorporar). Un primario (azul o verde) por región. Al presionar, hundido de 1 px (sin él con «reducir movimiento»). Outline: al pasar, borde con tinte azul. |
| Badges y avisos | Rellenos tenues más saturados (verde #DCEFE3, ámbar #FCEDC9, rojo #FBDEDA, info #DCE8F7, observado #FCE3D3 con tinta #9F3C08); todas las tintas ≥ 5:1. En oscuro, fondo = punto al 20 %. |
| Gráficos | Series en la paleta de marca: `--chart-1` azul, `-2` naranja, `-3` navy, `-4` verde, `-5` neutro, `-6` lima. Levantados en verde, registrado en lima, meta punteada neutra. El semáforo sigue con sus colores. |
| Menú inferior móvil | Activo: píldora azul tenue (56 × 32) detrás del ícono, ícono y etiqueta azul 600. Sin línea superior. |
| Estados vacíos | Ícono de 18 px azul en un círculo tenue de 36 px (`--info-bg`), arriba del título. Única «burbuja» permitida. |
| Movimiento | Solo en respuesta a la persona: 150 ms en color/fondo, hundido al presionar, flecha de la celda clicable avanza 2 px al pasar. Nada en bucle. |

## Evitar

1. Degradados de cualquier tipo.
2. Tarjetas de KPI iguales con burbuja de ícono, números de colores o rieles de color a todo el ancho.
3. Lima de fondo en botones; verde de fondo salvo el botón `success` de confirmar.
4. Etiquetas en mayúsculas con tracking.
5. Motivos viales temáticos (señales, cinta de peligro, retícula, curvas de nivel): el cliente los rechazó como «caricatura».
