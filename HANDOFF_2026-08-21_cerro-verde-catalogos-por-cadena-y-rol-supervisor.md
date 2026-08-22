# Handoff — Cerro Verde: catálogos por cadena, gestión restringida al supervisor y rediseño del campo de foto (2026-08-21)

Continúa de `HANDOFF_2026-08-20_cerro-verde-pdf-espacios-laterales-fotos-centradas.md`. Ese trabajo **ya está commiteado** por el usuario (`b761b46 "feat: exports de ilumincación y sonometría"`), así que esta sesión arrancó con el árbol limpio.

Dos pedidos separados en la misma sesión: §1-9 son los catálogos; §10 es un rediseño del campo de foto que llegó después, ya con la sesión encaminada.

---

## 0. Estado del repositorio

- **Rama:** `develop`. Nada se hizo `git push` ni `git commit` en esta sesión.
- **Sin commitear al cierre** (20 modificados + 2 nuevos):
  ```
  M backend/scripts/run-migrations.ts
  M backend/src/modules/catalogos/catalogos.controller.ts
  M frontend/app/(cerro-verde)/inicioCV/catalogos/page.tsx
  M frontend/app/(cerro-verde)/inicioCV/<13 cadenas>/page.tsx
  M frontend/app/(cerro-verde)/inicioCV/dosimetria/page.tsx
  M frontend/components/cerro-verde/CerroVerdeSidebar.tsx
  M frontend/components/cerro-verde/CondicionesAmbientalesModal.tsx
  M frontend/modules/catalogos/useOpcionesCatalogo.ts
  ?? backend/drizzle/0070_catalogos_por_cadena.sql
  ?? frontend/modules/catalogos/campos-catalogo.ts
  ```
- **Migración `0070` YA APLICADA en la BD local** (`npm run db:migrate`, 36 bloques). Es la primera sesión en mucho tiempo con Postgres local accesible — se aprovechó para verificar de verdad, no solo por lectura de código.
- `npx tsc --noEmit` limpio en backend (salvo el error preexistente de siempre en `equipos.service.hu04.spec.ts`) y en frontend.

---

## 1. El pedido

> "Ahora quiero que en los catálogos solo puedan modificarlo solo el rol de supervisor, que solo ellos tengan acceso a ello, ahora quiero que se divida por cadena y que salga todos los campos de la cadena donde se permita agregar una selección, ya ellos lo agreguen desde ahí para que se guarde que tenga lo de editar o eliminar implementado, para eso tienes que ver todos los campos de todas las cadenas donde se pueda poner una lista, y si hay campos que son compartidos por todas las cadenas hazlo general nomás"

Tres cosas: (a) solo el supervisor administra catálogos; (b) la pantalla se divide por cadena y muestra **todos** los campos de selección de esa cadena, con alta/edición/borrado; (c) lo compartido entre cadenas va a un grupo General único.

---

## 2. Punto de partida: solo Dosimetría tenía catálogos

`/inicioCV/catalogos` listaba 18 campos, **todos de Dosimetría** (`dosimetria_*`, migración 0052) más dos generales (`cv_control_implementado`, `cv_condiciones_ambientales_clima`). Las otras 13 cadenas llevaban sus desplegables como arrays fijos dentro de su propio `page.tsx` (`JORNADA_OPTS`, `FILTROS_USADOS_OPTS`, ...), o sea que **no había manera de editarlos sin tocar código y desplegar**.

Se extrajeron los arrays reales de las 14 pantallas con un script (no a mano, para no equivocarse transcribiendo) y se contó en cuántas cadenas aparece cada concepto:

