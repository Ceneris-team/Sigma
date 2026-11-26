#!/bin/bash
# uso: arrancar44.sh [normal|parcial|sin|invalida]
S=<scratchpad>
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3016 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id \$_.OwningProcess -Force }" >/dev/null 2>&1
cd $S/ss33/wt_44/backend
export NODE_ENV=production TZ=America/Lima PORT=3016 JWT_SECRET=$(cat $S/ss44/.jwt) COOKIE_SECURE=false LOGIN_LIMITE_IP=0
export DATABASE_URL="postgres://sigma_app:$(cat $S/ss43/.k)@localhost:5436/sigma_ss44" DATABASE_URL_ADMIN=postgres://qa@localhost:5436/sigma_ss44
export LIMITES_USUARIOS_POR_PLAN='{"basico":3,"profesional":50}' MONEDA_PLANES=PEN
case "$1" in
  sin) unset PRECIOS_PLANES_MENSUALES ;;
  invalida) export PRECIOS_PLANES_MENSUALES='{"estandar":"cien"}' ;;
  parcial) export PRECIOS_PLANES_MENSUALES='{"estandar":100,"basico":50}' ;;
  *) export PRECIOS_PLANES_MENSUALES='{"estandar":100,"basico":50,"profesional":300}' ;;
esac
nohup node dist/src/main.js > $S/ss44/api_$1.log 2>&1 &
for i in $(seq 1 60); do curl -s -o /dev/null localhost:3016/health && break; sleep 1; done
curl -s -o /dev/null -w "api $1 %{http_code}\n" localhost:3016/health
