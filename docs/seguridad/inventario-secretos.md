# Inventario de credenciales de SIGMA (HT-16-T01 · SIG-178)

Inventario de todas las credenciales que usa SIGMA, dónde viven, si se expusieron y cómo se rotan. **Este archivo no contiene ni debe contener valores.**

- **Fecha del inventario:** 2026-10-22 · **Rama:** `matias` (desde `develop` `b57e5a3`)
- **Fuentes:**
  1. Uso real en el código: `process.env.*` y `ConfigService.get(...)` en `backend/src`, `backend/scripts` y `frontend`.
  2. Escaneo de **todo el historial de git** (todas las ramas, 2026-05-07 → hoy) con patrones de claves, URLs con contraseña, `JWT_SECRET`, `SMTP_PASS`, `*_API_KEY`, `*PASSWORD*` y prefijos de proveedores (`AIza`, `sk-ant-`, `gsk_`, `ghp_`, `github_pat_`, `AKIA`, llaves privadas).
  3. Variables presentes en el `.env` de producción. **Pendiente:** se completa con la salida de los comandos de solo lectura del servidor (ver §4).
- **Entornos:** producción (`https://sigma.ceneris.com`, Lightsail `44.197.10.113`, pm2 `sigma-backend`, `/var/www/sigma/backend`). **Producción hace también de staging**: no hay otra instancia y todavía no tiene usuarios.
- **Gestor de secretos:** AWS Secrets Manager, un secreto JSON `sigma/prod/backend` en `us-east-1` (ver HT-16-T02).

---

## 1. Credenciales de la aplicación (backend)

