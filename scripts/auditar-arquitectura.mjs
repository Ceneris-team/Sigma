import { execFileSync } from 'node:child_process';

// Auditoría de fuentes versionadas; no conecta a bases ni lee variables de entorno.
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
const argumento = process.argv.indexOf('--ref');
const revision = argumento >= 0 ? process.argv[argumento + 1] : git('rev-parse', 'HEAD').trim();
if (!revision || !/^[a-f0-9]{7,40}$/i.test(revision)) throw new Error('Usa --ref con un SHA de commit.');
const commit = git('rev-parse', '--verify', `${revision}^{commit}`).trim();
const rutas = git('ls-tree', '-r', '--name-only', commit, 'backend/src', 'backend/drizzle').trim().split(/\r?\n/).filter(Boolean);
const leer = (ruta) => git('show', `${commit}:${ruta}`);
const lineas = (texto) => texto.split(/\r?\n/).length - (texto.endsWith('\n') ? 1 : 0);
const fuentes = rutas.filter((ruta) => /\.(ts|sql)$/.test(ruta)).map((ruta) => ({ ruta, texto: leer(ruta) }));
const servicios = fuentes.filter(({ ruta }) => ruta.endsWith('.service.ts'))
  .map(({ ruta, texto }) => ({ ruta, lineasFisicas: lineas(texto) }))
  .sort((a, b) => b.lineasFisicas - a.lineasFisicas || a.ruta.localeCompare(b.ruta));
const rls = fuentes.flatMap(({ ruta, texto }) => texto.split(/\r?\n/).flatMap((linea, i) =>
  /\b(?:CREATE\s+POLICY|(?:ENABLE|FORCE)\s+ROW\s+LEVEL\s+SECURITY)\b/i.test(linea) ? [{ ruta, linea: i + 1 }] : []));
const dependencias = JSON.parse(leer('backend/package.json')).dependencies ?? {};
const pdf = fuentes.filter(({ ruta, texto }) => !ruta.endsWith('.spec.ts') && /pdfkit/.test(texto)).map(({ ruta }) => ruta);
const adaptadores = fuentes.filter(({ ruta, texto }) => ruta.endsWith('.service.ts') && /hojaPdf\.renderizar/.test(texto)).map(({ ruta }) => ruta);
const seleccion = (patron) => Object.keys(dependencias).filter((nombre) => patron.test(nombre)).sort();
process.stdout.write(JSON.stringify({
  proyecto: 'SIGMA', versionDocumento: '1.0',
  fechaRelevamiento: new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date()), commit,
  alcance: 'Fuentes versionadas de backend/src y backend/drizzle; dependencias de backend/package.json. No acredita producción.',
  metrica: 'Líneas físicas de *.service.ts, incluidos comentarios y líneas vacías; no se cuenta un segmento vacío tras el salto final.',
  serviciosSobre4000Lineas: servicios.filter((s) => s.lineasFisicas > 4000),
  servicioAnalisisDatos: servicios.find((s) => s.ruta.endsWith('/analisis-datos.service.ts')),
  sentenciasRlsEncontradas: rls,
  dependenciasColasRedis: seleccion(/(?:bull|redis|amqplib|kafkajs|@aws-sdk\/client-sqs)/i),
  dependenciasProgramacion: seleccion(/@nestjs\/schedule/),
  dependenciasPasarela: seleccion(/(?:stripe|culqi|mercadopago|paypal|payu|niubiz|izipay)/i),
  fuentesConPdfKit: pdf,
  adaptadoresQueReutilizanHojaPdf: adaptadores,
  limites: ['Una búsqueda textual no demuestra ausencia de una integración externa.', 'Compartir PDFKit o un motor no demuestra duplicación de documentos.'],
}, null, 2) + '\n');
