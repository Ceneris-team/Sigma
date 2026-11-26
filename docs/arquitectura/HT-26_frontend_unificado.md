# HT-26 — Frontend único por módulos del tenant

Fecha: 2026-11-24. Historia: SIG-65. Subtareas: SIG-326 a SIG-329.

## Estado

La implementación de T01–T03 está realizada. **T04 y el cierre del CA3 quedan
pendientes de una ejecución E2E satisfactoria**. No se marca la historia como
terminada ni se presume paridad funcional por haber pasado pruebas unitarias.

La revisión parte de HEAD `c01fcb88` y del árbol local. Se conservaron los cambios
previos de HT-42 y HT-44. La auditoría de `58dd06e` no describe este estado:
el grupo `(cerro-verde)` y las páginas `inicioCV` ya no existían, pero seguían
sus componentes, utilidades y redirección, usados desde la app de espacios.

## Inventario y cambios

El [inventario completo](HT-26_inventario.json) registra 45 movimientos de
archivos, sus identificadores y los endpoints originales de 48 archivos.

| Origen                                  | Destino / decisión                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| `components/cerro-verde/`               | `components/fichas-plantilla/`; nombres `Plantilla*` para las piezas compartidas   |
| `modules/cerro-verde/`                  | `modules/fichas-plantilla/`; captura, fotos, equipo y extracción PDF por capacidad |
| `FormularioCV.tsx` / `FormularioSM.tsx` | `FormularioExcel.tsx` / `FormularioDescriptor.tsx`                                 |
| `campo/cerro-verde-agentes.ts`          | `campo/agentes-plantilla.ts`                                                       |
| `cerro-verde-cadenas.util.ts`           | `cadenas-plantilla.util.ts`                                                        |
| `snapshot-version-cv.ts`                | `snapshot-version-plantilla.ts`                                                    |
| Redirección `/inicioCV/*`               | Retirada; las pantallas enlazan directamente al espacio de la URL                  |

Los parsers PDF de dosimetría, sonometría y vibración se conservan dentro del
módulo técnico. Las dos familias de formularios se seleccionan mediante
`motor_export` del preset: `excel_plantilla` o `pdf_descriptor`. No se seleccionan
pantallas mediante comparaciones con códigos o nombres de cliente.

La metadata global describe el producto SIGMA. Las imágenes de marca de los
tenants permanecen como datos de identidad visual; no son componentes ni
rutas de aplicación particulares.

## Navegación

`frontend/lib/menu-tenant.ts` construye el menú a partir de la intersección de:

1. `modulosActivos` del tenant.
2. `modulos` visibles para el rol, devueltos por el API de navegación.
3. Entradas técnicas de `modulos-rutas.ts`, según el motor del preset.

Se respeta el orden del tenant y se eliminan duplicados. La misma regla filtra
enlaces de Campo/Informes, los accesos a límites, plantillas y conflictos, y la
campana de pendientes. Inicio también verifica módulos encendidos y visibles.

En Cadenas, Informes desaparece de las sub-vistas cuando su módulo está apagado.
La pestaña para crear fichas y sus accesos desaparecen si Campo está apagado;
una URL con una sub-vista no disponible cae en una permitida. Se conservan los
roles monitorista, gabinete y el modo híbrido. El proxy mantiene el control de
URLs directas con la lista de módulos del API; la autorización del backend
continúa siendo obligatoria.

## Rutas para los usuarios existentes

| Ruta anterior           | Ruta única actual                                        |
| ----------------------- | -------------------------------------------------------- |
| `/inicioCV`             | `/espacios/[codigo]/inicio`                              |
| `/inicioCV/nueva-ficha` | `/espacios/[codigo]/cadenas`                             |
| `/inicioCV/<agente>`    | `/espacios/[codigo]/campo/<agente>`                      |
| `/inicioCV/firmas`      | `/espacios/[codigo]/firmar-cadenas`                      |
| `/inicioCV/informes`    | `/espacios/[codigo]/cadenas?tab=revision&vista=informes` |

