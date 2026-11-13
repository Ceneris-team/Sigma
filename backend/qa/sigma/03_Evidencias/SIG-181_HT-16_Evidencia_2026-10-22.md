# SIG-181 · HT-16 · Validar criterios de aceptación, flujos y errores

Fecha: 22/10/2026. SIGMA Sprint 1. Jira: SIG-181 (QA de HT-16 «Gestionar secretos y
rotar credenciales»; subtareas SIG-178, SIG-179, SIG-180). Ejecutó: Jorge Luis Sacayco
Rojas (QA).

**Qué se validó.** El código de HT-16 **no está en `jorge` ni en `main`**: vive en
`origin/develop` (`69530d8`; commits `6d99c9e`, `770cd6a`, `bc0ff2e` y los de
`docs/`). Se probó en una copia aparte de `develop` (`npm ci`, `nest build`); `jorge` no
se tocó. Producción corre desde `matias-deploy`, que tiene el mismo código de HT-16.

**Veredicto: SIG-178 y SIG-179 pasan. SIG-180 no pasa:** el criterio 2 (rotar todas las
credenciales) está incompleto y la ejecución del escaneo en GitHub no se pudo comprobar.

## Qué se ejecutó

| # | Prueba | Resultado |
|---|---|---|
| 1 | Jest `src/config` (`cargar-secretos.spec.ts`, `validar-entorno.spec.ts`) | **12/12 en verde** (`SIG-181_HT-16_Sprint1_2026-10-22.json`) |
| 2 | Arranque real con `AWS_SECRET_ID` y **sin credenciales de AWS**, con `DATABASE_URL` y `JWT_SECRET` válidos en el entorno (`node dist/src/main.js`) | **Falla cerrado**: `No se pudo leer el secreto "sigma/prod/backend"…`, código de salida 1. No cae al `.env` |
| 3 | Arranque en producción con `JWT_SECRET` de 5 caracteres | **No arranca**: `JWT_SECRET tiene 5 caracteres; el mínimo es 32`. El mensaje no imprime el valor |
| 4 | Revisión del código: ¿alguna variable secreta se lee fuera del cargador? | Todas pasan por `process.env`/`ConfigService`, que el cargador llena antes de importar la app (`main.ts` → `import('./arranque.js')`) |
| 5 | Regla propia de gitleaks (`postgres-url-con-clave`) probada en Node con 4 casos | Detecta URL con clave; ignora `<USUARIO>:<CONTRASENA>`; el `postgres:postgres@localhost` del CI queda permitido |
| 6 | Barrido del árbol de `develop` con patrones de claves (`AIza`, `gsk_`, `sk-ant-`, `AKIA`, `ghp_`, llaves privadas, URLs con clave) | **0 hallazgos** en el árbol actual |
| 7 | Contraseñas de cuentas en `src/` y `scripts/` | Ninguna literal; `seed.ts` exige `SEED_ADMIN_PASSWORD` |
| 8 | Estado de `secretos.yml` en GitHub Actions | **No verificable**: el repo es privado (la API pública responde 404) |

No se pudo ejecutar con AWS real (no hay credenciales de QA) ni correr `gitleaks`
(no está instalado y no se descargó).

## SIG-178 · HT-16-T01 · Inventariar credenciales — **LISTO**

`docs/seguridad/inventario-secretos.md`. Cubre JWT, BD, SMTP y la llave del webhook de
RRHH, con dónde viven, si se expusieron en git, cómo se rotan y el impacto. Cotejé las
variables que el código lee contra el inventario y coinciden. El «proveedor de EMOs» no
era una API: era `CENERIS_DB_URL`, y el módulo de EMOs ya se retiró (`0108_quitar_emos`);
queda explicado. El archivo no contiene valores.

Observaciones menores, que no bloquean:
- `REPORTE_DB_URL` (alias de `DATABASE_URL` en `reporte-tenancy-fase1.mjs`) no figura.
- `SEED_ADMIN_PASSWORD` y `QA_PASSWORD` no figuran en el inventario (son de scripts).

## SIG-179 · HT-16-T02 · Leer secretos del gestor — **LISTO**

AWS Secrets Manager, secreto `sigma/prod/backend`. Las pruebas 1 a 4 cumplen: el
secreto gana sobre el `.env`, si no se lee el API no arranca, solo se registran los
**nombres** de las claves, y en producción exige `DATABASE_URL` y un JWT de 32+ caracteres.
Runbook en `docs/runbooks/secretos-aws.md`. Según el inventario, producción ya lee del
secreto y pm2 ya no guarda secretos.

