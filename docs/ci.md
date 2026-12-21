# Integración continua

El workflow **CI** se ejecuta en toda pull request y a mano; exige, en paralelo, lint,
tipos, pruebas y build de `backend` y `frontend`. El backend levanta
PostgreSQL efímero y prepara su esquema antes de sus pruebas. Los tipos se
revisan dentro del build: `nest build` y `next build` fallan ante un error de
tipos, así que no se compila dos veces.

## Qué corre en cada rama (07/12/2026)

Para bajar el consumo de minutos de Actions, los PR a `develop` corren solo los
controles esenciales y los PR a `main` corren todo. Ningún workflow corre en
push: a `develop` y a `main` solo se llega por PR, que ya pasó los controles.

| Workflow | Check (job) | PR a `develop` | PR a `main` | Otros |
|---|---|---|---|---|
| CI | `Backend (lint, tipos, pruebas y build)` | Sí | Sí | — |
| CI | `Frontend (lint, tipos, pruebas y build)` | Sí | Sí | — |
| CI | `Seguridad (dependencias críticas)` | Sí | Sí | — |
| CI | `Seguridad (análisis estático)` | Sí | Sí | — |
| CI | `CI aprobado` | Sí | Sí | — |
| HT-22 Aislamiento entre organizaciones | `HT-22 (aislamiento entre organizaciones)` | Sí | Sí | — |
| Escaneo de secretos | `gitleaks` | Sí (commits del PR) | Sí (commits del PR) | Historial completo cada lunes |
| Protección de uploads HT-12 | `archivos-operativos` | Sí | Sí | — |
| Contenedores HT-30 | `Construcción, secretos y arranque local` | No | Sí | — |
| Organizaciones y tenant (HT-20) | `pertenencia` | No | Sí | — |
| Worker PDF (HT-44) | `pdf` | No | Sí | — |
| Frontend unificado HT-26 | `paridad` | No | Sí | — |
| Reporte semanal de dependencias | — | No | No | Cada lunes |

- **PR solo de documentos.** Si todos los archivos del PR son documentos
  (`.md` en cualquier carpeta, o PDF, imágenes, Office, `.txt`, `.html`,
  `.csv` o `.patch` dentro de `docs/` o `backend/qa/`), Backend, Frontend y
  HT-22 terminan en verde sin instalar, probar ni compilar. Los `.json`,
  `.ts` y `.mjs` de esas carpetas cuentan como código: hay pruebas que leen
  JSON de `docs/` y `tsc` compila los `.ts` de `backend/qa/`. La regla está en
  `esSoloDocumentacion` (`scripts/ci/controles.mjs`) y tiene pruebas en
  `scripts/ci/pipeline.test.mjs`. Seguridad, secretos y uploads corren siempre.
- **Análisis de datos (HT-89)** se eliminó: todas sus suites están en
  `backend/src` y ya corrían en `npm run test:ci` del job Backend, que ahora
  define `QA_EXIGIR_FRONTEND`.
- **Pasos repetidos que se quitaron** de los workflows de `main`: el build y
  las suites de Jest de HT-20, las cuatro suites de HT-44 que no necesitan
  Chromium, y `test:ht26` y los tipos de HT-26. Todos corren ya en el job
  Backend o Frontend. Cada uno conserva solo lo que nadie más prueba.
- Los workflows que solo corren hacia `main` no tienen filtro de carpetas, para
  que siempre se ejecuten y se puedan exigir como checks obligatorios.
- Cualquiera se puede lanzar a mano desde Actions (*Run workflow*) para probar
  una rama antes de abrir el PR a `main`.

**SS-32 / HT-15 (01/12/2026):** el check final `CI aprobado` depende de los dos jobs funcionales y los dos de seguridad. No aprueba si alguno falla, se cancela, se omite o no proporciona metadatos válidos. El backend instala también las dependencias frontend que necesitan sus pruebas de integración. La configuración revisable y la comprobación de la protección real están en [el runbook SS-32](runbooks/ci-main-ss32.md).

La base actual contiene hallazgos de lint heredados. Para permitir una adopción
gradual sin ocultar el problema ni bloquear todo el repositorio, el paso **Lint
de archivos modificados** (`scripts/lint-errores-nuevos.mjs`) revisa con ESLint
los archivos JavaScript/TypeScript que cambia cada PR y **solo falla si un
archivo tiene más errores de alguna regla que en la rama base**. Los errores
que ya existían no bloquean, pero ningún cambio puede sumar errores nuevos. El
resumen muestra, por archivo, los errores de la base y los del PR, y cada error
nuevo sale como anotación en la línea del PR.

