# Inventario de credenciales de SIGMA (HT-16-T01 · SIG-178)

Inventario de todas las credenciales que usa SIGMA, dónde viven, si se expusieron y cómo se rotan. **Este archivo no contiene ni debe contener valores.**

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
| 3 | `CENERIS_DB_URL` | Lectura de `recursoshumanos_trabajador` y `recursoshumanos_area` de la **BD de Django de la plataforma Ceneris (ceneris-web-v2)**, para la lista de trabajadores en Personal (`src/modules/ceneris/ceneris-db.service.ts`). Antes la usaba también `emos-sync` (EMOs, retirado en `db56a93`) | **Sí, y apunta a Render** (`dpg-d4djp80g…virginia-postgres.render.com`): la BD vieja `ceneris_db_w52d`, que la plataforma Ceneris dejó de usar al mudarse al Lightsail (~2026-09-02). **SIGMA está leyendo trabajadores desactualizados** | **Sí**: URL completa con usuario y contraseña en `backend/.env.example`, commits `e5f05e8` (2026-05-29) a `6e09480` (usuario `ceneris_db_w52d_user`) | Plataforma Ceneris (v2), hoy en este mismo servidor (`ceneris-v2-db-1`, `127.0.0.1:5433`) | Crear en la BD viva de v2 un rol de solo lectura `sigma_lector` (solo `SELECT` en esas 2 tablas), apuntar la URL ahí con `?sslmode=disable` y **revocar el usuario de Render** | Ninguno para los usuarios; Personal pasa a mostrar los trabajadores vivos de v2 |
| 4 | `SMTP_USER` / `SMTP_PASS` | Envío de correos y alertas (Gmail) | **Sí** (`.env`) | **Sí**: valores reales en `backend/.env.example`, commits `fa3f62d` (2026-05-19) a `58dd06e` | Cuenta Google de `SMTP_USER` | Google → Seguridad → Contraseñas de aplicaciones: borrar la de SIGMA y crear otra | Ninguno si se actualiza el secreto y se recarga |
| 5 | `RRHH_SYNC_API_KEY` | Llave del webhook público `POST /ausencias/sync` (`ausencias/guards/rrhh-api-key.guard.ts`) | **Sí** (`.env`) | No: en el historial solo hubo un marcador de posición | SIGMA y el sistema de RRHH que llama al webhook | `openssl rand -base64 36` + entregarla al emisor | El emisor falla hasta tener la nueva |
| 6 | `GEMINI_API_KEY` | Asistente IA de Análisis de datos | **No** | No | Google AI Studio | — | — |
| 7 | `ANTHROPIC_API_KEY` | Asistente IA (proveedor alternativo) | **No** | No (solo el marcador `sk-ant-…`) | Anthropic Console | — | — |
| 7b | `GROQ_API_KEY` | Asistente IA (respaldo) | **No** | No (solo el marcador `gsk_...`) | Groq Console | — | — |
| 8 | `FCM_API_KEY` | Notificaciones push | **No** | No | Firebase | — | — |

En producción el asistente de IA funciona con su motor de reglas local (sin clave) y las notificaciones push quedan solo en el log. Si alguna de las filas 6–8 se activa más adelante, la clave se agrega **directamente al secreto** de Secrets Manager, nunca al `.env`.

**El secreto `sigma/prod/backend` lleva estas claves:** `JWT_SECRET`, `DATABASE_URL`, `CENERIS_DB_URL`, `SMTP_USER`, `SMTP_PASS`, `RRHH_SYNC_API_KEY`.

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
| Usuario de Render `ceneris_db_w52d_user` | Render | Revocarlo (fila 3), aunque SIGMA deje de usarlo |

**No son secretos** (se quedan en `.env` o en pm2): `PORT`, `NODE_ENV`, `TENANCY_ESTRICTA`, `CORS_ORIGINS`, `COOKIE_SECURE`, `JWT_EXPIRES_IN`, `SMTP_HOST`, `SMTP_PORT`, `ALERT_EMAIL_TO`, `AUSENCIA_EMAIL_*`, los modelos y opciones de IA, `FCM_PROJECT_ID`, y en el frontend `NEXT_PUBLIC_API_URL` y `BACKEND_INTERNAL_URL`.

