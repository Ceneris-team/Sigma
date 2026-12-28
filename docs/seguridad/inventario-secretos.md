# Inventario de credenciales de SIGMA (HT-16-T01 · SIG-178)

**Actualización SS-26 / SS-257 (02/12/2026):** [evidencia operativa y situación de EMOs](../../backend/docs/ss-26-evidencia-operativa.md). Responsable indicado: supervisor; identificación nominal pendiente. EMOs está retirado del código; Ceneris sigue alimentando Personal. La revocación histórica y el proveedor/estado por ambiente requieren confirmación. Los antecedentes siguientes no acreditan una rotación actual.

Inventario de todas las credenciales que usa SIGMA, dónde viven, si se expusieron y cómo se rotan. **Este archivo no contiene ni debe contener valores.**

**Ticket vigente SS-26 / HT-10 (01/12/2026):** [procedimiento y verificador de rotación](../../backend/docs/ss-26-rotacion-secretos.md). Las fechas y comprobaciones históricas que siguen no se han vuelto a validar contra staging/producción en esta entrega; el nuevo verificador distingue cambios en el gestor de revocación y continuidad reales.

- **Fecha del inventario:** 2026-10-22 · **Rama:** `matias` (desde `develop` `b57e5a3`)
- **Fuentes:**
  1. Uso real en el código: `process.env.*` y `ConfigService.get(...)` en `backend/src`, `backend/scripts` y `frontend`.
  2. Escaneo de **todo el historial de git** (todas las ramas, 2026-05-07 → hoy) con patrones de claves, URLs con contraseña, `JWT_SECRET`, `SMTP_PASS`, `*_API_KEY`, `*PASSWORD*` y prefijos de proveedores (`AIza`, `sk-ant-`, `gsk_`, `ghp_`, `github_pat_`, `AKIA`, llaves privadas).
  3. Revisión **de solo lectura** del servidor de producción (2026-10-22): procesos de pm2, nombres de las variables del `.env` y de pm2, hosts de las BD, cuentas presentes y acceso a GitHub. Ver §4.
- **Entornos:** producción (`https://sigma.ceneris.com`, Lightsail `44.197.10.113`). Procesos de pm2 con el usuario `ubuntu`: `sigma-backend` (`/var/www/sigma/backend/dist/src/main.js`) y `sigma-frontend` (`/var/www/sigma/frontend`). **Producción hace también de staging**: no hay otra instancia y todavía no tiene usuarios.
- **Servidor compartido:** en el mismo usuario `ubuntu` corren además `mindease-bot`, `monitoreo`, `ruleta`, `almacen-api` y `almacen-web`, y la plataforma Ceneris (v2) en Docker. Cualquiera de esos procesos puede leer los archivos de `ubuntu`, incluidos el `.env` y `~/.aws/credentials`. Por eso el usuario IAM tiene permiso mínimo (solo leer `sigma/prod/backend`).
- **Gestor de secretos:** AWS Secrets Manager, un secreto JSON `sigma/prod/backend` en `us-east-1` (ver HT-16-T02).

---

## 1. Credenciales de la aplicación (backend)

