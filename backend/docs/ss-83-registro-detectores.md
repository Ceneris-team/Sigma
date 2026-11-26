# SS-83 — HU-21-T02: registro y almacenamiento de detectores

Fecha: 2026-11-26. Proyecto Jira: Sigma-CRM. Padre: SS-22.

## Alcance de desarrollo

Se reutiliza el registro existente del catálogo y se refuerza la entrada que
llega a su almacenamiento. Esta entrega corresponde únicamente a SS-83;
no modifica ni ejecuta la tarea de QA SS-255, ni declara aprobación del PO o QA.

La implementación previa ya tenía tabla, índice único, API, formulario y consulta.
La documentación histórica de ese código usa el nombre HU-22; no se cambia su
numeración ni se crea otro catálogo para esta subtarea.

## Campos del registro manual

| Campo | Obligatorio | Regla |
|---|---|---|
| `serie` | Sí | Texto no vacío; máximo 60 caracteres; se recortan espacios exteriores |
| `marca` | Sí | Texto no vacío; máximo 100 caracteres; se recortan espacios exteriores |
| `modelo` | Sí | Texto no vacío; máximo 150 caracteres; se recortan espacios exteriores |
| `fechaCalibracion` | Sí | Fecha real `AAAA-MM-DD`, año desde 0001, sin fecha futura según Lima |
| `fechaVencimiento` | Sí | Fecha real `AAAA-MM-DD`, igual o posterior a la calibración |
| `ultimoBump` | No | Fecha y hora local `AAAA-MM-DDTHH:mm[:ss]`; hora 00–23, minutos/segundos 00–59, sin fecha futura |

Los campos vacíos o compuestos solo por espacios se rechazan. Un bump omitido,
`null`, vacío o compuesto por espacios se guarda como `null`. No se convierten
números ni objetos a texto. El programa se obtiene del contexto de la petición;
el cuerpo del registro no acepta `programaId`.

## Flujo y persistencia

1. `GuardarDetectorDto` normaliza los textos y comprueba los campos de entrada.
2. `AnalisisDatosService.registrarDetector` obtiene el programa de la petición.
3. `guardarDetector` aplica `validarDetector` antes de ejecutar SQL.
4. Se inserta en `gas_detectores` con parámetros, y se devuelve el detector
   guardado con su identificador y estado calculado.

La regla de unicidad existente se mantiene en PostgreSQL mediante
`gas_detectores_programa_serie_key`: combinación de `programa_id` y
`lower(btrim(serie))`. `DET-01` y ` det-01 ` no pueden registrarse dos veces en
el mismo programa. La misma serie puede existir en otro programa. La base
resuelve también altas concurrentes; la infracción `23505` se entrega como
HTTP 409, sin sustituir la restricción por una consulta previa susceptible a carreras.

La migración `0116_catalogo_detectores.sql` ya está incluida en la cadena de
migraciones. Esta entrega no necesita otra tabla ni una nueva migración.

El flujo de importación puede conservar detectores parciales sin inventar datos
del certificado. Esa importación no se modifica. Para completar un detector ya
existente se utiliza la edición; un POST con la misma serie sigue siendo duplicado.

## API existente

Registro: `POST /monitoreo/analisis-datos/detectores`, con sesión, módulo
`analisis_datos` activo y permiso `equipos:crear`.

```json
{
  "serie": "DET-01",
  "marca": "Blackline",
  "modelo": "G7",
  "fechaCalibracion": "2026-01-01",
  "fechaVencimiento": "2027-01-01",
  "ultimoBump": null
}
```

Respuestas: 201 con el detector guardado; 400 si los datos no cumplen las reglas;
409 si la serie ya existe en el programa. Los errores de escritura distintos de
duplicidad no se convierten en éxitos.

La consulta `GET` del mismo endpoint, la edición `PUT /detectores/:id` y la
pantalla `/espacios/[codigo]/analisis-datos/detectores` ya existen y se conservan.
La edición no permite cambiar la identidad de la serie.

## Archivos de la entrega

- `src/modules/analisis-gases/registro-detector.ts`: reglas de registro manual
  y normalización, independientes de HTTP y de la conexión a PostgreSQL.
- `src/modules/analisis-gases/dto/guardar-detector.dto.ts`: validación de entrada
  con mensajes en español y los mismos límites del registro.
- `src/modules/analisis-gases/detectores.ts`: integra las reglas antes del
  INSERT/UPDATE y mantiene sus exportaciones para los consumidores existentes.

Se corrige especialmente el año `0000`, que antes podía llegar a PostgreSQL,
y la hora `24:00`, que JavaScript puede interpretar como el día siguiente.
También se rechazan cuerpos que no sean objetos y bumps de tipos incorrectos
antes de intentar almacenarlos.

## Comprobaciones de desarrollo

Sobre el árbol local basado en `9d83395a`:

- `npm run typecheck` desde `backend`: correcto.
- ESLint sobre las reglas nuevas y el DTO: sin errores ni advertencias.
- Comprobación técnica puntual: transformación real del DTO, normalización,
  rechazo antes de SQL, parámetros del INSERT y traducción de duplicidad a 409.
  La llamada de persistencia se comprobó con una conexión simulada; no acredita
  una escritura en PostgreSQL.
- No se ejecutaron suites de QA, pruebas E2E ni operaciones contra la base de datos.

El intento de `git pull --ff-only` se bloqueó con
`cannot open '.git/FETCH_HEAD': Permission denied`. No se actualizó la rama ni
se afirma que esta revisión incluya los últimos cambios remotos. La revisión
de PR, la ejecución de CI y la aceptación formal de la historia siguen pendientes.
