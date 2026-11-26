#!/usr/bin/env bash
# SS-33 (HT-16) · QA · CA-3: aplica cada mutación sobre un worktree DESECHABLE
# de develop, corre el mismo comando del CI (npm run db:verificar-migraciones)
# y restaura el árbol con git antes del siguiente caso.
#   mutaciones_control.sh <worktree_desechable> <salida.txt>
set -u
WT="$1"; OUT="$2"; B="$WT/backend"; D="$B/drizzle"; L="$B/src/db/migraciones.ts"
ULT="'0146_lmp_excedencias.sql', \/\/ HU-42: normas, configuración y evaluación al aprobar"
agregar() { sed -i "s/^  $ULT\$/  $ULT\n  '$1',/" "$L"; }
restaurar() { git -C "$WT" reset -q; git -C "$WT" checkout -q HEAD -- backend/drizzle backend/src/db/migraciones.ts; git -C "$WT" clean -fdq -- backend/drizzle; }
caso() { # id esperado descripción comando-de-mutación
  local id="$1" esp="$2" desc="$3"; shift 3
  restaurar; eval "$@"
  local salida; salida=$(cd "$B" && npm run -s db:verificar-migraciones 2>&1); local rc=$?
  local obt; [ $rc -eq 0 ] && obt="Acepta" || obt="Rechaza"
  local ok; [ "$obt" = "$esp" ] && ok="OK" || ok="NO COINCIDE"
  printf '\n### Caso %s · %s\nEsperado: %s · Obtenido: %s (código %s) · %s\n%s\n' "$id" "$desc" "$esp" "$obt" "$rc" "$ok" "$salida" >> "$OUT"
  printf '%-3s %-8s %-8s %-12s %s\n' "$id" "$esp" "$obt" "$ok" "$desc"
}
: > "$OUT"; echo "# CA-3 · develop $(git -C "$WT" rev-parse --short HEAD) · $(date '+%F %T')" >> "$OUT"
caso 1  Rechaza "Número repetido, sin agregarla a la lista"  'cp "$D/0146_lmp_excedencias.sql" "$D/0146_qa_repetida.sql"'
caso 2  Rechaza "Número repetido, agregada a la lista"       'cp "$D/0146_lmp_excedencias.sql" "$D/0146_qa_repetida.sql"; agregar 0146_qa_repetida.sql'
caso 3  Rechaza "Repite un número antiguo (0050)"             'echo "SELECT 1;" > "$D/0050_qa_repetida.sql"; agregar 0050_qa_repetida.sql'
caso 4  Rechaza "Prefijo con letra nuevo (0146b)"             'echo "SELECT 1;" > "$D/0146b_qa_letra.sql"; agregar 0146b_qa_letra.sql'
caso 5  Rechaza "Prefijo de tres dígitos (147_)"              'echo "SELECT 1;" > "$D/147_qa_tres.sql"; agregar 147_qa_tres.sql'
caso 6  Rechaza "Nombre con mayúsculas"                       'echo "SELECT 1;" > "$D/0147_QA_Mayus.sql"; agregar 0147_QA_Mayus.sql'
caso 7  Rechaza "Archivo que no está en la lista"             'echo "SELECT 1;" > "$D/0147_qa_nueva.sql"'
caso 8  Rechaza "Migración borrada"                           'rm "$D/0146_lmp_excedencias.sql"'
caso 9  Rechaza "Migración antigua renombrada"                'mv "$D"/0050_*.sql "$D/0050_qa_renombrada.sql"'
caso 10 Rechaza "Dos veces en la lista"                       'agregar 0146_lmp_excedencias.sql'
caso 11 Rechaza "Reversión sin su migración"                  'echo "SELECT 1;" > "$D/0147_qa_huerfana.down.sql"'
caso 12 Acepta  "Control: migración nueva correcta (0147)"    'echo "SELECT 1;" > "$D/0147_qa_nueva.sql"; agregar 0147_qa_nueva.sql'
caso 13 Rechaza "Lista fuera de orden (0147 antes de 0146)"   'echo "SELECT 1;" > "$D/0147_qa_nueva.sql"; sed -i "s/^  $ULT\$/  '"'"'0147_qa_nueva.sql'"'"',\n  $ULT/" "$L"'
caso 14 Acepta  "Salto de número (0150 tras 0146)"            'echo "SELECT 1;" > "$D/0150_qa_salto.sql"; agregar 0150_qa_salto.sql'
caso 15 Rechaza "Extensión .SQL en mayúsculas (OBS-150)"      'echo "SELECT 1;" > "$D/0147_qa_extension.SQL"'
caso 16 Rechaza "Prefijo repetido con extensión .SQL (0146)"  'echo "SELECT 1;" > "$D/0146_qa_repetida.SQL"'
caso 17 Rechaza "Extensión .Sql mixta, agregada a la lista"   'echo "SELECT 1;" > "$D/0147_qa_mixta.Sql"; agregar 0147_qa_mixta.Sql'
caso 18 Rechaza "Reversión .DOWN.SQL sin su migración"        'echo "SELECT 1;" > "$D/0147_qa_rev.DOWN.SQL"'
restaurar
