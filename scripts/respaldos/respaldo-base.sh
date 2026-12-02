#!/usr/bin/env bash
# HT-18 (SS-34) · Respaldo base físico (pg_basebackup) subido a S3, cifrado.
# Se programa semanal (o diario) con cron, como el usuario postgres.
# --checkpoint=fast evita esperar hasta ~4,5 min por un checkpoint repartido.
set -euo pipefail
ENV_ARCHIVO="${SIGMA_RESPALDOS_ENV:-/opt/sigma-respaldos/respaldos.env}"
# shellcheck disable=SC1090
[ -f "$ENV_ARCHIVO" ] && . "$ENV_ARCHIVO"
BUCKET="${SIGMA_RESPALDOS_BUCKET:?Falta SIGMA_RESPALDOS_BUCKET}"
REGION="${SIGMA_RESPALDOS_REGION:-us-east-2}"
PREFIJO="${SIGMA_RESPALDOS_PREFIJO_BASE:-base}"
SELLO="$(date -u +%Y%m%dT%H%M%SZ)"
DESTINO="s3://$BUCKET/$PREFIJO/base-$SELLO.tar.gz"

# tar comprimido a la salida estándar → S3, sin escribir una copia en el disco (80 GB).
pg_basebackup -D - -Ft -X fetch -z --checkpoint=fast --label="sigma-$SELLO" \
  | aws s3 cp - "$DESTINO" --region "$REGION" --sse AES256 --only-show-errors
echo "Respaldo base subido: $DESTINO"
