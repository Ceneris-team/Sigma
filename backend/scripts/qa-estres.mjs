/**
 * Ejecuta las pruebas de estres del libro de QA contra un backend levantado.
 *
 *   npm run test:estres                          (PE-03, PE-04 y PE-05)
 *   npm run test:estres -- --minutos=2           (PE-05 corto, para ensayar)
 *   npm run test:estres -- --incluir=PE-07,PE-09
 *   npm run test:estres -- --base=http://localhost:3001 --dias=30
 *
 * La hoja "Pruebas de Estres" del libro dice que escenario es cada PE-nn, que
 * carga aplicar y con que meta se compara. Este script aplica la carga, mide, y
 * escribe el resultado en una copia del libro. El libro de origen no se toca:
 * igual que `qa-trazabilidad.mjs`, el catalogo lo mantiene QA a mano y la
 * ejecucion se deja al lado.
 *
 * Que se automatiza y que no
 * --------------------------
 * Se ejecutan solos PE-03, PE-04 y PE-05: los tres son de solo lectura, no
 * cuestan dinero y no dejan rastro en base de datos.
 *
 * PE-07 (asistente de IA) y PE-09 (archivo fuera de norma) piden `--incluir`
 * porque uno paga por llamada al proveedor y el otro sube archivos.
 *
 * PE-01, PE-02 y PE-06 importan lecturas de verdad, y un script de medicion
 * no debe escribir en el programa de quien lo corre. Por eso piden
 * `--incluir` y `--programa=` (sesion de owner): crean un DEMO de usar y
 * tirar con la plantilla de ese programa, importan ahi y lo borran al
 * terminar, tambien si la medicion falla, y comprueban que no quedo. Con
 * `--pid=<pid del backend>` PE-02 mide ademas la memoria del proceso.
 *
 *   npm run test:estres -- --programa=MINSUR --incluir=PE-01,PE-02,PE-06,PE-07,PE-08,PE-09
 *
 * PE-08 es aparte: hay que matar el proceso que esta importando, y este script
 * habla por HTTP con el backend de quien lo corre, asi que no puede tumbarlo.
 * Lo mide `scripts/qa-pe08-corte.ts` (npm run test:estres:pe08), que levanta su
 * propio proceso importador y lo mata. Aqui se recoge lo que dejo escrito:
 *
 *   npm run test:estres:pe08                     (mide)
 *   npm run test:estres -- --incluir=PE-08       (lo pasa a la hoja)
 *
 * Metas
 * -----
 * La portada del libro dice que la meta la acuerda el Product Owner antes de
 * ejecutar, y marca con corchetes las que todavia son propuesta. Este script
 * respeta eso: con la meta entre corchetes el resultado sale "Informativo" y
 * nunca en rojo. Medir esta bien; declarar aprobado contra una cifra que nadie
 * firmo, no.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { hostname, userInfo, cpus, totalmem } from 'os';
import ExcelJS from 'exceljs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'reportes');

const arg = (n, def) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const base = arg('base', 'http://localhost:3001').replace(/\/$/, '');
const libroEntrada = resolve(
  raiz,
  arg('libro', 'qa/minsur/_trabajo/QA_Casos_de_Prueba_y_RTM.xlsx'),
);
const libroSalida = join(carpeta, 'QA_Pruebas_de_Estres_ejecutado.xlsx');
const minutosPE05 = Number(arg('minutos', '15'));
const diasPE03 = Number(arg('dias', '30'));
const equipoFijo = arg('equipo', null);
// El owner no tiene programa propio: sin `X-Programa` su sesion cae en San
// Martin, que no tiene el modulo. `--programa=MINSUR` fija el espacio a medir.
const programa = arg('programa', null);
const incluir = new Set(
  (arg('incluir', '') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);
const permitirRemoto = process.argv.includes('--si-no-es-local');

// Una prueba de carga contra produccion tumba produccion. Se pide a mano.
const host = new URL(base).hostname;
if (!['localhost', '127.0.0.1', '::1'].includes(host) && !permitirRemoto) {
  console.error(
    `\n  ${base} no es local.\n\n` +
      `  Esto aplica carga de verdad: 20 usuarios en paralelo y 10 PDF a la vez.\n` +
      `  Si de verdad quieres medir ahi, repite con --si-no-es-local.\n`,
  );
  process.exit(2);
}

const email = arg('email', process.env.QA_EMAIL);
const password = process.env.QA_PASSWORD;
if (!email || !password) {
  console.error(
    `\n  Faltan credenciales. La API pide sesion (JwtAuthGuard + permiso fichas_revisar).\n\n` +
      `  PowerShell:\n` +
      `    $env:QA_EMAIL="tu@correo"; $env:QA_PASSWORD="tu-clave"; npm run test:estres\n\n` +
      `  La clave se lee solo del entorno, nunca de un argumento: asi no queda\n` +
      `  en el historial del terminal ni en el informe.\n`,
  );
  process.exit(2);
}

mkdirSync(carpeta, { recursive: true });

const dosDig = (n) => String(n).padStart(2, '0');
const ahora = new Date();
const fechaHoy = `${dosDig(ahora.getDate())}/${dosDig(ahora.getMonth() + 1)}/${ahora.getFullYear()}`;
const horaHoy = `${dosDig(ahora.getHours())}:${dosDig(ahora.getMinutes())}:${dosDig(ahora.getSeconds())}`;
const sello = {
  cuando: `${fechaHoy} ${horaHoy}`,
  quien: `${userInfo().username}@${hostname()}`,
  entorno: `Node ${process.version} | ${process.platform} | ${cpus().length} nucleos | ${Math.round(totalmem() / 2 ** 30)} GB`,
  comando: ['node', 'scripts/qa-estres.mjs', ...process.argv.slice(2)].join(
    ' ',
  ),
  base,
  programa: programa ?? '(el de la sesion)',
};

// ── Medicion ────────────────────────────────────────────────────────────────

/**
 * Percentil por interpolacion nula: con 20 muestras el p95 es la muestra 19, y
 * redondear hacia abajo daria la 18 y un numero mas amable de lo que fue.
 */