La aplicación ya no genera ni resuelve las rutas de la columna anterior.
Los marcadores externos que aún las utilicen deben actualizarse. Los botones
REGRESAR de los 14 agentes conservan `proyectoId` y usan el espacio de la URL,
en vez de redirigir por el programa de la sesión.

## Compatibilidad de datos

Los endpoints de negocio conservan su contrato, incluidos los sufijos `-cv`
que aún expone la API. Renombrar un archivo no autoriza cambiar esos endpoints.
La prueba del inventario compara sus firmas originales con las actuales.

También se conservan `cv_offline_cache_v1:`, `cv_offline_pendientes_v1`, la
colección cifrada `campo-cv-fichas`, los identificadores `cv_*` de catálogos y la
lectura de `cerro-verde-theme` para migrar la preferencia histórica. Son claves
persistidas o contratos de datos; cambiarlas sin migración ocultaría trabajo
pendiente. Las fichas y snapshots existentes no se transforman en esta tarea.

Se especificó `tailwindcss/index.css` en la importación de estilos: Webpack
estaba resolviendo la entrada JavaScript del paquete como CSS. Es la misma hoja
de estilos exportada por Tailwind. Las pruebas usan un directorio Next aislado
y fuentes locales de fixture, sin sustituir las fuentes de la aplicación normal.

## Verificación

| Comprobación local                               | Resultado                                                     |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `npm --prefix frontend test`                     | 71 pruebas correctas, incluidas las 6 comprobaciones de HT-26 |
| `npm --prefix frontend run typecheck`            | Correcto                                                      |
| ESLint de menú, shell, pestañas y página Cadenas | 0 errores; una advertencia previa sobre `<img>` del logo      |
| Compilación directa de CSS con PostCSS/Tailwind  | Correcta                                                      |
| E2E HTTP local                                   | Bloqueado por `connect EACCES 127.0.0.1:3100`                 |

El build de producción aislado, con Webpack y fuentes de fixture, se detuvo por
`EPERM` al crear `.next-ht26-build/types/app/(espacios)/espacios/[codigo]/(app)/campo/carga-data`.
No se declara una compilación de producción satisfactoria.

Se probó adicionalmente un transporte HTTP en memoria. Llegó al proxy y a la
compilación de la pantalla inicial, pero no completó la navegación; no se
conserva esa alternativa experimental ni se presenta como prueba aprobada.

La [evidencia E2E](HT-26_e2e.json) registra el resultado real. La suite preparada
usa Chromium y Next reales contra una API de fixtures aislada, sin acceso a la
base de datos. Cubre render y regreso de 14 agentes, menú en dos tenants,
módulos apagados, gabinete, borradores, cola cifrada/sincronización, descargas y
versiones históricas. Los archivos de descarga son fixtures: esa comprobación
verifica el contrato del frontend, no el contenido de PDFs generados en producción.

Para ejecutarla en un entorno con HTTP local y Chromium disponibles:

```powershell
npm --prefix frontend run test:ht26
npm --prefix frontend run test:ht26:e2e
```

Puede indicarse `HT26_CHROMIUM` con la ruta del navegador, y `HT26_WEB_PORT` /
`HT26_API_PORT` para usar otros puertos. La suite no pide ni usa credenciales
reales. `.github/workflows/frontend-unificado.yml` permite repetirla en CI y
conservar sus evidencias; el workflow no se ha ejecutado desde esta sesión.

## Criterios de aceptación

| Criterio                                                             | Estado                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| CA1: sin rutas ni componentes con nombre de cliente                  | Implementado; guardia estática sobre nombres, rutas e imports                    |
| CA2: navegación por flags del tenant                                 | Implementado; helper único, pruebas de flags y regresión del caché de navegación |
| CA3: usuarios anteriores conservan funcionalidad, demostrado con E2E | Pendiente: ejecución de navegador bloqueada en este entorno                      |

Antes de cerrar SIG-329 / SIG-65 debe pasar la suite E2E y revisarse la paridad
contra un entorno integrado de CV con roles reales, en especial aprobación,
firma final, importación de PDFs y exportaciones con datos existentes.
