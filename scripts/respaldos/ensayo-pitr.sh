#!/usr/bin/env bash
# HT-18 (SS-34) · Ensayo de recuperación a un punto en el tiempo (PITR).
#
# Levanta un clúster PostgreSQL PRIVADO y desechable, con archivado de WAL, y
# comprueba de punta a punta lo que HT-18 exige de producción:
#   1. respaldo base + WAL archivado → recuperar a un momento exacto (PITR);
#   2. cuánto se pierde al caer el servidor sin cerrar el WAL (RPO medido);
#   3. cuánto tarda en volver a estar disponible (RTO medido, reloj completo).
#
# NO toca ninguna base existente ni producción: todo vive en un directorio
# temporal y en un puerto propio. Sirve para QA (SS-262) y para repetir la
# prueba cada trimestre (HT-18-T03).
#
# Uso:   bash scripts/respaldos/ensayo-pitr.sh [directorio-de-trabajo]
# Env:   PGBIN   carpeta de binarios de PostgreSQL (initdb, pg_ctl, psql…)
#        PUERTO  puerto del clúster de ensayo (por defecto 5441; el restaurado usa +1)
#        FILAS   filas del volumen inicial (por defecto 200000)
# Salida: 0 si todas las comprobaciones pasan; 1 si alguna falla.
set -euo pipefail

PGBIN="${PGBIN:-}"
if [ -z "$PGBIN" ]; then
  if command -v initdb >/dev/null 2>&1; then PGBIN="$(dirname "$(command -v initdb)")"
  elif [ -d "/c/Program Files/PostgreSQL/18/bin" ]; then PGBIN="/c/Program Files/PostgreSQL/18/bin"
  elif [ -d "/usr/lib/postgresql/18/bin" ]; then PGBIN="/usr/lib/postgresql/18/bin"
  else echo "No encuentro PostgreSQL: define PGBIN." >&2; exit 2; fi
fi
PUERTO="${PUERTO:-5441}"
PUERTO_REST=$((PUERTO + 1))
FILAS="${FILAS:-200000}"
TRABAJO="${1:-$(mktemp -d)}"
mkdir -p "$TRABAJO"
TRABAJO="$(cd "$TRABAJO" && pwd)"