const pct = (ms, p) => {
  if (ms.length === 0) return 0;
  const o = [...ms].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.ceil((p / 100) * o.length) - 1)];
};
/**
 * El maximo sin `Math.max(...ms)`: esparcir el arreglo pasa cada muestra como
 * argumento, y PE-05 de 15 minutos junta ~200 000. Eso revienta la pila de
 * llamadas ("Maximum call stack size exceeded") justo al final de la corrida y
 * se pierde la medicion entera. En la corrida de 2 min (26 000) no se notaba.
 */
const maximo = (ms) => ms.reduce((a, b) => (b > a ? b : a), 0);
const media = (ms) =>
  ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0;
const seg = (ms) => `${(ms / 1000).toFixed(2)} s`;

let galletas = '';

/** Una peticion medida. Devuelve siempre, tambien cuando falla: el error es dato. */
async function pedir(ruta, opciones = {}) {
  const t0 = performance.now();
  try {
    const r = await fetch(base + ruta, {
      ...opciones,
      headers: {
        // El programa de --programa va primero: una peticion que nombra otro
        // (el demo de usar y tirar) tiene que ganarle, no al reves.
        ...(programa ? { 'x-programa': programa } : {}),
        ...(opciones.headers ?? {}),
        ...(galletas ? { cookie: galletas } : {}),
      },
    });
    const cuerpo = await r.arrayBuffer();
    return {
      ms: performance.now() - t0,
      estado: r.status,
      ok: r.ok,
      bytes: cuerpo.byteLength,
      // El cuerpo ya se consumio aqui para medir su tamaño, asi que se devuelve
      // leido y no el `Response`: uno agotado no se puede volver a leer, y
      // pedirselo otra vez aborta la corrida antes de medir nada.
      json: () => JSON.parse(Buffer.from(cuerpo).toString('utf8')),
    };
  } catch (e) {
    return {
      ms: performance.now() - t0,
      estado: 0,
      ok: false,
      bytes: 0,
      error: String(e.message ?? e),
    };
  }
}

/** Lanza `n` tareas a la vez y espera a todas: es la concurrencia que pide el libro. */
const enParalelo = (n, tarea) =>
  Promise.all(Array.from({ length: n }, (_, i) => tarea(i)));

// ── Sesion y descubrimiento del dato ────────────────────────────────────────

async function entrar() {
  const r = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new Error(`Login rechazado (${r.status}). ${txt.slice(0, 200)}`);
  }
  // El token vive en una cookie HttpOnly; se reenvia tal cual en cada peticion.
  const puestas = r.headers.getSetCookie?.() ?? [];
  galletas = puestas.map((c) => c.split(';')[0]).join('; ');
  if (!galletas) throw new Error('El login no devolvio cookie de sesion.');
}

/**
 * Contra que datos se mide. Se pregunta al propio sistema en vez de fijarlo en
 * el script: una medicion sobre un equipo que no existe da 0 ms y parece
 * excelente.
 */
async function descubrir() {
  const { json, ok, estado } = await pedir('/monitoreo/analisis-datos/resumen');
  if (!ok) throw new Error(`No se pudo leer el resumen (${estado}).`);
  const { series = [] } = json();
  if (series.length === 0)
    throw new Error(
      'No hay ninguna serie importada: no hay nada que medir. Importa una jornada antes.',
    );
  const equipo = equipoFijo ?? series[0].equipo;
  const mias = series.filter((s) => s.equipo === equipo);
  if (mias.length === 0)
    throw new Error(`El equipo "${equipo}" no tiene series.`);
  const gases = [...new Set(mias.map((s) => s.gas))];
  const hasta = mias
    .map((s) => s.hasta)
    .sort()
    .at(-1);
  // Sin los milisegundos ni la Z: el DTO del asistente acota desde/hasta a 19
  // caracteres (YYYY-MM-DDTHH:mm:ss) y un toISOString() completo son 24, que
  // es un 400 antes de medir nada.
  const desde = new Date(
    new Date(hasta).getTime() - diasPE03 * 86400e3,
  )
    .toISOString()
    .slice(0, 19);
  return { equipo, gases, desde, hasta, series: mias };
}

