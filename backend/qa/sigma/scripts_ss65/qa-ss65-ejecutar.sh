#!/usr/bin/env bash
# QA · SS-269 (SS-65 HT-37): reproduce la ronda 1 con las mismas versiones del CI.
#   Trivy 0.76.2 y Semgrep 1.184.0 en Docker, sobre worktrees/clones temporales.
#
#   bash qa-ss65-ejecutar.sh <repo SIGMA> <carpeta temporal> <carpeta de evidencias>
#
# No toca develop ni el checkout principal: todo ocurre en <carpeta temporal>.
set -u
REPO=$1; T=$2; EV=$3
export MSYS_NO_PATHCONV=1
win() { command -v cygpath >/dev/null && cygpath -w "$1" || echo "$1"; }
POC="$(dirname "$0")/poc"
mkdir -p "$T" "$EV"
docker volume create trivycache >/dev/null

# ── Trivy (CP-286, CP-287) ───────────────────────────────────────────────
git -C "$REPO" worktree add --detach "$T/wt-develop" origin/develop -q
git -C "$REPO" worktree add --detach "$T/wt-neg" origin/develop -q
trivy() { docker run --rm -v trivycache:/root/.cache -v "$(win "$1"):/src" -w /src aquasec/trivy:0.76.2 fs --quiet --scanners vuln "${@:2}" .; }
trivy "$T/wt-develop" --severity HIGH,CRITICAL --exit-code 0 > "$EV/cp286_high_critical.txt" 2>&1; echo "CP-286 informativo exit=$?"
trivy "$T/wt-develop" --severity CRITICAL --exit-code 1 --ignorefile .trivyignore > "$EV/cp286_gate.txt" 2>&1; echo "CP-286 gate exit=$? (esperado 0)"
mkdir -p "$T/wt-neg/qa-poc"; cp "$POC/package-lock.json" "$T/wt-neg/qa-poc/"
trivy "$T/wt-neg" --severity CRITICAL --exit-code 1 --ignorefile .trivyignore > "$EV/cp287_bloquea.txt" 2>&1; echo "CP-287 exit=$? (esperado 1)"
printf '\n# QA CP-287: aceptada solo para la prueba\nCVE-2019-10744\n' >> "$T/wt-neg/.trivyignore"
trivy "$T/wt-neg" --severity CRITICAL --exit-code 1 --ignorefile .trivyignore > "$EV/cp287_trivyignore.txt" 2>&1; echo "CP-287 ignorado exit=$? (esperado 0)"

# ── Semgrep (CP-288 a CP-290, RG-113) ───────────────────────────────────
git clone -q --no-local --single-branch -b develop "$REPO" "$T/sg"
cd "$T/sg" || exit 2
git fetch -q origin refs/remotes/origin/develop:refs/heads/dev-tip refs/remotes/origin/ss-65-sast:refs/heads/ss-65-sast
git config user.email qa@local; git config user.name QA; git config core.autocrlf false
commit() { git checkout -q -f -B "$1" "$2"; mkdir -p backend/src/qa-poc; cp "$POC/$3" backend/src/qa-poc/; git add -A; git commit -qm "QA $1"; }
commit qa-express dev-tip express-poc.ts
git checkout -q -f -B qa-existente qa-express
printf '// QA CP-289: cambio en el mismo archivo, hallazgo ya existente\n' >> backend/src/qa-poc/express-poc.ts; git commit -qam "QA CP-289"
commit qa-nest-dev dev-tip nest-poc.controller.ts
commit qa-nest-sast ss-65-sast nest-poc.controller.ts
W=$(win "$T/sg")
semgrep() { # rama base propias salida
  git checkout -q -f "$1"
  local extra=""; [ "$3" = 1 ] && extra="--config .semgrep/nestjs.yml --exclude .semgrep"
  docker run --rm -v "$W:/src" -w /src semgrep/semgrep:1.184.0 sh -c "git config --global --add safe.directory /src; semgrep scan --config p/javascript --config p/typescript --config p/nodejsscan --config p/react $extra --metrics off --sarif-output=/tmp/s.sarif --severity ERROR --error --baseline-commit $2" > "$EV/$4.txt" 2>&1
  echo "$4 exit=$?"
}
semgrep qa-express dev-tip 0 cp288_error_nuevo          # esperado 1
semgrep qa-existente qa-express 0 cp289_existente       # esperado 0
semgrep qa-nest-dev dev-tip 0 cp290_nest_develop         # DEF-34: 0 en develop
semgrep qa-nest-sast ss-65-sast 1 cp290_nest_ss65        # esperado 1
git checkout -q -f ss-65-sast
docker run --rm -v "$W:/src" -w /src semgrep/semgrep:1.184.0 semgrep --test --metrics off --config .semgrep/nestjs.yml .semgrep/nestjs.ts > "$EV/cp290_test_reglas.txt" 2>&1; echo "semgrep --test exit=$?"
git checkout -q -f dev-tip
docker run --rm -v "$W:/src" -w /src semgrep/semgrep:1.184.0 sh -c "git config --global --add safe.directory /src; semgrep scan --config p/javascript --config p/typescript --config p/nodejsscan --config p/react --metrics off" > "$EV/rg113_completo_develop.txt" 2>&1; echo "RG-113 exit=$?"
