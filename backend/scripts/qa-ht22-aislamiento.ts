/**
 * HT-22 · Pruebas automáticas de aislamiento entre tenants.
 *
 *   SIG-270  inventario de los endpoints registrados + dos tenants con datos
 *   SIG-271  lecturas y escrituras cruzadas sobre cada endpoint
 *
 *   npm run test:ht22                        # inventario + ataque completo
 *   npm run test:ht22 -- --solo-inventario   # solo SIG-270
 *   npm run test:ht22 -- --filtro=proyectos  # solo las firmas que casen
 *   npm run test:ht22 -- --sin-rls           # la app conecta como dueño (ver abajo)
 *
 * BASE DESECHABLE. La suite escribe: siembra dos tenants, concede todos los
 * permisos a `administrador` y lanza cada POST/PATCH/DELETE del API. Se niega
 * a correr si el nombre de la base no contiene «test» (HT22_PERMITIR_BASE=1
 * para saltarse esa comprobación a sabiendas). Preparación, igual que el CI:
 *
 *   npx drizzle-kit push --force
 *   npx ts-node scripts/ci-preparar-base.ts
 *   npm run db:migrate -- 0127_rls_tenant.sql
 *   npm run db:migrate -- 0128_rol_aplicacion_rls.sql
 *   npm run db:rol-app
 *
 * Conexiones:
 *   - dueño (siembra y vigilancia, sin RLS): HT22_ADMIN_DATABASE_URL,
 *     DATABASE_URL_ADMIN o DATABASE_URL.
 *   - aplicación: HT22_APP_DATABASE_URL, o la del dueño con el usuario
 *     sigma_app y SIGMA_APP_DB_PASSWORD: como en producción después de HT-21,
 *     con RLS. Con --sin-rls la app usa la del dueño y el aislamiento depende
 *     solo del código (filtros, guards); sirve para ver qué taparía la RLS.
 *
 * Sale con código 1 si hay alguna fuga. Deja en reportes/ht22/:
 *   inventario-endpoints.json   el inventario de SIG-270
 *   resultados.json             cada intento con su veredicto
 *   resumen.md                  tabla legible para la evidencia
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { endpointsSinCobertura, verificarClasificador } from './ht22/cobertura';

const RAIZ = resolve(__dirname, '..');
const args = process.argv.slice(2);
const opcion = (n: string) =>
  args.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
const valorOpcion = (n: string) => opcion(n)?.split('=').slice(1).join('=');

function conexiones() {
  dotenv.config({ path: join(RAIZ, '.env'), quiet: true });
  const admin =
    process.env.HT22_ADMIN_DATABASE_URL ||
    process.env.DATABASE_URL_ADMIN ||
    process.env.DATABASE_URL;
  if (!admin)
    throw new Error(
      'Falta la URL de la base (HT22_ADMIN_DATABASE_URL o DATABASE_URL).',
    );
  const base = new URL(admin).pathname.slice(1);
  if (!/test/i.test(base) && process.env.HT22_PERMITIR_BASE !== '1')
    throw new Error(
      `La base «${base}» no parece de prueba y esta suite escribe en ella. Usa una base con «test» en el nombre o HT22_PERMITIR_BASE=1.`,
    );
  let app = process.env.HT22_APP_DATABASE_URL;
  let modo: 'rls' | 'sin-rls' = 'rls';
  if (opcion('sin-rls')) {
    app = admin;
    modo = 'sin-rls';
  } else if (!app) {
    const clave = process.env.SIGMA_APP_DB_PASSWORD;
    if (!clave)
      throw new Error(
        'Falta HT22_APP_DATABASE_URL o SIGMA_APP_DB_PASSWORD (npm run db:rol-app), o usa --sin-rls.',
      );
    const u = new URL(admin);
    u.username = 'sigma_app';
    u.password = encodeURIComponent(clave);
    app = u.toString();
  }
  return { admin, app, modo, base };
}

/** Entorno de la app: sin correo, sin IA ni Ceneris reales, sin límite de logins. */
function fijarEntorno(urlApp: string, urlAdmin: string) {
  Object.assign(process.env, {
    DATABASE_URL: urlApp,
    DATABASE_URL_ADMIN: urlAdmin,
    NODE_ENV: 'test',
    TZ: 'America/Lima',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_USER: '',
    SMTP_PASS: '',
    ALERT_EMAIL_TO: '',
    CENERIS_DB_URL: '',
    GEMINI_API_KEY: '',
    GROQ_API_KEY: '',
    ANTHROPIC_API_KEY: '',
    REDIS_URL: '',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    LOGIN_LIMITE_IP: '0',
    AWS_SECRET_ID: '',
  });
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
    process.env.JWT_SECRET = 'ht22-solo-pruebas-de-aislamiento-entre-tenants';
}