// ── Importaciones de usar y tirar (PE-01, PE-02, PE-06) ─────────────────────
//
// Los tres escriben lecturas, asi que no pueden ir contra el programa de quien
// corre el script. Se crea un DEMO propio con la plantilla del programa medido
// (POST /programas/demo, solo owner), se importa ahi y se borra al terminar
// pase lo que pase (DELETE /programas/:codigo; las tablas de gases cuelgan del
// programa con ON DELETE CASCADE). Al final se comprueba que el demo ya no
// existe. Es el mismo patron que qa-pe08-corte.ts y el marco §6.

const GASES_FIXTURE = [
  ['O2', '%vol'],
  ['H2S', 'ppm'],
  ['CO', 'ppm'],
  ['SO2', 'ppm'],
  ['LEL', '%LEL'],
];

/** Instante `i` de una jornada que empieza a las 06:00, una lectura cada 10 s. */
const instante = (dia, i) => {
  const s = 6 * 3600 + i * 10;
  const d = new Date(Date.parse(`${dia}T00:00:00Z`) + s * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
};
const valorFixture = (gas, i) =>
  gas === 'O2'
    ? Number((20.9 - (i % 7) * 0.05).toFixed(2))
    : gas === 'H2S'
      ? Number((0.4 + (i % 11) * 0.08).toFixed(2))
      : gas === 'CO'
        ? Number((3 + (i % 13) * 0.5).toFixed(1))
        : gas === 'SO2'
          ? Number((0.1 + (i % 5) * 0.05).toFixed(2))
          : 0;

async function hojaXlsx(cabecera, filas) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(cabecera);
  for (const f of filas) ws.addRow(f);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Los exports de Blackline de una jornada de `n` lecturas por gas: los tres
 * obligatorios (largo, Device Log, Device Report) y, si se piden, los dos
 * pivots. Mismo formato que las fixtures de qa-pe08-corte.ts.
 */
async function jornadaBlackline(equipo, dia, n, conPivots = false) {
  const idx = Array.from({ length: n }, (_, i) => i);
  const largo = await hojaXlsx(
    ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Peak Reading', 'STEL Reading', 'TWA Reading', 'Sensor Units'],
    idx.flatMap((i) =>
      GASES_FIXTURE.map(([g, u]) => [instante(dia, i), equipo, g, valorFixture(g, i), '', 0, 0, u]),
    ),
  );
  const ancho = (cab, tipo, unidad) =>
    hojaXlsx(
      [
        ...cab,
        ...GASES_FIXTURE.flatMap((_, k) => tipo(k + 1)),
      ],
      idx.map((i) => [
        instante(dia, i),
        'Location',
        equipo,
        ...GASES_FIXTURE.flatMap(([g, u]) => [g, valorFixture(g, i), unidad(u)]),
      ]),
    );
  const deviceLog = await ancho(
    ['Date/Time', 'Event Type', 'Device ID'],
    (k) => [`Sensor ${k} Type`, `Sensor ${k} Reading`, `Sensor ${k} Unit`],
    (u) => u,
  );
  const deviceReport = await ancho(
    ['User_DateTime', 'Event_Type', 'Unit_ID'],
    (k) => [`Sensor_${k}_Gas`, `Sensor_${k}_Reading`, `Sensor_${k}_Unit`],
    (u) => u.replace('%', ''),
  );
  const archivos = [
    ['STEL.xlsx', largo],
    ['DeviceLog.xlsx', deviceLog],
    [`DATA ${equipo}.xlsx`, deviceReport],
  ];
  if (conPivots) {
    archivos.push([
      'PROMEDIO.xlsx',
      await hojaXlsx(
        ['User', 'Incident Date', 'Sensor Type', 'Promedio de Sensor Reading (Err Adj)', 'Units', 'Promedio de Low Limit', 'Promedio de High Limit', 'Over Limit'],
        [[equipo, `${dia} 06:00 AM`, 'O2', 20.9, '%vol', 19.5, 23.5, 0]],
      ),
    ]);
    archivos.push([
      'TWA.xlsx',
      await hojaXlsx(
        ['User', 'Incident Date', 'Sensor Type', 'Promedio de TWA Reading', 'Units', 'Promedio de TWA Limit', 'Over Limit'],
        [[equipo, `${dia} 06:00 AM`, 'H2S', 0.4, 'ppm', 10, 0]],
      ),
    ]);
  }
  return archivos;
}

/** Sube un lote al programa `codigo` (no al de la sesion). */
function subirLote(codigo, archivos) {
  const fd = new FormData();
  for (const [nombre, buffer] of archivos)
    fd.append('archivos', new Blob([buffer]), nombre);
  return pedir('/monitoreo/analisis-datos/importar-lote', {
    method: 'POST',
    body: fd,
    headers: { 'x-programa': codigo },
  });
}

/** Lecturas que dice haber guardado un lote. */
const importadas = (x) => {
  try {
    return (x.json().archivos ?? []).reduce(
      (n, a) => n + (a.importacion?.filasImportadas ?? 0),
      0,
    );
  } catch {
    return 0;
  }
};

/**
 * Memoria residente del backend, si se dio `--pid=`. En Linux sale de /proc;
 * en Windows de `tasklist`. Sin pid no se mide y el informe lo dice.
 */
const pidBackend = arg('pid', null);
async function memoriaBackendMB() {
  if (!pidBackend) return null;
  try {
    if (process.platform === 'linux') {
      const st = readFileSync(`/proc/${pidBackend}/status`, 'utf8');
      const kb = Number(/VmRSS:\s+(\d+)/.exec(st)?.[1]);
      return kb ? Math.round(kb / 1024) : null;
    }
    const { execSync } = await import('child_process');
    const out = execSync(`tasklist /FI "PID eq ${pidBackend}" /FO CSV /NH`).toString();
    const kb = Number(/"([\d.,]+) K"/.exec(out)?.[1]?.replace(/[.,]/g, ''));
    return kb ? Math.round(kb / 1024) : null;
  } catch {
    return null;
  }
}

/**
 * Crea el demo, corre `fn(codigo)` y lo borra siempre. Devuelve lo que midio
 * `fn` mas la auditoria de que no quedo nada.
 */
async function enDemo(etiqueta, fn) {
  if (!programa)
    throw new Error('hace falta --programa=<codigo>: es la plantilla del demo de usar y tirar');
  const codigo = `QA-${etiqueta}-${Date.now().toString(36).toUpperCase()}`.slice(0, 20);
  const alta = await pedir('/programas/demo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      nombre: `QA estres ${etiqueta}`,
      codigo,
      plantilla: programa,
      modulos: ['inicio', 'campo', 'analisis_datos'],
    }),
  });
  if (!alta.ok)
    throw new Error(
      `no se pudo crear el demo de usar y tirar (HTTP ${alta.estado}); hace falta sesion de owner`,
    );
  let salida;
  try {
    salida = await fn(codigo);
  } finally {
    await pedir(`/programas/${codigo}`, { method: 'DELETE' });
  }
  const lista = await pedir('/programas');
  const queda = lista.ok && lista.json().some((p) => p.codigo === codigo);
  if (queda)
    salida.fallos.push(`el demo ${codigo} no se borro: hay que borrarlo a mano`);
  salida.detalle += queda
    ? ` El demo ${codigo} NO se borro.`
    : ` Demo ${codigo} creado y borrado: no quedo nada.`;
  return salida;
}

