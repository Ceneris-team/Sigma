#!/usr/bin/env bash
# Guard de escalabilidad: cuenta los literales de cliente que siguen cableados
# en el código y falla si el conteo sube respecto de la línea base guardada.
#
#   bash scripts/guard-escalabilidad.sh            # conteo + desglose, valida contra la base
#   bash scripts/guard-escalabilidad.sh --resumen  # solo el total
#
# La línea base vive en scripts/.guard-baseline (un entero). Solo debe bajar:
# cuando una fase desmonta literales, se actualiza a mano al conteo nuevo.
#
# El patrón es el del encargo, con los nombres de cliente sin distinguir
# mayúsculas para que también caigan PROGRAMA_CODIGO_CERRO_VERDE, "Cerro Verde"
# en textos de UI o San_Martin. SM/CV/MINSUR sí son sensibles a mayúsculas:
# en minúscula ('sm', 'cv') son claves de dato, no literales de cliente.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RAIZ"

BASELINE_FILE="scripts/.guard-baseline"
PATRON='\b(SM|CV|MINSUR)\b|(?i:cerro.?verde|inicio.?cv|san.?martin)'

archivos_con_coincidencias() {
  grep -rIlP "$PATRON" backend/src frontend \
    --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' \
    --include='*.mjs' --include='*.cjs' --include='*.css' \
    --exclude='*.spec.ts' \
    --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist \
    --exclude-dir=coverage 2>/dev/null |
    grep -v -e '^backend/drizzle/' -e '^backend/test/golden/' || true
}

declare -a FILAS=()
TOTAL=0
while IFS= read -r archivo; do
  [ -z "$archivo" ] && continue
  n=$(grep -oP "$PATRON" "$archivo" | wc -l)
  TOTAL=$((TOTAL + n))
  FILAS+=("$(printf '%5d  %s' "$n" "$archivo")")
done < <(archivos_con_coincidencias)

if [ "${1:-}" = "--resumen" ]; then
  echo "$TOTAL"
  exit 0
fi

echo "== Literales de cliente por archivo (mayor a menor) =="
if [ "${#FILAS[@]}" -gt 0 ]; then
  printf '%s\n' "${FILAS[@]}" | sort -rn
fi

# Informativo (no suma al total): rutas cuyo nombre lleva el cliente.
echo
echo "== Rutas con el cliente en el nombre (informativo) =="
git ls-files backend/src frontend |
  grep -iP '(^|[/_.-])(cv|sm|minsur)([/_.A-Z-]|$)|cerro.?verde|san.?martin|[a-z](CV|SM)\.' |
  grep -v -e '\.spec\.ts$' -e '^backend/test/golden/' || echo "(ninguna)"

echo
echo "Archivos: ${#FILAS[@]}"
echo "Total:    $TOTAL"

FALLO=0

# --- Roles generados: el archivo del frontend debe salir del catálogo ---
if [ -f backend/scripts/gen-roles.ts ]; then
  if ! (cd backend && npx --no-install ts-node --transpile-only scripts/gen-roles.ts --check >/dev/null 2>&1); then
    echo
    echo "FALLO: frontend/modules/auth/roles.generated.ts no coincide con backend/src/db/rbac-catalogo.ts."
    echo "       Ejecuta: npm --prefix backend run gen:roles"
    FALLO=1
  fi
fi

if [ -f "$BASELINE_FILE" ]; then
  BASE=$(tr -d '[:space:]' <"$BASELINE_FILE")
  echo "Base:     $BASE"
  if [ "$TOTAL" -gt "$BASE" ]; then
    echo
    echo "FALLO: el conteo ($TOTAL) supera la línea base ($BASE). Hay literales de cliente nuevos."
    FALLO=1
  fi
else
  echo "(sin $BASELINE_FILE: no hay línea base contra la que comparar)"
fi

exit "$FALLO"
