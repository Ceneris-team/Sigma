#!/bin/bash
# Escenarios del script de lint (HT-18) sobre un clon desechable. Nada de esto toca el repo real.
T=/c/Users/ceneris/AppData/Local/Temp/claude/84c2cb2ab2b10edc/ac488f44-707d-464e-a53d-8a3f36c298ec/scratchpad/lintqa
B0=e3fc68cf
cd "$T" || exit 1
git checkout -q --detach $B0 2>/dev/null
mkdir -p scripts && git show $B0:scripts/lint-errores-nuevos.mjs > scripts/lint-errores-nuevos.mjs
reset() { git reset -q --hard $B0; git clean -fdq -e node_modules -e scripts/lint-errores-nuevos.mjs; }
lint() { # paquete patron
  ( cd "$T/$1" && BASE_SHA=$B0 HEAD_SHA=$(git rev-parse HEAD) node ../scripts/lint-errores-nuevos.mjs "$2" 2>&1 | grep -vE '^::error' | cut -c1-190 ); echo "   salida: ${PIPESTATUS[0]}"; }
cm() { git add -A . ':!node_modules' 2>/dev/null; git add -A; git -c core.autocrlf=false commit -q -m "$1"; }
CTRL=backend/src/modules/monitoreo/monitoreo.controller.ts
BP='\.ts$'

echo "### E1 · error inyectado (4 líneas) en un archivo heredado con 219 errores"; reset
printf '\nvar qaA = 1;\nlet qaB = 2;\nconst qaC: any = qaA;\nconst qaD = qaC.x;\n' >> $CTRL; cm e1; lint backend "$BP"

echo "### E2 · se RENOMBRA un archivo heredado (219 errores) sin cambiar su contenido"; reset
git mv $CTRL backend/src/modules/monitoreo/monitoreo-renombrado.controller.ts; cm e2; lint backend "$BP"

echo "### E3 · archivo NUEVO sin errores"; reset
printf 'export const qaLimpio = 1;\n' > backend/src/qa-limpio.ts; cm e3; lint backend "$BP"

echo "### E4 · archivo NUEVO con errores (var, let sin reasignar, any)"; reset
printf 'var qaA = 1;\nlet qaB = 2;\nexport const qaC: any = qaA + qaB;\n' > backend/src/qa-malo.ts; cm e4; lint backend "$BP"

echo "### E5 · se agrega un error de sintaxis a un archivo limpio"; reset
printf '\nconst = ;\n' >> backend/src/common/idempotencia/idempotencia.interceptor.ts; cm e5; lint backend "$BP"

echo "### E6 · solo cambia un .md y un .sql (sin TypeScript)"; reset
printf '\nnota qa\n' >> docs/README.md; cm e6; lint backend "$BP"

echo "### E7 · se compensa: se corrigen errores de una regla y se agregan de otra, mismo total"; reset
printf 'var qaA = 1;\nvar qaB = 2;\nexport const qaX = qaA + qaB;\n' > backend/src/qa-compensa.ts
git add -A; git -c core.autocrlf=false commit -q -m base-comp; B1=$(git rev-parse HEAD)
printf 'const qaA = 1;\nconst qaB = 2;\nexport const qaX: any = qaA + qaB;\n' > backend/src/qa-compensa.ts
git add -A; git -c core.autocrlf=false commit -q -m comp
( cd "$T/backend" && BASE_SHA=$B1 HEAD_SHA=$(git rev-parse HEAD) node ../scripts/lint-errores-nuevos.mjs "$BP" 2>&1 | grep -vE '^::error' | cut -c1-190 ); echo "   salida: ${PIPESTATUS[0]}"

echo "### E8 · se BORRA un archivo con errores"; reset
git rm -q $CTRL; cm e8; lint backend "$BP"

echo "### E9 · solo cambia formato (espacios) en un archivo con 219 errores"; reset
sed -i 's/^import /import /; 1s/^/\/\/ qa\n/' $CTRL; cm e9; lint backend "$BP"

echo "### E10 · frontend: archivo nuevo con un error (var)"; reset
printf 'var qaF = 1;\nexport const qaG = qaF;\n' > frontend/lib/qa-malo.ts; cm e10; lint frontend '\.(js|jsx|ts|tsx|mjs)$'
reset