/** Cuanto tarda la pantalla en tener la serie importada: el /resumen la lista. */
async function hastaQueSeVe(codigo, equipo, t0) {
  for (let i = 0; i < 120; i++) {
    const r = await pedir('/monitoreo/analisis-datos/resumen', {
      headers: { 'x-programa': codigo },
    });
    if (r.ok && r.json().series?.some((s) => s.equipo === equipo))
      return performance.now() - t0;
    await new Promise((ok) => setTimeout(ok, 250));
  }
  return Infinity;
}

// ── Los escenarios ──────────────────────────────────────────────────────────

const ESCENARIOS = {
  'PE-01': {
    automatico: false,
    titulo: 'Importacion de una jornada completa',
    porQuePide: 'importa una jornada de verdad (en un demo propio que se borra)',
    async correr() {
      return enDemo('PE01', async (codigo) => {
        // Turno de 12 h a 10 s: 4 320 instantes por gas, cinco gases.
        const archivos = await jornadaBlackline('QA-PE01-BL', '2026-08-24', 4320, true);
        const t0 = performance.now();
        const x = await subirLote(codigo, archivos);
        const listo = x.ok ? await hastaQueSeVe(codigo, 'QA-PE01-BL', t0) : Infinity;
        const n = importadas(x);
        rendimientoPE01 = Number.isFinite(listo) && n ? n / (listo / 1000) : null;
        return {
          ms: [listo],
          fallos: x.ok ? [] : [`HTTP ${x.estado} al importar el lote`],
          detalle:
            `Los cinco exports de un turno de 12 h (4 320 instantes x 5 gases, ` +
            `${Math.round(archivos.reduce((s, [, b]) => s + b.length, 0) / 1024)} KB) en una sola operacion. ` +
            `Lote respondido en ${seg(x.ms)}; serie visible en pantalla a los ${seg(listo)}. ${n} lecturas guardadas.`,
          contraMeta: listo,
          queMide: 'el tiempo hasta que la pantalla queda utilizable',
        };
      });
    },
  },

  'PE-02': {
    automatico: false,
    titulo: 'Importacion por lote',
    porQuePide: 'importa diez jornadas (en un demo propio que se borra)',
    async correr() {
      return enDemo('PE02', async (codigo) => {
        const memAntes = await memoriaBackendMB();
        const jornadas = await Promise.all(
          Array.from({ length: 10 }, (_, k) =>
            jornadaBlackline(`QA-PE02-BL${String(k + 1).padStart(2, '0')}`, '2026-08-24', 2880),
          ),
        );
        let memPico = memAntes;
        let midiendo = true;
        const muestreo = (async () => {
          while (midiendo) {
            const m = await memoriaBackendMB();
            if (m && (!memPico || m > memPico)) memPico = m;
            await new Promise((ok) => setTimeout(ok, 500));
          }
        })();
        const t0 = performance.now();
        // Las diez a la vez: es el peor caso para la memoria del proceso.
        const res = await Promise.all(jornadas.map((a) => subirLote(codigo, a)));
        const total = performance.now() - t0;
        midiendo = false;
        await muestreo;
        // "Sin reinicio": la misma sesion sigue contestando despues del lote.
        const sigue = await pedir('/monitoreo/analisis-datos/resumen', {
          headers: { 'x-programa': codigo },
        });
        const fallos = res
          .map((x, k) => (x.ok ? null : `jornada ${k + 1}: HTTP ${x.estado}${x.error ? ` (${x.error})` : ''}`))
          .filter(Boolean);
        if (!sigue.ok) fallos.push(`el backend no contesta despues del lote (HTTP ${sigue.estado})`);
        const n = res.reduce((s, x) => s + importadas(x), 0);
        return {
          ms: res.map((x) => x.ms),
          fallos,
          detalle:
            `10 jornadas de 8 h de 10 equipos distintos (3 exports obligatorios cada una), enviadas a la vez. ` +
            `Total ${seg(total)}; la mas lenta ${seg(maximo(res.map((x) => x.ms)))}. ${n} lecturas guardadas. ` +
            (memAntes
              ? `Memoria del backend: ${memAntes} MB antes, pico ${memPico} MB.`
              : 'Memoria del backend no medida (sin --pid).') +
            ` El backend sigue contestando con la misma sesion: ${sigue.ok ? 'si' : 'NO'}.`,
          contraMeta: total,
          queMide: 'el tiempo total del lote',
        };
      });
    },
  },

  'PE-06': {
    automatico: false,
    titulo: 'Jornada de maxima densidad',
    porQuePide: 'importa 24 h a 10 s (en un demo propio que se borra)',
    async correr() {
      return enDemo('PE06', async (codigo) => {
        const archivos = await jornadaBlackline('QA-PE06-BL', '2026-08-24', 8640, true);
        const kb = Math.round(archivos.reduce((s, [, b]) => s + b.length, 0) / 1024);
        const t0 = performance.now();
        const x = await subirLote(codigo, archivos);
        const listo = x.ok ? await hastaQueSeVe(codigo, 'QA-PE06-BL', t0) : Infinity;
        const n = importadas(x);
        const ritmo = Number.isFinite(listo) && n ? n / (listo / 1000) : 0;
        const q = await pedir(
          `/monitoreo/analisis-datos/serie?equipo=QA-PE06-BL&gas=H2S&desde=2026-08-24&hasta=2026-08-25`,
          { headers: { 'x-programa': codigo } },
        );
        // "Sin degradacion": la jornada densa se importa al menos a la mitad
        // del ritmo de la de 12 h (PE-01) y su serie se consulta en < 5 s,
        // la misma meta de PE-03.
        const violaciones = [];
        if (!x.ok) violaciones.push(`HTTP ${x.estado} al importar`);
        if (rendimientoPE01 && ritmo < rendimientoPE01 / 2)
          violaciones.push(
            `ritmo ${Math.round(ritmo)} lect/s, menos de la mitad del de PE-01 (${Math.round(rendimientoPE01)})`,
          );
        if (!q.ok || q.ms > 5000)
          violaciones.push(`la serie del dia tarda ${seg(q.ms)} (HTTP ${q.estado})`);
        return {
          ms: [listo, q.ms],
          fallos: violaciones,
          detalle:
            `24 h a 10 s: 8 640 instantes x 5 gases (${kb} KB en 5 exports). ` +
            `Visible a los ${seg(listo)}; ${n} lecturas guardadas (${Math.round(ritmo)} lect/s` +
            (rendimientoPE01 ? `, PE-01 iba a ${Math.round(rendimientoPE01)} lect/s` : '') +
            `). Serie H2S del dia: ${seg(q.ms)}.`,
          contraMeta: violaciones.length,
          queMide: 'las degradaciones',
        };
      });
    },
  },

  'PE-03': {
    automatico: true,
    titulo: 'Consulta de serie extensa',
    async correr(d) {
      const ms = [];
      const fallos = [];
      for (const gas of d.gases) {
        const q = `equipo=${encodeURIComponent(d.equipo)}&gas=${encodeURIComponent(gas)}&desde=${encodeURIComponent(d.desde)}&hasta=${encodeURIComponent(d.hasta)}`;
        const x = await pedir(`/monitoreo/analisis-datos/serie?${q}`);
        ms.push(x.ms);
        if (!x.ok)
          fallos.push(
            `${gas}: HTTP ${x.estado}${x.error ? ` (${x.error})` : ''}`,
          );
      }
      return {
        ms,
        fallos,
        detalle:
          `${d.gases.length} gases del equipo ${d.equipo} sobre ${diasPE03} dias. ` +
          `Peor consulta ${seg(maximo(ms))}, mediana ${seg(pct(ms, 50))}.`,
        contraMeta: maximo(ms),
        queMide: 'la consulta mas lenta',
      };
    },
  },

  'PE-04': {
    automatico: true,
    titulo: 'Generacion concurrente de informes',
    async correr(d) {
      const t0 = performance.now();
      const res = await enParalelo(10, () =>
        pedir(
          `/monitoreo/analisis-datos/reporte?equipo=${encodeURIComponent(d.equipo)}&desde=${encodeURIComponent(d.desde)}&hasta=${encodeURIComponent(d.hasta)}`,
        ),
      );
      const total = performance.now() - t0;
      const ms = res.map((x) => x.ms);
      const fallos = res
        .filter((x) => !x.ok)
        .map(
          (x, i) =>
            `PDF ${i + 1}: HTTP ${x.estado}${x.error ? ` (${x.error})` : ''}`,
        );
      const pdfs = res.filter((x) => x.ok);
      const kb = pdfs.length
        ? Math.round(media(pdfs.map((x) => x.bytes)) / 1024)
        : 0;
      return {
        ms,
        fallos,
        detalle:
          `10 PDF a la vez. El ultimo llego a los ${seg(total)}; el mas lento tardo ${seg(maximo(ms))}. ` +
          `${pdfs.length} de 10 correctos, ${kb} KB de media.`,
        contraMeta: fallos.length,
        queMide: 'los errores devueltos',
      };
    },
  },

  'PE-05': {
    automatico: true,
    titulo: 'Usuarios concurrentes en pantalla',
    async correr(d) {
      const hasta = performance.now() + minutosPE05 * 60_000;
      const ms = [];
      const fallos = [];
      // Un "usuario" no pide una URL suelta: abre la pantalla, mira el estado
      // de los gases y se mueve entre gases. Medir solo /resumen daria un p95
      // bonito y ajeno a lo que se siente en el cambio de guardia.
      const recorrido = (gas) => [
        '/monitoreo/analisis-datos/resumen',
        `/monitoreo/analisis-datos/estado-gases?equipo=${encodeURIComponent(d.equipo)}`,
        `/monitoreo/analisis-datos/serie?equipo=${encodeURIComponent(d.equipo)}&gas=${encodeURIComponent(gas)}`,
        '/monitoreo/analisis-datos/cobertura',
      ];
      let vueltas = 0;
      await enParalelo(20, async (u) => {
        while (performance.now() < hasta) {
          for (const ruta of recorrido(
            d.gases[(u + vueltas) % d.gases.length],
          )) {
            const x = await pedir(ruta);
            ms.push(x.ms);
            if (!x.ok) fallos.push(`HTTP ${x.estado} en ${ruta.split('?')[0]}`);
            if (performance.now() >= hasta) return;
          }
          vueltas++;
        }
      });
      return {
        ms,
        fallos: fallos.slice(0, 10),
        detalle:
          `20 usuarios durante ${minutosPE05} min: ${ms.length} peticiones. ` +
          `Promedio ${seg(media(ms))}, p95 ${seg(pct(ms, 95))}, peor ${seg(maximo(ms))}.` +
          (fallos.length ? ` ${fallos.length} respuestas con error.` : ''),
        contraMeta: pct(ms, 95),
        queMide: 'el percentil 95',
      };
    },
  },

  'PE-07': {
    automatico: false,
    titulo: 'Asistente de IA bajo demanda',
    porQuePide: 'cada llamada al proveedor se paga',
    async correr(d) {
      const gases = d.gases.slice(0, 5);
      const t0 = performance.now();
      const res = await enParalelo(gases.length, (i) =>
        pedir('/monitoreo/analisis-datos/asistente', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            equipo: d.equipo,
            gas: gases[i],
            desde: d.desde,
            hasta: d.hasta,
          }),
        }),
      );
      const total = performance.now() - t0;
      const ms = res.map((x) => x.ms);
      const fallos = res
        .filter((x) => !x.ok)
        .map((x, i) => `${gases[i]}: HTTP ${x.estado}`);
      return {
        ms,
        fallos,
        detalle:
          `${gases.length} analisis simultaneos sobre gases distintos. Total ${seg(total)}, ` +
          `el mas lento ${seg(maximo(ms))}. Los aciertos de cache hay que leerlos en el log del backend.`,
        contraMeta: maximo(ms),
        queMide: 'la respuesta mas lenta',
      };
    },
  },

  'PE-09': {
    automatico: false,
    titulo: 'Archivo fuera de norma',
    porQuePide: 'sube archivos al endpoint de importacion',
    async correr() {
      const subir = (nombre, buffer) => {
        const fd = new FormData();
        fd.append('archivo', new Blob([buffer]), nombre);
        return pedir('/monitoreo/analisis-datos/importar', {
          method: 'POST',
          body: fd,
        });
      };
      // 50 MB contra el limite de 25 MB de multer, y un CSV con solo cabecera.
      const grande = await subir(
        'export-50mb.xlsx',
        Buffer.alloc(50 * 1024 * 1024, 0x41),
      );
      const vacio = await subir(
        'export-vacio.csv',
        Buffer.from('Timestamp,Gas,Value\r\n', 'utf8'),
      );
      const fallos = [];
      if (grande.ok)
        fallos.push(
          'el archivo de 50 MB fue aceptado: el limite de subida no corta',
        );
      if (vacio.ok)
        fallos.push(
          'el archivo sin filas fue aceptado: puede haber quedado una importacion vacia',
        );
      return {
        ms: [grande.ms, vacio.ms],
        fallos,
        detalle:
          `50 MB -> HTTP ${grande.estado} en ${seg(grande.ms)}. ` +
          `CSV sin filas -> HTTP ${vacio.estado} en ${seg(vacio.ms)}. ` +
          `Se esperan los dos rechazados (4xx) y ninguna lectura escrita.`,
        contraMeta: fallos.length,
        queMide: 'los rechazos no controlados',
      };
    },
  },
  /**
   * PE-08 no se mide aqui: hay que matar el proceso que importa, y este script
   * habla por HTTP con el backend de quien lo corra. Lo mide
   * `scripts/qa-pe08-corte.ts`, que levanta su propio proceso importador y lo
   * mata con SIGKILL. Aqui solo se recoge lo que dejo escrito, para que el
   * resultado entre en la hoja como los demas.
   */
  'PE-08': {
    automatico: false,
    titulo: 'Recuperacion ante caida',
    porQuePide:
      'lo mide otro script que mata un proceso importando de verdad en base',
    correr() {
      const ruta = join(carpeta, 'pe08-resultado.json');
      if (!existsSync(ruta))
        throw new Error(
          'falta reportes/pe08-resultado.json: correr antes `npm run test:estres:pe08`',
        );
      const r = JSON.parse(readFileSync(ruta, 'utf8'));
      // Una medicion vieja no vale: el codigo pudo cambiar desde entonces y la
      // hoja quedaria diciendo algo que ya no se ha comprobado.
      const horas = (Date.now() - Date.parse(r.generadoEn)) / 3600e3;
      if (!(horas < 24))
        throw new Error(
          `la medicion de PE-08 es de hace ${horas.toFixed(0)} h: volver a correr \`npm run test:estres:pe08\``,
        );
      return {
        ms: [],
        fallos: r.fallos,
        detalle: r.detalle,
        contraMeta: r.fallos.length,
        queMide: 'las jornadas que quedan a medias sin avisar',
      };
    },
  },
};

