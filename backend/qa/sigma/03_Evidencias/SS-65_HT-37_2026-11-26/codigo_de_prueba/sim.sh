#!/bin/bash
# Simula el job «Seguridad (análisis estático)» de ci.yml sobre una rama, contra su base.
# uso: sim.sh <rama> <commit_base> <etiqueta>
export MSYS_NO_PATHCONV=1
S=<carpeta de trabajo>
cd $S/sg && git checkout -q -f "$1"
G=$(cygpath -w $S/sg)
docker run --rm -v "$G:/src" -w /src -e BASE_SHA="$2" semgrep/semgrep:1.184.0 sh -c '
git config --global --add safe.directory /src
if [ -f .semgrep/nestjs.yml ]; then semgrep --test --metrics off --config .semgrep/nestjs.yml .semgrep/nestjs.ts > /tmp/t.txt 2>&1; echo "paso prueba de reglas: rc=$?"; grep -E "tests passed|failed" /tmp/t.txt; fi
set -- --config p/javascript --config p/typescript --config p/nodejsscan --config p/react --metrics off --sarif-output=/src/sim.sarif
if [ -f .semgrep/nestjs.yml ]; then set -- "$@" --config .semgrep/nestjs.yml --exclude .semgrep; fi
semgrep scan "$@" --severity ERROR --error --baseline-commit "$BASE_SHA" > /tmp/s.txt 2>&1
rc=$?; echo "paso Semgrep: rc=$rc"; grep -E "Blocking|findings|nest-entrada|❯❯❱" /tmp/s.txt | head -12
' > $S/sim_$3.txt 2>&1
cat $S/sim_$3.txt