| # | Variable | Para qué la usa SIGMA (código) | Expuesta en git | Proveedor / dueño | Cómo se rota | Impacto al rotar | En Secrets Manager |
|---|---|---|---|---|---|---|---|
| 1 | `JWT_SECRET` | Firma y verifica las sesiones (`auth.module.ts`, `jwt.strategy.ts`, `programa-contexto.middleware.ts`) | **Sí**: valor real y adivinable en `backend/.env.example`, commits `33de769` (2026-05-18) a `6e09480`; se limpió en `58dd06e` (2026-09-30) | SIGMA (lo generamos nosotros) | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` | **Cierra todas las sesiones**: todos vuelven a iniciar sesión. Rotar al final, fuera del turno de campo | Sí |
| 2 | `DATABASE_URL` | BD principal de SIGMA (`src/db/client.ts`, scripts) | El del historial era el de **desarrollo** (`postgres@localhost`); falta confirmar que producción usa otra contraseña | Postgres de SIGMA en el servidor | `ALTER ROLE <usuario> PASSWORD '<nueva>'` + actualizar el secreto + `pm2 reload` en el mismo minuto | Las conexiones nuevas fallan hasta recargar | Sí |
| 3 | `CENERIS_DB_URL` | Lectura de `recursoshumanos_trabajador` y `recursoshumanos_area` de la **BD de Django de la plataforma Ceneris (ceneris-web-v2)**, para la lista de trabajadores en Personal (`src/modules/ceneris/ceneris-db.service.ts`). Antes la usaba también `emos-sync` (EMOs, retirado en `db56a93`) | **Sí**: URL completa con usuario y contraseña en `backend/.env.example`, commits `e5f05e8` (2026-05-29) a `6e09480`. Apuntaba a **Render**, usuario `ceneris_db_w52d_user`, base `ceneris_db_w52d` | Plataforma Ceneris (v2). Desde ~2026-09-02 v2 corre en este mismo Lightsail (`ceneris-v2-db-1`, `127.0.0.1:5433`) y **ya no usa Render** | **Si en prod apunta a Render:** crear en la BD viva de v2 un rol de solo lectura (`sigma_lector`, solo `SELECT` en esas 2 tablas), apuntar la URL ahí con `?sslmode=disable` y revocar el usuario de Render. **Si ya apunta al Lightsail:** `ALTER ROLE` | Ninguno para los usuarios; la lista de Personal pasa a mostrar los datos vivos de v2 | Sí |
| 4 | `SMTP_USER` / `SMTP_PASS` | Envío de correos y alertas (Gmail) | **Sí**: valores reales en `backend/.env.example`, commits `fa3f62d` (2026-05-19) a `58dd06e` | Cuenta Google de `SMTP_USER` | Google → Seguridad → Contraseñas de aplicaciones: borrar la de SIGMA y crear otra | Ninguno si se actualiza el secreto y se recarga | Sí |
| 5 | `RRHH_SYNC_API_KEY` | Llave del webhook público `POST /ausencias/sync` (`ausencias/guards/rrhh-api-key.guard.ts`) | No: en el historial solo hubo un marcador de posición | SIGMA y el sistema de RRHH que llama al webhook | `openssl rand -base64 36` + entregarla al emisor | El emisor falla hasta tener la nueva | Sí, si existe en prod |
| 6 | `GEMINI_API_KEY` | Asistente IA de Análisis de datos (`monitoreo/ia/crear-proveedor-ia.ts`) | No | Google AI Studio | Crear una clave nueva y borrar la vieja | Ninguno | Sí, si existe en prod |
| 7 | `ANTHROPIC_API_KEY` | Asistente IA (proveedor alternativo) | No: solo un marcador `sk-ant-…` en `6e09480` | Anthropic Console | Crear una nueva y desactivar la vieja | Ninguno | Sí, si existe en prod |
| 7b | `GROQ_API_KEY` | Asistente IA (respaldo de Gemini, `IA_RESPALDO`) | No: solo el marcador `gsk_...` | Groq Console | Crear una nueva y borrar la vieja | Ninguno | Sí, si existe en prod |
| 8 | `FCM_API_KEY` (+ `FCM_PROJECT_ID`, que no es secreto) | Notificaciones push (`push-notifications.service.ts`) | No | Firebase / Google Cloud | Regenerar la credencial de la cuenta de servicio | Ninguno | Sí, si existe en prod |

**Credenciales de APIs externas retiradas o sin uso:**
- El **"proveedor de EMOs"** no era una API: `emos-sync` leía directamente la misma BD de la fila 3 (`CENERIS_DB_URL`). El módulo de EMOs ya no existe (`0108_quitar_emos`), así que **no queda una credencial de EMOs aparte**: se cubre con la fila 3.
- Groq (fila 7b, commit `bff1758`): ninguna clave quedó versionada.

## 2. Contraseñas de cuentas de usuario escritas en el repo

Son contraseñas en texto plano de cuentas de SIGMA, presentes **hoy** en el árbol de `develop`. Si esas cuentas existen en producción, cualquiera con acceso al repo puede entrar con ellas.

| Cuenta (email) | Archivos | Desde |
|---|---|---|
| `admin@sigma.ceneris.pe` | `backend/src/db/seed.ts` | 2026-05-07 |
| `owner@sigma.pe` (rol owner) | `backend/scripts/seed-owner-prueba-local.ts` | 2026-06-30 |
| `icuripuri@sigma.pe`, `vpuma@sigma.pe`, `jrodriguez@sigma.pe` (monitoristas) | `backend/scripts/crear-monitoristas-tarma.ts`, `generar-sql-para-main.ts`, `seed-monitoristas-prueba-local.ts`, `main-data-tarma.sql` | 2026-06-19 |
| `liliana@sigma.pe` (líder de proyecto) | `generar-sql-para-main.ts`, `seed-monitoristas-prueba-local.ts` | 2026-06-19 |

**Acción:**
- **En el código (T02):** los scripts dejan de traer contraseñas y las piden por variable de entorno o argumento.
- **En producción (T03):** a cada cuenta que exista se le **resetea la contraseña desde el panel de usuarios de SIGMA**, y la nueva se entrega a la persona por un canal privado.

## 3. Credenciales de infraestructura (fuera del código)

| Credencial | Dónde vive | Acción |
|---|---|---|
| PAT de GitHub con el que el servidor hace `git pull` | Servidor de producción | Revocarlo y emitir uno *fine-grained* de solo lectura (`Contents: Read`) sobre este repo, con vencimiento |
| Llaves del usuario IAM `sigma-prod-secrets-reader` | `~/.aws/credentials` del usuario que corre pm2 (permisos `600`) | Son nuevas (T02). Política mínima: `secretsmanager:GetSecretValue` sobre el ARN de `sigma/prod/backend`. Rotarlas cada 90 días |
| Contraseña del usuario de Render `ceneris_db_w52d_user` | Render | Revocarla (fila 3), aunque SIGMA deje de usarla |

**No son secretos** (se quedan en `.env` o en pm2): `PORT`, `NODE_ENV`, `TENANCY_ESTRICTA`, `CORS_ORIGINS`, `COOKIE_SECURE`, `JWT_EXPIRES_IN`, `SMTP_HOST`, `SMTP_PORT`, `ALERT_EMAIL_TO`, `AUSENCIA_EMAIL_*`, `IA_PROVEEDOR`, `IA_RESPALDO`, `GEMINI_MODEL`, `GEMINI_MODELOS_RESPALDO`, `GEMINI_LIMITE_DIARIO`, `GEMINI_NIVEL_PAGO`, `GROQ_MODEL`, `GROQ_NIVEL_PAGO`, `ANTHROPIC_MODEL`, `FCM_PROJECT_ID`, y en el frontend `NEXT_PUBLIC_API_URL` y `BACKEND_INTERNAL_URL`.

**Falsos positivos del escaneo** (no son secretos reales; se permiten en el escaneo):
- `postgres:postgres@localhost` del servicio de Postgres efímero de `.github/workflows/analisis-datos.yml`.
- `SMTP_PASS: 'testpass'` en specs.
- Los `QA_PASSWORD="…"` de ejemplo en los scripts de estrés.

## 4. Pendiente de confirmar en producción (solo lectura)

Comandos que corre el DevSecOps en el servidor. No muestran valores:

```bash
cd /var/www/sigma/backend && grep '^CENERIS_DB_URL' .env | sed -E 's#.*@([^/:]+).*#\1#'
cd /var/www/sigma/backend && grep -E '^[A-Z_]+=' .env | sed 's/=.*//'
pm2 jlist | python3 -c "import sys,json;[print(p['name'],p['pm2_env'].get('pm_cwd'),p['pm2_env'].get('status')) for p in json.load(sys.stdin)]"
```

Con la salida se marca qué filas 5–8 existen en producción y qué caso aplica a la fila 3.

## 5. Checklist de rotación (HT-16-T03 · SIG-180)

Orden recomendado. `JWT_SECRET` va al final porque cierra todas las sesiones.

| # | Credencial | Rotada (fecha) | El valor viejo ya no funciona |
|---|---|---|---|
| 1 | `CENERIS_DB_URL` (y revocación en Render) | | |
| 2 | `SMTP_PASS` | | |
| 3 | `DATABASE_URL` | | |
| 4 | `RRHH_SYNC_API_KEY` | | |
| 5 | `GEMINI_API_KEY` / `GROQ_API_KEY` / `ANTHROPIC_API_KEY` / `FCM_API_KEY` | | |
| 6 | Cuentas de la §2 | | |
| 7 | PAT de GitHub del servidor | | |
| 8 | `JWT_SECRET` | | |
