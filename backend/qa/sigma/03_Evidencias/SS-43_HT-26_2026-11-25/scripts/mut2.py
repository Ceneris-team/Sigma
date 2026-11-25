# Vulneraciones provocadas en un clon desechable: la suite HT-22 debe salir con código 1.
import io, os, subprocess, json, shutil, sys
sys.stdout.reconfigure(encoding='utf8')
S = sys.argv[1]
W = S + '/ss33/wt_mut/backend'
PG = 'C:/Program Files/PostgreSQL/18/bin/'
K = io.open(S + '/ss43/.k').read().strip()
CTL = W + '/src/modules/clientes/clientes.controller.ts'
GRD = W + '/src/common/guards/proyecto-del-programa.guard.ts'
orig = {p: io.open(p, encoding='utf8', newline='').read() for p in (CTL, GRD)}
IMP = "import { comoPlataforma } from '../../db/contexto-rls';\n"


def restaurar():
    for p, t in orig.items():
        io.open(p, 'w', encoding='utf8', newline='').write(t)


def poner(p, pares, cab=''):
    t = orig[p].replace('\r\n', '\n')
    for a, b in pares:
        assert t.count(a) == 1, (p, a, t.count(a))
        t = t.replace(a, b)
    io.open(p, 'w', encoding='utf8', newline='').write(cab + t)


def sin_guard():
    poner(GRD, [("  { controlador: 'clientes', ruta: POR_ID, param: 'id', tipo: 'cliente' },\n", '')])


def plataforma(viejo):
    poner(CTL, [(f'return {viejo};', f"return comoPlataforma('qa', () => {viejo});")], IMP)


def lectura():
    sin_guard()
    plataforma('this.clientesService.obtenerPorId(id)')


def modifica():
    sin_guard()
    plataforma('this.clientesService.actualizar(id, dto)')


def borra():
    cab = IMP + "import { eq } from 'drizzle-orm';\nimport { db } from '../../db/client';\nimport { ajustesDescanso } from '../../db/schema';\n"
    poner(CTL, [("  @Delete(':id')\n", "  @Delete('qa-borrar/:id')\n  async qaBorrar(@Param('id', ParseUUIDPipe) id: string) {\n    await comoPlataforma('qa', () => db.delete(ajustesDescanso).where(eq(ajustesDescanso.id, id)));\n    return { ok: true };\n  }\n\n  @Delete(':id')\n")], cab)


def nuevo():
    poner(CTL, [("  @Get(':id')\n", "  @Get('qa-nuevo/:id')\n  async qaNuevo(@Param('id', ParseUUIDPipe) id: string) {\n    return comoPlataforma('qa', () => this.clientesService.obtenerPorId(id));\n  }\n\n  @Get(':id')\n")], IMP)


def crea():
    cab = IMP + "import { IsString, IsUUID } from 'class-validator';\nimport { db } from '../../db/client';\nimport { clientes } from '../../db/schema';\nclass QaCrearDto {\n  @IsUUID('all') programaId!: string;\n  @IsString() razonSocial!: string;\n}\n"
    poner(CTL, [("  @Get(':id')\n", "  @Post('qa-crear')\n  async qaCrear(@Body() dto: QaCrearDto) {\n    await comoPlataforma('qa', () => db.insert(clientes).values({ razonSocial: dto.razonSocial, programaId: dto.programaId }));\n    return { ok: true };\n  }\n\n  @Get(':id')\n")], cab)


C, A = '--filtro=clientes', '--filtro=ajustes-descanso'
CASOS = [
    ('N0', 'Control: sin vulnerar nada', None, None, C, 0),
    ('N1', 'Solo se apaga RLS en clientes: el guard por id sigue protegiendo', 'ALTER TABLE clientes DISABLE ROW LEVEL SECURITY', None, C, 0),
    ('N2', 'Lectura: GET /clientes/:id sin el guard y con rol de plataforma', None, lectura, C, 1),
    ('N3', 'Modificación: PATCH /clientes/:id sin el guard y con rol de plataforma', None, modifica, C, 1),
    ('N4', 'Eliminación: un endpoint borra por id con rol de plataforma', None, borra, C, 1),
    ('N5', 'Endpoint nuevo sin protección: entra solo al inventario', None, nuevo, C, 1),
    ('N6', 'Creación: un endpoint crea en el programa que manda el cuerpo', None, crea, C, 1),
    ('N7', 'RLS apagada donde el código no filtra (ajustes_descanso y personal)', 'ALTER TABLE ajustes_descanso DISABLE ROW LEVEL SECURITY; ALTER TABLE personal DISABLE ROW LEVEL SECURITY', None, A, 1),
    ('N8', 'La aplicación conecta con un rol que elude RLS', 'ALTER ROLE sigma_app BYPASSRLS', None, A, 1),
]
res = []
try:
    for cid, desc, q, cambio, filtro, espera in CASOS:
        restaurar()
        if cambio:
            cambio()
        bd = f'sigma_mutc_{cid.lower()}_test'
        env = dict(os.environ, NODE_ENV='test', TZ='America/Lima', JWT_SECRET='qa-solo-pruebas', SIGMA_APP_DB_PASSWORD=K, DATABASE_URL=f'postgres://qa@localhost:5436/{bd}', DATABASE_URL_ADMIN=f'postgres://qa@localhost:5436/{bd}')
        subprocess.run([PG + 'createdb.exe', '-h', 'localhost', '-p', '5436', '-U', 'qa', bd], capture_output=True)
        for c in ('db:migrate', 'db:rol-app'):
            r = subprocess.run(f'npm run -s {c}', shell=True, cwd=W, env=env, capture_output=True)
            assert r.returncode == 0, (cid, c, r.stderr[-300:])
        if q:
            subprocess.run([PG + 'psql.exe', '-h', 'localhost', '-p', '5436', '-U', 'qa', '-d', bd, '-qc', q], check=True)
        shutil.rmtree(W + '/reportes/ht22', ignore_errors=True)
        r = subprocess.run('npm run -s test:ht22 -- ' + filtro, shell=True, cwd=W, env=env, capture_output=True, text=True, encoding='utf8', errors='replace')
        io.open(f'{S}/ss43/logs/mut_{cid}.txt', 'w', encoding='utf8').write(r.stdout[-5000:] + r.stderr[-3000:])
        rep = W + '/reportes/ht22/resultados.json'
        d = json.load(io.open(rep, encoding='utf8')) if os.path.exists(rep) else {'resultados': []}
        fug = [f"{x['firma']} ({x['veredicto']})" for x in d['resultados'] if x['veredicto'] != 'AISLADO']
        if os.path.exists(rep):
            shutil.copytree(W + '/reportes/ht22', f'{S}/ss43/rep/{cid}', dirs_exist_ok=True)
        ok = r.returncode == espera and bool(fug) == bool(espera)
        res.append(dict(id=cid, desc=desc, rc=r.returncode, fugas=fug, intentos=len(d['resultados']), ok=ok, espera=espera))
        print('OK ' if ok else 'MAL', cid, desc, '| rc', r.returncode, '| intentos', len(d['resultados']), '| fugas', fug, flush=True)
finally:
    restaurar()
    subprocess.run([PG + 'psql.exe', '-h', 'localhost', '-p', '5436', '-U', 'qa', '-d', 'postgres', '-qc', 'ALTER ROLE sigma_app NOBYPASSRLS'])
io.open(S + '/ss43/mut.json', 'w', encoding='utf8').write(json.dumps(res, ensure_ascii=False, indent=1))
