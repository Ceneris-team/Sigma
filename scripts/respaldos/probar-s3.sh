#!/usr/bin/env bash
# HT-18 (SS-34) · Prueba SIN reiniciar nada: sube un archivo pequeño al bucket con las
# credenciales de sigma-respaldos y comprueba que se pudo escribir.
# (El usuario de respaldos solo puede ESCRIBIR: no lee ni borra, así que el archivo
# de prueba queda en pruebas/ y se borra con otra credencial.)
set -euo pipefail
ENV_ARCHIVO="${SIGMA_RESPALDOS_ENV:-/opt/sigma-respaldos/respaldos.env}"
# shellcheck disable=SC1090
[ -f "$ENV_ARCHIVO" ] && . "$ENV_ARCHIVO"
BUCKET="${SIGMA_RESPALDOS_BUCKET:?Falta SIGMA_RESPALDOS_BUCKET}"
REGION="${SIGMA_RESPALDOS_REGION:-us-east-2}"
OBJETO="pruebas/prueba-$(date -u +%Y%m%dT%H%M%SZ).txt"
echo "prueba de escritura $(date -u +%FT%TZ) desde $(hostname)" \
  | aws s3 cp - "s3://$BUCKET/$OBJETO" --region "$REGION" --sse AES256 --only-show-errors
echo "OK: se escribió s3://$BUCKET/$OBJETO"
