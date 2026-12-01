"""SS-43 · vulneraciones provocadas (DEF-33): M1b listado, M2 alta, M3 edición de usuarios.
Cada una se aplica a una copia desechable, se corre `npm run test:ht22` y se espera salida 1."""
import io
import json
import os
import subprocess
import sys

S = sys.argv[1]  # scratchpad (con barras /)
W = S + '/ss33/wt_mut43/backend'
K = io.open(S + '/ss43/.k').read().strip()
EQ = W + '/src/modules/usuarios/equipo-trabajo.service.ts'
US = W + '/src/modules/usuarios/usuarios.service.ts'
orig = {p: io.open(p, encoding='utf8', newline='').read() for p in (EQ, US)}


def restaurar():
    for p, t in orig.items():
        io.open(p, 'w', encoding='utf8', newline='').write(t)


def poner(p, a, b):
    t = orig[p].replace('\r\n', '\n')
    assert t.count(a) >= 1, (p, a[:70])
    t = t.replace(a, b, 1)
    io.open(p, 'w', encoding='utf8', newline='').write(t)


MUT = {
    'M1b_listado': lambda: poner(
        EQ,
        ".where(programaId ? eq(usuarios.programaId, programaId) : filtroPrograma(usuarios.programaId))",
        '.where(undefined)',
    ),
    'M2_alta': lambda: poner(
        US,
        """    if (actor !== LLAMADA_INTERNA && !puedeAdministrarPrograma(actor, programa.id)) {
      throw new ForbiddenException('Solo puedes crear usuarios en tu propio proyecto.');
    }
""",
        '',
    ),
    'M3_edicion': lambda: poner(
        US,
        "const previo = await this._exigirGestionable(id, actor, tx);",
        "const previo = await this._exigirGestionable(id, { ...actor, rolNombre: ROL_OWNER } as Actor, tx);",
    ),
    'M0_sin_cambios': lambda: None,
}
env = dict(
    os.environ,
    SIGMA_APP_DB_PASSWORD=K,
    NODE_ENV='test',
    TZ='America/Lima',
    JWT_SECRET='qa-solo-pruebas',
    DATABASE_URL='postgres://qa@localhost:5436/sigma_s43m_test',
    DATABASE_URL_ADMIN='postgres://qa@localhost:5436/sigma_s43m_test',
)
res = {}
for arg in sys.argv[2:]:
    nombre, _, modo = arg.partition(':')
    restaurar()
    MUT[nombre]()
    log = S + '/ss43/logs/mut_' + arg.replace(':', '_') + '.txt'
    orden = 'npm run -s test:ht22' + (' -- --sin-rls' if modo == 'sinrls' else '')
    p = subprocess.run(orden, shell=True, cwd=W, env=env, capture_output=True, text=True, encoding='utf8', errors='replace')
    io.open(log, 'w', encoding='utf8').write(p.stdout + '\n' + p.stderr)
    fugas = [l for l in (p.stdout + p.stderr).splitlines() if l.startswith('!!')]
    res[arg] = {'salida': p.returncode, 'fugas': fugas[:6]}
    print(arg, 'salida', p.returncode, '|', (fugas[0][:230] if fugas else '(sin fugas)'), flush=True)
restaurar()
io.open(S + '/ss43/mut_resultados.json', 'w', encoding='utf8').write(json.dumps(res, indent=1, ensure_ascii=False))