| # | Variable | Para qué la usa SIGMA (código) | ¿En producción? | Expuesta en git | Proveedor / dueño | Cómo se rota | Impacto al rotar |
|---|---|---|---|---|---|---|---|
| 1 | `JWT_SECRET` | Firma y verifica las sesiones (`auth.module.ts`, `jwt.strategy.ts`, `programa-contexto.middleware.ts`) | **Sí** (`.env`) | **Sí**: valor real y adivinable en `backend/.env.example`, commits `33de769` (2026-05-18) a `6e09480`; se limpió en `58dd06e` (2026-09-30) | SIGMA (lo generamos nosotros) | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` | **Cierra todas las sesiones**: todos vuelven a iniciar sesión. Va al final |
| 2 | `DATABASE_URL` | BD principal de SIGMA (`src/db/client.ts`, scripts) | **Sí**: Postgres en `localhost:5432` del servidor. Está **en el `.env` y además en el entorno guardado de pm2** (ver §3) | El del historial era el de desarrollo (`postgres@localhost`) | Postgres de SIGMA en el servidor | `ALTER ROLE <usuario> PASSWORD '<nueva>'` + actualizar el secreto + `pm2 reload` en el mismo minuto | Las conexiones nuevas fallan hasta recargar |
| 3 | `CENERIS_DB_URL` | Lectura de `recursoshumanos_trabajador` y `recursoshumanos_area` de la **BD de Django de la plataforma Ceneris (ceneris-web-v2)**, para la lista de trabajadores en Personal (`src/modules/ceneris/ceneris-db.service.ts`). Antes la usaba también `emos-sync` (EMOs, retirado en `db56a93`) | **Sí, y apunta a Render** (`dpg-d4djp80g…virginia-postgres.render.com`): la BD vieja `ceneris_db_w52d`, que la plataforma Ceneris dejó de usar al mudarse al Lightsail (~2026-09-02). **SIGMA estaba leyendo trabajadores desactualizados**. Desde el 2026-11-12 apunta a la BD viva de v2 con el rol de solo lectura `sigma_lector` (§5, fila 1) | **Sí**: URL completa con usuario y contraseña en `backend/.env.example`, commits `e5f05e8` (2026-05-29) a `6e09480` (usuario `ceneris_db_w52d_user`) | Plataforma Ceneris (v2), hoy en este mismo servidor (`ceneris-v2-db-1`, `127.0.0.1:5433`) | Crear en la BD viva de v2 un rol de solo lectura `sigma_lector` (solo `SELECT` en esas 2 tablas), apuntar la URL ahí con `?sslmode=disable` y **revocar el usuario de Render** | Ninguno para los usuarios; Personal pasa a mostrar los trabajadores vivos de v2 |
| 4 | `SMTP_USER` / `SMTP_PASS` | Envío de correos y alertas (Gmail) | **Sí** (`.env`) | **Sí**: en `backend/.env.example`, `fa3f62d` (2026-05-19) solo tenía marcadores; la cuenta `notificaciones.ceneris@gmail.com` y su contraseña de aplicación real estuvieron entre `e5f05e8` (2026-05-29) y `6e09480`, y se limpiaron en `58dd06e` | Cuenta Google de `SMTP_USER` | Google → Seguridad → Contraseñas de aplicaciones: borrar la de SIGMA y crear otra | Ninguno si se actualiza el secreto y se recarga |
| 5 | `RRHH_SYNC_API_KEY` | Llave del webhook público `POST /ausencias/sync` (`ausencias/guards/rrhh-api-key.guard.ts`) | **Sí** (`.env`) | No: en el historial solo hubo un marcador de posición | SIGMA y el sistema de RRHH que llama al webhook | `openssl rand -base64 36` + entregarla al emisor | El emisor falla hasta tener la nueva |
| 6 | `GEMINI_API_KEY` | Asistente IA de Análisis de datos | **No** | No | Google AI Studio | — | — |
| 7 | `ANTHROPIC_API_KEY` | Asistente IA (proveedor alternativo) | **No** | No (solo el marcador `sk-ant-…`) | Anthropic Console | — | — |
| 7b | `GROQ_API_KEY` | Asistente IA (respaldo) | **No** | No (solo el marcador `gsk_...`) | Groq Console | — | — |
| 8 | `FCM_API_KEY` | Notificaciones push | **No** | No | Firebase | — | — |

En producción el asistente de IA funciona con su motor de reglas local (sin clave) y las notificaciones push quedan solo en el log. Si alguna de las filas 6–8 se activa más adelante, la clave se agrega **directamente al secreto** de Secrets Manager, nunca al `.env`.

**El secreto `sigma/prod/backend` lleva estas claves** (comprobado el 2026-11-12 con `con-secretos.mjs`): `JWT_SECRET`, `DATABASE_URL`, `CENERIS_DB_URL` y `RRHH_SYNC_API_KEY`.

**Correo de SIGMA en producción (OBS-HT16-02):** `SMTP_USER` y `SMTP_PASS` **no están en el secreto** ni en el `.env`. Nunca tuvieron valores reales en producción, así que SIGMA no envía correos: el código registra el aviso en el log y sigue. Es una decisión de negocio, no un secreto pendiente de rotar. Si se quieren activar las alertas por correo, hay que crear una contraseña de aplicación **nueva** en la cuenta Google elegida (nunca reutilizar «AlertaEMO», que se revocó en la §5, fila 2), agregar `SMTP_USER` y `SMTP_PASS` **al secreto** y ejecutar `pm2 reload sigma-backend`.

**Variables con credenciales que solo usan los scripts** (no las lee el API ni van al secreto; se pasan en la misma línea del comando y no se guardan en archivos) (OBS-HT16-04):

| Variable | Script | Qué es | Manejo |
|---|---|---|---|
| `REPORTE_DB_URL` | `scripts/reporte-tenancy-fase1.mjs` | Alias opcional de `DATABASE_URL` para correr el reporte contra otra base | Si es la de producción, correrlo con `node scripts/con-secretos.mjs -- node scripts/reporte-tenancy-fase1.mjs`, que usa la `DATABASE_URL` del secreto, en vez de escribir la URL a mano |
| `SEED_ADMIN_PASSWORD` | `src/db/seed.ts` | Contraseña del admin inicial (`admin@sigma.ceneris.pe`) al sembrar una base **nueva** | Se genera en el momento y se guarda en el gestor de contraseñas. La del historial (`bbebb53`) ya no sirve (§5, fila 5) |
| `QA_PASSWORD` / `QA_PASSWORD_CUENTAS` | `scripts/qa-cuentas-estres.mjs`, `qa-estres*.mjs`, `scripts/k6/*.k6.js` | Contraseña de la cuenta que crea las cuentas de prueba de estrés y contraseña de esas cuentas | Solo para corridas de QA. Las cuentas de estrés se borran o desactivan al terminar. No guardar las cabeceras `Cookie` en los resultados de k6 (ver OBS-HT16-06) |

**Sobre el "proveedor de EMOs":** no era una API. `emos-sync` leía directamente la misma BD de la fila 3 (`CENERIS_DB_URL`). El módulo de EMOs ya no existe (`0108_quitar_emos`), así que **no queda una credencial de EMOs aparte**: se cubre con la fila 3.

## 2. Contraseñas de cuentas de usuario escritas en el repo

Contraseñas en texto plano de cuentas de SIGMA que estaban en el árbol de `develop`. Desde HT-16-T02 los scripts las piden por variable de entorno, pero **siguen en el historial de git**: la única protección es cambiarlas.

| Cuenta (email) | Archivos | ¿Existe en producción? | Último acceso | Prioridad |
|---|---|---|---|---|
| `owner@sigma.pe` (rol **owner**, superusuario de todos los espacios) | `backend/scripts/seed-owner-prueba-local.ts` | **Sí, activa** | **2026-10-15** | **Inmediata**: es la cuenta con más privilegios y está en uso |
| `admin@sigma.ceneris.pe` (administrador) | `backend/src/db/seed.ts` | **Sí, activa** | 2026-08-13 | Alta |
| `liliana@sigma.pe` (líder de proyecto) | `generar-sql-para-main.ts`, `seed-monitoristas-prueba-local.ts` | **Sí, activa** | 2026-08-24 | Alta |
| `icuripuri@sigma.pe`, `vpuma@sigma.pe`, `jrodriguez@sigma.pe` (monitoristas) | `crear-monitoristas-tarma.ts/.sql`, `generar-sql-para-main.ts`, `seed-monitoristas-prueba-local.ts`, `main-data-tarma.sql` | No | — | No aplica en producción |

**Acción (HT-16-T03 / HU-15-T03):** resetear la contraseña de las 3 cuentas existentes **desde el panel de usuarios de SIGMA** y entregar la nueva por un canal privado. Si `admin@sigma.ceneris.pe` y `owner@sigma.pe` no los usa una persona concreta, conviene **desactivarlos** en lugar de mantenerlos.

## 3. Credenciales de infraestructura (fuera del código)

| Credencial | Dónde vive | Acción |
|---|---|---|
| `DATABASE_URL` en el **entorno guardado de pm2** | `~/.pm2/dump.pm2` y el entorno del proceso `sigma-backend`. Tiene prioridad sobre el `.env` | Al pasar a Secrets Manager, recrear el proceso sin esa variable (`pm2 delete` + `pm2 start` + `pm2 save`, ver runbook), para que no quede una copia fuera del gestor |
| **Token de GitHub en texto plano** en `~/.git-credentials` | `credential.helper=store` del usuario `ubuntu` (archivo `600`, modificado el 2026-10-22). El repo de SIGMA se trae por **SSH** (`git@github.com:…`), así que ese token sirve a otro repo o a otro proyecto del servidor | Averiguar de qué token se trata en GitHub (*Settings → Developer settings → Personal access tokens*, por fecha de último uso). Revocarlo si no se necesita; si se necesita, reemplazarlo por uno *fine-grained* de solo lectura y con vencimiento |
| **Llave SSH** con la que el servidor hace `git pull` de SIGMA | `~/.ssh` del usuario `ubuntu` (deploy key o llave de una cuenta) | Confirmar en el repo (*Settings → Deploy keys*) que sea una deploy key **de solo lectura**; si es la llave de una cuenta personal, reemplazarla por una deploy key |
| Llaves del usuario IAM `sigma-prod-secrets-reader` | `~/.aws/credentials` de `ubuntu` (permisos `600`). Hoy no existen: el servidor no tiene ni `~/.aws` ni AWS CLI | Son nuevas (T02). Política mínima: `secretsmanager:GetSecretValue` sobre el ARN de `sigma/prod/backend`. Rotarlas cada 90 días |
| Usuario de Render `ceneris_db_w52d_user` | Render | **Ya no existe**: la BD de Render se canceló. SIGMA lee de v2 con `sigma_lector` (§5, fila 1) |

**No son secretos** (se quedan en `.env` o en pm2): `PORT`, `NODE_ENV`, `TENANCY_ESTRICTA`, `CORS_ORIGINS`, `COOKIE_SECURE`, `JWT_EXPIRES_IN`, `SMTP_HOST`, `SMTP_PORT`, `ALERT_EMAIL_TO`, `AUSENCIA_EMAIL_*`, los modelos y opciones de IA, `FCM_PROJECT_ID`, y en el frontend `NEXT_PUBLIC_API_URL` y `BACKEND_INTERNAL_URL`.

**Tokens de sesión en evidencias de QA** (hallados por gitleaks, aceptados uno por uno en `.gitleaksignore`): 9 cookies `sigma_token` (JWT de sesión de producción) quedaron grabadas en los `k6-resumen.json` de las pruebas de estrés del 14 y 15/10 (`backend/qa/sigma/03_Evidencias/…`). Vencieron a las 8 h y **quedan inservibles al rotar `JWT_SECRET`** (checklist, fila 7). **OBS-HT16-06 (2026-11-12):** se redactaron en el árbol actual (`sigma_token=<redactado-OBS-HT16-06>`). Las 9 entradas de `.gitleaksignore` se mantienen porque los valores siguen en el historial, donde ya no sirven. Los tres scripts de k6 (`estres-plataforma`, `operaciones-pesadas` y `saas-mixto`) ya no escriben en el resumen la cookie que devuelve `setup()`.

**Falsos positivos del escaneo** (no son secretos reales; se permiten en el escaneo):
- `postgres:postgres@localhost` de los servicios de Postgres efímeros de los workflows de `.github/workflows/` (antes, `analisis-datos.yml`, eliminado el 07/12/2026).
- El token de ejemplo del badge de CircleCI en `backend/README.md` (plantilla de NestJS).
- `SMTP_PASS: 'testpass'` en specs.
- Los `QA_PASSWORD="…"` de ejemplo en los scripts de estrés.
- `EV-SIG229_captura-api.png`, nombre de una captura de QA en el diccionario `capturas` de `backend/qa/sigma/playwright_sig229/actualizar_registros.py`. La excepción cubre la huella exacta del hallazgo histórico de `generic-api-key`.

### Revisión HT-30 (2026-11-10)

El escaneo histórico señaló `backend/docker/runtime-env.cjs`, línea 15, del commit `9c2615c3335a988ed13dca480def684962435b91` mediante la regla `postgres-url-con-clave`. Se revisó la expresión: interpola `encodeURIComponent(password)` y obtiene `password` del archivo del volumen de secretos al arrancar; no contiene una clave literal. Se registra únicamente esa huella exacta en `.gitleaksignore`, manteniendo el escaneo de futuros cambios del archivo y del resto del commit.

Nota de consolidación (2026-11-11): al agrupar los avances en tres commits, la misma expresión sin clave literal queda introducida por `1d6da2745a0486a233afa9845e65d9fb22b0039c`. Se actualizó únicamente su huella exacta en `.gitleaksignore`; las reglas de detección siguen activas.

## 4. Evidencia de producción (2026-10-22, solo lectura)

| Revisión | Resultado |
|---|---|
| Procesos pm2 | `sigma-backend` y `sigma-frontend` online, usuario `ubuntu`; comparten servidor con 5 procesos de otros proyectos |
| Variables del `.env` del backend | `DATABASE_URL`, `CENERIS_DB_URL`, `NODE_ENV`, `PORT`, `RRHH_SYNC_API_KEY`, `AUSENCIA_EMAIL_LIDER`, `JWT_EXPIRES_IN`, `JWT_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `ALERT_EMAIL_TO` |
| Variables propias de pm2 | `DATABASE_URL` |
| Host de `DATABASE_URL` | `localhost:5432` |
| Host de `CENERIS_DB_URL` | Render (`dpg-d4djp80g…virginia-postgres.render.com`) |
| Cuentas de la §2 presentes | `owner@sigma.pe`, `admin@sigma.ceneris.pe`, `liliana@sigma.pe` (las 3 activas) |
| Acceso a GitHub | Remoto por SSH; además `credential.helper=store` con `~/.git-credentials` |
| AWS | Sin AWS CLI y sin `~/.aws` |

**Hallazgo fuera de alcance:** `TENANCY_ESTRICTA` **no está definida** en producción (ni en el `.env` ni en pm2). El aislamiento estricto entre espacios de la Fase 1 está apagado: SM, CV y MINSUR comparten las filas con `programa_id` nulo. Queda para su propia tarea.

## 5. Checklist de rotación (HT-16-T03 · SIG-180)

**Estado de producción (2026-10-22):** el backend lee `JWT_SECRET`, `DATABASE_URL`, `CENERIS_DB_URL` y `RRHH_SYNC_API_KEY` del secreto `sigma/prod/backend`; el `.env` del servidor ya no tiene secretos y pm2 tampoco los guarda. Desplegado desde la rama `matias-deploy` (`ac1dcb0` + los commits de HT-16). Al rotar se comprobó que producción tenía valores de ejemplo de la plantilla en `JWT_SECRET`, `RRHH_SYNC_API_KEY`, `SMTP_USER` y `SMTP_PASS`.

Orden recomendado. `JWT_SECRET` va al final porque cierra todas las sesiones.

| # | Credencial | Rotada (fecha) | El valor viejo ya no funciona |
|---|---|---|---|
| 0 | Contraseña de `owner@sigma.pe` (estaba en el historial del repo y en un chat; cuenta activa) | 2026-10-22, por el endpoint autorizado `PATCH /usuarios/:id/contrasena` (HU-15, CA5) | ✅ La contraseña vieja responde 401 |
| 1 | `CENERIS_DB_URL`: re-apuntar a v2 en el Lightsail y revocar el usuario de Render | 2026-11-12. Nuevo rol `sigma_lector` en la BD de v2 (`ceneris-v2-db-1`, `127.0.0.1:5433/ceneris`) con solo `USAGE` en `public` y `SELECT` en `recursoshumanos_trabajador` y `recursoshumanos_area`; la URL nueva (`?sslmode=disable`) está solo en `sigma/prod/backend` y se recargó `sigma-backend`. La BD de Render se canceló junto con la cuenta: no hay usuario que revocar | ✅ La URL vieja del historial (`e5f05e8`, host `dpg-d4djp80g…render.com`) da `Connection terminated unexpectedly`: el proxy de Render ya no tiene la base. ✅ Leída desde el secreto, la URL nueva trae 181 trabajadores y un `DELETE` responde `permission denied` |
| 2 | `SMTP_PASS`: en producción nunca se configuró (valores de ejemplo, sin correo). La contraseña de aplicación real de `notificaciones.ceneris@gmail.com` estuvo en el historial de git (`e5f05e8` a `6e09480`) | 2026-11-12. Se borró en Google la contraseña de aplicación «AlertaEMO» (creada el 19/05, último uso 21/08). Antes se comprobó que ningún archivo del servidor la contenía y que la de v2 (`ceneris-v2-prod`) es otra; las demás contraseñas de aplicación de la cuenta (v2, CERVEMANT, calidad) no se tocaron | ✅ Antes de borrarla el login SMTP con el valor del historial respondía «válida»; después Gmail rechaza la autenticación (`SMTPServerDisconnected`) |
| 3 | `DATABASE_URL` | 2026-10-22 (nueva contraseña de `sigma_user`, solo en Secrets Manager) | ✅ La contraseña vieja da `password authentication failed` |
| 4 | `RRHH_SYNC_API_KEY` (en producción tenía el texto de ejemplo de la plantilla) | 2026-10-22 | ✅ El valor de ejemplo ya no es la llave |
| 5 | Contraseñas de `admin@sigma.ceneris.pe` y `liliana@sigma.pe` | 2026-11-12. Claves aleatorias nuevas (bcrypt costo 12, con `intentos_fallidos = 0` y `bloqueado_hasta = NULL`, igual que `resetearContrasena`), aplicadas en el servidor con la `DATABASE_URL` del secreto y entregadas por canal privado | ✅ Login con las claves del historial (`bbebb53` para admin, `c1aa0ec` para liliana): `200` antes, `401` después |
| 6 | Token de `~/.git-credentials` (y revisión de la llave SSH) | 2026-11-12. **Llave SSH:** era la llave personal de la cuenta `DEV-Ceneris`; SIGMA pasó a una deploy key de solo lectura (`~/.ssh/sigma_deploy`, alias `github-sigma`, remoto `git@github-sigma:Ceneris-team/Sigma.git`). **Token:** el `ghp_…` de `DEV-Ceneris` se borró del servidor (`shred` y sin `credential.helper`); los dos repos privados que lo usaban (Grupo-Cervetto-Page y ceneris-page) pasaron a sus propias deploy keys de solo lectura. En GitHub se borraron los 2 tokens clásicos de `DEV-Ceneris` sin vencimiento; los 5 restantes están vencidos | ✅ `ssh -T git@github-sigma` responde `Hi Ceneris-team/Sigma!`, `git fetch` funciona y el `push --dry-run` es rechazado. ✅ El servidor ya no guarda tokens de GitHub, y ningún token clásico de la cuenta sigue vigente |
| 7 | `JWT_SECRET` (en producción tenía el valor de desarrollo que estuvo en git) | 2026-10-22 | ✅ Las sesiones firmadas con el valor viejo dejaron de valer |

**Cierre de HT-16 (2026-10-22):** se cierra con CA1 y CA3 cumplidos y CA2 **parcial**. Rotadas y verificadas: `JWT_SECRET`, `RRHH_SYNC_API_KEY` y la contraseña de la BD. Las filas 1, 2 (contraseña de Gmail del historial), 5 y 6 quedan **diferidas por decisión del responsable DevSecOps** y deben retomarse en una tarea propia. La fila 0 (contraseña de `owner`), la de mayor riesgo, se rotó el mismo día en la HU-15 (SIG-36, CA5). Pendientes de cierre operativo: mergear el PR a `develop` y `main`, volver producción a `main`, borrar la rama `matias-deploy` y los respaldos con valores viejos en `~/respaldos-sigma`.

Nota de consolidación (2026-11-11): al agrupar los avances en tres commits, la misma expresión sin clave literal queda introducida por `1d6da2745a0486a233afa9845e65d9fb22b0039c`. Se actualizó únicamente su huella exacta en `.gitleaksignore`; las reglas de detección siguen activas.

**Cierre del CA2 (2026-11-12, DEF-HT16-01):** se rotaron y verificaron las filas diferidas 1, 2, 5 y 6. Las 8 filas del checklist quedan rotadas con su fecha y con la comprobación de que el valor viejo ya no funciona.

**Riesgos que quedan fuera de SIGMA** (detectados al revisar la fila 6; no bloquean HT-16):
- `Proy_Monitoreo` y `CERVEMANT` siguen haciendo `git pull` con la llave SSH personal de `DEV-Ceneris` (la llave por defecto de `~/.ssh`). Para quitar esa llave de la cuenta, antes hay que darles deploy keys propias.
- `/home/ubuntu/proyecto-eter` tiene un token dentro de la URL del remoto (`https://<token>@github.com/…`). Es probable que sea el clásico `lightsail-eter`, vencido el 2026-07-31.


## Revisión puntual de hallazgos de CI — SS-292 / OBS-190 (01/12/2026)

Se revisaron los objetos Git después de actualizar las referencias remotas.

| Hallazgo exacto | Clasificación y motivo | Tratamiento |
|---|---|---|
| c2e7a77dbdc427127dab281cbd5f895af002609f · EV-RG-113-A_semgrep_completo_develop.txt:352 | El reporte reproduce una asignación JWT del harness HT-22, con marcador explícito «solo pruebas». No es una clave operativa entregada al servidor. | Fingerprint exacto en .gitleaksignore |
| d5fead2f11fa4c7674d4c4f56ebda4f028e358cc · qa-ss42-concurrencia.ts:35 | Valor de respaldo identificado como «solo pruebas» para el harness de concurrencia SS-42; prepara NODE_ENV=test y usa la base desechable de HT-22. | Fingerprint exacto en .gitleaksignore |

No se copian los valores en este inventario. No se excluyen archivos, carpetas,
reglas ni commits completos. El workflow revisa los commits de cada PR fuera de borrador y el historial en ejecución manual,
con redacción y código de salida 1 ante otros hallazgos. Estas excepciones no
certifican rotaciones de producción ni se deben usar para credenciales reales.
La ejecución de gitleaks en GitHub tras publicar confirmará si existen más hallazgos.

## SS-26 · DEF-54 · Pruebas de acceso y rotación

El commit `08dc59cc0df5c7274a07aed85c3e2b7e468b1e04` introdujo cuatro URL sintéticas de PostgreSQL en `backend/scripts/verificar-accesos-rotacion.test.mjs`. La línea 8 compara dos accesos, la 26 cambia la base y la 55 simula la integración retirada de EMOs. Las cuatro usan `example.invalid` y adaptadores de prueba. Se registran únicamente las tres huellas históricas de la regla `postgres-url-con-clave` en `.gitleaksignore`. Las futuras modificaciones del archivo siguen sujetas al escaneo.
