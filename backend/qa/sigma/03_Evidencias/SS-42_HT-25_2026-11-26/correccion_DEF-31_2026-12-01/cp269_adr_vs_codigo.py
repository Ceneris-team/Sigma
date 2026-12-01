"""CP-269 · retest de DEF-31: el ADR-006 frente al código de develop (rama con la corrección)."""
import io
import re
import subprocess
import sys

RAIZ = sys.argv[1]
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf8')

adr = io.open(RAIZ + '/docs/adr/SIGMA_ADR006RLSTenant_v1.0.md', encoding='utf8').read()
res = []


def chk(id_, desc, ok, det=''):
    res.append(ok)
    print(('OK    ' if ok else 'FALLA ') + id_ + ' ' + desc + (' :: ' + det if det else ''))


print('CP-269 · ADR-006 v1.2 frente al código de develop d5a41f8e · 01/12/2026\n')

# 1. Los pasos de despliegue ya no usan db:migrate con un archivo
pasos = adr[adr.index('## Verificación y revisión'):]
con_archivo = re.findall(r'^\s*npm run db:migrate -- \S+', pasos, re.M)
chk('D-1', 'los pasos de despliegue no ejecutan «db:migrate -- <archivo>»', not con_archivo, str(con_archivo))
chk('D-2', 'los pasos usan «npm run db:migrate» sin argumento y luego db:rol-app',
    re.search(r'^\s*npm run db:migrate\s*$', pasos, re.M) and 'npm run db:rol-app' in pasos)

# 2. El runner: sin argumento ejecuta toda la cadena; con uno, solo ese archivo
runner = io.open(RAIZ + '/backend/scripts/run-migrations.ts', encoding='utf8').read()
chk('D-3', 'run-migrations.ts: con argumento filtra la cadena a ese archivo; sin argumento usa toda la CADENA_MIGRACIONES',
    'onlyFile' in runner and 'CADENA_MIGRACIONES.filter((f) => f === onlyFile' in runner and ': CADENA_MIGRACIONES;' in runner)

# 3. La cadena llega a la 0146 y las migraciones que el ADR dice que se saltaban existen
cadena = io.open(RAIZ + '/backend/src/db/migraciones.ts', encoding='utf8').read()
ultima = sorted(set(re.findall(r"'(\d{4}[a-z]?)_[^']+\.sql'", cadena)))[-1]
chk('D-4', 'la cadena llega a la 0146 y el ADR lo dice', ultima == '0146' and '0146' in pasos, ultima)
saltadas = [f'{n:04d}' for n in list(range(129, 135)) + list(range(137, 147))]
chk('D-5', 'el ADR nombra las 16 migraciones intermedias (0129–0134 y 0137–0146)', len(saltadas) == 16 and '0129 a 0134 y 0137 a 0146: 16 migraciones' in pasos)
faltan = [n for n in saltadas if not re.search(r"'" + n + r"_", cadena)]
chk('D-6', 'esas 16 migraciones están en CADENA_MIGRACIONES', not faltan, str(faltan))

# 4. Tabla de usos de plataforma
out = subprocess.run(['git', '-C', RAIZ, 'grep', '-n', 'comoPlataforma(', '--', 'backend/src'], capture_output=True, text=True, encoding='utf8').stdout
usos = [l for l in out.splitlines() if '.spec.ts' not in l and 'contexto-rls.ts' not in l]
chk('U-1', 'el código tiene 18 llamadas a comoPlataforma( (sin pruebas) y el ADR dice 18', len(usos) == 18 and 'Hay 18 llamadas' in adr, str(len(usos)))
claves = {
    'owner-plataforma.interceptor.ts': 'OwnerPlataformaInterceptor',
    'importacion.service.ts': 'cola del bump',
    'ausencias-sync.service.ts': 'ausencias/sync',
    'auth.service.ts': 'AuthService.login',
    'cadenas-custodia.service.ts': 'CadenasCustodiaService.verificarIntegridad',
    'exportacion-excel.service.ts': 'exportaciones interrumpidas',
    'notificaciones.service.ts': 'NotificacionesService.registrarRebote',
    'organizaciones.service.ts': 'OrganizacionesService',
    'programa-contexto.service.ts': 'ProgramaContextoService.recargar',
    'retencion.service.ts': 'Cron de retención',
    'rol-tenant-sesion.ts': 'resolverPerfilTenant',
    'invitaciones.service.ts': 'InvitacionesService.aceptar',
}
archivos = sorted({l.split(':')[0].split('/')[-1] for l in usos})
sin = [a for a in archivos if a not in claves or claves[a] not in adr]
chk('U-2', f'cada uno de los {len(archivos)} archivos con usos aparece en la tabla del ADR', not sin, str(sin))
nuevos = ['verificarIntegridad', 'registrarRebote', 'organizacionesActivas', 'OrganizacionesService', 'resolverPerfilTenant']
chk('U-3', 'están las categorías que QA marcó como faltantes: integridad pública, notificaciones, panel del owner y rol de la sesión',
    all(n in adr for n in nuevos))

# 5. Estado, cifras y ticket
chk('E-1', 'ya no dice «implementada en la rama jorge»', 'rama `jorge`), aplicada' not in adr.split('## Contexto')[0].replace('la rama `jorge` ya no está pendiente', '') and 'implementada en código e integrada en `develop`' in adr)
chk('E-2', 'el contexto cita 83 tablas (las cifras antiguas 69/71/73 quedan solo como históricas)', '83 tablas en una base' in adr and 'son las de su\nfecha' in adr)
chk('E-3', 'cita SS-42 / SS-267 además de SIG-845', 'SS-267' in adr and 'SS-42' in adr)
print('\n%d de %d comprobaciones correctas' % (sum(bool(x) for x in res), len(res)))
sys.exit(0 if all(res) else 1)
