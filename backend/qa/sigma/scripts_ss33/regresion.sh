#!/usr/bin/env bash
# SS-33 (HT-16) · QA · aislamiento (test:ht22) y suite backend completa con los
# mismos comandos de ci.yml / aislamiento-tenants.yml, sobre PostgreSQL 18 en
# Docker (puerto 55433). Bases desechables sigma_qa_*.
#   regresion.sh <backend_dir> <dir_evidencias>
set -u
B="$1"; EV="$2"; H="postgresql://postgres:postgres@127.0.0.1:55433"
PSQL="docker exec -i qa-ss33-pg psql -U postgres -Atq -d postgres"
export JWT_SECRET=ci-solo-pruebas NODE_ENV=test TZ=America/Lima
unset DATABASE_URL_ADMIN
cd "$B"
for d in sigma_qa_ht22 sigma_qa_ci_push sigma_qa_ci_cadena; do $PSQL -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" -c "CREATE DATABASE $d"; done

echo "== $(date '+%T') aislamiento (cadena)"
export DATABASE_URL=$H/sigma_qa_ht22
npm run -s db:migrate > "$EV/CP-j_ht22_migrate.txt" 2>&1
npm run -s test:ht22 > "$EV/CP-j_ht22.txt" 2>&1; echo "ht22 exit=$?"
[ -d reportes/ht22 ] && cp -r reportes/ht22 "$EV/CP-j_ht22_reporte"

echo "== $(date '+%T') suite con base preparada como CI (drizzle push)"
export DATABASE_URL=$H/sigma_qa_ci_push
{ npx drizzle-kit push --force && npx ts-node scripts/ci-preparar-base.ts; } > "$EV/CP-k_preparar_push.txt" 2>&1
npx jest --ci --runInBand --json --outputFile="$EV/regresion-con-bd_push.json" > "$EV/CP-k_jest_push.txt" 2>&1; echo "push exit=$?"

echo "== $(date '+%T') suite con base creada por la cadena"
export DATABASE_URL=$H/sigma_qa_ci_cadena
npm run -s db:migrate > "$EV/CP-k_migrate_cadena.txt" 2>&1
npx jest --ci --runInBand --json --outputFile="$EV/regresion-con-bd_cadena.json" > "$EV/CP-k_jest_cadena.txt" 2>&1; echo "cadena exit=$?"
echo "== $(date '+%T') fin"
