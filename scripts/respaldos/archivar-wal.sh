#!/usr/bin/env bash
# HT-18 (SS-34) · archive_command de PostgreSQL: sube un segmento de WAL a S3, cifrado.
#
# Uso en postgresql.conf:  archive_command = '/opt/sigma-respaldos/archivar-wal.sh %p %f'
# PostgreSQL considera el WAL respaldado SOLO si este script sale con 0, y reintenta si falla:
# por eso ningún error se ignora (set -e, pipefail).
#
# Variables (en /opt/sigma-respaldos/respaldos.env, legible solo por postgres):
#   SIGMA_RESPALDOS_BUCKET   bucket de destino, p. ej. ceneris-sigma-respaldos-prod
#   SIGMA_RESPALDOS_REGION   región del bucket (por defecto us-east-2)
#   SIGMA_RESPALDOS_PREFIJO  carpeta del bucket (por defecto wal)
#   AWS_SHARED_CREDENTIALS_FILE  archivo de credenciales del usuario sigma-respaldos
# Las credenciales NUNCA van en el repositorio ni en este script.
set -euo pipefail

[ $# -eq 2 ] || { echo "Uso: $0 <ruta-del-wal> <nombre-del-wal>" >&2; exit 2; }
RUTA="$1"; NOMBRE="$2"
ENV_ARCHIVO="${SIGMA_RESPALDOS_ENV:-/opt/sigma-respaldos/respaldos.env}"
# shellcheck disable=SC1090
[ -f "$ENV_ARCHIVO" ] && . "$ENV_ARCHIVO"
BUCKET="${SIGMA_RESPALDOS_BUCKET:?Falta SIGMA_RESPALDOS_BUCKET}"
REGION="${SIGMA_RESPALDOS_REGION:-us-east-2}"
PREFIJO="${SIGMA_RESPALDOS_PREFIJO:-wal}"

# Comprimido (un WAL de 16 MB baja mucho) y cifrado en reposo por S3 (SSE-S3).
gzip -c "$RUTA" | aws s3 cp - "s3://$BUCKET/$PREFIJO/$NOMBRE.gz" \
  --region "$REGION" --sse AES256 --only-show-errors