**Tokens de sesión en evidencias de QA** (hallados por gitleaks, aceptados uno por uno en `.gitleaksignore`): 9 cookies `sigma_token` (JWT de sesión de producción) quedaron grabadas en los `k6-resumen.json` de las pruebas de estrés del 14 y 15/10 (`backend/qa/sigma/03_Evidencias/…`). Vencieron a las 8 h y **quedan inservibles al rotar `JWT_SECRET`** (checklist, fila 7). En próximas corridas de k6 conviene no guardar las cabeceras `Cookie` en el resumen.

**Falsos positivos del escaneo** (no son secretos reales; se permiten en el escaneo):
- `postgres:postgres@localhost` del servicio de Postgres efímero de `.github/workflows/analisis-datos.yml`.
- El token de ejemplo del badge de CircleCI en `backend/README.md` (plantilla de NestJS).
- `SMTP_PASS: 'testpass'` en specs.
- Los `QA_PASSWORD="…"` de ejemplo en los scripts de estrés.

### Revisión HT-30 (2026-11-10)

El escaneo histórico señaló `backend/docker/runtime-env.cjs`, línea 15, del commit `9c2615c3335a988ed13dca480def684962435b91` mediante la regla `postgres-url-con-clave`. Se revisó la expresión: interpola `encodeURIComponent(password)` y obtiene `password` del archivo del volumen de secretos al arrancar; no contiene una clave literal. Se registra únicamente esa huella exacta en `.gitleaksignore`, manteniendo el escaneo de futuros cambios del archivo y del resto del commit.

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
| 1 | `CENERIS_DB_URL`: re-apuntar a v2 en el Lightsail y revocar el usuario de Render (la BD de Render ya no responde) | ⏸ Diferida (2026-10-22) | — |
| 2 | `SMTP_PASS`: en producción nunca se configuró (valores de ejemplo, sin correo). Pendiente: revocar la contraseña de aplicación real que estuvo en el historial de git, en la cuenta Google a la que pertenecía | — | — |
| 3 | `DATABASE_URL` | 2026-10-22 (nueva contraseña de `sigma_user`, solo en Secrets Manager) | ✅ La contraseña vieja da `password authentication failed` |
| 4 | `RRHH_SYNC_API_KEY` (en producción tenía el texto de ejemplo de la plantilla) | 2026-10-22 | ✅ El valor de ejemplo ya no es la llave |
| 5 | Contraseñas de `admin@sigma.ceneris.pe` y `liliana@sigma.pe` | ⏸ Diferida (2026-10-22) | — |
| 6 | Token de `~/.git-credentials` (y revisión de la llave SSH) | ⏸ Diferida (2026-10-22) | — |
| 7 | `JWT_SECRET` (en producción tenía el valor de desarrollo que estuvo en git) | 2026-10-22 | ✅ Las sesiones firmadas con el valor viejo dejaron de valer |

**Cierre de HT-16 (2026-10-22):** se cierra con CA1 y CA3 cumplidos y CA2 **parcial**. Rotadas y verificadas: `JWT_SECRET`, `RRHH_SYNC_API_KEY` y la contraseña de la BD. Las filas 1, 2 (contraseña de Gmail del historial), 5 y 6 quedan **diferidas por decisión del responsable DevSecOps** y deben retomarse en una tarea propia. La fila 0 (contraseña de `owner`), la de mayor riesgo, se rotó el mismo día en la HU-15 (SIG-36, CA5). Pendientes de cierre operativo: mergear el PR a `develop` y `main`, volver producción a `main`, borrar la rama `matias-deploy` y los respaldos con valores viejos en `~/respaldos-sigma`.

Nota de consolidación (2026-11-11): al agrupar los avances en tres commits, la misma expresión sin clave literal queda introducida por `1d6da2745a0486a233afa9845e65d9fb22b0039c`. Se actualizó únicamente su huella exacta en `.gitleaksignore`; las reglas de detección siguen activas.

