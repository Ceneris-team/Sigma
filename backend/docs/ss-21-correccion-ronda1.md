# SS-21 / HU-19 — Corrección de DEF-47 / SS-302

Fecha: 02/12/2026. Informe de entrada: SS-255, ronda 1 sobre `develop eb49e132`. Caso de retest: CP-376. Estos resultados son de desarrollo y no sustituyen la aprobación de QA.

## Resolución desde Análisis de gases

1. Importar y revisar los archivos. Si hay más de un detector activo compatible con la misma serie normalizada, la alerta muestra las entradas del inventario que causan el conflicto: serie, marca, modelo, estado e identificador.
2. Un usuario con permiso `equipos:editar` puede pulsar **Desactivar este duplicado** en el equipo sobrante, dentro de la misma pantalla de importación. Owner también tiene acceso. Quien no tiene ese permiso ve el conflicto y la indicación de solicitar su resolución a un usuario autorizado.
3. La aplicación vuelve a consultar la identificación conservando los archivos. **Volver a revisar** permite actualizarla también cuando otro usuario resolvió el conflicto. No se importa automáticamente por desactivar un equipo.
4. Cuando queda una sola coincidencia activa compatible se permite continuar con la importación normal. Si aún hay varias, el backend conserva el rechazo **409 DETECTOR_AMBIGUO**.

La acción usa `PUT /monitoreo/analisis-datos/detectores-inventario/:id/desactivar-duplicado`. Exige autenticación, el permiso de edición y que esté activo el módulo `analisis_datos`; no depende del flag del módulo Equipos. No se habilitan las rutas generales de Equipos ni la edición de cualquier equipo desde Gases.

## Integridad y autorización

- El identificador se valida como UUID. El servidor busca el equipo en el espacio del contexto; uno de otro espacio responde 404 y permanece intacto.
- La acción solo acepta duplicados activos de detectores reconocidos por el catálogo de importación. Rechaza desactivar el último detector compatible activo y volver a desactivar uno inactivo.
- Se bloquean las filas del grupo en orden de identificador dentro de la transacción para serializar las resoluciones concurrentes.
- Se cambia únicamente la baja lógica y su fecha de actualización. La auditoría registra autor, fecha, identificador y estado anterior/nuevo con origen `SS-21/DEF-47`.
- No se borran equipos, lecturas, archivos ni historial; no se renombra ni reasigna una medición histórica. La nueva importación mantiene la identificación canónica de la única coincidencia activa.
- No cambia la normalización de espacios o guiones internos (OBS-210), ni el acceso del monitorista o solo lectura al módulo (OBS-208).

## Evidencia de desarrollo

- **Backend: 8 suites, 141 pruebas aprobadas, 0 fallos y 0 omisiones**, en PostgreSQL 18.4 local temporal. Se preparó una base vacía con Drizzle y `ci-preparar-base.ts`, y se eliminó al terminar.
- La nueva integración reproduce dos entradas de inventario con `SS21-X-AMB` y `ss21-x-amb ` sin entradas en `gas_detectores`, y un tercer equipo en otro espacio. Comprueba el 409 inicial, la visibilidad de los dos duplicados, el rechazo entre espacios, la conservación de una lectura histórica, auditoría, protección del último activo, nueva revisión e importación de los tres exports reales de prueba de Blackline.
- Cinco pruebas HTTP ejercitan el controller y los guards de permisos y módulos, simulando la autenticación: 401 sin usuario, 403 sin permiso, 200 con permiso y solo Gases activo, 403 con Gases deshabilitado y 400 para UUID inválido. No constituyen una prueba de login/JWT real.
- **Frontend: 104/104 pruebas aprobadas**, incluidas cuatro comprobaciones nuevas del componente real: duplicados visibles, acceso sin permiso, identificador enviado por la acción y deshabilitación durante una operación. Son pruebas de render y callbacks, no E2E en Edge.
- Typecheck backend/frontend y ESLint de la lógica modificada y las pruebas nuevas: sin errores. `git diff --check`: sin errores.
- Se fijó la fecha de la fixture histórica de `detectores.spec.ts` para que su expectativa de certificado vigente no dependa del día en que ejecute CI. No cambia el cálculo de vigencia del producto.
- Las suites nuevas `detectores-ss21*.spec.ts` están incluidas en el filtro existente de `analisis-datos.yml`; las pruebas frontend se incluyen en `npm test`.

Comandos desde backend, con `DATABASE_URL` de una base exclusiva de pruebas ya preparada:

```powershell
npx.cmd jest --runInBand "detectores.*\.spec\.ts$"
npm.cmd run typecheck
```

Desde frontend:

```powershell
npm.cmd test
npm.cmd run typecheck
```

## Pendiente de entrega y retest

No requiere migración. Publicar backend y frontend, adjuntar commit/PR y ejecución real de GitHub Actions, y solicitar retest de CP-376 / SS-302 dentro de un espacio con solo Gases activo. Validar visualmente con usuario autorizado y sin permiso, y confirmar que los archivos permanecen seleccionados tras resolver el conflicto.

No se ejecutó E2E en Edge ni CI remoto. El script de QA `scripts_ss21/qa-ss21-def47.cjs` no estaba en el repositorio local y no se modificó. OBS-211 (retención) mantiene su seguimiento independiente; el éxito de estas suites no declara corregidos esos fallos ni certifica toda la regresión. OBS-204 requiere revisión de PR y enlaces de CI; OBS-208 y OBS-210 siguen pendientes de decisión del PO.