/**
 * Los que este script no ejecuta, y por que. Van al informe tal cual. PE-01,
 * PE-02 y PE-06 ya no estan aqui: se miden con --incluir= sobre un demo de
 * usar y tirar (ver enDemo).
 */
const MANUALES = {};

/** Ritmo de importacion de PE-01, para juzgar la degradacion de PE-06. */
let rendimientoPE01 = null;

/**
 * Como se lee la meta. Entre corchetes es propuesta y no se juzga; sin
 * corchetes se intenta sacar la cifra y comparar. Si la frase no deja una
 * cifra clara, se dice, en vez de inventar un veredicto.
 */
function juzgar(metaTexto, valor, queMide, incumplimientos = 0) {
  const t = String(metaTexto ?? '').trim();
  if (!t) return { estado: 'Pendiente', nota: 'sin meta escrita en el libro' };
  if (/^\[.*\]$/.test(t))
    return {
      estado: 'Informativo',
      nota: `meta propuesta sin acordar (${t}); medido y no juzgado`,
    };
  // "< 5 s", "p95 < 3 s", "< 60 s", "< 10 min / sin reinicio".
  const cifra = /<\s*([\d.]+)\s*(min|s)\b/i.exec(t);
  const cero = /^\s*0\s+/.test(t);
  if (cifra) {
    const limite = Number(cifra[1]) * (cifra[2].toLowerCase() === 'min' ? 60_000 : 1000);
    const texto = `${cifra[1]} ${cifra[2]}`;
    return valor <= limite
      ? { estado: 'Aprobado', nota: `${queMide} ${seg(valor)} <= ${texto}` }
      : {
          estado: 'Fallido',
          nota: `${queMide} ${seg(valor)} supera el limite de ${texto}`,
        };
  }
  if (cero)
    return valor === 0
      ? { estado: 'Aprobado', nota: `${queMide}: ninguno` }
      : { estado: 'Fallido', nota: `${queMide}: ${valor}` };
  // Metas sin cifra ("sin timeout", "rechazo controlado", "sin datos
  // parciales", "sin degradacion"): cada escenario devuelve en `fallos` lo que
  // las incumple, con el criterio escrito en su detalle. Cero es cumplir.
  return incumplimientos === 0
    ? { estado: 'Aprobado', nota: `${t}: se cumple (${queMide}: ninguno)` }
    : { estado: 'Fallido', nota: `${t}: no se cumple (${incumplimientos})` };
}