Observaciones, a decidir por el PO:
- El criterio 1 dice «staging y prod». **No existe staging**: producción hace de
  staging. El inventario lo declara, pero es una desviación del criterio.
- En producción `SMTP_USER` y `SMTP_PASS` nunca tuvieron valores reales; el correo de
  alertas no envía. La lectura del gestor funciona, pero no hay credencial que leer.
- El código está en `develop`, no en `main`.

## SIG-180 · HT-16-T03 · Rotar y activar el escaneo — **POR HACER (con observaciones)**

### Criterio 2 · Todas las credenciales actuales se rotan una vez — **No cumple (parcial)**

| Credencial | Estado según `inventario-secretos.md` §5 |
|---|---|
| `JWT_SECRET` | Rotada y verificada |
| `RRHH_SYNC_API_KEY` | Rotada |
| Contraseña de la BD (`DATABASE_URL`) | Rotada y verificada |
| Contraseña de `owner@sigma.pe` | Rotada (HU-15) |
| `CENERIS_DB_URL` (usuario de Render) | **Diferida**: sigue apuntando a Render y el usuario no se revocó |
| `SMTP_PASS` real del historial | **Diferida**: la contraseña de aplicación de Gmail que estuvo en git no se revocó |
| `admin@sigma.ceneris.pe` y `liliana@sigma.pe` | **Diferida**: contraseñas en el historial, cuentas activas |
| Token de `~/.git-credentials` y llave SSH | **Diferida** |

Sin rotar 4 de las 8 filas del checklist (3 diferidas por decisión del DevSecOps y la de Gmail pendiente). «Diferir» no cumple «una vez»: las
credenciales reales del historial (Gmail, Render) siguen sin revocarse.

### Criterio 3 · Secret scanning activo — **Cumple en configuración; ejecución sin comprobar**

`.github/workflows/secretos.yml` (gitleaks 8.21.2 con checksum, historial completo,
en cada push y PR), `.gitleaks.toml` y hook `pre-commit`. La regla propia funciona
(prueba 5). Falta: confirmar en la pestaña Actions que el job corre en verde. El hook
local solo actúa si cada desarrollador instala gitleaks.

### Qué hay que corregir para pasar a Listo

1. Revocar la contraseña de aplicación de Gmail del historial (aunque producción no la use).
2. Re-apuntar `CENERIS_DB_URL` a la BD viva de v2 con un rol de solo lectura y revocar el usuario de Render.
3. Resetear las contraseñas de `admin@sigma.ceneris.pe` y `liliana@sigma.pe`, o desactivar las cuentas.
4. Revocar o reemplazar el token de `~/.git-credentials` y confirmar que la llave SSH es una deploy key de solo lectura.
5. Adjuntar una captura del job «Escaneo de secretos» en verde.

Si el equipo decide que 1 a 4 salen de HT-16 a una tarea propia, hay que **reducir el
criterio 2** en Jira de forma explícita; hoy el criterio sigue diciendo «todas».

## Defectos y observaciones

| # | Tipo | Descripción | Subtarea |
|---|---|---|---|
| DEF-HT16-01 | Defecto | Criterio 2 incompleto: 4 de 8 filas del checklist sin rotar, con credenciales reales aún vigentes en el historial de git | SIG-180 |
| OBS-HT16-01 | Observación | No hay servidor de pruebas; solo producción (informativo) | SIG-179 |
| OBS-HT16-02 | Observación | `SMTP_USER`/`SMTP_PASS` de producción sin valores reales: no hay correo | SIG-179 |
| OBS-HT16-03 | Observación | HT-16 está en `develop`, no en `main`; producción corre desde `matias-deploy` | HT-16 |
| OBS-HT16-04 | Observación | `REPORTE_DB_URL`, `SEED_ADMIN_PASSWORD` y `QA_PASSWORD` fuera del inventario | SIG-178 |
| OBS-HT16-05 | Observación | Con un `JWT_SECRET` malo el API muestra el stack completo de Nest además del mensaje | SIG-179 |
| OBS-HT16-06 | Observación | Las 9 cookies de sesión de `qa/sigma/03_Evidencias/estres_k6*` siguen en el árbol (aceptadas en `.gitleaksignore`; inservibles tras rotar el JWT) | SIG-180 |

Pendiente de QA: llevar `DEF-HT16-01` y las observaciones a `04_Defectos/Registro_de_Defectos.xlsx`
y el caso a la matriz RTM (los libros son binarios; no los edité).
