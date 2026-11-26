# Secuencia completa de SS-44 desde una base limpia.
S=<scratchpad>; B="/c/Program Files/PostgreSQL/18/bin"; export MSYS_NO_PATHCONV=1
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3016 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id \$_.OwningProcess -Force }"
"$B/dropdb.exe" -h localhost -p 5436 -U qa sigma_ss44; "$B/createdb.exe" -h localhost -p 5436 -U qa sigma_ss44 && "$B/pg_dump.exe" -h localhost -p 5435 -U qa -Fc -Z1 sigma_qa_local | "$B/pg_restore.exe" -h localhost -p 5436 -U qa -d sigma_ss44 --no-owner 2>/dev/null
cd $S/ss33/wt_44/backend; export NODE_ENV=test TZ=America/Lima DATABASE_URL=postgres://qa@localhost:5436/sigma_ss44 DATABASE_URL_ADMIN=postgres://qa@localhost:5436/sigma_ss44 SIGMA_APP_DB_PASSWORD="$(cat $S/ss43/.k)"
npm run -s db:migrate > $S/ss44/mig.txt 2>&1; echo "migraciones rc=$?"; CLAVE_OWNER_LOCAL="$(cat $S/ss44/clave.txt)" npx ts-node scripts/seed-owner-prueba-local.ts > /dev/null 2>&1; npm run -s db:migrate > /dev/null 2>&1; npm run -s db:rol-app > /dev/null 2>&1; echo "rol rc=$?"
cd $S/ss44; rm -f resultados.json; bash arrancar44.sh normal; node setup.mjs > setup.log 2>&1; echo "setup: $(grep -cE ' 201 ' setup.log) creados, $(grep -cE ' (4|5)[0-9][0-9] ' setup.log) con error"
for p in p1_listado p2_operaciones; do node $p.mjs > $p.log 2>&1; echo "$p rc=$? OK=$(grep -c '^OK' $p.log) FALLA=$(grep -c '^FALLA' $p.log)"; grep '^FALLA' $p.log | cut -c1-300; done
for m in normal parcial sin invalida; do bash arrancar44.sh $m >/dev/null; node p3_indicadores.mjs $m > p3_$m.log 2>&1; echo "p3 $m rc=$? OK=$(grep -c '^OK' p3_$m.log) FALLA=$(grep -c '^FALLA' p3_$m.log)"; grep '^FALLA' p3_$m.log | cut -c1-300; done
bash arrancar44.sh normal