// ── Corrida ─────────────────────────────────────────────────────────────────

const L = [];
const say = (...t) => L.push(...t);
const linea = '-'.repeat(78);

say('PRUEBAS DE ESTRES');
say('SIGMA | Modulo Analisis de datos de gases | Minsur');
say(linea);
say(`Ejecutado:  ${sello.cuando}   por ${sello.quien}`);
say(`Entorno:    ${sello.entorno}`);
say(`API:        ${sello.base}`);
say(`Programa:   ${sello.programa}`);
say(`Comando:    ${sello.comando}`);
say(linea);

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(libroEntrada);
const hoja =
  wb.getWorksheet('Pruebas de Estrés') ?? wb.getWorksheet('Pruebas de Estres');
if (!hoja) throw new Error('El libro no tiene la hoja "Pruebas de Estrés".');
const PE = { id: 1, escenario: 2, meta: 5, obtenido: 7, estado: 8 };
const leer = (c) => {
  const v = c.value;
  return v && typeof v === 'object'
    ? v.richText
      ? v.richText.map((t) => t.text).join('')
      : (v.result ?? '')
    : (v ?? '');
};

/**
 * Un ECONNREFUSED con su pila de veinte lineas no le dice a QA que el backend
 * no esta levantado. Las tres cosas que pueden fallar antes de medir se
 * traducen a la frase que resuelve cada una.
 */
