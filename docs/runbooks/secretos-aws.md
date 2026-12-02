# Runbook · Secretos de SIGMA en AWS Secrets Manager (HT-16)

Cómo se guardan, se leen y se cambian las credenciales del backend de SIGMA. El inventario (qué credenciales hay y cómo se rota cada una) está en [`docs/seguridad/inventario-secretos.md`](../seguridad/inventario-secretos.md).

Para SS-26 / HT-10, usar además el [procedimiento actualizado y verificador por entorno](../../backend/docs/ss-26-rotacion-secretos.md). Rotar exige cambiar y revocar en el proveedor, actualizar el gestor y recargar el servicio. Las comprobaciones históricas de este documento no equivalen a una verificación actual del despliegue.

> **Nunca** pegues un valor de secreto en un chat, ticket, commit, log o captura. Este documento no contiene valores.

## Cómo funciona

| Pieza | Dónde |
|---|---|
| Secreto JSON con las credenciales | AWS Secrets Manager, región `us-east-1`, nombre **`sigma/prod/backend`**. Producción hace también de staging: es la única instancia y todavía no tiene usuarios |
| Claves del secreto | Las mismas variables de siempre: `JWT_SECRET`, `DATABASE_URL`, `CENERIS_DB_URL`, `SMTP_USER`, `SMTP_PASS`, `RRHH_SYNC_API_KEY`. Si algún día se activan IA o push, `GEMINI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY` o `FCM_API_KEY` se agregan aquí |
| Quién lo lee | El backend al arrancar (`backend/src/config/cargar-secretos.ts`, llamado desde `src/main.ts` **antes** de importar la app) |
| Con qué permiso | Usuario IAM `sigma-prod-secrets-reader`, que solo puede hacer `secretsmanager:GetSecretValue` sobre ese secreto. Sus llaves están en `~/.aws/credentials` (perfil `sigma-secrets`, permisos `600`) del usuario que corre pm2 |
| Qué queda en el `.env` del servidor | Solo lo que no es secreto: `PORT`, `NODE_ENV`, `TENANCY_ESTRICTA`, `CORS_ORIGINS`, `COOKIE_SECURE`, `JWT_EXPIRES_IN`, `SMTP_HOST`, `SMTP_PORT`, correos de alerta y modelos de IA |

**Reglas del cargador:**
- Si existe `AWS_SECRET_ID`, el secreto **gana** sobre el `.env`.
- Si el secreto no se puede leer, **el API no arranca**: nunca cae a un `.env` viejo.
- En producción el API tampoco arranca sin `DATABASE_URL` o con un `JWT_SECRET` de menos de 32 caracteres (`src/config/validar-entorno.ts`).
- En local, sin `AWS_SECRET_ID`, todo funciona con el `.env` como antes.

## Puesta en marcha (una sola vez)

### 1. Crear el secreto (consola AWS → Secrets Manager, región us-east-1)
1. **Store a new secret** → **Other type of secret**.
2. Agregar un par clave/valor por cada credencial del inventario que exista en el `.env` actual del servidor.
3. Encryption key: `aws/secretsmanager`. **Next**.
4. Secret name: `sigma/prod/backend`. **Next**.
5. Automatic rotation: **desactivada**. **Store**.
6. Abrir el secreto y copiar su **Secret ARN**.

### 2. Usuario IAM de solo lectura (consola AWS → IAM)
1. **Users → Create user** → `sigma-prod-secrets-reader`, sin acceso a la consola.
2. **Add permissions → Create inline policy → JSON**, con el ARN copiado:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "secretsmanager:GetSecretValue", "Resource": "<ARN del secreto>" }
     ]
   }
   ```
   Nombre de la política: `sigma-prod-leer-secreto`.
3. **Security credentials → Create access key → Application running outside AWS**. Guarda el par de llaves en el gestor de contraseñas del equipo: se muestran una sola vez.

### 3. Servidor (SSH, con el usuario que corre pm2)
```bash
mkdir -p ~/.aws && chmod 700 ~/.aws
nano ~/.aws/credentials        # pegar el perfil (ver abajo) y guardar
chmod 600 ~/.aws/credentials
```
Contenido de `~/.aws/credentials`:
```ini
[sigma-secrets]
aws_access_key_id = <ACCESS KEY ID>
aws_secret_access_key = <SECRET ACCESS KEY>
```
El servidor no tiene AWS CLI y no hace falta instalarla: el backend usa el SDK. Para probar el acceso **sin mostrar ningún valor** (debe imprimir solo los nombres de las claves):
```bash
cd /var/www/sigma/backend && AWS_SECRET_ID=sigma/prod/backend AWS_REGION=us-east-1 AWS_PROFILE=sigma-secrets node scripts/con-secretos.mjs -- true
```
Respaldo del `.env` y de la configuración de pm2 antes de tocar nada:
```bash
cd /var/www/sigma/backend && cp .env .env.bak-$(date +%F) && chmod 600 .env.bak-*
pm2 save && cp ~/.pm2/dump.pm2 ~/.pm2/dump.pm2.bak-$(date +%F) && chmod 600 ~/.pm2/dump.pm2.bak-*
```

### 4. Desplegar el código y pasar a leer del gestor
```bash
cd /var/www/sigma/backend
# traer el código con el flujo habitual (git pull de la rama desplegada)
npm ci && npm run build
# pm2 guarda su propia copia de DATABASE_URL en el entorno del proceso: se
# recrea el proceso para que no quede ningún secreto fuera del gestor.
pm2 delete sigma-backend
env -u DATABASE_URL AWS_SECRET_ID=sigma/prod/backend AWS_REGION=us-east-1 AWS_PROFILE=sigma-secrets \
  pm2 start dist/src/main.js --name sigma-backend --cwd /var/www/sigma/backend
