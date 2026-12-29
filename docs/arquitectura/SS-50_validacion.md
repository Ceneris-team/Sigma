# SS-50 / HT-28 · Evidencia de desarrollo

## Compatibilidad para la próxima versión

Los seis GET de exportación y los dos POST de vibración de SS-50_inventario.json devuelven HTTP 410, un enlace de sustitución y la ruta nueva en el campo ruta. El cliente debe cambiar el segmento -cv por -plantilla y reenviar la solicitud al contrato indicado. Comunicar el cambio a integradores antes de publicar en main.

La cola de plantillas lee la colección anterior, vuelve a cifrar cada borrador con la clave de destino y cambia ambas entradas en una transacción de IndexedDB. Si no puede descifrar la entrada o hay conflicto, conserva la original. El tema se sigue leyendo desde las preferencias históricas y se guarda en sigma:tema.

Fecha: 14/12/2026 (Lima). Rama: `feat/ss-50-HT-28-Unificar-frontend-y-retirar-rutas-por-cliente`.
Commit base: `ca868be3ca4692d5ea56aee4378952a86510fa56`. Esta evidencia corresponde a cambios de trabajo sobre esa base; no se atribuye un SHA de entrega antes de crear el commit.

## Alcance y criterios

| Criterio / subtarea | Comprobación y evidencia |
| --- | --- |
| CA-01 / SS-144 | Inventario de los 45 movimientos frontend ya existentes y de los 6 servicios, 15 plantillas y 8 rutas retirados en SS-50. Ver `SS-50_inventario.json` y `HT-26_inventario.json`. |
| CA-02 / SS-145 | Menú común por módulos activos y visibles, orden, duplicados, dos motores y módulos desconocidos. Pruebas en `menu-tenant.test.mjs`; recorrido de CV y otro espacio en el E2E. |
| CA-03 / SS-146 | Rutas y clases canónicas por formato, retirada de archivos anteriores, quince hashes originales idénticos, conservación de guards, autor y contratos de exportación. Compatibilidad de borradores previos sin duplicar fichas al reintentar fotos. |
| CA-04 / SS-147 | Recorrido de navegador en `SS-50_e2e.json`, con resultado y fecha de cada caso. Consultar el estado final del informe; un informe `en_curso`, `bloqueada` o `fallida` no acredita aprobación. |

## Resultados locales

| Comprobación ejecutada | Resultado |
| --- | --- |
| `npm --prefix frontend test` | **130/130**, sin omisiones. Log: `.artifacts/ss50/frontend-tests.log`. |
| `npm --prefix frontend run test:ht28` | **10/10**, incluidas navegación, hashes y recuperación del borrador antiguo. Incluidas también en las 130 anteriores. |
| Jest backend `ss50.spec.ts` | **10/10**, dos suites, sin omisiones. Reporte: `.artifacts/ss50/jest-backend.json`. |
| E2E del frontend de producción | **28/28**, cero fallos. Informe final: `docs/arquitectura/SS-50_e2e.json`. Capturas: catorce formularios, dos menús y tres pantallas de informes en `.artifacts/ss50/e2e/`. |
| Generación real de PDF | Tres documentos generados desde las plantillas reales; cabecera PDF válida y página presente. Archivos: `.artifacts/ss50/pdfs/prueba-vibracion.pdf`, `prueba-iluminacion.pdf`, `prueba-sonometria.pdf`. |
| Pruebas de pipeline y resumen Jest | **28/28**, cuatro nuevas para renombres y 24 existentes. Comando: `node --test scripts/ci/lint-renombres.test.mjs scripts/ci/pipeline.test.mjs scripts/ci/resumir-jest.test.mjs`. |
| Tipos frontend y backend | Ambos comandos `typecheck` terminaron con código 0. |
| Build backend | `npm --prefix backend run build`: código 0. |
| Build frontend | Turbopack y comprobación TypeScript: código 0. Log: `.artifacts/ss50/frontend-build.log`. |
| ESLint frontend completo | Código 0: 0 errores, 88 advertencias existentes. |
| ESLint de las dos suites backend nuevas | Código 0, sin errores ni advertencias. |
| Lint comparado del backend modificado | **24 archivos, 0 con errores nuevos** frente a su archivo de origen. Reporte local: `.artifacts/ss50/lint-backend.json`. No equivale a afirmar que la deuda histórica total sea cero. |