La comparación es por regla y no por texto ni línea: `prettier/prettier` copia
el código en el mensaje y otras reglas nombran la variable, así que tocar una
línea cercana cambiaría el texto de un error que ya existía. Las dos versiones
se leen de git, para que los finales de línea coincidan.

> DEF-HT18-01 (corregido): la versión anterior filtraba `backend/**` estando ya
> dentro de `backend/` y no revisaba ningún archivo (en el PR #131, 0 de 9 en
> backend y 0 de 4 en frontend). Con esta versión, ese mismo PR habría marcado
> 7 errores nuevos en backend.

La corrección de la línea base se debe atender en una historia técnica
independiente; al quedar en cero, el paso puede simplificarse a `npm run lint`
en ambos proyectos.

## Seguridad (HT-31)

El mismo workflow **CI** añade dos jobs de seguridad:

| Check | Herramienta | Bloquea el PR cuando |
|---|---|---|
| `Seguridad (dependencias críticas)` | Trivy sobre los tres `package-lock.json` | Una dependencia de producción tiene una vulnerabilidad **CRITICAL** |
| `Seguridad (análisis estático)` | Semgrep CE (reglas `p/javascript`, `p/typescript`, `p/nodejsscan`, `p/react` y las propias de `.semgrep/nestjs.yml`) | El PR **introduce** un hallazgo de severidad ERROR, o fallan los casos de prueba de las reglas propias |

Las vulnerabilidades HIGH no bloquean y aparecen en el reporte semanal. Los hallazgos de Semgrep que ya existían no bloquean, igual que la
deuda de lint; el SARIF completo queda como artifact `semgrep-sarif`.

Se usa Semgrep en lugar de CodeQL porque, en un repositorio privado, CodeQL
requiere GitHub Code Security (de pago).

**Reglas propias para NestJS (SS-65).** Los paquetes públicos reconocen la
entrada del usuario en Express (`req.query`, `req.body`), pero no en un
controlador de Nest, donde llega por parámetros con `@Query`, `@Body`,
`@Param` o `@Headers`. Sin estas reglas, un `exec`, un `eval`, un HTML armado
con texto o un SQL crudo con datos de la petición pasaban sin bloquear.
`.semgrep/nestjs.yml` sigue ese dato hasta esos usos (comandos, `eval`, HTML y
SQL crudo con `sql.raw` o `unsafe`). Sus casos de prueba están en
`.semgrep/nestjs.ts` (líneas marcadas `ruleid` y `ok`) y el job los corre antes
del escaneo con `semgrep --test`; ese archivo se excluye del escaneo. Para una
regla nueva, se agrega al `.yml` con al menos un caso `ruleid` y uno `ok`.

Para aceptar una vulnerabilidad sin arreglo disponible, se añade su CVE o GHSA
a `.trivyignore` con un comentario que indique el motivo, quién la aceptó y
cuándo se revisa.

**Dependabot** (`.github/dependabot.yml`) revisa **una vez al mes** npm (raíz,
backend y frontend) y las acciones de GitHub, y abre PR contra `develop`, con
1 o 2 PR abiertos como máximo por proyecto. Agrupa *minor* y *patch* en un PR
por proyecto. Antes era semanal con hasta 15 PR abiertos: cada uno corre el CI
de `develop` y lo repite cada vez que Dependabot lo actualiza. Las alertas y
los PR de seguridad de Dependabot no dependen de este archivo.

**Reporte semanal:** el workflow **Reporte semanal de dependencias** corre los
lunes a las 08:30 (Lima). Lista las dependencias desactualizadas y las
vulnerabilidades HIGH/CRITICAL, y publica el reporte en el resumen de la
ejecución, en el artifact `reporte-dependencias` y como comentario en el issue
*Reporte semanal de dependencias*. Se puede lanzar a mano desde Actions.

**Evidencia de seguridad:** los resultados de estos controles se reúnen en
[`docs/seguridad/evidencia-seguridad-pipeline.md`](seguridad/evidencia-seguridad-pipeline.md)
(entregable local LOC-13, referencia externa 113 por confirmar), que indica
dónde queda cada resultado y cómo armar la evidencia de un periodo. El reporte
semanal termina con un enlace a ese documento.

## Protección de `develop` y `main`

SS-65 (DEF-35): `develop` y `main` deben exigir PR y los dos controles de
seguridad; sin eso Trivy y Semgrep avisan pero no bloquean nada, y entraron 5
commits a `develop` sin PR ni checks (23 al 27/11/2026).

**Forma rápida:** Settings → Rules → Rulesets → New ruleset → *Import a
ruleset*, una vez con cada archivo:

