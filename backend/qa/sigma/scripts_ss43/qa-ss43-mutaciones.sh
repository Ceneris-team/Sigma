#!/usr/bin/env bash
# SS-268 (SS-43 HT-26) · CA-3: cada fuga provocada debe hacer salir la suite con 1.
# Uso: qa-ss43-mutaciones.sh <copia_backend> <carpeta_evidencias>
# Se ejecuta en una COPIA temporal de qa_jorge (git worktree); nunca en el checkout.
# Requiere DATABASE_URL, DATABASE_URL_ADMIN (base *_test) y SIGMA_APP_DB_PASSWORD.
set -u
B="$1"; E="$2"; mkdir -p "$E"
SRV=src/modules/usuarios/usuarios.service.ts
CTRL=src/modules/usuarios/qa-ss43-nuevo.controller.ts
cd "$B" || exit 9

aplicar() { # nombre, archivo, buscar, reemplazar
  local n="$1" f="$2" de="$3" a="$4"
  py -I - "$f" "$de" "$a" <<'PY'
import sys
f,de,a=sys.argv[1:]
s=open(f,encoding='utf-8').read()
assert s.count(de)>=1, 'patron no encontrado: '+de
i=s.index(de); s=s[:i]+a+s[i+len(de):]
open(f,'w',encoding='utf-8').write(s)
PY
}

correr() { # nombre, filtro
  local n="$1" filtro="$2"
  git diff --no-color > "$E/$n.diff"
  local t0=$(date +%s)
  npx ts-node scripts/qa-ht22-aislamiento.ts --filtro="$filtro" --salida="$E/$n" > "$E/$n.log" 2>&1
  local rc=$?
  echo "$n exit=$rc duracion_s=$(( $(date +%s)-t0 )) $(grep -h 'Fugas:' "$E/$n.log" | tail -1)" | tee -a "$E/resumen.txt"
  git checkout -- src; rm -f "$CTRL"
}

: > "$E/resumen.txt"
echo "# Mutaciones SS-268 · copia de qa_jorge $(git rev-parse --short HEAD) · $(date -Iseconds)" >> "$E/resumen.txt"

# M0 · control: sin mutación, mismo filtro
correr M0_control '^(GET|POST|PATCH|DELETE) /usuarios'

# M1 · LECTURA: un administrador lista los usuarios de otro programa
aplicar M1 "$SRV" "if (!programaId || !puedeAdministrarPrograma(actor, programaId)) {" "if (!programaId) { // QA SS-268 M1 lectura"
correr M1_lectura '^GET /usuarios'

# M2 · CREACIÓN: un administrador crea usuarios en otro programa
aplicar M2 "$SRV" "if (actor !== LLAMADA_INTERNA && !puedeAdministrarPrograma(actor, programa.id)) {" "if (false) { // QA SS-268 M2 creacion"
correr M2_creacion '^POST /usuarios'

# M3 · MODIFICACIÓN: actualizar no comprueba el programa del usuario
aplicar M3 "$SRV" "const previo = await this._exigirGestionable(id, actor, tx);
      if (maestro" "const previo = await this._exigirGestionable(id, { ...actor, rolNombre: ROL_OWNER } as any, tx); // QA SS-268 M3 modificacion
      if (maestro"
correr M3_modificacion '^PATCH /usuarios/:id$'

# M4 · ELIMINACIÓN: eliminar no comprueba el programa del usuario
aplicar M4 "$SRV" "const previo = await this._exigirGestionable(id, actor, tx);
      if (previo.programaId && ROLES_MAESTROS" "const previo = await this._exigirGestionable(id, { ...actor, rolNombre: ROL_OWNER } as any, tx); // QA SS-268 M4 eliminacion
      if (previo.programaId && ROLES_MAESTROS"
correr M4_eliminacion '^DELETE /usuarios/:id$'

echo "fin $(date -Iseconds)" >> "$E/resumen.txt"