El build frontend local utilizó `.next-build-ss50` y la fixture de Google Fonts (`NEXT_FONT_GOOGLE_MOCKED_RESPONSES=scripts/qa/ht26-fonts.cjs`) para no depender de descargas externas. No cambia las fuentes del producto ni se activa en el CI general. El E2E compila su propio build de producción en `.next-ss50` y lo sirve con `next start`.

El recorrido local final reutilizó el build de producción ya verificado **Mxpw4KDHw7mp5HrgxMNCN** en `.next-build-ss50`, configurando únicamente su rewrite `/api` para la API de fixtures en `127.0.0.1:3101`. El campo `preparacion` del JSON registra esa reutilización. No hubo cambios de código del producto entre esa compilación y el retest; se ajustaron los pasos del harness (seleccionar el agente y el tipo de vibración, y distinguir el aviso de versión de la barra lateral). En CI, el comando normal crea un build nuevo antes de abrir el navegador.

Se preservó la caché anterior después de un error local EPERM al recompilar. También se actualizaron la respuesta SAP y el estado de fichas aprobadas de la API de pruebas. Son ajustes del entorno de prueba; los informes históricos de HT-26 se conservan.

## Límites de esta evidencia

El navegador y Next son reales, pero la sesión y el API del recorrido usan fixtures sintéticas, sin datos personales de clientes ni conexión a producción. Las descargas del recorrido verifican integración y rutas; sus archivos `.fixture` no son documentos productivos. La suite backend genera los tres PDF reales con consulta y firma sustituidas por dependencias de prueba. La interrupción offline se simula en el API, manteniendo Next disponible; no certifica Service Worker ni aislamiento PostgreSQL.

No se modificaron cuentas, datos de CV/SM, credenciales ni configuración de producción. No fue necesario ejecutar migraciones de datos.

## Retest manual y DoD externo

1. Publicar backend y frontend de la misma entrega. Iniciar sesión con monitorista de CV y abrir Cadenas. Las rutas deben quedar bajo `/espacios/CV/` y los formularios deben conservar sus campos.
2. Guardar un borrador, revisarlo con el rol correspondiente y descargar Excel/PDF de vibración, iluminación y sonometría. Comprobar contenido y firma con una ficha autorizada del entorno de QA.
3. Con un espacio distinto configurado con el mismo motor, comprobar que recibe su propio menú y que un módulo apagado no aparece y devuelve 404 al acceder a su página.
4. Crear el PR **SS-50 → develop**, obtener al menos una revisión aprobada y enlazar las ejecuciones de CI y `Frontend unificado HT-26 / paridad` del SHA final. Adjuntar el artefacto `ss50-frontend-unificado` del workflow.
5. Registrar aprobación de QA/PO para SS-144 a SS-147. La evidencia local no sustituye esa revisión ni acredita CI remoto en verde antes del push.

Estado del DoD externo: **pendiente de PR, revisión, Actions del commit entregado y aprobación QA/PO**.

## Comentario para Jira

Se implementó SS-50 / HT-28 con rutas y exportadores por formato, conservando el menú compartido por módulos activos del espacio. Se adjuntan inventario y evidencia: 130 pruebas frontend, 10 backend, 28 de controles del pipeline y 28 casos E2E aprobados localmente. Las quince plantillas mantienen sus hashes originales y se comprobó la generación real de tres PDF. El recorrido usa API y cuentas sintéticas; falta enlazar el PR revisado y las ejecuciones de Actions del SHA entregado para solicitar la aprobación de QA/PO.
