# Evidencia de seguridad del pipeline (HT-31 · SIG-46)

Entregable local **LOC-13** del catálogo `docs/requerimientos/SIGMA_CatalogoEntregablesLocal_v2.0.csv`.
Referencia externa declarada: **#113 (y #81) por confirmar**. El catálogo externo de entregables no está en el
repositorio (ver `docs/README.md`); el PO confirma en Jira que este documento cubre el #113.

Reúne en un solo lugar qué escanea SIGMA, qué bloquea y **dónde queda cada resultado**, para armar la
evidencia de seguridad de cualquier periodo sin buscar ejecución por ejecución. El detalle de cómo se
configura cada job está en [`docs/ci.md`](../ci.md#seguridad-ht-31).

- **Responsable:** DevSecOps.
- **Frecuencia:** el reporte semanal se genera los lunes. Este documento se actualiza cuando cambia una
  herramienta, un umbral o una vulnerabilidad aceptada (`.trivyignore`).

---

## 1. Qué se escanea y qué bloquea

| Control | Herramienta | Cuándo corre | Bloquea | Resultado |
|---|---|---|---|---|
| Dependencias (SCA) | Trivy, sobre los tres `package-lock.json` | Cada PR (job `Seguridad (dependencias críticas)` de `ci.yml`) | Vulnerabilidad **CRITICAL** en una dependencia | Log del job (HIGH y CRITICAL) |
| Análisis estático (SAST) | Semgrep CE (`p/javascript`, `p/typescript`, `p/nodejsscan`, `p/react`) | Cada PR (job `Seguridad (análisis estático)` de `ci.yml`) | El PR **introduce** un hallazgo de severidad ERROR | Artifact `semgrep-sarif` |
| Dependencias desactualizadas y vulnerables | `npm outdated` + Trivy | Lunes 08:30 (Lima), workflow `Reporte semanal de dependencias` | No bloquea (informativo) | Issue *Reporte semanal de dependencias*, resumen de la ejecución y artifact `reporte-dependencias` |
| Alertas de dependencias | Dependabot alerts | Continuo | No bloquea | GitHub → Security → Dependabot |
| Actualizaciones | Dependabot version updates (`.github/dependabot.yml`) | Lunes 08:00 (Lima) | No bloquea; abre PR a `develop` que pasan por el CI | PR de Dependabot |
| Secretos en el código | Gitleaks (`ci.yml`, paso Sin claves ni contraseñas) | Commits del PR fuera de borrador e historial por ejecución manual | Un secreto detectado | Log del job |

Se usa Semgrep en lugar de CodeQL porque, en un repositorio privado, CodeQL requiere GitHub Code Security
(de pago). El workflow «CodeQL» que aparece en Actions es GitHub Code Quality y está inactivo desde julio
de 2026 (OBS-54).

**Limitación conocida:** que un check falle no impide fusionar, porque el ruleset de `main` no se aplica en
el plan Free de GitHub con repositorio privado (HT-18 CA-2, OBS-55). La organización decidió no contratar
GitHub Team (16/11/2026): es un riesgo aceptado.

## 2. Dónde queda cada resultado y cuánto dura

| Fuente | Dónde | Retención |
|---|---|---|
| Reporte semanal | Comentario en el issue *Reporte semanal de dependencias* | Permanente (mientras exista el issue) |
| Reporte semanal (Markdown + JSON de entrada) | Artifact `reporte-dependencias` de cada ejecución | 90 días |
| Log de Trivy de un PR | Job `Seguridad (dependencias críticas)` del PR | Según la retención de logs de Actions del repositorio |
| SARIF de Semgrep | Artifact `semgrep-sarif` del PR | Según la retención de artifacts del repositorio |
| Alertas abiertas y cerradas | Security → Dependabot | Permanente |
| Vulnerabilidades aceptadas | `.trivyignore` (con motivo, responsable y fecha de revisión) | Versionado en git |

Los artifacts y logs de Actions vencen. Lo que deba conservarse para una entrega se descarga y se guarda con
la evidencia de la entrega (§3).

## 3. Cómo armar la evidencia de un periodo

1. **Reporte semanal:** copiar los comentarios del issue *Reporte semanal de dependencias* del periodo.
   Cada uno trae las desactualizadas por proyecto y las vulnerabilidades HIGH/CRITICAL.
2. **Bloqueos:** listar los PR del periodo cuyo job `Seguridad (dependencias críticas)` o
   `Seguridad (análisis estático)` falló, y cómo se resolvió cada uno (actualización, `.trivyignore` o
   corrección del código).
3. **Aceptaciones:** adjuntar el `.trivyignore` vigente. Si tiene entradas, cada una debe tener su motivo y su
   fecha de revisión.
4. **Dependabot:** exportar las alertas abiertas de Security → Dependabot, con su severidad.
5. **Resumen:** una tabla con el estado al cierre del periodo (§4) y las acciones pendientes.

## 4. Estado al 16/11/2026

| Indicador | Estado |
|---|---|
| Vulnerabilidades CRITICAL en dependencias de producción | **0** (el CI las bloquea) |
| Vulnerabilidades HIGH | `multer` 2.4.0 (CVE-2026-113872, OBS-52 del QA SIG-253). Corregida con `multer` 2.5.0 vía `@nestjs/platform-express` 11.2.10, en la rama `ht-31-obs-52-multer` (PR a `develop`) |
| Vulnerabilidades MODERATE conocidas | `exceljs`/`uuid` y `echarts`: requieren un salto de versión mayor; se revisan a mano |
| Entradas en `.trivyignore` | Ninguna |
| Reporte semanal | Activo (primera ejecución por schedule: #3, 09/11/2026). Analiza `main`; las actualizaciones de `develop` llegan por los PR de Dependabot (OBS-53) |
| Acciones de GitHub con Node 20 | Ninguna: todas en @v5 (OBS-49 de HT-18, PR #145) |

## 5. Historial

| Fecha | Cambio |
|---|---|
| 06/11/2026 | HT-31: Trivy, Semgrep CE, Dependabot y reporte semanal (PR #110, #126) |
| 10/11/2026 | QA SIG-253: apto con observaciones (CA-1 y CA-2 aprobados; CA-3 no verificable por falta del entregable) |
| 16/11/2026 | Se crea este entregable (LOC-13) y el reporte semanal lo enlaza; OBS-52, 54 y 55 atendidas |