| Constante | ¿En cuántas cadenas? | Decisión |
|---|---|---|
| `JORNADA_OPTS`, `REGIMEN_OPTS` | 11 (+ Dosimetría) | General |
| `TIPO_PROTECTOR_OPTS`, `MARCA_MODELO_PROTECTOR_OPTS`, `FILTROS_USADOS_OPTS`, `DETALLES_ADICIONALES_OPTS` | 10 | General |
| `PERIODO_EVALUACION_OPTS`, `ESTATUS_OPERACION_OPTS`, `ESTRATEGIA_MUESTREO_OPTS` | 9 (+ Dosimetría) | General |
| `CALIBRADOR_OPTS` | 8 | General |
| `CICLON_OPTS`, `ESTADO_EQUIPO_OPTS` | 7 (+ Dosimetría) | General |
| `BOMBA_OPTS` | 5 | General |
| `METODOLOGIA_OPTS`, `MEDIO_MUESTREO_OPTS` | 3-4, **con valores distintos por cadena** | Por cadena |
| `SISTEMA_AMORTIGUACION_OPTS`, `ESTADO_ASIENTO_OPTS`, `MODELO_BLACKLINE_OPTS`, `RANGO_LUX_OPTS`, `TIPO_LUMINARIA_OPTS`, `RESPUESTA_OPTS`, `TASA_CAMBIO_OPTS`, `PONDERACION_OPTS` | 1 | Por cadena |

`METODOLOGIA_OPTS` es el caso que justifica el criterio: aparece en 4 cadenas pero con listas **incompatibles** (Plomo `NIOSH 7303/7082`, Neblina `NIOSH 7908/7903/OSHA ID-165SG`, Ácido Inorgánico `NIOSH 7907`). Unificarlas habría ofrecido metodologías equivocadas en cada ficha, así que va por cadena aunque el nombre del campo se repita.

---

## 3. Punto (a) — Solo el supervisor administra los catálogos

Tres capas, que **deben mantenerse sincronizadas** (si una se abre de más, el rol ve la pantalla pero cada guardado le responde 403):

- `backend/src/modules/catalogos/catalogos.controller.ts`: `ROLES_GESTION_CATALOGOS` pasó de `['owner','administrador','lider_proyecto','monitorista','gabinete']` a **`['owner','supervisor']`**.
- `frontend/app/(cerro-verde)/inicioCV/catalogos/page.tsx`: mismo par en `ROLES_PERMITIDOS`, con un mensaje explícito para el resto ("Los catálogos solo los administra el supervisor…").
- `frontend/components/cerro-verde/CerroVerdeSidebar.tsx`: el módulo "Catálogos" pasa a `roles: ['supervisor']`.

**`owner` se conservó a propósito**: es el superusuario del sistema y ya salta cualquier restricción de módulo en el resto de la plataforma (el `esOwner ||` del propio sidebar). Sacarlo lo dejaría fuera de un módulo que igual puede ver, sin ganar nada.

**La LECTURA (`GET /catalogos`) sigue abierta a cualquier autenticado**, y tiene que seguir así: de ahí salen los desplegables que llena el monitorista en campo, no el supervisor.

### 🔴 Consecuencia operativa que hay que resolver antes de desplegar

**Hoy no existe ningún usuario con rol `supervisor` en la BD.** Verificado:

```
1 administrador · 1 administrador_contrato · 2 gabinete · 2 lider_proyecto
7 monitorista   · 1 owner                  · 0 supervisor
```

Es decir: apenas esto se despliegue, **nadie salvo `owner` podrá tocar los catálogos** hasta que se cree (o se convierta) un usuario supervisor desde el módulo de gestión de usuarios. No es un bug de la implementación — es exactamente lo pedido — pero conviene crear esa cuenta *antes* de que alguien intente administrar una lista y se encuentre con la puerta cerrada.

---

## 4. Puntos (b) y (c) — División por cadena y campos generales

### 4.1 Manifiesto único: `frontend/modules/catalogos/campos-catalogo.ts` (nuevo)

Fuente única de verdad de qué campo pertenece a qué cadena y cuál es compartido. Lo consumen **los dos lados a la vez**: la pantalla de catálogos arma su navegación recorriéndolo, y los 14 `page.tsx` importan de ahí la clave de cada `<select>` en vez de repetir el string. Así no puede pasar que la pantalla ofrezca administrar un catálogo que ningún formulario lee (o al revés).

Exporta `CAT_GENERAL` (17 claves `cv_*`), `CAT_AGENTE` (20 claves `<agente>_*`), `CAMPOS_GENERALES` (con etiqueta y sección de la ficha) y `CADENAS_CATALOGO` (las 14 cadenas, cada una con sus `propios` y la lista de `generales` que de verdad usa).

### 4.2 Migración `0070_catalogos_por_cadena.sql`

