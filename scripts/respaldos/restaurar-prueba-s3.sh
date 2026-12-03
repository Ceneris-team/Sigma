#!/usr/bin/env bash
# HT-18 (SS-34 · SS-111) · Restauración de prueba desde S3 en una carpeta y un puerto APARTE.
# No toca el clúster en producción (5432) ni sube nada a S3: archive_mode va apagado.
# Necesita una credencial de LECTURA en el perfil [restauracion] del archivo de credenciales.
# Uso: sudo -u postgres /opt/sigma-respaldos/restaurar-prueba-s3.sh [AAAA-MM-DD HH:MM:SS+00]   (sin hora = hasta el último WAL)
# Simulacro de RPO/RTO: pasar SQL_PUNTO (y DB_PUNTO, por defecto postgres) con una consulta que devuelva el último dato
# recuperado, por ejemplo: sudo -u postgres env SQL_PUNTO="select max(ts) from drill_ht18" /opt/sigma-respaldos/restaurar-prueba-s3.sh
# Con la hora del incidente anotada: RPO = incidente - último punto recuperado; RTO = servicio disponible - incidente.
set -euo pipefail
. /opt/sigma-respaldos/respaldos.env
export AWS_SHARED_CREDENTIALS_FILE
B="$SIGMA_RESPALDOS_BUCKET"; R="$SIGMA_RESPALDOS_REGION"; P="${PERFIL_LECTURA:-restauracion}"
PGBIN=/usr/lib/postgresql/14/bin; DEST=/var/lib/postgresql/restauracion_prueba; PUERTO=5433
OBJETIVO="${1:-}"
ms() { date +%s%3N; }
T0=$(ms)
INICIO_UTC=$(date -u +%FT%TZ)
if [ -d "$DEST/datos" ]; then "$PGBIN/pg_ctl" -D "$DEST/datos" -m immediate stop >/dev/null 2>&1 || true; fi
rm -rf "$DEST"; mkdir -p "$DEST/datos"; chmod 700 "$DEST/datos"
BASE=$(aws s3 ls "s3://$B/base/" --region "$R" --profile "$P" | sort | tail -1 | awk '{print $4}')
[ -n "$BASE" ] || { echo "No hay respaldo base en s3://$B/base/" >&2; exit 1; }
echo "Respaldo base: $BASE"
aws s3 cp "s3://$B/base/$BASE" - --region "$R" --profile "$P" --only-show-errors | tar -xz -C "$DEST/datos"
echo "Base descargada y extraída: $(( $(ms) - T0 )) ms"
# Debian guarda la configuración en /etc: el respaldo trae solo los datos, así que se arma una mínima.
cat > "$DEST/datos/postgresql.conf" <<CONF
port = $PUERTO
listen_addresses = ''
unix_socket_directories = '$DEST'
max_connections = 300
archive_mode = off
restore_command = 'env AWS_SHARED_CREDENTIALS_FILE=$AWS_SHARED_CREDENTIALS_FILE aws s3 cp s3://$B/wal/%f.gz - --region $R --profile $P --only-show-errors | gunzip > "%p"'
recovery_target_action = 'promote'
recovery_target_timeline = 'latest'
CONF
[ -n "$OBJETIVO" ] && echo "recovery_target_time = '$OBJETIVO'" >> "$DEST/datos/postgresql.conf"
echo "local all all trust" > "$DEST/datos/pg_hba.conf"; : > "$DEST/datos/pg_ident.conf"
touch "$DEST/datos/recovery.signal"
"$PGBIN/pg_ctl" -D "$DEST/datos" -l "$DEST/servidor.log" -w -t 600 start >/dev/null
for _ in $(seq 1 300); do
  [ "$("$PGBIN/psql" -h "$DEST" -p $PUERTO -d postgres -Atc 'select pg_is_in_recovery()' 2>/dev/null || echo t)" = "f" ] && break
  sleep 1
done
T1=$(ms)
DISPONIBLE_UTC=$(date -u +%FT%TZ)
Q() { "$PGBIN/psql" -h "$DEST" -p $PUERTO -d "$1" -Atc "$2"; }
echo "=== RESULTADO ==="
echo "Inicio de la restauración (UTC):   $INICIO_UTC"
echo "Base disponible en la copia (UTC): $DISPONIBLE_UTC"
[ -n "${SQL_PUNTO:-}" ] && echo "Último punto recuperado (UTC):       $(Q "${DB_PUNTO:-postgres}" "${SQL_PUNTO}")"
echo "Salió de recuperación: $(Q postgres 'select not pg_is_in_recovery()')"
echo "Bases restauradas: $(Q postgres "select string_agg(datname, ', ' order by datname) from pg_database where not datistemplate")"
echo "Tablas (esquema public) restauradas en sigma_db: $(Q sigma_db "select count(*) from information_schema.tables where table_schema='public'")"
echo "Tablas en sigma_db en producción:               $(psql -p 5432 -d sigma_db -Atc "select count(*) from information_schema.tables where table_schema='public'")"
echo "Usuarios restaurados: $(Q sigma_db 'select count(*) from usuarios') · en producción ahora: $(psql -p 5432 -d sigma_db -Atc 'select count(*) from usuarios')"
echo "Escribe con normalidad: $(Q sigma_db 'create temp table t_prueba(x int); insert into t_prueba values (1); select count(*) from t_prueba')"
echo "RTO de la prueba (descargar + restaurar + disponible): $(( T1 - T0 )) ms"
"$PGBIN/pg_ctl" -D "$DEST/datos" -m fast stop >/dev/null
rm -rf "$DEST"
echo "Carpeta de prueba eliminada."
