# HU-28 · Crear y editar agentes de higiene sin código

**SIG-104 · Subtareas SIG-482 (editor y vista previa), SIG-483 (validar y publicar), SIG-484 (clonar desde la biblioteca) · Depende de HU-26 · 17/11/2026**

## Qué hace

En **Administración del espacio → Configuración → Editor visual de agentes**, un administrador puede:

1. **Crear** un agente nuevo, que empieza con un formulario base.
2. **Clonar** un agente de la **biblioteca global**, que es el catálogo oficial `CATALOGO_AGENTES_HIGIENE` (17 agentes), con un formulario de partida según su tipo.
3. **Ajustar** el formulario arrastrando y soltando campos (texto, texto largo, número, fecha, hora, lista, sí/no) y secciones. Todo también se puede hacer con teclado: clic en la paleta y botones ↑ ↓ ✕.
4. Ver una **vista previa** en vivo, tal como se vería la ficha.
5. **Validar**: el backend revisa el esquema mientras se edita y muestra cada error junto al campo. Ejemplos: claves repetidas o inválidas, listas con menos de 2 opciones, mínimo mayor que máximo, secciones vacías y propiedades que no aplican al tipo.
6. **Publicar** como versión nueva, con motivo. Usa el mecanismo de HU-26: versión esperada (409 si otro publicó antes), fila inmutable en `agente_definicion_versiones` y las fichas existentes sin cambios.

Los cambios sin publicar se guardan como borrador en el navegador y se recuperan al volver.

## Criterios de aceptación

| CA | Cómo se cumple |
|---|---|
| 1. Arrastrar y soltar campos y secciones, con vista previa | Paleta arrastrable, reordenar campos (también entre secciones) y secciones, y vista previa en vivo. |
| 2. Valida el esquema antes de publicar | `POST …/editor-agentes/validar` mientras se edita. El botón Publicar se habilita solo con un esquema válido, y la publicación vuelve a validar (422 si no es válido). |
| 3. Publica como versión nueva sin romper fichas previas | El formulario forma parte de la definición versionada de HU-26. Una ficha nueva copia el formulario vigente, y una ficha anterior conserva el suyo. |
| 4. Clonar un agente de la biblioteca global | `POST …/editor-agentes/clonar` crea una copia en el espacio con su propia versión 1. El catálogo no cambia. |

## Decisiones para no romper lo existente

- **Alcance:** el editor diseña, valida, previsualiza y versiona. **La captura en campo con formularios diseñados no es parte de esta HU.** Por eso un agente creado o clonado queda **inactivo**, y `PUT …/agentes` rechaza activarlo (422).
- **Los agentes de formulario en código no se convierten.** Se ven en solo lectura y se pueden clonar. El trigger `hu28_motor_formulario` impide pasar un agente de código a diseñado y viceversa, porque sus fichas y exportaciones dependen del código.
- **Migración aditiva `0132_editor_agentes.sql`:**
  - Agrega dos columnas opcionales a `agentes_monitoreo`: `formulario_esquema` y `clonado_de`.
  - Amplía `definicion_agente_actual()` solo cuando hay formulario. Para todos los agentes anteriores la definición sale idéntica (verificado: 0 diferencias).
  - Lleva el número 0132: 0126–0128 son de HT-21, 0129–0130 de HU-34 y 0131 de HU-26.
  - No crea tablas nuevas, así que no hay nada que agregar a RLS.
- **Sin dependencias nuevas:** el arrastrar y soltar usa la API nativa del navegador y el validador está en TypeScript propio, así que no cambia ningún `package-lock`.
- **El diseño se adapta al ancho del panel** (`@container`), no al de la ventana.

## API (`/configuracion-espacio/:codigo/editor-agentes`)

Solo pueden usarla el owner y el administrador del espacio; el resto recibe 403.

| Método y ruta | Uso |
|---|---|
| `GET /` | Agentes del espacio con motor y versión vigente |
| `GET /biblioteca` | Biblioteca global con formulario de partida |
| `GET /:id` | Agente con su formulario (`editable: false` si es de código) |
| `POST /validar` | `{ formulario }` → `{ valido, errores[{ruta, mensaje}] }` |
| `POST /` | Crear `{ nombre, tipoReferencia, metaPuntosPorDia, descripcion? }` |
| `POST /clonar` | `{ origen, nombre }` |
| `POST /:id/publicar` | `{ versionActual, formulario, descripcion?, metaPuntosPorDia?, motivo }` |

## Verificación de desarrollo

- **Pruebas unitarias:**
  - Backend `formulario-esquema.spec.ts`: 31/31, incluidas las 17 plantillas de la biblioteca.
  - Frontend `editor-agentes.test.mjs`: 9/9.
- **Regresión relacionada:** 13 suites y 276 pruebas de Jest OK; frontend `npm test` 24/24; `tsc` limpio en frontend y backend.
- **Prueba de desarrollo contra el API real:** 30/30. Incluye:
  - permisos (401 y 403);
  - clonar, crear y publicar v2 a v4;
  - 400, 404, 409 y 422;
  - ficha creada en v2 que sigue idéntica tras publicar v3;
  - el panel de HU-26 conserva el formulario;
  - protecciones de la base de datos.
- **Pantalla (Edge, 1440 px):** clonar, arrastrar desde la paleta, reordenar campos y secciones, teclado, validación en vivo y publicación.
- **Límite conocido:** en el celular (390 px), la página de administración completa se desborda por la barra lateral global. Pasa igual en los demás paneles (OBS-36 y OBS-71); no es de este editor.

La QA formal de la HU va en SIG-485, sobre `develop` ya integrado.
