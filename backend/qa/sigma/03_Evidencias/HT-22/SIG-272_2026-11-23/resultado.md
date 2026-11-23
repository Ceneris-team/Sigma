# HT-22-T03 · SIG-272 — Ejecutar la suite en cada PR y hacer fallar CI ante acceso entre tenants

Fecha: 23/11/2026 · Revisión probada: `origin/develop` 931202b7 (incluye ac8725fe, que añade `.github/workflows/aislamiento-tenants.yml`).
Entorno: PostgreSQL 18.4 local, base desechable `sigma_ht22_ci_test` creada vacía, con los mismos pasos que el workflow:
`npm run db:migrate` → `npm run db:rol-app` (clave aleatoria de un solo uso) → `npm run test:ht22` con `NODE_ENV=test`, `TZ=America/Lima`.

## Criterio aplicable

CA-2 del padre: cualquier acceso cruzado hace fallar el CI.

## Revisión del workflow

| Punto | Observado | Resultado |
| --- | --- | --- |
| Disparo | `on: pull_request` sin `branches` ni `paths`, más `workflow_dispatch` | Corre en todo PR, a cualquier rama base |
| Propagación del fallo | El paso `npm run test:ht22` es un `run:` de bash; la suite termina con `process.exit(fugas ? 1 : 0)` y con 2 si la base no tiene RLS efectiva | Una fuga deja el paso y el job en rojo |
| Evidencias | `upload-artifact` con `if: always()` sobre `backend/reportes/ht22/` | Se adjuntan también cuando falla |
| Aislamiento real | La app conecta como `sigma_app` (rol sin BYPASSRLS) | Prueba con RLS, como producción |

## Ejecuciones

| # | Caso | Resultado | Código de salida |
| --- | --- | --- | --- |
| 1 | Código de develop sin cambios | 432/432 endpoints, 461 intentos (241 lecturas, 220 escrituras), **0 fugas**; migración y rol con salida 0 | **0** (CI en verde) |
| 2 | Fuga inyectada: se quita `filtroPrograma(usuarios.programaId)` de `cambiarHibrido` (`--filtro=hibrido`) | `PATCH /equipo-trabajo/:id/hibrido` → B=200, control=404, **FUGA_ESCRITURA** en `usuarios` | **1** (CI en rojo) |

La fuga inyectada se revirtió al terminar; se hizo en un worktree desechable, sin commit.

## Veredicto

**APTO con observación.** El workflow corre en cada PR y una sola fuga entre tenants hace fallar el job.

## Observaciones

- **OBS-1 · Check no obligatorio (sin verificar):** que el job falle no impide fusionar a menos que «HT-22 (aislamiento entre organizaciones)» sea un *required status check* en la protección de `develop`/`main`. No pude verlo: el repositorio es privado y no hay `gh` en esta máquina. Lo debe confirmar quien administra el repositorio.
- **OBS-2 · Primera corrida en GitHub sin observar:** igual que en SIG-273, falta ver el run de un PR real en GitHub Actions (por ejemplo el PR que fusionó 931202b7).
- **OBS-3 · Ruido en el log:** 18 líneas `UNDEFINED_VALUE` de postgres.js en la corrida limpia. Son los HTTP 500 que SIG-273 ya registró (mismo 500 con datos cruzados y con control inexistente); no cuentan como fuga ni cambian el código de salida.
- El workflow vive en `develop`; la rama `jorge` todavía no lo tiene.

## Archivos

- `log-limpio-resumen.txt` — salidas de la corrida 1
- `log-fuga-inyectada.txt`, `resultados-fuga-inyectada.json`, `resumen-fuga-inyectada.md` — corrida 2
