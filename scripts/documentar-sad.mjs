import { readFileSync, writeFileSync, existsSync, mkdirSync, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve, relative, dirname, extname, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const version = args.includes('--version') ? args[args.indexOf('--version') + 1] : '1.0';
if (!/^\d+\.\d+$/.test(version)) throw Error('Versión inválida.');
const sad = 'docs/arquitectura/SIGMA_SAD_v' + version + '.md';
const evidencia = 'docs/arquitectura/SIGMA_EvidenciaSAD_v' + version + '.json';
const validacion = 'docs/arquitectura/SIGMA_ValidacionSAD_v' + version + '.json';
const leer = p => readFileSync(resolve(raiz, p), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const hash = datos => createHash('sha256').update(datos).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8' }).trim();
const escribirJson = (p, v) => writeFileSync(resolve(raiz, p), JSON.stringify(v, null, 2) + '\n');
const relativo = p => relative(raiz, p).split(sep).join('/');
const referencias = texto => [...texto.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)]
  .map(m => m[1].replace(/^<|>$/g, '').split('#')[0]).filter(p => p && !/^[a-z]+:/i.test(p));
const extensiones = new Set(['.md', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.sql', '.yaml', '.yml']);
const permitida = p => !p.split('/').some(s => s === '..' || s === '.git' || s === '.aws' || s.startsWith('.env'))
  && extensiones.has(extname(p)) && !p.includes('/node_modules/');
const inicios = [
  sad, 'docs/01_Plantillas_y_Estandares/SIGMA_PlantillaSAD_v1.0.md',
  'README.md', 'compose.yaml', 'backend/Dockerfile', 'frontend/Dockerfile',
  'backend/package.json', 'backend/package-lock.json', 'frontend/package.json', 'frontend/package-lock.json',
  'backend/src/app.module.ts', 'backend/src/main.ts', 'backend/src/arranque.ts',
  'backend/src/db/client.ts', 'backend/src/db/drizzle.module.ts', 'backend/src/db/pools-rls.ts',
  'backend/src/db/contexto-rls.ts', 'backend/src/db/tenant-manifest.ts', 'backend/src/db/migraciones.ts',
  'backend/src/db/schema/auth.ts', 'backend/src/db/schema/roles-tenant.ts',
  'backend/src/db/schema/organizaciones.ts', 'backend/src/db/schema/configuracion.ts',
  'backend/src/db/schema/proyectos.ts', 'backend/src/db/schema/monitoreo.ts',
  'backend/src/config/validar-entorno.ts', 'backend/src/config/cargar-secretos.ts',
  'backend/src/common/guards/modulo-activo.guard.ts', 'backend/src/common/guards/permisos.guard.ts',
  'backend/src/modules/auth/strategies/jwt.strategy.ts', 'backend/src/modules/auth/auth.service.ts',
  'backend/src/modules/configuracion-espacio/modulos-activos.service.ts',
  'backend/src/modules/configuracion-espacio/politica-modulos.ts',
  'backend/src/modules/roles-tenant/roles-tenant.service.ts', 'backend/src/modules/roles-tenant/rol-tenant-sesion.ts',
  'backend/src/modules/roles-tenant/rol-tenant-permisos.guard.ts',
  'backend/src/modules/cola-trabajos/cola-trabajos.service.ts',
  'backend/src/modules/cola-trabajos/motor-bullmq.ts',
  'backend/src/modules/cadenas-custodia/integridad-pdf.ts', 'backend/drizzle/0143_roles_tenant.sql',
  'frontend/next.config.ts', 'frontend/proxy.ts', 'frontend/public/sw.js',
  'frontend/modules/espacios/useEspacioActivo.ts',
  '.github/workflows/ci.yml', '.github/workflows/containers.yml',
  'docs/README.md', 'docs/arquitectura/README.md', 'scripts/documentar-sad.mjs',
];
function recopilar() {
  const archivos = new Set(inicios);
  const pendientes = [...archivos];
  for (let i = 0; i < pendientes.length; i++) {
    const p = pendientes[i];
    if (!existsSync(resolve(raiz, p))) throw Error('Falta fuente: ' + p);
    if (extname(p) !== '.md') continue;
    for (const enlace of referencias(leer(p))) {
      const ruta = relativo(resolve(raiz, dirname(p), enlace));
      if ([evidencia, validacion].includes(ruta) || !permitida(ruta) || archivos.has(ruta)) continue;
      if (!existsSync(resolve(raiz, ruta))) continue; // fuente histórica fuera del paquete: no inferir existencia
      archivos.add(ruta); pendientes.push(ruta);
    }
  }
  return [...archivos].sort();
}
function comprobarDocumento() {
  const texto = leer(sad);
  const secciones = [...texto.matchAll(/^## (\d+)\. (.+)$/gm)].map(m => ({ numero: Number(m[1]), titulo: m[2] }));
  const errores = [];
  if (secciones.length !== 10 || secciones.some((s, i) => s.numero !== i + 1)) errores.push('Se requieren diez secciones en orden.');
  const diagramas = [...texto.matchAll(/```mermaid\n([\s\S]*?)```/g)].map(m => m[1]);
  if (diagramas.length !== 5) errores.push('Se esperan cinco diagramas de las vistas.');
  for (const enlace of referencias(texto)) {
    if (!existsSync(resolve(raiz, dirname(sad), enlace))) errores.push('Enlace local sin destino: ' + enlace);
  }
  for (const fragmento of ['RPO ≤900 s', 'RTO ≤14400 s', 'CA1:', 'CA2:', 'CA3:', 'CA4:', 'CA5:']) {
    if (!texto.includes(fragmento)) errores.push('Falta referencia de calidad/criterio: ' + fragmento);
  }
  const dependencias = [];
  for (const [carpeta, nombres] of [
    ['backend', ['@nestjs/core','drizzle-orm','postgres','pg','bullmq','ioredis','exceljs','pdfkit','pdf-lib','sharp','jest']],
    ['frontend', ['next','react','typescript','tailwindcss','echarts','pdfjs-dist']],
  ]) {
    const paquete = JSON.parse(leer(carpeta + '/package.json'));
    const lock = JSON.parse(leer(carpeta + '/package-lock.json'));
    for (const nombre of nombres) {
      const resuelta = lock.packages['node_modules/' + nombre]?.version;
      if (!resuelta || !texto.includes(resuelta)) errores.push('Versión resuelta no reflejada: ' + carpeta + '/' + nombre);
      dependencias.push({ carpeta, nombre, declarada: paquete.dependencies?.[nombre] ?? paquete.devDependencies?.[nombre], resuelta });
    }
  }
  return { secciones, diagramas: diagramas.length, dependencias, errores };
}
const modo = args.includes('--emitir') ? 'emitir' : args.includes('--verificar') ? 'verificar' : null;
if (!modo) throw Error('Uso: node scripts/documentar-sad.mjs --emitir|--verificar [--version 1.0]');
if (modo === 'emitir') {
  const fuentes = recopilar();
  const commit = git('rev-parse', 'HEAD');
  const versionadas = new Set(git('ls-files', '--', ...fuentes).split(/\r?\n/));
  const modificadas = new Set(git('diff', '--name-only', 'HEAD', '--', ...fuentes).split(/\r?\n/));
  escribirJson(evidencia, {
    proyecto: 'SIGMA', version, fecha: '2026-11-23', generadoEn: new Date().toISOString(), commit,
    alcance: 'Commit más árbol de trabajo; no acredita despliegue ni pruebas de negocio.',
    nodeEjecutor: process.version,
    fuentes: fuentes.map(ruta => ({ ruta, sha256: hash(readFileSync(resolve(raiz, ruta))),
      estado: !versionadas.has(ruta) ? 'no_versionada' : modificadas.has(ruta) ? 'modificada' : 'en_commit' })),
  });
  const revision = comprobarDocumento();
  if (revision.errores.length) throw Error(revision.errores.join('\n'));
  const e = JSON.parse(leer(evidencia)); e.dependencias = revision.dependencias; escribirJson(evidencia, e);
  escribirJson(validacion, {
    proyecto: 'SIGMA', version, generadoEn: new Date().toISOString(),
    resultado: 'validacion_documental_aprobada', secciones: revision.secciones, diagramas: revision.diagramas,
    tipoControl: 'Estructura, enlaces locales, versiones y huellas; no renderizado Mermaid ni pruebas operativas.',
    criteriosParciales: ['CA4: historial S1/fases/cierre final no acreditado', 'CA5: plantilla y catálogo externos no recibidos'],
  });
  // Congela los textos referenciados, sin .env, credenciales, dependencias instaladas ni datos de negocio.
  mkdirSync(resolve(raiz, 'docs/entregas'), { recursive: true });
  const salida = 'docs/entregas/SIGMA_PaqueteSAD_v' + version + '.zip';
  const require = createRequire(resolve(raiz, 'backend/package.json'));
  const archiver = require('archiver');
  const archivo = archiver('zip', { zlib: { level: 9 } });
  const flujo = createWriteStream(resolve(raiz, salida));
  const listo = new Promise((ok, no) => { flujo.on('close', ok); flujo.on('error', no); archivo.on('error', no); });
  archivo.pipe(flujo);
  const incluidos = [...fuentes, evidencia, validacion].sort();
  for (const ruta of incluidos) archivo.file(resolve(raiz, ruta), { name: ruta });
  const manifiesto = incluidos.map(ruta => hash(readFileSync(resolve(raiz, ruta))) + '  ' + ruta).join('\n') + '\n';
  archivo.append(manifiesto, { name: 'MANIFIESTO_SHA256.txt' });
  archivo.append('SIGMA SAD v' + version + '\nDocumento principal: ' + sad +
    '\nEntrega inicial para revisión; no aprobación ni evidencia de producción.\n' +
    'Se incluyen fuentes textuales de soporte, no una aplicación completa.\n' +
    'Las referencias históricas a archivos binarios o ausentes deben consultarse en el repositorio original.\n' +
    'Verificar los archivos extraídos contra MANIFIESTO_SHA256.txt.\n', { name: 'README_ENTREGA.txt' });
  await archivo.finalize(); await listo;
  writeFileSync(resolve(raiz, salida + '.sha256'), hash(readFileSync(resolve(raiz, salida))) + '  ' + salida.split('/').at(-1) + '\n');
  console.log(JSON.stringify({ documento: sad, evidencia, validacion, paquete: salida, archivos: incluidos.length, secciones: 10, diagramas: 5 }));
} else {
  const revision = comprobarDocumento();
  const e = JSON.parse(leer(evidencia));
  const errores = [...revision.errores];
  for (const f of e.fuentes) {
    if (!existsSync(resolve(raiz, f.ruta)) || hash(readFileSync(resolve(raiz, f.ruta))) !== f.sha256) errores.push('Fuente cambió desde la emisión: ' + f.ruta);
  }
  if (errores.length) throw Error(errores.join('\n'));
  console.log('SAD verificado: diez secciones, cinco diagramas, enlaces y huellas de ' + e.fuentes.length + ' fuentes.');
}