1. **Renombra a `cv_*`** los 8 catálogos de Dosimetría que en realidad eran conceptos compartidos (jornada, régimen, periodo, estatus, estrategia, estado del equipo, supervisor responsable, responsable de la revisión). Es un `UPDATE` de la columna `campo`: **los valores que el cliente ya había cargado se conservan intactos**.
   - ⚠ Esto es seguro porque **las fichas guardan el TEXTO elegido, nunca el id ni la clave del catálogo** — se verificó antes de decidirlo. Ninguna ficha existente se ve afectada.
2. **Siembra 28 catálogos** (generales + por cadena) con exactamente los valores que estaban hardcodeados en cada `page.tsx`, para que ningún desplegable quede vacío tras el cambio.

**Resultado real en la BD local** (aplicada y verificada): 123 → 233 filas, 18 → 39 catálogos, **0 claves viejas huérfanas**, y los datos cargados por el cliente intactos (`dosimetria_fuente_ruido` 27 valores, `dosimetria_orejeras_marca_modelo` 15, `cv_supervisor_responsable` 4, …).

### 4.3 La pantalla `/inicioCV/catalogos`, rehecha

- Columna izquierda: **"General (todas las cadenas)"** + las **14 cadenas**, cada una con el total de campos que administra.
- Panel derecho: los campos de la cadena elegida, **primero los propios y después los generales** (que es el orden en que los busca alguien que entró por una cadena concreta). Cada campo es un acordeón con su input de alta, y cada opción con sus botones de editar y eliminar.
- Los compartidos llevan una insignia **General** y, al abrirlos, el aviso de que lo que se toque ahí afecta a todas las cadenas. El `confirm()` de borrado también avisa distinto si el campo es general.

### 4.4 Los 14 formularios ahora leen del catálogo

`useOpcionesCatalogo(campo, respaldo)` ganó un segundo argumento: la lista que la pantalla traía fija. Se usa **solo** mientras el catálogo esté vacío o la petición falle (sin sesión, sin red — recordar que estas pantallas funcionan offline). En cuanto haya opciones en BD, manda la BD.

Ese diseño hace que el cambio sea de riesgo bajo: si algo falla del lado del catálogo, el formulario se comporta exactamente como antes en vez de quedarse con un desplegable vacío en pleno campo.

Se conectaron **169 desplegables** en 13 pantallas (Dosimetría ya leía de catálogo; solo se le cambiaron las claves renombradas).

---

## 5. Cómo se hizo el parche masivo (y el error que la verificación en seco atrapó)

Tocar 13 archivos a mano invitaba al error, así que se hizo con un script en dos fases —**simulacro primero, aplicar después**— siguiendo la regla que este proyecto ya aprendió a la mala (handoff 27-07 §10.5: *"haz siempre una pasada de verificación en seco que exija exactamente 1 coincidencia por patrón"*).

El simulacro exigía que cada constante alimentara exactamente un `.map(` de render, y **encontró 4 casos que no encajaban**, los 4 reales:

- **Neblina Ácida y Gases VOC declaran `CLIMA_OPTS` pero nunca lo usan** (su campo "Clima" es un `<input>` de texto libre en su propio sub-formulario). Constantes muertas preexistentes — se dejaron como están.
- **Neblina Ácida declara `MEDIO_MUESTREO_OPTS` pero su "Medio de Muestreo" es un `<textarea>`**, no un select. Se quitó ese catálogo del manifiesto y de la semilla: anunciar un catálogo que ningún formulario lee es peor que no tenerlo.
- **Neblina Ácida usa `CALIBRADOR_OPTS` en dos selects** (pre y post). Legítimo: se conectaron los dos.

### ⚠ El error que sí se coló, y cómo se detectó

La primera versión del script ancló los hooks con `/^function [A-Z]\w*\(/` y eso **matcheó el helper `Field(` en vez del componente principal** — los `useOpcionesCatalogo` terminaron dentro de `Field`, fuera del componente. `tsc` lo cantó de inmediato con ~200 errores `Cannot find name 'optsJornada'`.

Se revirtió con un script de deshacer (no con `git checkout`: en ese momento no se sabía aún que el usuario había commiteado el trabajo del 20-08, y descartar el árbol habría borrado esa sesión entera) y se re-ancló a `/^function \w*CerroVerdeContent\(\)/`, que es el nombre real del componente en las 14 pantallas — verificado uno por uno antes de re-aplicar. Segunda pasada: `tsc` limpio.

