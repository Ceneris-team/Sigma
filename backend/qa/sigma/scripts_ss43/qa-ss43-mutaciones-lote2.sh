#!/usr/bin/env bash
# SS-268 · CA-3 lote 2: fugas en endpoints que la suite sí alcanza, sobre usuarios (tabla sin RLS).
# Uso: qa-ss43-mutaciones-lote2.sh <copia_backend> <carpeta_evidencias>  (mismas variables que el lote 1)
set -u
B="$1"; E="$2"; mkdir -p "$E"; cd "$B" || exit 9
SRV=src/modules/usuarios/equipo-trabajo.service.ts
aplicar() { py -I - "$1" "$2" "$3" <<'PY'
import sys
f,de,a=sys.argv[1:]
s=open(f,encoding='utf-8').read(); assert de in s, 'patron no encontrado: '+de
open(f,'w',encoding='utf-8').write(s.replace(de,a,1))
PY
}
correr() { git diff --no-color > "$E/$1.diff"; local t0=$(date +%s)
  npx ts-node scripts/qa-ht22-aislamiento.ts --filtro="$2" --salida="$E/$1" > "$E/$1.log" 2>&1; local rc=$?
  echo "$1 exit=$rc duracion_s=$(( $(date +%s)-t0 )) $(grep -h 'Fugas:' "$E/$1.log" | tail -1)" | tee -a "$E/resumen.txt"; git checkout -- src; }
if [ "${LOTE:-2}" = "2" ]; then
echo "# Lote 2 · copia de qa_jorge $(git rev-parse --short HEAD) · $(date -Iseconds)" >> "$E/resumen.txt"
# M1b · LECTURA: el listado del equipo devuelve los usuarios de todos los programas
aplicar "$SRV" ".where(programaId ? eq(usuarios.programaId, programaId) : filtroPrograma(usuarios.programaId))" ".where(undefined) // QA SS-268 M1b lectura"
correr M1b_lectura_listado '^GET /equipo-trabajo$'
# M3b · MODIFICACIÓN: cambiarHibrido no exige que el usuario sea del programa (la de SIG-273)
aplicar "$SRV" "const integranteDelPrograma = and(eq(usuarios.id, id), filtroPrograma(usuarios.programaId));" "const integranteDelPrograma = eq(usuarios.id, id); // QA SS-268 M3b modificacion"
correr M3b_modificacion_hibrido '^PATCH /equipo-trabajo/:id/hibrido$'
echo "fin lote 2 $(date -Iseconds)" >> "$E/resumen.txt"
fi

# ── CP-273 (lote 3): un endpoint NUEVO, con fuga de lectura, debe entrar solo al inventario y detectarse.
# Uso: LOTE=3 bash qa-ss43-mutaciones-lote2.sh <copia_backend> <carpeta>  (ejecuta solo este bloque)
if [ "${LOTE:-2}" = "3" ]; then
CTRL=src/modules/usuarios/equipo-trabajo.controller.ts
echo "# Lote 3 · CP-273 endpoint nuevo · $(date -Iseconds)" >> "$E/resumen.txt"
aplicar "$CTRL" "  /** GET /equipo-trabajo?programa=<código> — sin \`programa\` lista todo el padrón. */" "  /** QA SS-268 CP-273: endpoint nuevo con fuga de lectura (sin filtro de programa). */
  @Get('qa-ss43-nuevo/:id')
  qaSs43Nuevo(@Param('id', ParseUUIDPipe) id: string) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { usuarios } = require('../../db/schema/auth');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { eq } = require('drizzle-orm');
    return (this.equipoTrabajoService as any).db.select({ id: usuarios.id, email: usuarios.email, programaId: usuarios.programaId }).from(usuarios).where(eq(usuarios.id, id));
  }

  /** GET /equipo-trabajo?programa=<código> — sin \`programa\` lista todo el padrón. */"
correr CP273_endpoint_nuevo '^GET /equipo-trabajo/qa-ss43-nuevo'
grep -h "endpoints registrados" "$E/CP273_endpoint_nuevo.log" | tee -a "$E/resumen.txt"
echo "fin lote 3 $(date -Iseconds)" >> "$E/resumen.txt"
fi
