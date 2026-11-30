# Fase 1 — Inspección del repositorio y ramas

## 1. Seguridad primero (antes de cualquier comando que cambie algo)

```bash
git status --porcelain          # ¿hay cambios locales? → consérvalos
git worktree list
```
- Para evaluar otra rama usa **worktree**, no `checkout` sobre el trabajo del usuario:
  `git worktree add ../qa-wt-{CLAVE} <rama>` (bórralo al terminar solo si lo creaste tú).
- Prohibido sin autorización: `reset`, `clean`, `rebase`, `merge`, `push --force`, borrar ramas, sobrescribir trabajo ajeno.
- `git stash` solo con etiqueta única: `git stash push -m "qa-validation {CLAVE} {fecha-hora}"`.
- `git fetch --all --prune` es aceptable. Si pide credenciales no disponibles, trabaja con referencias locales y **dilo** en el informe.

## 2. Rama de integración (en este orden; detente en la primera que responda)

1. Indicada por el usuario o en `qa-validation.config.md`.
2. `git config gitflow.branch.develop`
3. Existe `develop` o `dev` local o remota: `git branch -a --list '*develop' '*dev'` (SIGMA: `develop`; `main` recibe PR desde `develop`).
4. Trunk-based: `git symbolic-ref refs/remotes/origin/HEAD`.
5. Ambiguo → pregunta.

`main` **no** es la rama de pruebas por defecto si existe `develop`. Registra el **método** de detección.

## 3. Búsqueda de la implementación

```bash
git log --all --oneline -i --grep "{CLAVE}"                    # commits que nombran la clave
git branch -a --list "*{clave-minúscula}*" "*{hu-minúscula}*"   # p. ej. ht-16-…
git log <rama_int> --oneline -i --grep "{CLAVE}"               # ¿ya integrado?
git branch -a --contains <sha>                                 # dónde está ese commit
git log --all --author="<nombre|alias|email>" --since="<fecha>" --oneline
gh pr list --state all --search "{CLAVE}"                      # si gh está autenticado
git diff --stat <rama_int>...<rama_impl>                        # archivos y módulos tocados
```
- SIGMA tiene ramas personales (`jorge`, `qa_jorge`, `dev/<nombre>`) y de ticket (`ht-16-…`).
- **No atribuyas por coincidencia de nombre**: abre el diff y comprueba que los cambios correspondan al ticket (endpoints, entidades, migraciones, pantallas del CA).
- El autor del commit no es necesariamente el responsable del defecto.

## 4. Estado de integración

| Estado | Criterio | Consecuencia |
|---|---|---|
| Integrado | Todos los commits del ticket están en la rama de integración (`git merge-base --is-ancestor <sha> <rama_int>`) | Se prueba la rama de integración |
| Parcial | Solo parte de los commits/archivos | No pasa para el cierre. Indica qué cambios faltan integrar. |
| No integrado | Solo en rama individual | No pasa para el cierre. Registra el resultado de la rama individual como evidencia de su propio alcance. |
| Inexistente | No hay código del ticket | **BLOQUEADA / no disponible para pruebas**, no es defecto |

## 5. Salida (tabla para la Fase 4 y para `meta` del JSON)

| Campo | Resultado |
|---|---|
| Proyecto / alcance | sigma, minsur… y tablero |
| Ticket | {CLAVE} · {HU} |
| Rama de integración | rama y método de detección |
| Rama de implementación | rama identificada |
| Commit evaluado | SHA (corto en informe, completo en libros si cabe) |
| Autor del commit | autor |
| Pull Request | número/estado si existe |
| Estado de integración | Integrado / No integrado / Parcial |
| Archivos relevantes | listado |
| Riesgos y dependencias | migraciones, variables, servicios externos, otras HU |