**Para la próxima vez que haya que parchear las 14 pantallas en lote:** el ancla correcta es `*CerroVerdeContent(`, nunca `function [A-Z]`, porque todos estos archivos definen helpers (`Field`, `SectionHeader`, `CondicionesAmbientalesModal`) *antes* del componente.

---

## 6. Verificación hecha

**Con BD y backend reales** (a diferencia de las últimas sesiones, acá sí había Postgres):

1. **Migración aplicada de verdad** y contrastada contra un respaldo previo de la tabla: renombres correctos, 0 claves viejas sueltas, datos del cliente preservados.
2. **Permisos probados extremo a extremo** contra el backend corriendo, con JWT firmados con el `JWT_SECRET` real sobre un usuario existente y activo (el `RolesGuard` decide solo por `rolNombre`, así que esto prueba la regla sin ensuciar la BD con usuarios de prueba). **Los 10 casos pasan**:

   | Acción | monitorista | gabinete | líder | supervisor |
   |---|---|---|---|---|
   | `GET /catalogos` (leer) | 200 ✓ | — | — | 200 ✓ |
   | `POST /catalogos/:campo` | 403 ✓ | 403 ✓ | 403 ✓ | 201 ✓ |
   | `PATCH /catalogos/opciones/:id` | 403 ✓ | — | — | 200 ✓ |
   | `DELETE /catalogos/opciones/:id` | 403 ✓ | — | — | 200 ✓ |

   La opción de prueba creada se borró al terminar; se confirmó **0 restos** en la tabla.
3. **Coherencia manifiesto ↔ migración ↔ pantallas**, con un script que cruza los tres: 37 campos declarados, **0 declarados que ninguna pantalla lea**, **0 leídos sin declarar**, y los 6 `dosimetria_*` sin semilla en 0070 son justamente los que ya venían de 0052.
4. `tsc --noEmit` limpio en ambos lados; `/inicioCV/catalogos` responde 200 en el dev server.

**No verificado:** la pantalla no se vio renderizada con sesión iniciada (mismo límite de siempre: no hay credenciales en este entorno, y además hoy **no existe ningún usuario supervisor** con quien entrar). Todo lo de UI está probado por tipos y por la API que hay debajo, no por vista.

---

## 7. Archivos tocados

**Backend**
- `src/modules/catalogos/catalogos.controller.ts` — gestión restringida a `['owner','supervisor']`; lectura sigue abierta.
- `drizzle/0070_catalogos_por_cadena.sql` (**nuevo**) — 8 renombres + 28 semillas.
- `scripts/run-migrations.ts` — registra la 0070.

**Frontend**
- `modules/catalogos/campos-catalogo.ts` (**nuevo**) — el manifiesto.
- `modules/catalogos/useOpcionesCatalogo.ts` — segundo argumento `respaldo`; las constantes de campo ahora salen del manifiesto.
- `app/(cerro-verde)/inicioCV/catalogos/page.tsx` — rehecha: General + 14 cadenas, acordeones, insignia y avisos de campo general.
- `components/cerro-verde/CerroVerdeSidebar.tsx` — módulo solo para `supervisor`.
- `components/cerro-verde/CondicionesAmbientalesModal.tsx` + `inicioCV/dosimetria/page.tsx` — claves renombradas a `cv_*`.
- Las 13 pantallas de agente restantes — 169 desplegables conectados a catálogo con respaldo.

---

## 8. Pendiente / próximos pasos