let datos;
try {
  await entrar();
  datos = await descubrir();
} catch (e) {
  const m = String(e.message ?? e);
  const causa = String(e.cause?.code ?? e.cause?.errors?.[0]?.code ?? '');
  console.error(
    '\n  No se pudo empezar a medir.\n\n' +
      (causa === 'ECONNREFUSED'
        ? `  Nadie escucha en ${base}. Levanta el backend (npm run start:dev) y repite.\n`
        : /Login rechazado/.test(m)
          ? `  ${m}\n  Revisa QA_EMAIL y QA_PASSWORD, y que ese usuario tenga el permiso fichas_revisar.\n`
          : `  ${m}\n`),
  );
  process.exit(2);
}
say('');
say(
  `Dato de la medicion: equipo ${datos.equipo} | ${datos.gases.length} gases | ventana de ${diasPE03} dias`,
);
say(
  `                     ${String(datos.desde).slice(0, 16).replace('T', ' ')} a ${String(datos.hasta).slice(0, 16).replace('T', ' ')}`,
);
say('');

const resultados = [];
for (const fila of hoja.getRows(2, hoja.rowCount) ?? []) {
  const id = String(leer(fila.getCell(PE.id)) || '').trim();
  if (!id) continue;
  const meta = leer(fila.getCell(PE.meta));
  const esc = ESCENARIOS[id];

  if (!esc || (!esc.automatico && !incluir.has(id))) {
    const razon = MANUALES[id] ?? esc?.porQuePide ?? 'no automatizado';
    resultados.push({
      id,
      estado: 'Pendiente',
      nota: `manual: ${razon}`,
      detalle: '',
      fila,
      escribir: false,
    });
    continue;
  }

  process.stdout.write(`  ${id} ${esc.titulo}... `);
  let r;
  try {
    r = await esc.correr(datos);
  } catch (e) {
    r = {
      ms: [],
      fallos: [String(e.message ?? e)],
      detalle: 'La medicion no llego a terminar.',
      contraMeta: Infinity,
      queMide: 'la corrida',
    };
  }
  const v =
    r.fallos.length && !/errores|rechazos|degradaciones|a medias/.test(r.queMide)
      ? {
          estado: 'Fallido',
          nota: `${r.fallos.length} peticion(es) con error: ${r.fallos.slice(0, 3).join('; ')}`,
        }
      : juzgar(meta, r.contraMeta, r.queMide, r.fallos.length);
  process.stdout.write(`${v.estado}\n`);
  resultados.push({
    id,
    estado: v.estado,
    nota: v.nota,
    detalle: r.detalle,
    fallos: r.fallos,
    fila,
    escribir: true,
  });
}

