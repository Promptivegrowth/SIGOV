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

## Movimiento y marca (26/12)

Observación del supervisor: «las barras, los gráficos y el tablero tienen que ser animados; que el sistema no se vea tan plano; el logo, el login y el preloader están muy genéricos». Donde esta sección choque con [Movimiento](#movimiento), [Vida y color](#vida-y-color-2212) o [Evitar](#evitar), manda esta.

| Pieza | Qué cambia |
|---|---|
| Isotipo | (Reemplazado en la 2.ª ronda: ver abajo.) |
| Preloader (`boot-screen.tsx`, `PantallaDeCarga`) | Fondo de marca (`.sigov-fondo-marca`: navy con luces difusas que derivan). La vía del isotipo se traza (1,1 s), aparece el punto, el eje corre; la palabra y la barra tricolor entran después. Mínimo visible del arranque: 1,15 s. |
| Login | Panel de marca con la foto fundida (luminosidad) que se acerca despacio, la «S» gigante al 6 % trazándose, titular 40/46 con «bajo control.» en lima, cuatro capacidades (las del párrafo) y entrada escalonada. Tarjeta con sombra, radio 10 y filete tricolor. En el celular la tarjeta se monta sobre la cabecera. Mismos campos, ids y flujo. |
| KPI | La cifra cuenta (`NumeroAnimado` / `CifraAnimada`, 900 ms, desacelera). Celdas en cascada (60 ms). El filete superior se estira a 48 px al pasar. Sparkline se traza. |
| Barras | `.sigov-crece` (se llenan desde la izquierda) y `.sigov-revela` (barras apiladas, se descubren como un bloque). `ProgressBar` pasa a 6 px redondeada. |
| Gráficos (`lib/graficos.ts`) | Una sola configuración `ANIMACION` (950 ms, ease-out; la segunda serie entra 200 ms después). Áreas con velo degradado, barras con degradado vertical y radio 5, grilla punteada, leyenda circular, cursor tenue. Donas propias: barrido desde las 12 (`.sigov-barrido`). El anillo se cierra desde cero. |
| Profundidad | `--card-shadow` en paneles y franjas; los paneles-link suben 2 px con sombra mayor. Barra lateral con caída leve. Skeleton con brillo. |
| Pantallas | Cada cambio de ruta entra subiendo 8 px (`.sigov-pagina`, sin remontar la página). |

Todo se apaga con «reducir movimiento». Los degradados quedan acotados a superficies de marca (isotipo, preloader, login, velo de gráficos); la UI de trabajo sigue sobria.

## Segunda ronda del supervisor (26/12)

«El logo hay que corregirlo: usa el de Servicon, pero animado. El preloading, dale más vida: la barra es muy genérica. Igual al cerrar sesión y al entrar. Modales y botones más modernos, con su brandeado.»

| Pieza | Qué cambia |
|---|---|
| Isotipo (`components/shared/logo-animado.tsx`) | Vuelve la marca oficial de Servicon en su placa blanca. Las tres piezas (`/marca/piezas`, mismo marco 531 × 472) se animan por separado: `entrada` (llegan girando desde su lado y encajan con un leve rebote; al pasar el mouse, un tercio de vuelta), `ciclo` (después gira por tercios y las piezas se separan y vuelven) y `anillo` (aro azul-verde-lima-naranja girando alrededor, con halo). Barra lateral, topbar, login, sin conexión: `entrada`. Preloader, bienvenida y despedida: `ciclo` + `anillo`. La «S» de SIGOV se retiró. |
| Indicador de espera (`ruta-de-hitos.tsx`) | Reemplaza la barra: una regla de progresivas (marca cada 10 px, mayor cada 50 px) con un cometa de los colores de la marca. Con `pasos`, hitos que se encienden con un check (la bienvenida: Sesión → Contrato → Tu espacio); sin pasos, el cometa va y viene. |
| Bienvenida y despedida | Fondo de marca, logo en ciclo, cada línea entra en cascada (desenfocada → nítida), rol en una píldora de vidrio, ruta de hitos. Despedida con un check que se dibuja. Confirmación de salida: radio 16, filete tricolor, ícono, iniciales, entrada con resorte y velo con desenfoque. |
| Botones | Sólidos (`.sigov-btn-solido`): velo de luz superior, sombra del color del botón, suben 1 px con un brillo diagonal que los cruza y se hunden al presionar. Outline y ghost se tiñen de azul al pasar. Radio 8. La base del botón no lleva `overflow-hidden` (recortaría contadores). |
| Modales y menús | Velo navy con desenfoque, radio 16, sombra profunda, entrada escala + subida con leve rebote, filete tricolor arriba, cierre que gira. Select, menú y popover: radio 12, entrada desde su lado, opción enfocada en azul tenue. |
| Campos | Radio 8; al enfocar, borde primario y halo de 4 px. |
| Barras de avance | Riel hundido de 8 px, degradado del tono, brillo que la recorre cada 3,2 s y punta encendida. KPI con el mismo tratamiento en su tono. |
| Navegación | Pestañas con subrayado degradado que crece desde el centro (todas las implementaciones, `.sigov-pestana`). Selector segmentado con píldora que se desliza. Ítem activo de la barra lateral con barra lima que crece y fondo que se enciende. |
| Detalles | Puntos de «Requiere tu acción» que laten; filas que muestran un filete al pasar; la campana se mece si hay avisos sin leer. |

## Jerarquía de marca (26/12, 4.ª ronda)

«Un brandeado para distinguir todo el contenido, darle jerarquía.»

| Pieza | Qué cambia |
|---|---|
| Cabecera de página | Placa del apartado a la izquierda del título: el ícono del menú (o `icon`) en blanco sobre el degradado azul de la marca, 52 px, radio 16, con un brillo que la cruza al abrir. Caption con filete lima delante. Luz azul que cae desde la derecha del velo. |
| Franja de KPI (todas) | Filete superior a todo el ancho en el tono de la celda (del pleno a casi transparente; engrosa al pasar), tinte radial muy leve del tono desde la esquina, etiqueta 13/600, cifra 32/36 700. Si hay ícono, va en una burbuja de 40 px radio 12 del tono (`.sigov-kpi-burbuja`). |
| Tonos por significado | Gestión y SSOMA: azul = total, verde = correctos, ámbar = advertencias, rojo = fallidos (tono `alerta`: acento rojo sin pintar la cifra cuando es 0; `danger` la pinta solo si hay). |
| Píldoras de filtro (`.sigov-chip`) | Redondas, ícono en su tono y contador en cápsula; la activa en azul sólido con velo de luz y sombra de color. |
| Bitácora | Tabla a todo el ancho sin evento elegido; con detalle abierto, «Acciones» fija a la derecha y Módulo/Resultado ocultos por debajo de 2xl. |

## Tablas, pestañas y acciones (26/12, 5.ª ronda)

| Pieza | Qué cambia |
|---|---|
| Todas las tablas (`@layer base`) | Filete de marca bajo la cabecera, cebra muy leve y, al pasar, tinte azul con filete izquierdo de 3 px. En capa base: lo que la pantalla fije (grilla COVINCA) manda. |
| `.sigov-tabla` | Además: cabecera con el velo de la marca y títulos en navy; filas que entran en cascada. |
| Celdas (`components/shared/celdas.tsx`) | `Persona` (avatar de iniciales en un color estable por nombre), `CodigoChip` (código en cápsula mono con su color). El color sale del texto, no de la posición. |
| Cuadrillas | Cada cuadrilla con su ícono en su color, personas con avatar, sectores como chips, integrantes en cápsula, vehículos y equipos con ícono, código y estado. |
| Pestañas en píldoras (`TabsList variant="pildoras"`) | Para muchas secciones (Configuración): cada una es un botón con borde e ícono azul; la activa, rellena en azul. |
| Botones de ícono en filas | `Button` expone `data-variant`/`data-size`; en una celda, los ghost de ícono llevan borde, fondo y sombra en reposo; al pasar se tiñen de azul (rojo si son destructivos). |
| Paneles de detalle (Bitácora, Sincronización, Caja, Recursos) | El panel solo ocupa columna con un elemento elegido; «Acciones» fija a la derecha. |
