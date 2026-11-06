# Integración continua

El workflow **CI** se ejecuta en toda pull request y exige, en paralelo, lint,
typecheck, pruebas y build de `backend` y `frontend`. El backend levanta
PostgreSQL efímero y prepara su esquema antes de sus pruebas.

La base actual contiene hallazgos de lint heredados. Para permitir una adopción
gradual sin ocultar el problema ni bloquear todo el repositorio, el workflow
aplica ESLint a los archivos JavaScript/TypeScript modificados en cada PR. Por
tanto, ningún cambio nuevo puede introducir errores de lint. La corrección de
la línea base se debe atender en una historia técnica independiente; al quedar
en cero, el paso puede simplificarse a `npm run lint` en ambos proyectos.

## Seguridad (HT-31)

El mismo workflow **CI** añade dos jobs de seguridad:

| Check | Herramienta | Bloquea el PR cuando |
|---|---|---|
| `Seguridad (dependencias críticas)` | Trivy sobre los tres `package-lock.json` | Una dependencia de producción tiene una vulnerabilidad **CRITICAL** |
| `Seguridad (análisis estático)` | Semgrep CE (reglas `p/javascript`, `p/typescript`, `p/nodejsscan`, `p/react`) | El PR **introduce** un hallazgo de severidad ERROR |

Las vulnerabilidades HIGH aparecen en el log y en el reporte semanal, pero no
bloquean. Los hallazgos de Semgrep que ya existían no bloquean, igual que la
deuda de lint; el SARIF completo queda como artifact `semgrep-sarif`.

Se usa Semgrep en lugar de CodeQL porque, en un repositorio privado, CodeQL
requiere GitHub Code Security (de pago).

Para aceptar una vulnerabilidad sin arreglo disponible, se añade su CVE o GHSA
a `.trivyignore` con un comentario que indique el motivo, quién la aceptó y
cuándo se revisa.

**Dependabot** (`.github/dependabot.yml`) revisa cada lunes npm (raíz, backend
y frontend) y las acciones de GitHub, y abre PR contra `develop`. Agrupa
*minor* y *patch* en un PR por proyecto.

**Reporte semanal:** el workflow **Reporte semanal de dependencias** corre los
lunes a las 08:30 (Lima). Lista las dependencias desactualizadas y las
vulnerabilidades HIGH/CRITICAL, y publica el reporte en el resumen de la
ejecución, en el artifact `reporte-dependencias` y como comentario en el issue
*Reporte semanal de dependencias*. Se puede lanzar a mano desde Actions.

## Protección de `main`

En GitHub: **Settings → Branches → Add branch ruleset**, selecciona `main` y
activa:

- Require a pull request before merging, con **1** aprobación.
- Require status checks to pass before merging, seleccionando
  `Backend (lint, tipos, pruebas y build)`,
  `Frontend (lint, tipos, pruebas y build)`,
  `Seguridad (dependencias críticas)` y `Seguridad (análisis estático)` del
  workflow **CI**.
- Require branches to be up to date before merging.

La configuración requiere permisos de administración del repositorio y no se
puede versionar únicamente desde el checkout. En el plan Free de GitHub, el
ruleset de un repositorio privado se puede configurar, pero no se aplica.

## Duración

Cada job tiene un límite de 9 minutos y se ejecutan en paralelo; por ello, el
tiempo máximo del pipeline es menor a 10 minutos. Las dependencias de npm se
cachean y las ejecuciones obsoletas de un mismo PR se cancelan.