pm2 save
pm2 logs sigma-backend --lines 30 --nostream
pm2 env $(pm2 id sigma-backend | tr -dc '0-9') | grep -cE '^(DATABASE_URL|JWT_SECRET|SMTP_PASS)='   # debe dar 0
```
En el log debe aparecer `[SIGMA:secretos] N claves cargadas de AWS Secrets Manager (sigma/prod/backend): …`, solo con los nombres. Después, probar el login en https://sigma.ceneris.com.

### 5. Sacar los secretos del `.env` del servidor
Borrar del `.env` las líneas de las claves que ya están en el secreto, y luego:
```bash
pm2 restart sigma-backend && pm2 logs sigma-backend --lines 30 --nostream
```
Volver a probar el login. Cuando termine la rotación (HT-16-T03), borrar el respaldo: `shred -u .env.bak-*`.

**Si algo falla en los pasos 4 o 5**, se vuelve atrás al `.env` de siempre:
```bash
cd /var/www/sigma/backend && cp .env.bak-<fecha> .env
cp ~/.pm2/dump.pm2.bak-<fecha> ~/.pm2/dump.pm2 && pm2 kill && pm2 resurrect
```
`pm2 kill` reinicia **todos** los procesos de pm2 del servidor, también los de otros proyectos. Si solo falla SIGMA, basta con `pm2 delete sigma-backend && pm2 start dist/src/main.js --name sigma-backend --cwd /var/www/sigma/backend && pm2 save` (sin las variables AWS: vuelve a leer el `.env` restaurado).

## Operación diaria

**Cambiar o rotar un secreto**
1. Secrets Manager → `sigma/prod/backend` → **Retrieve secret value → Edit** → cambiar solo esa clave → **Save**.
2. `pm2 reload sigma-backend`. Los secretos se leen al arrancar, así que sin recargar no se aplican.
3. Comprobar que el valor nuevo funciona y que **el viejo ya no sirve**.
4. Anotar la fecha en el checklist del inventario.

**Agregar una credencial nueva:** igual que cambiar, pero con **Add row**. Documentarla en el inventario y en `backend/.env.example` (marcada `[secreto]`, sin valor).

**Correr scripts en el servidor** (migraciones, verificaciones, cargas), que leen las credenciales con dotenv:
```bash
cd /var/www/sigma/backend
AWS_SECRET_ID=sigma/prod/backend AWS_PROFILE=sigma-secrets node scripts/con-secretos.mjs -- npm run db:migrate
```

**Rotar las llaves IAM** (cada 90 días):
1. IAM → `sigma-prod-secrets-reader` → **Create access key** (la segunda).
2. Reemplazarla en `~/.aws/credentials` → `pm2 reload sigma-backend` → comprobar el log.
3. **Deactivate** y luego **Delete** la llave vieja.

**Auditoría:** CloudTrail registra cada `GetSecretValue` (quién, cuándo y desde qué IP). Si aparece una lectura que no viene del servidor, se rotan las llaves IAM y todas las credenciales del secreto.

## Problemas frecuentes

| Síntoma en `pm2 logs` | Causa | Solución |
|---|---|---|
| `No se pudo leer el secreto … AccessDeniedException` | La política IAM no cubre el ARN, o falta `AWS_PROFILE` | Revisar la política y el perfil; `pm2 restart sigma-backend --update-env` |
| `… Could not load credentials from any providers` | No existe `~/.aws/credentials` para el usuario de pm2, o tiene otro perfil | Crear el archivo con el perfil `sigma-secrets` |
| `… ResourceNotFoundException` | Nombre o región equivocados | `AWS_SECRET_ID=sigma/prod/backend`, `AWS_REGION=us-east-1` |
| `Configuración inválida para producción: JWT_SECRET tiene N caracteres` | El JWT del secreto es corto | Generar uno nuevo (ver inventario, fila 1) y recargar |
| `no es un JSON de pares clave/valor` | El secreto se guardó como texto plano | Editarlo en la vista **Key/value** |