es_windows() { case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) return 0 ;; *) return 1 ;; esac; }
ruta() { if es_windows; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
ruta_w() { if es_windows; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
pg() { "$PGBIN/$1" "${@:2}"; }
sql() { pg psql -h 127.0.0.1 -p "$1" -U ensayo -d "$2" -Atq -c "$3"; }
ahora_ms() { date +%s%3N; }
# Cierra el segmento de WAL actual y espera a que el archivador lo haya copiado:
# un cambio solo cuenta como respaldado cuando su WAL ya salió del servidor.
cerrar_y_esperar_wal() {
  local seg
  seg=$(sql "$PUERTO" sigma_ensayo "SELECT pg_walfile_name(pg_switch_wal() - 1)")
  for _ in $(seq 1 60); do
    [ "$(sql "$PUERTO" postgres "SELECT coalesce(last_archived_wal >= '$seg', false) FROM pg_stat_archiver")" = "t" ] && return 0
    sleep 1
  done
  echo "El segmento $seg no se archivó en 60 s." >&2; return 1
}

DATOS="$TRABAJO/datos"; ARCH="$TRABAJO/wal_archivado"; BASE="$TRABAJO/respaldo_base"; REST="$TRABAJO/restaurado"
mkdir -p "$ARCH"
REPORTE="$TRABAJO/resultado.txt"; : > "$REPORTE"
FALLAS=0
registrar() { echo "$*" | tee -a "$REPORTE"; }
comprobar() { # descripcion, condicion(0=ok)
  if [ "$2" -eq 0 ]; then registrar "OK     $1"; else registrar "FALLA  $1"; FALLAS=$((FALLAS + 1)); fi
}
limpiar() {
  pg pg_ctl -D "$(ruta "$DATOS")" -m immediate stop >/dev/null 2>&1 || true
  pg pg_ctl -D "$(ruta "$REST")" -m immediate stop >/dev/null 2>&1 || true
}
trap limpiar EXIT

registrar "HT-18 · ensayo de PITR · $(date -u +%Y-%m-%dT%H:%M:%SZ) · $(pg postgres --version)"
registrar "Trabajo: $TRABAJO · puerto $PUERTO / $PUERTO_REST · $FILAS filas"

# ── comandos de archivado y restauración según el sistema ──
if es_windows; then
  CMD_ARCH="copy \"%p\" \"$(ruta_w "$ARCH")\\%f\""
  CMD_REST="copy \"$(ruta_w "$ARCH")\\%f\" \"%p\""
else
  CMD_ARCH="test ! -f '$ARCH/%f' && cp '%p' '$ARCH/%f'"
  CMD_REST="cp '$ARCH/%f' '%p'"
fi
# En postgresql.conf la barra invertida es un carácter de escape: en Windows hay que duplicarla.
CMD_ARCH="$(printf '%s' "$CMD_ARCH" | sed 's/\\/\\\\/g')"
CMD_REST="$(printf '%s' "$CMD_REST" | sed 's/\\/\\\\/g')"

# ── 1. clúster de ensayo con archivado de WAL ──
pg initdb -D "$(ruta "$DATOS")" -U ensayo -A trust --encoding=UTF8 >/dev/null
cat >> "$DATOS/postgresql.conf" <<EOF
port = $PUERTO
listen_addresses = '127.0.0.1'
wal_level = replica
archive_mode = on
archive_command = '$CMD_ARCH'
# En producción: 300 s acota la pérdida a ~5 min (RPO ≤ 900 s). Aquí 60 s para el ensayo.
archive_timeout = 60
EOF
pg pg_ctl -D "$(ruta "$DATOS")" -l "$TRABAJO/servidor.log" -w start >/dev/null
sql "$PUERTO" postgres "CREATE DATABASE sigma_ensayo" >/dev/null
sql "$PUERTO" sigma_ensayo "CREATE TABLE datos (id bigserial PRIMARY KEY, fase text NOT NULL, creado timestamptz NOT NULL DEFAULT clock_timestamp())" >/dev/null
sql "$PUERTO" sigma_ensayo "INSERT INTO datos (fase) SELECT 'inicial' FROM generate_series(1, $FILAS)" >/dev/null
registrar "Volumen inicial: $(sql "$PUERTO" sigma_ensayo "SELECT pg_size_pretty(pg_database_size('sigma_ensayo'))")"

# ── 2. respaldo base ──
T0=$(ahora_ms)
# --checkpoint=fast: sin él espera el checkpoint «repartido» (hasta ~4,5 min con la configuración por defecto).
pg pg_basebackup -h 127.0.0.1 -p "$PUERTO" -U ensayo -D "$(ruta "$BASE")" -Fp -X stream --checkpoint=fast >/dev/null
registrar "Respaldo base: $(( $(ahora_ms) - T0 )) ms"

# ── 3. cambios posteriores: A (se debe recuperar), momento objetivo, B (no) ──
sql "$PUERTO" sigma_ensayo "INSERT INTO datos (fase) SELECT 'A_antes' FROM generate_series(1, 1000)" >/dev/null
cerrar_y_esperar_wal
sleep 2
OBJETIVO=$(sql "$PUERTO" sigma_ensayo "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US')")
sleep 2
sql "$PUERTO" sigma_ensayo "INSERT INTO datos (fase) SELECT 'B_despues' FROM generate_series(1, 500)" >/dev/null
cerrar_y_esperar_wal
# C: escritura reciente SIN cerrar el segmento de WAL (lo que se perdería en un desastre real)
sql "$PUERTO" sigma_ensayo "INSERT INTO datos (fase) SELECT 'C_sin_archivar' FROM generate_series(1, 100)" >/dev/null
ULTIMO_COMMIT=$(sql "$PUERTO" sigma_ensayo "SELECT to_char(max(creado) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') FROM datos")
registrar "Momento objetivo de la recuperación (UTC): $OBJETIVO"

# ── 4. incidente: el servidor cae de golpe ──
T_INCIDENTE=$(ahora_ms)
pg pg_ctl -D "$(ruta "$DATOS")" -m immediate stop >/dev/null
registrar "Incidente simulado: parada inmediata del servidor"

# ── 5. restaurar a un punto en el tiempo (PITR) ──
T_REST0=$(ahora_ms)
cp -r "$BASE" "$REST"
touch "$REST/recovery.signal"
cat >> "$REST/postgresql.conf" <<EOF
port = $PUERTO_REST
archive_mode = off
restore_command = '$CMD_REST'
recovery_target_time = '$OBJETIVO+00'
recovery_target_action = 'promote'
EOF
rm -f "$REST/postmaster.pid"
pg pg_ctl -D "$(ruta "$REST")" -l "$TRABAJO/restaurado.log" -w -t 300 start >/dev/null
for _ in $(seq 1 120); do
  [ "$(sql "$PUERTO_REST" sigma_ensayo "SELECT pg_is_in_recovery()" 2>/dev/null || echo t)" = "f" ] && break
  sleep 1
done
T_REST1=$(ahora_ms)
RTO_MS=$(( T_REST1 - T_INCIDENTE ))
REST_MS=$(( T_REST1 - T_REST0 ))

# ── 6. comprobaciones ──
total() { sql "$PUERTO_REST" sigma_ensayo "SELECT count(*) FROM datos WHERE fase = '$1'"; }
[ "$(sql "$PUERTO_REST" sigma_ensayo "SELECT pg_is_in_recovery()")" = "f" ]; comprobar "el servicio restaurado acepta escrituras (salió de recuperación)" $?
[ "$(total inicial)" = "$FILAS" ]; comprobar "los $FILAS registros del respaldo base están completos" $?
[ "$(total A_antes)" = "1000" ]; comprobar "los cambios anteriores al momento objetivo se recuperaron (A = 1000)" $?
[ "$(total B_despues)" = "0" ]; comprobar "los cambios posteriores al momento objetivo NO aparecen (B = 0): es PITR de verdad" $?
sql "$PUERTO_REST" sigma_ensayo "INSERT INTO datos (fase) VALUES ('post_restauracion')" >/dev/null; comprobar "la base restaurada escribe con normalidad" $?
[ "$RTO_MS" -le 14400000 ]; comprobar "RTO medido ${RTO_MS} ms ≤ 14 400 000 ms (4 h, RNF-04)" $?

# ── 7. RPO de un desastre real: lo que cae sin archivar ──
# Segunda recuperación al final del archivo, para medir lo perdido frente al último commit.
pg pg_ctl -D "$(ruta "$REST")" -m fast stop >/dev/null
rm -rf "$REST"; cp -r "$BASE" "$REST"; touch "$REST/recovery.signal"
cat >> "$REST/postgresql.conf" <<EOF
port = $PUERTO_REST
archive_mode = off
restore_command = '$CMD_REST'
recovery_target_timeline = 'latest'
recovery_target_action = 'promote'
EOF
rm -f "$REST/postmaster.pid"
pg pg_ctl -D "$(ruta "$REST")" -l "$TRABAJO/restaurado_final.log" -w -t 300 start >/dev/null
for _ in $(seq 1 120); do
  [ "$(sql "$PUERTO_REST" sigma_ensayo "SELECT pg_is_in_recovery()" 2>/dev/null || echo t)" = "f" ] && break
  sleep 1
done
ULTIMO_RECUPERADO=$(sql "$PUERTO_REST" sigma_ensayo "SELECT to_char(max(creado) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') FROM datos WHERE fase <> 'post_restauracion'")
RPO_S=$(sql "$PUERTO_REST" sigma_ensayo "SELECT round(extract(epoch FROM ('$ULTIMO_COMMIT'::timestamp - '$ULTIMO_RECUPERADO'::timestamp))::numeric, 3)")
PERDIDAS=$(sql "$PUERTO_REST" sigma_ensayo "SELECT 100 - count(*) FROM datos WHERE fase = 'C_sin_archivar'")
registrar "Último commit antes del incidente (UTC): $ULTIMO_COMMIT"
registrar "Último commit recuperado (UTC):          $ULTIMO_RECUPERADO"
registrar "Filas perdidas (escritas sin cerrar el WAL): $PERDIDAS de 100"
registrar "RPO medido: ${RPO_S} s en este ensayo (el incidente llegó casi al cerrar el último segmento)."
registrar "RPO de peor caso = archive_timeout + retraso de copia: 60 s aquí; con los 300 s propuestos para producción, ~5 min."
awk "BEGIN{exit !($RPO_S <= 900)}"; comprobar "RPO medido ${RPO_S} s ≤ 900 s (15 min, RNF-04)" $?

registrar ""
registrar "RESUMEN: RTO ${RTO_MS} ms (restauración ${REST_MS} ms) · RPO ${RPO_S} s · fallas: $FALLAS"
registrar "Límite: es un ensayo local con $FILAS filas. El RTO de producción depende del tamaño real y de la red de la otra región; hay que repetirlo allí (HT-18-T03)."
exit $(( FALLAS > 0 ? 1 : 0 ))