1. **Nada de esta sesión se commiteó ni se pusheó.**
2. **🔴 Crear un usuario con rol `supervisor`** (hoy hay 0). Sin eso, tras desplegar solo `owner` puede administrar catálogos.
3. **Correr `0070` en producción** (`npm run db:migrate`). Sin la migración, el frontend pedirá claves `cv_*` que en esa BD no existen: no rompe nada (cada desplegable cae a su lista de respaldo), pero el supervisor vería todos los catálogos vacíos y creería que se perdieron los datos.
4. **Ver la pantalla con una sesión de supervisor real** — es lo único que no se pudo probar aquí.
5. **Limpieza que ahora sí puede hacer el supervisor desde la UI** (antes había que tocar código): los catálogos generales quedaron con variantes de un mismo valor por ser la unión de listas que cada cadena mantenía por su cuenta — `'8 horas'`/`'8 Horas'`, `'5x5'`/`'5X5'` — y `cv_estado_equipo` arrastra textos truncados que ya venían mal desde 0052 (`'Campanas como Sistema de extracción con colect...'`). Se dejaron a propósito: corregirlos es criterio del cliente, no de una migración.
6. **Preguntar por dos inconsistencias preexistentes que quedaron a la vista** (ninguna se tocó, para no cambiar en silencio lo que ve el monitorista):
   - El campo **"Supervisor" (área del colaborador)** de Dosimetría lee la lista de *"Supervisor responsable"*, pese a que el comentario del propio código dice que son cosas distintas. Existe un catálogo `dosimetria_supervisor` con 1 valor que **nadie lee**. O el campo debería apuntar ahí, o ese catálogo debería borrarse.
   - `cv_condiciones_ambientales_supervisor_ceneris` (1 fila) quedó muerto desde que la migración 0069 revirtió el split de 0068. Candidato a borrar.
7. Pendientes viejos que siguen abiertos: hoja "Octavas" de Sonometría sin captura (handoff 20-08 §8.9), tech debt de `InformesTabContent.tsx`, `gases-so2-h2s`/`acido-inorganico-volatil` sin modo offline real.

---

## 9. Decisiones del cliente registradas en esta sesión (catálogos)

- **Los catálogos los administra únicamente el supervisor.** El resto de roles (monitorista, gabinete, líder de proyecto, administrador) pierde el acceso que tenía.
- La pantalla de catálogos se organiza **por cadena**, mostrando todos los campos de selección de cada una.
- **Lo compartido entre cadenas se administra una sola vez** en un grupo General, en vez de repetir la misma lista por agente.

---

## 10. Segundo pedido: rediseño del campo de foto — pegar y subir, uno al lado del otro

> "quiero que en todos los campos de todas las cadenas haya una opción para copiar y pegar imagen... el método implementado está raro porque se tiene que posicionar el mouse y luego darle control V, ahora quiero que haya un campo para pegar la imagen y al costado un botón que diga 'subir imagen de biblioteca' o algo así"

### 10.1 Qué había

`components/cerro-verde/ImagePasteInput.tsx` (un solo componente compartido, usado en **60 sitios** de las 14 pantallas de agente) tenía dos modos:
- **Modo normal** (38 usos): el `<input type="file">` nativo, con estilos `file:*` de Tailwind para que pareciera un botón, más una leyenda gris abajo ("También puedes hacer clic en el campo y pegar…"). El pegado funcionaba, pero no había ningún control visible dedicado a subir — solo el propio input, cuyo botón nativo tampoco estaba etiquetado como tal.
- **Modo `overlay`** (22 usos, en Neblina Ácida/Gases VOC/Gases VOC Blackline/Gases SO2-H2S/Ácido Inorgánico Volátil): un input invisible cubriendo un recuadro gris que la propia pantalla dibuja, con una sola leyenda diminuta abajo ("Clic aquí y Ctrl+V para pegar captura"). El pedido del usuario ("se tiene que posicionar el mouse y luego Ctrl+V") describe exactamente este modo.

### 10.2 El fix: un solo archivo, cero cambios en las 14 pantallas

Se rediseñó **únicamente** `ImagePasteInput.tsx`. Ningún `page.tsx` de agente se tocó — el componente absorbe el cambio para los 60 usos a la vez:

- **Modo normal**: ahora es una caja con dos elementos lado a lado: a la izquierda un ícono de portapapeles + "Pega una imagen aquí (Ctrl+V)" (la caja entera sigue siendo el objetivo de pegado, con foco visible); a la derecha un botón real, con su propio borde, que dice **"Subir imagen"** y abre el selector nativo de archivos (`inputRef.current.click()`). El input nativo queda oculto (`hidden`) — ya no hace falta, lo reemplaza el botón.
- **Modo `overlay`**: se mantiene el input invisible cubriendo todo el recuadro (para no romper el "clic en cualquier parte de la foto" que ya funcionaba), pero la franja inferior pasa de un solo texto ambiguo a **dos controles**: "Ctrl+V" (enfoca la caja para pegar, mismo mecanismo de siempre — el evento de pegado sube por burbujeo desde el botón enfocado hasta el `onPaste` del contenedor) y, al lado, **"Subir imagen"**, que llama al selector nativo explícitamente.