| Archivo | Rama | Checks exigidos | Rama actualizada |
|---|---|---|---|
| [`ci/ruleset-develop.json`](ci/ruleset-develop.json) | `develop` | Los 8 de la columna «PR a `develop`» de la tabla de arriba | No |
| [`ci/ruleset-main.json`](ci/ruleset-main.json) | `main` | Los 12 checks de la tabla | Sí |

Los dos exigen PR con 1 aprobación y bloquean el push directo, el borrado y la
reescritura de historia. `main` además invalida aprobaciones antiguas, exige
que apruebe alguien distinto de quien hizo el último push y que se resuelvan
las conversaciones, igual que `.github/protection/main.json`. Los checks se
atan a la app de GitHub Actions (`integration_id` 15368) para que un estado
externo con el mismo nombre no los satisfaga.

`develop` no exige rama actualizada: con esa opción, cada fusión obliga a
actualizar y volver a correr el CI de todos los PR abiertos.

**Antes de activarlos**, los checks deben estar en verde en `develop` (ver
SS-275); si no, ningún PR se podrá fusionar. Si GitHub avisa de que la regla
no se aplica a un repositorio privado con el plan actual, la regla queda
guardada pero no bloquea nada.

**Manual:** Settings → Rules → Rulesets → New branch ruleset, con
*Enforcement status: Active*, la rama como destino, *Require a pull request
before merging* con **1** aprobación y *Require status checks to pass* con los
checks de la tabla para esa rama.

La configuración requiere permisos de administración del repositorio y no se
puede activar únicamente desde el checkout. La evidencia histórica registró una limitación del plan del repositorio privado. Su estado actual no se ha verificado: el administrador debe comprobar que la regla está efectivamente aplicada, además de guardada. Un impedimento del plan no se registra como CA cumplido.

## Evidencia descargable para QA (03/12/2026)

`ci.yml` conserva `ci-backend-pruebas-<SHA>-<intento>` y `ci-general-<SHA>-<intento>` durante 30 días; las suites de Análisis de datos van dentro de `ci-backend-pruebas` (el workflow `analisis-datos.yml` se eliminó el 07/12/2026 porque repetía esas pruebas). En un PR de solo documentos Jest no corre y no se genera `ci-backend-pruebas`. En Actions, abrir la ejecución del SHA entregado y descargar sus artifacts para adjuntarlos al ticket. El resumen de Jest muestra aprobadas, fallidas, omitidas, pendientes de implementar y suites fallidas, sin copiar tokens, cuerpos de respuestas ni datos de fixtures. Si las pruebas no llegaron a ejecutarse, el informe indica que no hay evidencia válida.

El resultado general conserva el veredicto y la duración del control existente. Los reportes se generan también ante un fallo; adjuntar un artifact no equivale a CI aprobado. Deben comprobarse todos los workflows exigidos, el intento vigente y la revisión del PR. No se añadieron omisiones de suites ni `continue-on-error` para producir estos reportes.

La [matriz de entrega de las siete historias](evidencias/EVIDENCIAS_QA_HU15_HU19_HT06_HT10_HT11_HT12_HT15.md) registra la verificación local y los pendientes que requieren evidencia externa.

## Duración del pipeline

La meta documentada es **menos de 10 minutos**. Backend y frontend mantienen timeouts de 9 minutos; dependencias, 5; SAST, 8 en un PR y 20 en la ejecución manual; y la comprobación final, 2. Esos timeouts individuales no demuestran por sí solos la duración total: los jobs pueden esperar runner o comenzar en momentos diferentes.

`CI aprobado` mide desde el primer inicio de los cuatro jobs hasta su decisión y falla si llega a 600 segundos. Incluye las esperas intermedias, pero no la cola anterior al primer inicio. El resumen identifica esa medición como provisional (`HASTA_DECISION_CI`); QA debe contrastar las marcas finales de Actions tras terminar el job, incluyendo su cierre. Cache de npm y cancelación de ejecuciones obsoletas reducen trabajo repetido. No hay una duración real aprobada en GitHub adjunta desde el desarrollo local.

**Ejecución manual (07/12/2026):** con *Run workflow* no hay base de comparación y Semgrep revisa todo el código: unos 1275 s de CPU, que en los runners de 2 núcleos del repositorio privado son ~11 min (la ejecución #152 se canceló por el timeout de 8). Por eso, solo en `workflow_dispatch`, SAST tiene 20 minutos y `CI aprobado` informa la duración sin exigir la meta (`PASA_SIN_META_DURACION`, `metaDuracion: INFORMATIVA`). En los PR y en cualquier otro evento la meta de menos de 600 s se sigue exigiendo. Un job fallido, cancelado u omitido sigue sin aprobar en todos los casos.
