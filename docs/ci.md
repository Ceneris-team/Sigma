# Integración continua

El CI responde una pregunta por cada PR: **¿SIGMA se puede instalar, arrancar y usar?**
Es un solo workflow (`.github/workflows/ci.yml`) con un solo job, `CI aprobado`, para
gastar pocos minutos de Actions. Las pruebas de lógica las corre QA en local.

## Qué comprueba

| Paso | Qué detecta | Cuándo |
|---|---|---|
| Sin claves ni contraseñas (gitleaks) | Credenciales en los commits del PR | Siempre |
| Sin archivos privados subidos | Contenido de `uploads/` versionado | Siempre |
| Dependencias sin vulnerabilidades críticas (Trivy) | Paquetes con fallos CRITICAL | Si cambia un `package-lock.json` o `.trivyignore` |
| Instalar backend y frontend (`npm ci`) | Dependencias faltantes o lockfile desincronizado | Si cambia código |
| Compilar backend y frontend | Errores de tipos e imports | Si cambia código |
| Migrar una base vacía | Migraciones rotas o con número repetido | Si cambia código |
| Arrancar SIGMA e iniciar sesión (`scripts/ci/smoke.mjs`) | La app no levanta, no llega a la base o no deja entrar | Si cambia código |

- Corre en los PR (no en borradores) y a mano desde Actions (*Run workflow*). No corre
  en push. Un push nuevo al mismo PR cancela la ejecución anterior.
- Un PR es «solo de documentos» según `esSoloDocumentacion` (`scripts/ci/controles.mjs`).
- A mano, gitleaks revisa todo el historial y Trivy corre siempre.
- Cada PR se prueba por separado: antes de un release se lanza a mano sobre `develop`.

## Qué no comprueba

Jest, lint, aislamiento entre organizaciones, PDF, antivirus, E2E, contenedores y
Semgrep **no corren en el CI**. Los ejecuta QA en local, por ticket y en la regresión de
cierre de sprint. Un error de lógica puede entrar a `develop` y detectarse en esa ronda.

| Qué | Comando |
|---|---|
| Jest | `npm run test:ci` en `backend/` · `npm test` en `frontend/` |
| Lint | `npm run lint:check` en `backend/` |
| Aislamiento (base desechable) | `npm run test:ht21` · `npm run test:ht22` en `backend/` |
| PDF (Redis y Chromium) | `npm run test:ht32` · `npm run test:ht44` en `backend/` |
| Contenedores | `docker compose up -d --build --wait` · `node scripts/docker/smoke.mjs` |

## Probar el smoke en local

Necesita una base vacía cuyo nombre contenga `smoke`; crea en ella un usuario de prueba.

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/sigma_smoke'
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend run db:migrate
node scripts/ci/smoke.mjs
```

## Seguridad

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

**Dependabot** (`.github/dependabot.yml`) revisa una vez al mes npm y las acciones de
GitHub y abre PR contra `develop`. Sus alertas no dependen de ese archivo.

## Protección de `develop` y `main`

`develop` y `main` deben exigir PR y el check `CI aprobado`; si no es obligatorio, un PR se
puede fusionar aunque el CI falle.

**Al pasar al CI de un solo job hay que quitar los checks anteriores** (`Backend…`,
`gitleaks`, `paridad`, `pdf`…) el mismo día de la fusión: ya no se generan y dejarían los
PR esperando.

**Forma rápida:** Settings → Rules → Rulesets → New ruleset → *Import a
ruleset*, una vez con cada archivo:

| Archivo | Rama | Checks exigidos | Rama actualizada |
|---|---|---|---|
| [`ci/ruleset-develop.json`](ci/ruleset-develop.json) | `develop` | `CI aprobado` | No |
| [`ci/ruleset-main.json`](ci/ruleset-main.json) | `main` | `CI aprobado` | Sí |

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
before merging* con **1** aprobación y *Require status checks to pass* con el
check `CI aprobado`.

La configuración requiere permisos de administración del repositorio y no se
puede activar únicamente desde el checkout. La evidencia histórica registró una limitación del plan del repositorio privado. Su estado actual no se ha verificado: el administrador debe comprobar que la regla está efectivamente aplicada, además de guardada. Un impedimento del plan no se registra como CA cumplido.