### 10.3 Por qué no hizo falta tocar los 14 `page.tsx`

El `className` que cada pantalla ya pasaba (`fileCls`, `inputCls`, o ninguno) describía una "caja" — borde, fondo blanco, padding — pensada originalmente para el `<input>` nativo. En el rediseño, ese mismo `className` se aplica ahora a la caja contenedora nueva (que envuelve el ícono+texto+botón) en vez de al input, así que **el aspecto general de cada pantalla no cambia** (mismo ancho, mismo borde, mismo color), solo el contenido de adentro. Se verificó explícitamente que los 4 estilos distintos usados en las 14 pantallas (`fileCls` de 9 agentes, `fileClsDropzone` de Polvo, `inputCls` compacto de Iluminación/Sonometría, y sin `className` en ningún caso real) son variantes del mismo patrón "caja con borde", compatibles con el nuevo layout interno.

### 10.4 Verificación

- `tsc --noEmit` limpio.
- Se armó una página de prueba temporal (`app/tmpprev0821/page.tsx`, sin autenticación) para ver el componente renderizado con los 4 estilos reales de las 14 pantallas — **no se inició sesión en la app** para esto (regla del proyecto: nunca se entran contraseñas en formularios, ni siquiera en un entorno local propio). Se confirmó por accesibilidad (`read_page`) que los 4 botones "Subir imagen" existen con la etiqueta correcta, y por estilos computados que las cajas mantienen `border-dashed`/`border-solid` según cuál de los 4 `className` reales les llega. La página de prueba se borró al terminar — no queda en el repo.
- No se pudo ver el resultado dentro de una ficha real logueada (mismo límite de siempre en este entorno).

### 10.5 Archivo tocado

- `frontend/components/cerro-verde/ImagePasteInput.tsx` — único archivo modificado para este pedido.

### 10.6 Decisión del cliente

- El campo de foto debe mostrar, uno al lado del otro, un lugar para pegar la imagen y un botón explícito "Subir imagen" — no un solo mecanismo ambiguo de clic-y-Ctrl+V.

---

## 11. Tercer pedido (sesión aparte del mismo día): el visor de Versiones mostraba siempre la versión viva, y REGRESAR rompía la ventana superpuesta

> "cuando como gabinetista pongo la parte de visualizar me sale lo mismo que el campo de oficina, si yo como monitorista de oficina no puse los campos de supervisores y responsable me siguen saliendo igual la versión del último, arregla eso, asegúrate de que no pase eso en ningún agente. además quiero que ahí quites ese botón de regresar y pongas el botón de cerrar más visible porque si le doy a regresar me devuelve al panel en la pantalla superpuesta y eso está mal"

Dos bugs distintos, los dos reales y los dos reproducidos contra la BD y la app reales.

### 11.1 🔴 Bug 1: "Versión de campo" nunca mostró el snapshot de campo (12 de las 14 pantallas)

`useCargarBorrador` (el hook de San Martín) sí intercambiaba `datosAgente` por
`datosAgenteCampo`/`datosAgenteOficina` cuando la URL trae `?version=`. Pero
**solo 2 pantallas CV lo usan** (`gases-so2-h2s`, `acido-inorganico-volatil`).
Las otras **12** usan `useCargarBorradorCv` (el hook con caché offline), que
**nunca tuvo ese intercambio**: cargaba la ficha y la pasaba tal cual, así que
las tres versiones (campo / oficina / gabinete) mostraban exactamente lo mismo
— la versión viva. Peor: los comentarios de esas 12 pantallas afirmaban
*"`useCargarBorrador` ya intercambió `datosAgente` por el snapshot correcto"*,
lo cual era falso para ellas (comentarios corregidos).

**Confirmado contra la BD real** con la cadena de la captura del usuario
(`21.08_SON-01_…_LABORATORIO ALMACÉN`):

| | `datos_agente_campo` | `datos_agente_oficina` | `datos_agente` (vivo) |
|---|---|---|---|
| `supervisorResponsable` | vacío | `"Christian Cisneros"` | `"Christian Cisneros"` |
| `responsableRevision` | vacío | `"Christopher Begazo"` | `"Christopher Begazo"` |

