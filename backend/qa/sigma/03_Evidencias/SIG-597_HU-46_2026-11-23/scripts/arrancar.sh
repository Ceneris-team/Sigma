#!/bin/bash
# uso: arrancar.sh [sin|invalida|normal]
S=/c/Users/ceneris/AppData/Local/Temp/claude/84c2cb2ab2b10edc/ac488f44-707d-464e-a53d-8a3f36c298ec/scratchpad/sig597
(netstat -ano | grep ':3001 .*LISTENING' | awk '{print $5}' | sort -u | xargs -r -I{} taskkill //PID {} //F) >/dev/null 2>&1
sleep 2
cd /c/Proyectos/Sigma/backend
export DATABASE_URL=postgresql://qa@localhost:5435/sigma_hu46 LIMITES_USUARIOS_POR_PLAN='{"basico":3,"profesional":50}' MONEDA_PLANES=PEN
case "$1" in
  sin) unset PRECIOS_PLANES_MENSUALES ;;
  invalida) export PRECIOS_PLANES_MENSUALES='{"estandar":"cien"}' ;;
  parcial) export PRECIOS_PLANES_MENSUALES='{"estandar":100,"basico":50}' ;;
  *) export PRECIOS_PLANES_MENSUALES='{"estandar":100,"basico":50,"profesional":300}' ;;
esac
nohup node dist/src/main.js > $S/api_$1.log 2>&1 &
sleep 14
curl -s -o /dev/null -w "api %{http_code}\n" localhost:3001/
