#!/usr/bin/env bash
# SS-268 · CP-278 negativas de la herramienta y CP-282 modo sin RLS (rol owner). Mismas variables que las mutaciones.
set -u
E="$1"; mkdir -p "$E"; R="$E/resumen.txt"; echo "# Negativas · qa_jorge $(git rev-parse --short HEAD) · $(date -Iseconds)" > "$R"
corre() { local n="$1"; shift; local t0=$(date +%s); env "$@" > "$E/$n.log" 2>&1; local rc=$?
  echo "$n exit=$rc duracion_s=$(( $(date +%s)-t0 )) | $(grep -hE 'Fugas:|AUTOPRUEBA|Error|no parece de prueba|RLS no se aplica' "$E/$n.log" | grep -v '^{' | tail -2 | tr '\n' ' ')" | tee -a "$R"; }
# N1 base sin «test» en el nombre → debe negarse (salida 2) sin escribir
corre N1_base_sin_test HT22_ADMIN_DATABASE_URL=postgresql://postgres:postgres@localhost:55443/postgres npx ts-node scripts/qa-ht22-aislamiento.ts --salida="$E/N1"
# N2 la app conecta con un rol que se salta RLS (superusuario) → debe negarse (salida 2)
corre N2_rls_inactivo HT22_APP_DATABASE_URL="$DATABASE_URL" npx ts-node scripts/qa-ht22-aislamiento.ts --salida="$E/N2"
# N3 autoprueba: ataca el owner, que entra en B por diseño → debe encontrar fugas (salida 0 = oráculo OK)
corre N3_autoprueba npx ts-node scripts/qa-ht22-aislamiento.ts --autoprueba --salida="$E/N3_autoprueba"
# CP-282 sin RLS: la app como owner de tablas (como producción hoy) → cuántas fugas quedan solo con el código
corre N4_sin_rls npx ts-node scripts/qa-ht22-aislamiento.ts --sin-rls --salida="$E/N4_sin_rls"
echo "fin $(date -Iseconds)" >> "$R"