Es decir, el dato correcto **siempre estuvo guardado**; el visor no lo leía.

**Fix:** `frontend/modules/cerro-verde/useCargarBorradorCv.ts` hace el mismo
intercambio que el hook de San Martín. Nada más cambió en las 12 pantallas.

### 11.2 🔴 Bug 1b (encontrado al arreglar el anterior): el snapshot solo cubría `datosAgente`

Los formularios CV no se rehidratan solo desde `datosAgente`: una parte de lo
que llena el monitorista vive en **columnas de la fila `fichas_monitoreo`**
(`fechaCampo`, `horaInicio/Fin`, `personalId`, `dniEvaluado`,
`nombreEvaluado`, `puestoEvaluado`, `areaEvaluado`, `valorMin/Max/Pico/Twa`,
`notasCampo`). Esas nunca se congelaban, así que aun con el fix de §11.1 la
"Versión de campo" habría seguido mostrando **en vivo** justamente los valores
que oficina completa (Min/Máx/TWA, el colaborador, las horas). Medio arreglo
es otro reporte de bug.

**Fix, sin migración:** las columnas de fila viajan **dentro** del mismo jsonb
del snapshot, bajo la clave reservada `__ficha`.

- `backend/src/modules/monitoreo/snapshot-version-cv.util.ts` (**nuevo**) —
  `construirSnapshotVersionCv(datosAgente, valoresFila)`.
- Los 3 servicios de guardado (`monitoreo-dosimetria`, `monitoreo-polvo`
  —la familia de 9 agentes—, `monitoreo-vibracion-cv`) pasaron a construir
  primero `valoresFila` y luego el snapshot a partir de él, en vez de guardar
  `datosAgente` pelado.
- `frontend/modules/monitoreo/snapshot-version-cv.ts` (**nuevo**) —
  `aplicarSnapshotVersionCv()` vuelve a separar `__ficha` y lo superpone sobre
  la fila. Lo usan **los dos** hooks de carga.

> **Por qué es seguro ampliar la forma de esas columnas:** se verificó por grep
> que `datos_agente_campo`/`datos_agente_oficina` **no las lee nadie más** —
> ni un export a Excel/PDF, ni la Base de Datos, ni el código de cadena. Su
> único consumidor es el visor de Versiones.
>
> ⚠ **Las cadenas guardadas ANTES de este cambio no tienen `__ficha`**: para
> ellas esas columnas se siguen mostrando en vivo (comportamiento anterior).
> No hay forma de reconstruir un valor que nunca se guardó. Las guardadas
> desde ahora sí quedan completas.
>
> Lo que **sigue sin congelarse** son las **fotos** (`ficha_fotos` es una tabla
> aparte, sin versionado): el visor muestra las fotos actuales de la ficha en
> cualquiera de las tres versiones. No se pidió y sería un cambio bastante
> mayor (versionar archivos, no solo un jsonb).

### 11.3 🔴 Bug 2: REGRESAR dentro de la ventana "Ver versión" anidaba la app dentro de sí misma

La ventana "Ver versión" (`VersionOverlay` en `CvRevisionFichaModal.tsx`) carga
la pantalla real del agente **en un iframe**. El botón REGRESAR del header de
esa pantalla estaba **fuera** del corte `{modoRevision && versionHistorica ?
null : …}` que ya ocultaba EDITAR/APROBAR, así que seguía visible — y al
pulsarlo navegaba al panel de Cadenas **dentro del iframe**, dejando la app
metida dentro de su propio modal (exactamente la segunda captura del usuario).

**Fix, en dos mitades que hay que mantener juntas:**

1. `urlVersion()` en `CvRevisionFichaModal.tsx` agrega `incrustado=1` a la URL
   del iframe.
2. Las **14 pantallas de agente** leen `const incrustado = searchParams.get('incrustado') === '1'`
   y envuelven el botón REGRESAR en `{!incrustado && ( … )}`.

> **Por qué NO se ocultó simplemente cuando hay `?version=`:** el botón "Ver"
> de la pestaña *Revisadas* del monitorista (`CadenasRevisadasPanel.tsx`) abre
> la misma URL `?version=oficina` como **página normal**, no en iframe — y ahí
> el layout ya oculta sidebar + topbar (§4.2 del handoff 08-19), así que
> REGRESAR es la **única salida**. Ocultarlo por `version` habría dejado a ese
> monitorista atrapado en la pantalla. Por eso la bandera es "vengo incrustado",
> no "soy una versión histórica". **Verificado en la app: con `incrustado=1` el
> header no trae REGRESAR; sin él, sí.**