async function verificarRlsActivo(urlApp: string): Promise<void> {
  const sql = postgres(urlApp, { max: 1 });
  try {
    const [rol] = await sql<{ nombre: string; rls: boolean }[]>`
      SELECT current_user AS nombre, row_security_active('public.proyectos'::regclass) AS rls
    `;
    if (!rol.rls)
      throw new Error(
        `RLS no se aplica al rol «${rol.nombre}». Revisa la conexión de la aplicación.`,
      );
  } finally {
    await sql.end();
  }
}

async function archivosDePrueba() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ExcelJS = require('exceljs') as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('HT22A').addRow(['HT22A', 1, '2026-11-12']);
  const xlsx = Buffer.from(await wb.xlsx.writeBuffer());
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF',
  );
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  return { xlsx, pdf, png };
}

const ORDEN: Record<string, number> = {
  GET: 0,
  POST: 1,
  PUT: 2,
  PATCH: 3,
  DELETE: 4,
};

async function main() {
  // SS-43 (CP-276): antes de tocar la base, el clasificador de cobertura se
  // comprueba con casos sintéticos (500/500, 403/403, 502/sin respuesta…).
  const fallosClasificador = verificarClasificador();
  if (fallosClasificador.length) {
    console.error(
      'CLASIFICADOR DE COBERTURA INCORRECTO:\n' +
        fallosClasificador.map((f) => `  - ${f}`).join('\n'),
    );
    process.exit(2);
  }
  console.log(
    'Clasificador de cobertura: 15 estados y 5 endpoints sintéticos correctos (5xx, 429 y sin respuesta = no llega al servicio).',
  );
  if (opcion('solo-clasificador')) return;

  const { admin: urlAdmin, app: urlApp, modo, base } = conexiones();
  if (modo === 'rls') await verificarRlsActivo(urlApp);
  fijarEntorno(urlApp, urlAdmin);
  const salida = resolve(RAIZ, valorOpcion('salida') ?? 'reportes/ht22');
  mkdirSync(salida, { recursive: true });
  const filtro = valorOpcion('filtro')
    ? new RegExp(valorOpcion('filtro')!, 'i')
    : null;

  // Los archivos que suben los endpoints caen en ./uploads y ./storage del
  // directorio actual: se trabaja en uno temporal para no ensuciar el repo.
  process.chdir(mkdtempSync(join(tmpdir(), 'sigma-ht22-')));

  /* eslint-disable @typescript-eslint/no-require-imports -- después de fijar el entorno: db/client lee DATABASE_URL al importarse */
  const { arrancarApp } =
    require('./ht22/arrancar-app') as typeof import('./ht22/arrancar-app');
  const inv =
    require('./ht22/inventario-endpoints') as typeof import('./ht22/inventario-endpoints');
  const datos =
    require('./ht22/datos-tenants') as typeof import('./ht22/datos-tenants');
  const { Valores } =
    require('./ht22/valores') as typeof import('./ht22/valores');
  const { EXCEPCIONES } =
    require('./ht22/fixtures') as typeof import('./ht22/fixtures');
  const { Vigilancia } =
    require('./ht22/vigilancia') as typeof import('./ht22/vigilancia');
  const { MotorCruzado } =
    require('./ht22/intentos-cruzados') as typeof import('./ht22/intentos-cruzados');
  const { ModulosActivosService } =
    require('../src/modules/configuracion-espacio/modulos-activos.service') as typeof import('../src/modules/configuracion-espacio/modulos-activos.service');
  /* eslint-enable @typescript-eslint/no-require-imports */

  const sql = postgres(urlAdmin, { max: 2, onnotice: () => {} });
  const app = await arrancarApp();
  try {
    // ── SIG-270 · inventario ────────────────────────────────────────────
    const endpoints = inv.inventariarEndpoints(app);
    const fuera = inv.rutasFueraDeControladores(app, endpoints);
    const modulos = [
      ...new Set(endpoints.flatMap((e) => e.modulos ?? [])),
    ].sort();
    const permisos = [
      ...new Set(
        endpoints.map((e) => e.permiso).filter((p): p is string => !!p),
      ),
    ].sort();
    const siembra = await datos.sembrarDosTenants(sql, modulos, permisos);
    app.get(ModulosActivosService, { strict: false }).invalidar();
    const inventario = {
      generado: new Date().toISOString(),
      base,
      total: endpoints.length,
      porMetodo: Object.fromEntries(
        Object.keys(ORDEN).map((m) => [
          m,
          endpoints.filter((e) => e.metodo === m).length,
        ]),
      ),
      rutasFueraDeControladores: fuera,
      tenants: {
        A: {
          id: datos.TENANT_A.id,
          codigo: datos.TENANT_A.codigo,
          usuario: datos.TENANT_A.usuario.email,
        },
        B: {
          id: datos.TENANT_B.id,
          codigo: datos.TENANT_B.codigo,
          usuario: datos.TENANT_B.usuario.email,
        },
      },
      tablasSembradas: siembra.tablas.length,
      tablasConTenant: siembra.catalogo.tablas.length,
      tablasOmitidas: siembra.omitidas,
      endpoints: endpoints.map((e) => ({
        firma: `${e.metodo} ${e.ruta}`,
        controlador: `${e.controlador}.${e.manejador}`,
        parametros: e.parametros,
        query: e.query.map((c) => c.nombre),
        cuerpo: e.cuerpo.map((c) => c.nombre),
        archivo: e.archivo,
        publico: e.publico,
        roles: e.roles,
        permiso: e.permiso,
        modulos: e.modulos,
      })),
    };
    writeFileSync(
      join(salida, 'inventario-endpoints.json'),
      JSON.stringify(inventario, null, 2),
    );
    console.log(
      `SIG-270: ${endpoints.length} endpoints registrados (${fuera.length} fuera de controladores); ` +
        `${siembra.tablas.length}/${siembra.catalogo.tablas.length} tablas con tenant sembradas para A y B.`,
    );
    for (const [t, m] of Object.entries(siembra.omitidas))
      console.log(`  sin datos: ${t} — ${m}`);
    if (fuera.length)
      console.log(`  rutas fuera de controladores: ${fuera.join(', ')}`);
    // SS-43 (DEF-32): si alguna tabla con tenant no tiene datos de A y de B, sus
    // endpoints saldrían «AISLADO» sin nada que comparar. Es un fallo, no un aviso.
    const huecosSiembra = siembra.catalogo.tablas.filter(
      (t) => !siembra.tablas.includes(t) && !datos.SIEMBRA_JUSTIFICADA[t],
    );
    if (huecosSiembra.length) {
      console.error(
        `SIEMBRA INCOMPLETA: ${huecosSiembra.length} tablas con tenant sin filas de A y de B (${huecosSiembra.join(', ')}). ` +
          'Corrige scripts/ht22/datos-tenants.ts (valores que cumplan los CHECK, tablas globales de las FK) o justifícalo en SIEMBRA_JUSTIFICADA.',
      );
      return 2;
    }
    if (opcion('solo-inventario'))
      return !endpoints.length || fuera.length ? 2 : 0;

    // ── SIG-271 · intentos cruzados ─────────────────────────────────────
    const valores = await Valores.cargar(sql, siembra.catalogo);
    const vigilancia = new Vigilancia(sql, siembra.tablas);
    const servidor = app.getHttpServer();
    const supertest = (await import('supertest')).default;
    // --autoprueba: ataca el owner, que por diseño entra en B con X-Programa.
    // La corrida DEBE terminar con fugas; si no, el oráculo no detecta nada.
    const autoprueba = !!opcion('autoprueba');
    const login = async (rol: string) => {
      const atacante = autoprueba
        ? datos.OWNER_AUTOPRUEBA
        : datos.usuarioDeRol(rol);
      const r = await supertest(servidor)
        .post('/auth/login')
        .send({ email: atacante.email, password: atacante.password });
      const cookies = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
      const token = cookies.find((c) => c.startsWith('sigma_token='));
      if (r.status >= 300 || !token)
        throw new Error(
          `No se pudo iniciar sesión como ${atacante.email}: ${r.status} ${JSON.stringify(r.body)}`,
        );
      return cookies.map((c) => c.split(';')[0]).join('; ');
    };
    const motor = new MotorCruzado({
      servidor,
      valores,
      vigilancia,
      tablas: siembra.tablas,
      login,
      resembrar: async () => {
        await datos.sembrarDosTenants(sql, modulos, permisos);
        app.get(ModulosActivosService, { strict: false }).invalidar();
      },
      archivos: await archivosDePrueba(),
      log: (l) => console.log(l),
    });
    await motor.iniciar();

    const aProbar = endpoints
      .filter((e) => !filtro || filtro.test(`${e.metodo} ${e.ruta}`))
      .sort(
        (a, b) =>
          ORDEN[a.metodo] - ORDEN[b.metodo] || a.ruta.localeCompare(b.ruta),
      );
    const resultados: Awaited<ReturnType<typeof motor.probar>> = [];
    let i = 0;
    for (const e of aProbar) {
      i++;
      const rs = await motor.probar(e);
      resultados.push(...rs);
      for (const r of rs) {
        const marca = r.veredicto === 'AISLADO' ? 'ok ' : '!! ';
        if (r.veredicto !== 'AISLADO' || process.env.HT22_VERBOSO)
          console.log(
            `${marca}[${i}/${aProbar.length}] ${r.firma} (${r.variante}, ${r.rol}) B=${r.estadoB} ctrl=${r.estadoControl} A=${r.estadoPropio ?? '-'}${r.propioVeDatos ? '+datos' : ''} ${r.veredicto} ${r.motivo}`,
          );
      }
    }

    const fugas = resultados.filter((r) => r.veredicto !== 'AISLADO');
    const firmasProbadas = new Set(resultados.map((r) => r.firma));
    const rutasSinPrueba = aProbar
      .map((e) => `${e.metodo} ${e.ruta}`)
      .filter((firma) => !firmasProbadas.has(firma));
    const llegaron = new Set(
      resultados.filter((r) => r.llegoAlServicio).map((r) => r.firma),
    );
    // SS-43 (DEF-33): un endpoint cuya petición propia Y la de ataque no llegan al
    // servicio (validación, permisos, límite, error 5xx o sin respuesta) no se
    // probó. Solo se admite si está en EXCEPCIONES con su motivo.
    const sinCobertura = endpointsSinCobertura(resultados);
    const sinCoberturaJustificada = sinCobertura.filter((f) => EXCEPCIONES[f]);
    const sinCoberturaInjustificada = sinCobertura.filter(
      (f) => !EXCEPCIONES[f],
    );
    const porEstado: Record<string, number> = {};
    for (const r of resultados)
      porEstado[r.estadoB] = (porEstado[r.estadoB] ?? 0) + 1;
    const resumen = {
      generado: new Date().toISOString(),
      modo: autoprueba ? `${modo} · AUTOPRUEBA (ataca el owner)` : modo,
      base,
      endpointsInventariados: endpoints.length,
      endpointsProbados: firmasProbadas.size,
      rutasFueraDeControladores: fuera,
      rutasSinPrueba,
      intentos: resultados.length,
      intentosLectura: resultados.filter((r) => r.firma.startsWith('GET'))
        .length,
      intentosEscritura: resultados.filter((r) => !r.firma.startsWith('GET'))
        .length,
      endpointsQueLlegaronAlServicio: llegaron.size,
      endpointsSinCoberturaJustificados: sinCoberturaJustificada.length,
      endpointsSinCoberturaInjustificados: sinCoberturaInjustificada,
      estadosConB: porEstado,
      fugas: fugas.length,
      // Control positivo: endpoints donde A recibió 2xx con sus propios datos.
      endpointsDondeAVeSusDatos: new Set(
        resultados.filter((r) => r.propioVeDatos).map((r) => r.firma),
      ).size,
      endpointsDondeAResponde2xx: new Set(
        resultados
          .filter(
            (r) => (r.estadoPropio ?? 0) >= 200 && (r.estadoPropio ?? 0) < 300,
          )
          .map((r) => r.firma),
      ).size,
    };
    writeFileSync(
      join(salida, 'resultados.json'),
      JSON.stringify({ resumen, resultados }, null, 2),
    );
    writeFileSync(join(salida, 'resumen.md'), resumenMd(resumen, resultados));
    console.log(
      `\nSIG-271 (${modo}): ${resumen.endpointsProbados}/${endpoints.length} endpoints, ${resultados.length} intentos ` +
        `(${resumen.intentosLectura} lecturas, ${resumen.intentosEscritura} escrituras); ` +
        `${llegaron.size} endpoints pasaron validación y permisos. Fugas: ${fugas.length}.`,
    );
    console.log(`Evidencias en ${salida}`);
    if (!aProbar.length || fuera.length || rutasSinPrueba.length) {
      console.error(
        'Cobertura incompleta: faltan resultados para rutas registradas.',
      );
      return 2;
    }
    if (!autoprueba && !fugas.length && sinCoberturaInjustificada.length) {
      console.error(
        `COBERTURA INCOMPLETA: ${sinCoberturaInjustificada.length} endpoints no llegan al servicio ni con los recursos de A (400/401/403/422/429, 5xx o sin respuesta) y no están en EXCEPCIONES:\n` +
          sinCoberturaInjustificada.map((f) => `  - ${f}`).join('\n') +
          '\nAgrega su fixture en scripts/ht22/fixtures.ts o justifícalo en EXCEPCIONES.',
      );
      return 2;
    }
    if (autoprueba) {
      // Al revés que la corrida normal: aquí lo esperado es encontrar fugas.
      console.log(
        fugas.length
          ? 'AUTOPRUEBA OK: el oráculo detecta el acceso del owner a B.'
          : 'AUTOPRUEBA FALLIDA: el owner leyó B y la suite no lo vio.',
      );
      return fugas.length ? 0 : 1;
    }
    return fugas.length ? 1 : 0;
  } finally {
    await app.close();
    await sql.end();
  }
}

function resumenMd(
  r: Record<string, unknown>,
  resultados: {
    firma: string;
    variante: string;
    estadoB: number;
    estadoControl: number;
    veredicto: string;
    motivo: string;
  }[],
): string {
  const fugas = resultados.filter((x) => x.veredicto !== 'AISLADO');
  const filas = (xs: typeof resultados) =>
    xs
      .map(
        (x) =>
          `| \`${x.firma}\` | ${x.variante} | ${x.estadoB} | ${x.estadoControl} | ${x.veredicto} | ${x.motivo.replace(/\|/g, '\\|')} |`,
      )
      .join('\n');
  return `# HT-22 · Intentos cruzados entre tenants

${Object.entries(r)
  .map(
    ([k, v]) =>
      `- **${k}**: ${typeof v === 'string' || typeof v === 'number' ? v : JSON.stringify(v)}`,
  )
  .join('\n')}

## Fugas (${fugas.length})

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
${filas(fugas) || '| — | | | | | |'}

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
${filas(resultados)}
`;
}

main()
  .then((codigo) => process.exit(codigo))
  .catch((err) => {
    console.error(err);
    process.exit(2);
  });
