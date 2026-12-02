# SS-14 / HU-07 — Corrección de DEF-39 (ronda 1)

Fecha: 02/12/2026. Informe de entrada: SS-251 y comentario de SS-80 sobre `develop` en `af03f387`. Alcance: pruebas de normas y umbrales e inclusión en CI. La aprobación y el retest corresponden a QA.

## Corrección

- `hu03-norma-cliente-sql.integration.spec.ts`: SIG-276 proporciona un `usuarioId` y verifica que la auditoría conserve ese autor al registrar un gas sin norma. El caso negativo usa un autor y comprueba el mensaje de validación de límites negativos.
- `qa-hu16-limites.spec.ts`: las 17 llamadas a `guardarUmbral` proporcionan el autor creado dentro de la transacción de cada prueba. Se crean rol y usuario temporales con nombres únicos válidos; todo se revierte. Se comprueba usuario y fecha de auditoría.
- Las expectativas de O₂ usan la fuente vigente de SS-17. La prueba SQL recorre las migraciones históricas 0144 y 0148, verifica la fuente actual, preserva fuentes propias y comprueba la idempotencia de ambas.
- El caso de un gas nuevo sin unidad comprueba el contrato actual del catálogo: 400 con mensaje que solicita la unidad, sin fila ni auditoría. El catálogo permite altas con unidad; ya no corresponde esperar 404 para este caso.
- `.github/workflows/analisis-datos.yml` incluye `hu03-norma`, `normas-gases` y `qa-hu16` junto a las suites existentes. El workflow conserva sus disparadores de push y PR hacia `develop`.

No se modifica la autorización del servicio ni se permite guardar umbrales sin autor. Tampoco se cambian los límites, las normas de los clientes ni sus datos.

## Verificación de desarrollo

Las cuatro suites se ejecutan sobre PostgreSQL 18.4 en una base local temporal vacía, creada exclusivamente para esta verificación. Se prepara con los mismos pasos del workflow: `drizzle-kit push --force` y `scripts/ci-preparar-base.ts`. La base temporal se elimina después; no se ejecutan esos comandos contra la base operativa local ni producción.

Resultado: **4 suites y 56 pruebas aprobadas; 0 fallos y 0 omisiones**. Tiempo de Jest: 24,761 segundos. Typecheck del backend, ESLint de las suites modificadas y `git diff --check`: sin errores. Estos resultados son de desarrollo local, no de GitHub Actions ni un veredicto de QA.

```powershell
# Desde backend, con DATABASE_URL apuntando a una base exclusiva de pruebas ya preparada:
npx.cmd jest --runInBand --runTestsByPath src/modules/analisis-gases/hu03-norma-cliente.spec.ts src/modules/analisis-gases/hu03-norma-cliente-sql.integration.spec.ts src/modules/analisis-gases/normas-gases.spec.ts src/modules/analisis-gases/qa-hu16-limites.spec.ts
npm.cmd run typecheck
```

El YAML y su filtro de selección se verifican localmente: las cuatro suites están incluidas. La ejecución en GitHub Actions solo se confirma tras publicar los cambios; el informe local no sustituye el enlace de CI ni una revisión de PR.

## Entrega a QA

Solicitar retest de CP-342 / SIG-276 y DEF-39. Adjuntar el commit o PR y el enlace de Análisis de datos sobre ese commit. Mantener SS-80 y SS-251 pendientes de ese veredicto. OBS-199 a OBS-203 conservan su seguimiento original y no se declaran corregidas en esta entrega.
