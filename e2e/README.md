# Suite E2E de los flujos críticos (HT-52)

Playwright sobre los seis flujos de
[docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md](../docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md)
(#61), en San Martín (SM) y Cerro Verde (CV). MINSUR sigue esos mismos flujos.

| Archivo | Flujo |
|---|---|
| `flujos/f1-login.spec.ts` | F1 login, refresh rotativo, logout |
| `flujos/f2-ficha-online.spec.ts` | F2 ficha / cadena en línea |
| `flujos/f3-ficha-offline.spec.ts` | F3 sin conexión, subida automática e idempotencia |
| `flujos/f456-sm-revision-firma-pdf.spec.ts` | F4–F6 en SM |
| `flujos/f456-cv-revision-firma-pdf.spec.ts` | F4–F6 en CV |

Cada escenario se titula `[SM] F4.1–F4.5 · …`: espacio y pasos del diagrama que cubre.
`npm run matriz` lee esos títulos y el JSON de la corrida y genera [MATRIZ.md](MATRIZ.md).

## Correr en local

1. Backend **sin** `--watch` en :3001 (`npm run start` en `backend/`, o la configuración
   `backend-e2e` de `.claude/launch.json`) y frontend en :3002 (`frontend-qa`).
2. `e2e/.env.local` con `E2E_CLAVE=<clave de 12+ caracteres>` (ignorado por git).
3. Una vez: `npm install` en `e2e/`. Usa Playwright 1.56.1 (1.49 se cuelga en Node 24) y el
   Edge instalado (`E2E_CANAL=chrome` para Chrome).

```powershell
cd e2e; npm test
```

```powershell
cd e2e; npm run matriz
```

`npm test` resiembra la base local antes de empezar (`semilla.cjs`: proyecto «E2E HT-52 SM/CV»,
monitorista, supervisor, aprobador firmante de CV y un luxómetro calibrado). Solo corre si
`DATABASE_URL` apunta a localhost. `E2E_SIN_SEMILLA=1` la salta; `npm run limpiar` borra
todo lo sembrado y las fichas creadas por la suite.

Reporte HTML en `reporte/html`, JSON en `reporte/resultados.json` (ambos ignorados por git).

## Convenciones

- Cada actor (monitorista, supervisor, aprobador) usa su propio contexto de navegador: si se
  cambia de usuario por API en el mismo contexto, quedan en `localStorage` los permisos del
  anterior y la pantalla se comporta como si fuera el otro rol.
- La precondición de un flujo se arma por API (`lib/sigma.ts`); el flujo bajo prueba se
  recorre por la pantalla y cada paso espera la respuesta de su endpoint (`paso()`).
- Un defecto abierto se deja como `test.fail(…)` con su ID (OBS-HT52-01): Playwright puede
  quedar verde, pero la matriz y el reporte hacen fallar CI; cuando se corrija, la prueba pasa,
  Playwright la marca como inesperada y hay que quitar el `test.fail`.

## CI contra staging efímero · SIG-456 / HT-52-T03

[e2e.yml](../.github/workflows/e2e.yml) usa un ejecutor del PC con etiquetas
`self-hosted`, `Windows`, `X64`, `sigma-e2e`; no solicita una máquina de GitHub.
Construye las imágenes de runtime, despliega frontend standalone, backend,
PostgreSQL y Redis, espera sus healthchecks y ejecuta Chromium real.

Los eventos automáticos (PR del mismo repositorio y pushes a `main`, `develop`
y `jorge`) se habilitan con la variable de repositorio
`SIGMA_E2E_PC_HABILITADO=true`, **después de registrar el runner**. Mientras no
exista runner, se omite el job automático para no dejar ejecuciones en espera.
`workflow_dispatch` permite iniciarlo manualmente cuando el runner esté online.

El staging vive en el PC Windows: `http://127.0.0.1:43002` (API en `43001`).
Cada ejecución usa un proyecto Compose `ht52-<run_id>-<run_attempt>` con sus propios
volúmenes, imágenes E2E y una credencial aleatoria enmascarada. No requiere secretos del servidor.
Esto valida el despliegue aislado y sus integraciones; no acredita DNS, TLS ni
infraestructura de un staging permanente.

### Ejecutar totalmente en local, sin permisos de administrador de GitHub

Desde una terminal local de **PowerShell 7**, en la raíz del repositorio, con
Docker Desktop iniciado en modo Linux y Node.js 24 instalado:

```powershell
pwsh -NoProfile -File ./scripts/ci/ejecutar-e2e-local.ps1
```

El script instala la suite y Chromium, construye y arranca el staging, siembra,
ejecuta Playwright, genera matriz y reporte #131 y limpia los contenedores y
volúmenes del proyecto de esa ejecución. `-SinConstruir` permite reutilizar las
imágenes `sigma-backend:e2e-local` y `sigma-frontend:e2e-local` ya construidas.
No solicita tokens ni registra runners. No modifica la base local de desarrollo.

Cada ejecución tiene un directorio nuevo en `e2e/reporte/ht52-local-.../`, que
incluye el log completo. Se copia a `%LOCALAPPDATA%/SIGMA/e2e-reportes/` para
conservarlo fuera del checkout. Si falla el build o el arranque, el reporte indica
que no se ejecutaron pruebas; no reutiliza resultados de otra corrida.
**Una ejecución local no cumple el CA «corre en CI contra staging».**

### Registrar el PC como ejecutor de CI (requiere administrador del repositorio)

Preparar el runner oficial, fuera del repositorio, verificando su SHA-256:

```powershell
pwsh -NoProfile -File ./scripts/ci/configurar-runner-e2e.ps1 -SoloPreparar
```

Un administrador de `Ceneris-team/Sigma` debe abrir **Settings → Actions → Runners
→ New self-hosted runner → Windows x64** y generar el token temporal de registro.
No es una contraseña ni un PAT y no se guarda en el repositorio. En este PC:

```powershell
pwsh -NoProfile -File ./scripts/ci/configurar-runner-e2e.ps1 -Iniciar
```

El token se introduce en la terminal con entrada oculta. El runner queda en
`%LOCALAPPDATA%/SIGMA/actions-runner-e2e/` y se inicia en segundo plano en la sesión
actual, sin instalar un servicio ni una tarea de inicio de Windows. Docker y la
sesión del PC deben permanecer activos para recibir jobs. Tras reiniciar el PC,
el mismo comando `-Iniciar` vuelve a iniciarlo sin solicitar otro token si ya está
registrado. Los logs quedan en ese directorio.

El intento inicial en runner de GitHub, commit `fa38fdc9`, fue bloqueado por
facturación antes de iniciar el job:
[ejecución 44784088060](https://github.com/Ceneris-team/Sigma/actions/runs/44784088060).
Al 20/11/2026 la cuenta conectada tiene `push=true`, `admin=false`; no puede
registrar el runner. La alternativa local funciona sin ese permiso y no se
presenta como una ejecución de CI.

`compose.ci.yaml` agrega la semilla como montaje de solo lectura al backend.
Se ejecuta mediante `docker/runtime-env.cjs` para leer los secretos del volumen,
sin copiarlos al runner. La semilla admite el host `postgres` únicamente con
`E2E_COMPOSE=1`, `SIGMA_LOCAL_DEMO=true`, base `sigma_local` y marcador de bootstrap
en estado `ready`. La URL de un staging remoto nunca habilita esta siembra.

La semilla prepara SM/CV, cinco usuarios y los luxómetros. `E2E_SIN_SEMILLA=1`
evita volver a sembrar desde el proceso de Playwright del host. El último paso
del workflow elimina los contenedores y volúmenes exclusivos de esa ejecución,
incluidas cuentas, fichas y archivos de prueba, incluso si falla la suite.

### Reportes publicados · entregable #131

El workflow genera la matriz y el informe aun si falla un paso anterior. Conserva
el estado de fallo: no usa `continue-on-error`. Los archivos se conservan en el PC,
en `%LOCALAPPDATA%/SIGMA/e2e-reportes/<proyecto-compose>/`:

- `reporte/SIGMA_ReporteE2E_v1.0.html` y `.json`: informe #131, commit, entorno,
  URL de la ejecución, criterios y resultados por escenario.
- `reporte/html/index.html`: reporte interactivo de Playwright.
- `reporte/resultados.json` y `reporte/junit.xml`: resultados originales.
- `reporte/MATRIZ.md` y `reporte/matriz.json`: trazabilidad con #61.
- `test-results/`: capturas y trazas de fallos, cuando Playwright las genera.

En CI, el resumen aparece también en la página de la ejecución. No se usa caché
de Actions ni se suben artefactos por defecto para evitar almacenamiento facturable
en GitHub. El cómputo lo realiza el PC y las capas de Docker se guardan localmente.
Solo si se solicita manualmente `subir_artefactos_github=true`, se sube el artefacto
`ht52-reporte-131-<run_id>-<run_attempt>` con retención de 3 días; esa opción consume
la cuota de almacenamiento de GitHub. No es necesaria para ejecutar en local.

`npm run matriz` y `npm run reporte` deben terminar en cero para aceptar la suite.
Se rechazan pasos sin escenario, omisiones, fallos, defectos previstos `test.fail`,
reintentos inestables y errores globales. El informe solo usa una matriz con el
mismo inicio de ejecución que el JSON original. Si el build o la semilla impiden
ejecutar Playwright, el informe indica que no hay evidencia de ejecución.

Actualmente existe `OBS-HT52-01` en la observación de CV. Aunque Playwright espere
ese fallo, el pipeline quedará rojo hasta resolver el defecto y retirar `test.fail`.
Este comportamiento impide cerrar la HU con una regresión conocida oculta.

Para consolidar una corrida local (no acredita CI):

```powershell
cd e2e
npm run matriz
npm run reporte
```

### Verificación de SIG-457

Tras la primera ejecución real de Actions, registrar URL, SHA y resultado del workflow;
comprobar el HTML #131, JUnit y matriz conservados en el PC. Vincular los tres
criterios con esa ejecución y actualizar los documentos comunes de QA. Un archivo
de workflow preparado o una corrida local no bastan para marcar SIG-456 como Listo.

Para ejecutar contra un staging permanente, `E2E_BASE_URL=https://…` dirige el
navegador al frontend. Deben prepararse previamente los datos y las cuentas de
prueba en ese entorno; el workflow actual implementa solo staging efímero.
