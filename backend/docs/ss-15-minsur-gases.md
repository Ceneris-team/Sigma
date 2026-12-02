# SS-15 / HU-08 — operar gases en Minsur

Entrega de desarrollo del 27/11/2026, rama `jos_cambios`.

## Implementación

La navegación y el acceso usan el flag `analisis_datos` del espacio; no existe `soloDemo` en el código del frontend. La migración `0130_migrar_gases_cv_a_minsur.sql` traslada los registros con sus relaciones, conserva las claves ya existentes en Minsur y registra origen, destino, lote, acción y fecha en `gas_migracion_espacio`. Incluye reversión manual en su archivo `.down.sql`.

Se añade `scripts/habilitar-minsur-gases.mjs` para resolver instalaciones donde 0130 se registró sin trasladar datos porque Minsur aún no existía:

- Consulta sin modificar datos por defecto.
- En modo `--apply`, crea organización y espacio MINSUR si faltan, con identidad tenant propia y sin marca demo.
- Habilita gases y completa visibilidad para roles con permiso de consulta del espacio; conserva vetos de visibilidad ya configurados. No crea usuarios ni otorga permisos RBAC.
- Reutiliza 0130, sin duplicar su lógica ni modificar migraciones históricas.
- Aplica todo en una transacción con bloqueo frente a importaciones concurrentes. Si falla retención legal, una FK o la verificación final, se revierte todo. No levanta bloqueos legales.
- Rechaza códigos duplicados, Minsur inactivo/demo y cuentas sin acceso global RLS, para evitar certificar una migración con filas ocultas.
- Devuelve recuentos antes/después y trazabilidad. No cambia flags de otros clientes.

## Ejecución por el responsable del entorno

Usar la base del entorno acordado mediante `DATABASE_URL`, con una cuenta de migraciones con BYPASSRLS y cadena de migraciones aplicada. Desde `backend`:

```powershell
node scripts/habilitar-minsur-gases.mjs --check
node scripts/habilitar-minsur-gases.mjs --apply
node scripts/habilitar-minsur-gases.mjs --check
```

Antes de aplicar, confirmar que los datos gas_* de CV corresponden a la copia de Minsur descrita en la historia. El traslado retira esas filas de CV; conservar respaldo. El script reutiliza exactamente el alcance de 0130 y no migra usuarios, personal ni otros módulos.

## Evidencia y estado

### SS-291 / OBS-192 — binarios PostgreSQL 18

Desde `backend`, el verificador permite indicar una instalación alternativa:

```powershell
$env:PG_BIN = 'D:\PostgreSQL\18\bin'
node scripts/verificar-minsur-migracion-offline.cjs
```

La variable debe contener la carpeta que incluye `initdb.exe` y `postgres.exe`
en Windows. Sin `PG_BIN`, el valor por defecto es
`C:\Program Files\PostgreSQL\18\bin` (Linux: `/usr/lib/postgresql/18/bin`).
Si no existen los dos binarios, termina con código 1 y un mensaje que explica
cómo configurar `PG_BIN`, sin stack trace. Para volver al valor por defecto:

```powershell
Remove-Item Env:PG_BIN -ErrorAction SilentlyContinue
```

El verificador trabaja sobre una base temporal, sin usar `DATABASE_URL`.

Sintaxis del comando comprobada con `node --check`. Cadena verificada: 157 migraciones, sin duplicación de prefijos ni desorden. Inspección del frontend: no hay referencias a `soloDemo`.

### Verificación SQL ampliada del 27/11/2026

Se ejecutó PostgreSQL 18.4 temporal en modo single-user, sin TCP, con datos sintéticos. Las diez tablas se generaron desde el esquema Drizzle actual, incluyendo columnas, valores por defecto, claves únicas y claves foráneas entre tablas de gases y programas. Se aplicó el SQL real de 0130 dos veces y su reversión manual. No es un clon de la base de negocio ni una certificación de RLS: la función tenant de la fixture permite el acceso y no instala los triggers del despliegue.

| Comprobación de desarrollo | Observado | Resultado |
|---|---|---|
| Traslado | Datos de las diez tablas procesados; origen CV vacío | Pasa |
| Conflictos | Se conserva el límite propio de Minsur (8 frente al 10 de la copia) | Pasa |
| Lecturas compartidas | Una lectura final y sus dos fuentes conservadas | Pasa |
| Trazabilidad | Eventos `copiada`, `fusionada` y `conservada` | Pasa |
| Segunda pasada | Sin nuevas filas de trazabilidad | Pasa |
| Reversión con FK | Se restauran importación y lectura de CV; se conserva el umbral de Minsur | Pasa |
| Visibilidad por rol | La consulta real del comando inserta una fila; repetir no duplica | Pasa |

Esta comprobación detectó y permitió corregir dos defectos: el comando consultaba una columna tenant inexistente en los roles globales, y la reversión 0130 omitía retirar fuentes de lecturas fusionadas antes de borrar sus importaciones copiadas. La corrección se aplica al archivo de reversión manual; la migración ascendente histórica permanece intacta.

Ejecución reproducible en Windows, desde `backend`, con PostgreSQL 18 instalado en su ruta estándar:

```powershell
node scripts/verificar-minsur-migracion-offline.cjs
```

Typecheck de backend aprobado. No se pudo clonar la base local: `psql` devuelve `Permission denied (10013)` al conectar a localhost. No se pudo preparar el commit: Git devuelve `Permission denied` al crear `.git/index.lock`. No se alteraron estos controles. Por ello, la ejecución del comando completo contra el entorno acordado, la publicación y la prueba de acceso por navegador siguen pendientes; no se afirma que Minsur exista ya allí.

Para habilitar QA, el responsable con acceso al entorno debe publicar estos archivos y ejecutar los tres comandos de la sección anterior en la base acordada. Adjuntar la salida JSON sin credenciales. QA podrá entonces validar acceso, importación y aislamiento con un usuario de Minsur.

No se modificaron los casos ni veredictos de QA. La aprobación de QA/PO, PR y CI continúa pendiente.