// ── Informe ─────────────────────────────────────────────────────────────────

const marca = {
  Aprobado: '[OK]      ',
  Fallido: '[FALLIDO] ',
  Informativo: '[MEDIDO]  ',
  Pendiente: '[MANUAL]  ',
};
say('RESULTADO POR ESCENARIO', '');
let escritas = 0;
for (const r of resultados) {
  say(
    `  ${marca[r.estado] ?? '[?]'} ${r.id}  ${r.estado.padEnd(12)} ${r.nota}`,
  );
  if (r.detalle) say(`             ${r.detalle}`);
  for (const f of (r.fallos ?? []).slice(0, 3)) say(`             ! ${f}`);
  if (!r.escribir) continue;
  const texto =
    `${r.detalle} ${r.nota}. Medido el ${sello.cuando} contra ${base} por ${sello.quien}.`.trim();
  r.fila.getCell(PE.obtenido).value = texto;
  r.fila.getCell(PE.estado).value = r.estado;
  escritas += 2;
}
say('');

const cuenta = (e) => resultados.filter((r) => r.estado === e).length;
say(linea);
say(
  `${resultados.length} escenarios | ${cuenta('Aprobado')} aprobados | ${cuenta('Fallido')} fallidos | ` +
    `${cuenta('Informativo')} medidos sin meta acordada | ${cuenta('Pendiente')} manuales`,
);
if (cuenta('Informativo'))
  say(
    'Los "medidos" tienen la meta entre corchetes en el libro: son cifras reales,\n' +
      'pero no se pueden dar por aprobadas hasta que el Product Owner fije el numero.',
  );
say(linea);

await wb.xlsx.writeFile(libroSalida);
say(`Libro con la ejecucion escrita: ${libroSalida.replace(/\\/g, '/')}`);
say(
  `Celdas rellenadas: ${escritas} en la hoja "Pruebas de Estrés". El libro de origen no se modifica.`,
);

const salida = L.join('\n');
process.stdout.write('\n' + salida + '\n');
writeFileSync(
  join(carpeta, 'estres-qa.txt'),
  salida.replace(/\n/g, '\r\n'),
  'utf8',
);
console.log(
  `\nResumen en texto: ${join(carpeta, 'estres-qa.txt').replace(/\\/g, '/')}`,
);

// Rompe el build solo lo que es un rojo de verdad: una meta acordada que no se
// cumple o una peticion que fallo. Las metas sin acordar y los manuales, no.
if (cuenta('Fallido')) {
  console.log(
    `\n${cuenta('Fallido')} escenario(s) por debajo de su meta. Salida con codigo 1.`,
  );
  process.exitCode = 1;
}