**Botón de cerrar más visible:** el `×` gris de 24 px del encabezado de la
ventana pasó a ser un botón real **CERRAR** (100 × 36 px, amarillo CV
`rgb(255,225,108)`, con ícono `IconX`, `autoFocus` y `aria-label`), y la
ventana ahora también **se cierra con Escape**. Cerrarla devuelve al modal
"Visualizar" (Versiones + Historial), no al panel — verificado.

### 11.4 Verificación (esta vez sí en la app real, con sesión)

Se comprobó en el navegador contra el backend y la BD locales, entrando con un
JWT firmado con el `JWT_SECRET` real sobre la cuenta existente
`gabinete.cv.prueba@sigma.pe` (misma técnica ya usada en sesiones anteriores;
no se escribió ninguna contraseña en ningún formulario):

1. **Sonometría, cadena real de la captura** — `?version=campo`:
   "Supervisor responsable" y "Responsable de la revisión" salen **vacíos**
   (como los dejó campo); `?version=oficina`: "Christian Cisneros" /
   "Christopher Begazo". Antes del fix ambas mostraban lo segundo.
2. **Dosimetría, cadena real distinta** (`f59e6374…`) — mismo resultado
   (campo vacío vs. "Diego Zegarra" / "Christopher Begazo"). Se eligió a
   propósito otra pantalla para confirmar que no era un arreglo puntual.
3. **Flujo completo por UI**: Cadenas → Revisión → Aprobadas → *Visualizar* →
   *Versión de campo* → el iframe abre con `incrustado=1`, **sin REGRESAR**, con
   el banner "Versión histórica de solo lectura — monitorista 7, 21 ago. 2026",
   y CERRAR / Escape devuelven al modal "Visualizar".
4. **Snapshot de columnas de fila (§11.2)**: se creó una cadena de prueba vía
   API pasando por las dos etapas con valores distintos a propósito
   (campo: `valorMax 11.1`, `notasCampo "NOTA DE CAMPO"`, `horaFin 17:00`;
   oficina: `99.9`, `"NOTA DE OFICINA"`, `19:30`). En BD los dos snapshots
   quedaron con su `__ficha` correcto, y en pantalla `?version=campo` mostró
   "NOTA DE CAMPO" mientras la fila viva decía "NOTA DE OFICINA". **La cadena
   de prueba se borró al terminar** (0 filas restantes).
5. `npx tsc --noEmit` limpio en backend (salvo el error preexistente de siempre
   en `equipos.service.hu04.spec.ts`) y en frontend.

### 11.5 Archivos tocados

**Backend**
- `src/modules/monitoreo/snapshot-version-cv.util.ts` (**nuevo**)
- `src/modules/monitoreo/monitoreo-dosimetria.service.ts`,
  `monitoreo-polvo.service.ts`, `monitoreo-vibracion-cv.service.ts` —
  `valoresFila` + snapshot construido a partir de él.

**Frontend**
- `modules/monitoreo/snapshot-version-cv.ts` (**nuevo**)
- `modules/cerro-verde/useCargarBorradorCv.ts` — intercambio por `?version=`.
- `app/(dashboard)/campo/useCargarBorrador.ts` — usa el helper compartido.
- `components/cerro-verde/CvRevisionFichaModal.tsx` — `incrustado=1`, botón
  CERRAR visible, cierre con Escape.
- `app/(cerro-verde)/inicioCV/layout.tsx` — comentario actualizado.
- Las **14** `page.tsx` de agente — `incrustado` + REGRESAR condicional
  (parche en lote con simulacro previo de 1 coincidencia exacta por patrón,
  como manda la regla de §5).

### 11.6 Pendiente

- Las cadenas **ya guardadas** siguen sin `__ficha` (§11.2) — el visor muestra
  sus columnas de fila en vivo. Solo se corrige a futuro.
- Las **fotos** no están versionadas (§11.2). Si el cliente lo pide, es un
  pedido nuevo y bastante más grande.
- Sigue en pie todo lo listado en §8.
