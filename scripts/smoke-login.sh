#!/usr/bin/env bash
#
# Verifica que el login funcione de punta a punta por cada dirección pública,
# tal como lo hace un navegador: pide el token, comprueba que la cookie se pueda
# guardar, y la reusa contra un endpoint protegido.
#
# Existe porque en agosto de 2026 el login estuvo caído para todos los usuarios
# con /auth/login respondiendo 200: la cookie salía con el flag Secure y el
# navegador la descartaba en las direcciones http://. Un 200 en el login NO
# significa que alguien pueda entrar — hay que seguir la cookie.
#
# Uso:
#   SMOKE_EMAIL=owner@sigma.pe SMOKE_PASSWORD='...' ./scripts/smoke-login.sh \
#       https://sigma.ceneris.com http://44.197.10.113
#
# Sin argumentos usa las dos direcciones de producción. Sale con código 1 si
# alguna falla, para poder encadenarlo después de un deploy.

set -uo pipefail

BASES=("$@")
if [ ${#BASES[@]} -eq 0 ]; then
  BASES=("https://sigma.ceneris.com" "http://44.197.10.113")
fi

if [ -z "${SMOKE_EMAIL:-}" ] || [ -z "${SMOKE_PASSWORD:-}" ]; then
  echo "Faltan SMOKE_EMAIL y/o SMOKE_PASSWORD en el entorno." >&2
  echo "Sugerencia: usar una cuenta de prueba con permisos mínimos, no la de owner." >&2
  exit 2
fi

payload=$(printf '{"email":"%s","password":"%s"}' "$SMOKE_EMAIL" "$SMOKE_PASSWORD")
fallos=0

for base in "${BASES[@]}"; do
  echo "── ${base}"
  jar=$(mktemp)

  # -c guarda las cookies aplicando las mismas reglas que un navegador: una
  # cookie Secure recibida por http:// no se guarda, que es justo el fallo.
  status=$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" \
             -X POST "${base}/api/auth/login" \
             -H 'Content-Type: application/json' \
             -d "$payload" 2>/dev/null)

  if [ "$status" != "200" ]; then
    echo "   ✗ POST /auth/login devolvió ${status} (se esperaba 200)"
    fallos=$((fallos + 1)); rm -f "$jar"; continue
  fi
  echo "   ✓ POST /auth/login → 200"

  if ! grep -q 'sigma_token' "$jar"; then
    echo "   ✗ la cookie sigma_token NO quedó guardada."
    echo "     Por http:// esto es el flag Secure — revisar COOKIE_SECURE en backend/.env."
    fallos=$((fallos + 1)); rm -f "$jar"; continue
  fi
  echo "   ✓ cookie sigma_token guardada"

  status=$(curl -sS -o /dev/null -w '%{http_code}' -b "$jar" \
             "${base}/api/auth/permisos" 2>/dev/null)

  if [ "$status" != "200" ]; then
    echo "   ✗ GET /auth/permisos devolvió ${status} — la sesión no sobrevive."
    echo "     Es exactamente lo que el usuario ve como 'Correo o contraseña incorrectos'."
    fallos=$((fallos + 1)); rm -f "$jar"; continue
  fi
  echo "   ✓ GET /auth/permisos → 200 — login completo"

  rm -f "$jar"
done

echo
if [ "$fallos" -gt 0 ]; then
  echo "FALLÓ: ${fallos} dirección(es) no permiten iniciar sesión."
  exit 1
fi
echo "OK: se puede iniciar sesión por todas las direcciones probadas."
