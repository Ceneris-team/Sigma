# HT-18 · Pipeline de integración continua

Base de implementación: `develop`. La auditoría anterior (main en `58dd06e`)
indicaba que no existía `.github` y que solo había hooks locales de Husky. Al
empezar el trabajo, el 06/11/2026, `main` ya tenía los workflows de secretos
(HT-16) y de Análisis de datos (HT-89), pero ninguno de los dos cubría lint,
typecheck, pruebas y build del backend y el frontend en cada PR.

| Dato | Valor |
|---|---|
| Rama | `ht-18-ci-pipeline` |
| Commits | `a5099625` (workflow) y `cc1bc01b` (specs) |
| PR a `develop` | #108, fusionado el 06/11/2026 a las 11:32 (`19bb47c3`) |
| PR a `main` | #107, fusionado el 06/11/2026 a las 11:36 (`586c21fa`) |
| Subtareas | SIG-222 (T01), SIG-223 (T02), SIG-224 (T03) |

## Resumen de criterios de aceptación

| CA | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Workflow de GitHub Actions en cada PR | **Cumplido** | `ci.yml` en `main` y `develop`; checks en verde en el PR (ver [CA-1](#ca-1--workflow-en-cada-pr)) |
| 2 | `main` protegida: CI verde y una revisión | **Ver nota** | Configuración en GitHub; captura del ruleset en [CA-2](#ca-2--protección-de-main) |
| 3 | Pipeline de menos de 10 minutos | **Cumplido** | Backend 2 min y frontend 1 min en paralelo; límite de 9 min por job (ver [CA-3](#ca-3--duración-menor-a-10-minutos)) |

## CA-1 · Workflow en cada PR

Archivo: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), workflow **CI**.

- **Disparo:** `pull_request`, sin filtro de ramas ni de rutas, así que corre en
  todos los PR. También se puede lanzar a mano con `workflow_dispatch`.
- **Permisos:** `contents: read`.
- **Concurrencia:** si llega un push nuevo al mismo PR, la ejecución anterior se cancela.

| Job (nombre del check) | Pasos |
|---|---|
| `Backend (lint, tipos, pruebas y build)` | `npm ci` → ESLint de los `.ts` modificados → `npm run typecheck` → esquema en PostgreSQL 18 efímero (`drizzle-kit push` + `ci-preparar-base.ts`) → `npm run test:ci` → `npm run build` |
| `Frontend (lint, tipos, pruebas y build)` | `npm ci` → ESLint de los `.js/.jsx/.ts/.tsx` modificados → `npm run typecheck` → `npm run test` → `npm run build` |

Scripts añadidos a los `package.json`:

| Proyecto | Script | Comando |
|---|---|---|
| backend | `typecheck` | `tsc --project tsconfig.build.json --noEmit` |
| backend | `test:ci` | `jest --ci --runInBand` |
| backend | `lint:check` | `eslint "{src,apps,libs,test}/**/*.ts"` (sin `--fix`) |
| frontend | `typecheck` | `tsc --noEmit` |
| frontend | `test` | `node --test` |

### Resultado en el PR

Los 6 checks del PR terminaron en verde:

| Check | Resultado | Duración |
|---|---|---|
| CI / Backend (lint, tipos, pruebas y build) | Aprobado | 2 min |
| CI / Frontend (lint, tipos, pruebas y build) | Aprobado | 1 min |
| Análisis de datos / pruebas | Aprobado | 1 min |
| Organizaciones y tenant (HT-20) / pertenencia | Aprobado | 1 min |
| Escaneo de secretos / gitleaks (pull_request) | Aprobado | 18 s |
| Escaneo de secretos / gitleaks (push) | Aprobado | 28 s |

### El CI detectó código roto que ya estaba en develop

En la primera ejecución, el job de backend falló. El problema no era del
workflow: **18 de 1015 pruebas ya fallaban en `develop`**, en 3 specs que se
quedaron atrás cuando cambió el código. Es justo lo que el CI tiene que
detectar. Se reprodujo en local con un PostgreSQL 18 temporal y se corrigió en
`cc1bc01b`:

| Spec | Causa | Corrección |
|---|---|---|
| `personal/tests/jornadas-campo.trigger.spec.ts` (HU-09) | `PersonalService` ahora también depende de `CenerisDbService`. El registro de jornada pasó a ser upsert (`onConflictDoUpdate`) en lugar de lanzar `ConflictException`. | Mock de `CenerisDbService`. El caso de duplicado ahora comprueba el upsert. Mocks completos de las 4 consultas de `getSaldoDescanso`. |
| `cronograma/cronograma.controller.hu15.spec.ts` (HU-15) | Sin JWT, el controller pasa `usuarioId = null` y la prueba esperaba un string. | La prueba espera `null`. |
| `proyectos/proyectos.service.hu49.spec.ts` (HU-49) | El mock de Drizzle no cubría las consultas actuales (`obtenerPorId`, `_resolverUsuarioId`, snapshot, `Promise.all` del historial). La regla de motivo < 5 la aplica el DTO, no el servicio. | Mock con una cola de resultados por consulta. La regla de motivo se prueba con `class-validator` sobre `ChangeEstadoProyectoDto`. |

Ninguna corrección quita aserciones de negocio: cada prueba sigue comprobando
la misma regla, ajustada al comportamiento actual del código.

### Ejecución local equivalente al CI (06/11/2026)

Hecha en la rama `ht-18-ci-pipeline`, con PostgreSQL 18 en Docker y las mismas
variables que el workflow (`DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=test`, `TZ=America/Lima`).

| Paso | Antes de `cc1bc01b` | Después |
|---|---|---|
| `drizzle-kit push --force` + `ci-preparar-base.ts` | Aprobado (7 roles, 31 permisos, 79 asignaciones; 5 SQL de triggers) | Aprobado |
| Typecheck del backend | Aprobado | Aprobado |
| Typecheck del frontend | Aprobado | Aprobado |
| Pruebas del backend | **73 suites: 3 fallidas; 1015 pruebas: 18 fallidas** | **73/73 suites, 1015/1015 pruebas** (1 min 46 s) |
| Lint de los specs modificados | — | 0 errores (18 warnings, no bloquean) |
| Build del backend | — | Aprobado |
| Pruebas del frontend | 0 pruebas, sale con código 0 | Igual |

## CA-2 · Protección de `main`

La protección de ramas se configura en GitHub (**Settings → Rules → Rulesets**)
y no se puede guardar en el repositorio. Se necesita esta configuración
(documentada en [`docs/ci.md`](ci.md)):

- [ ] Ruleset activo (*Enforcement: Active*) con destino `main`.
- [ ] *Require a pull request before merging*, con **1** aprobación.
- [ ] *Require status checks to pass*: `Backend (lint, tipos, pruebas y build)` y
      `Frontend (lint, tipos, pruebas y build)`.
- [ ] *Require branches to be up to date before merging*.

Evidencia que hay que adjuntar en Jira (SIG-223):

1. Captura del ruleset de `main` con las opciones anteriores marcadas.
2. Captura de un PR a `main` que muestre *"Review required"* o *"Merging is
   blocked"* hasta que hay una aprobación y los checks en verde.

> Nota: esta evidencia la tiene que adjuntar quien tenga acceso de admin al
> repositorio. No se pudo verificar desde la sesión que preparó este documento.

## CA-3 · Duración menor a 10 minutos

- Los dos jobs de CI corren **en paralelo**, así que la duración del pipeline es la del job más largo.
- Medido en el PR: backend **2 min**, frontend **1 min**. El pipeline completo tarda unos **2 min**.
- **Límite garantizado:** cada job tiene `timeout-minutes: 9`. Si un job se acerca a los 10 min, falla en vez de alargar el pipeline.
- **Optimizaciones:** caché de npm por `package-lock.json`, cancelación de ejecuciones obsoletas del mismo PR, servicio de Postgres con healthcheck de 5 s y lint solo de los archivos modificados.

## Desviaciones y deuda registrada

| Tema | Decisión | Seguimiento |
|---|---|---|
| Lint | Se revisan los archivos modificados en cada PR. La base tiene errores de lint heredados que bloquearían cualquier PR. Ningún cambio nuevo puede añadir errores. | Cuando la deuda llegue a cero, cambiar al `npm run lint:check` completo (`docs/ci.md`). |
| Pruebas del frontend | `node --test` está conectado, pero el frontend no tiene pruebas propias (0 pruebas). | Agregar pruebas del frontend en una HT aparte. |
| Pre-push local | `.husky/pre-push` sigue compilando el frontend antes del push. Es complementario: el control obligatorio es el CI. | — |

## Cómo reproducir

```bash
# Backend, con un PostgreSQL 18 vacío
docker run -d --rm --name ci-pg -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=sigma_ci -p 55432:5432 postgres:18
cd backend
export DATABASE_URL=postgresql://postgres:postgres@localhost:55432/sigma_ci \
  JWT_SECRET=ci-solo-pruebas NODE_ENV=test TZ=America/Lima
npm ci && npm run typecheck
npx drizzle-kit push --force && npx ts-node scripts/ci-preparar-base.ts
npm run test:ci && npm run build
docker stop ci-pg

# Frontend
cd ../frontend && npm ci && npm run typecheck && npm run test && npm run build
```

El resumen en formato máquina está en [`ht-18-evidencia.json`](ht-18-evidencia.json).
