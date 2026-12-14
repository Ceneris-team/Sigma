# Evidencia local · SS-31 / HU-26

Fecha: 14 de diciembre de 2026, America/Lima.
Rama: `feat/ss-31-cuotas-seguridad-archivos`.
Base: `c51824ee` (develop). Cambios de la historia todavía sin commit/publicación.

## Resultados observados

| Verificación | Resultado |
| --- | --- |
| Cuotas, antivirus y SQL/HTTP de SS-31 | 35 aprobadas, 0 fallidas, 0 omitidas; 3 suites |
| Regresión HTTP de archivos, detectores, configuración, acceso, jornadas y extracción PDF | 217 aprobadas, 0 fallidas; 8 suites |
| Frontend, incluido el panel de consumo real renderizado | 126 aprobadas, 0 fallidas |
| Lint de los archivos nuevos TypeScript y fixture compartido | 0 errores, 0 advertencias |
| Typecheck de frontend | Aprobado |
| Build de backend | Aprobado |
| Migración 0149 en sigma_db local | Aprobada |
| Consulta real de consumo en MINSUR local | Aprobada |
| Numeración de migraciones | 160 archivos, prefijos únicos y orden correcto |
| Controles del pipeline existentes | 20 aprobados |
| Validación de Compose | `docker compose config --quiet`: exit 0 |
| Verificación del script de integración con doble explícito | 1 aprobada, 0 fallidas; no acredita ClamAV real |
| Ejecución de ClamAV real local | Intentada: NO_APROBADO por motor no disponible. Docker CLI no encuentra el registro de instalación de Docker Desktop en este entorno |
| Build frontend | Aprobado con Next.js 16.4.6 del lockfile, compilación y tipos correctos; exit 0 |
| CI remoto, revisión del PR y aprobación QA | Pendientes; no se simulan ni se acreditan con esta evidencia |

Las suites SQL crean un esquema y un rol NOLOGIN exclusivos para los fixtures y
los eliminan al finalizar. Requieren una cuenta local de pruebas con permisos
para crear esquema y rol; el servicio PostgreSQL del CI usa su propia base vacía.
Se aplicó únicamente la migración 0149 en sigma_db local, validando antes el host y el nombre de la base efectiva. No se migró ni se modificó la información de negocio de producción.

## Qué prueban los 35 casos de SS-31

- Tamaño individual, suma por solicitud, almacenamiento restante y frontera exacta.
- Rechazo de cuotas inválidas y datos base64 malformados; imágenes grandes y gráfico en base64 puro.
- Protocolo INSTREAM real por TCP con daemon simulado: fragmentación de respuesta,
  `OK`, `FOUND`, errores, desconexión y configuración inválida.
- Consumo de archivos heredados, deduplicación de referencias y originales en PostgreSQL.
- Cuota y consulta aisladas por tenant; RLS con un rol sin privilegios rechaza filas ajenas.
- Concurrencia de dos conexiones: 409 en el mismo tenant sin impedir otra organización.
- Cuarentena confirmada aun respondiendo 422; lote sin procesamiento ni materialización pública.
- Limpieza de archivo cuando falla el negocio y ausencia de consumo permanente en importaciones temporales.
- HTTP con Multer real y firmas JSON; 401/403, owner/admin, validación del cuerpo y auditoría de cuotas.

La detección simulada es un doble explícito. No certifica firmas antivirus reales.
El workflow `Archivos seguros SS-31` ejecutará adicionalmente un archivo limpio y
EICAR contra ClamAV real y comprobará su cuarentena privada con el servicio de
almacenamiento. Solo acreditará `APROBADO` si todas las aserciones pasan. Un
fallo conserva un JSON `NO_APROBADO` y termina con exit 1.

## Reportes reproducibles

Los reportes completos se generan localmente en `backend/reportes` y no se agregan
al código por contener rutas del equipo. Para adjuntarlos a Jira, usar:

- `ss31-pruebas.json`: resultado Jest propio.
- `ss31-regresion.json`: regresión seleccionada.
- `ss31-eslint.json`: lint de los archivos nuevos.
- `ss31-frontend-test.txt`: ejecución completa de node --test del frontend.
- `ss31-frontend-build.txt`: build completo aprobado con Next.js 16.4.6.
- `ss31-consumo-local.json`: consulta del servicio sobre MINSUR local tras la migración.
- `ss31-verificador-fixtures.txt`: prueba del recorrido del verificador con datos sintéticos y doble explícito.
- `ss31-antivirus-real.json`: contiene el veredicto real del último intento; actualmente `NO_APROBADO` por falta del motor. No adjuntarlo como comprobación aprobada.

La [guía de la historia](../ss-31-cuotas-seguridad-archivos.md) contiene comandos,
reglas, permisos, configuración de ClamAV y matriz de retest.

## Evidencia que debe añadirse antes del cierre

1. SHA final, enlace del PR y una revisión aprobada.
2. Ejecución de CI general en verde y artefacto del workflow `Archivos seguros SS-31`.
3. Captura del panel con organización, consumo y cuotas visibles.
4. Resultado real de subida limpia, rechazo por cuota, aislamiento y caída del motor
   en el ambiente de QA, sin credenciales ni documentos reales en las capturas.
5. Veredicto de QA/PO sobre los criterios de aceptación.

Se restauraron las dependencias de frontend según el lockfile, sin modificar package.json ni package-lock.json, y se apartó la caché de compilación que Windows bloqueaba. Las copias temporales quedaron fuera del código versionado.

Estado: implementación lista para revisión; DoD pendiente de evidencia operativa y remota.
