/**
 * PE-08 · Recuperación ante caída.
 *
 *   npm run test:estres:pe08
 *   npm run test:estres:pe08 -- --lecturas=4320
 *
 * El libro pide «detener el backend durante una importación y volver a
 * levantarlo» y medir la integridad de lo importado, con la meta
 * `[sin datos parciales]` y esta observación: «una importación a medias deja
 * una jornada que parece completa y no lo está».
 *
 * Por qué este escenario no cabe en `qa-estres.mjs`
 * ------------------------------------------------
 * Los demás PE miden contra un backend levantado por HTTP. Este tiene que
 * **matar** el proceso que está importando, y un script de medición no puede
 * tumbarle a nadie su servidor de desarrollo. Así que aquí el proceso que
 * muere es uno propio: el script se relanza a sí mismo con `--importador`,
 * ese hijo importa contra la base, y el padre lo mata con SIGKILL en el
 * instante elegido. Para PostgreSQL eso es exactamente lo mismo que un `pm2
 * stop` o un corte de luz: la conexión se va con transacciones abiertas.
 *
 * No vale terminar la conexión con `pg_terminate_backend` en vez de matar el
 * proceso: `postgres-js` reconecta sola y el bucle de `importarLote` atrapa el
 * error de ese archivo y **sigue con el siguiente**. Eso mide otra cosa —la
 * tolerancia a un fallo de red— y daría un resultado más bonito que la
 * realidad.
 *
 * Los dos cortes que importan
 * ---------------------------
 * - **Corte A, a media escritura de un archivo.** `guardarArchivo` envuelve
 *   todo el archivo en una transacción, así que debería quedar la base como
 *   estaba. Si queda media, es un defecto grave.
 * - **Corte B, entre dos archivos.** El lote son cinco transacciones seguidas,
 *   no una: lo ya confirmado se queda. La pregunta no es si quedan datos
 *   parciales —quedan, por diseño— sino si el módulo **avisa** de que la
 *   jornada está a medias, que es lo que dice la observación del libro.
 *
 * Lo que escribe y lo que borra
 * -----------------------------
 * Crea un programa propio (`QA-PE08-…`) y lo borra al terminar, pase lo que
 * pase, incluso si el script falla. Todo lo que escribe cuelga de ese programa
 * con `on delete cascade`, así que al borrarlo no queda nada. Al final audita
 * que de verdad no quedó nada y lo dice. Ningún programa que no haya creado él
 * se toca.
 */
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as dotenv from 'dotenv';
import * as ExcelJS from 'exceljs';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import {
  AnalisisDatosService,
  EXPORTS_OBLIGATORIOS_BLACKLINE,
} from '../src/modules/monitoreo/analisis-datos.service';

dotenv.config({ quiet: true });

const arg = (n: string, def: string): string => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};

/** Lecturas por archivo. 8 640 = 24 h a 10 s, la densidad máxima del detector. */
const LECTURAS = Number(arg('lecturas', '8640'));
const EQUIPO = 'QA-PE08-DETECTOR';
const DIA = '2026-08-24';

if (!process.env.DATABASE_URL) {
  console.error('Sin DATABASE_URL: PE-08 no se puede ejecutar.');
  process.exit(2);
}

// ─────────────────────────────────────────────────────────────────────────────
// La jornada densa, en los tres exports obligatorios.

/** Instante `i` de la jornada, una lectura cada 10 s desde las 00:00. */
const t = (i: number): string => {
  const s = i * 10;
  const hh = Math.floor(s / 3600) % 24;
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const d = String(24 + Math.floor(s / 86400)).padStart(2, '0');
  return `2026-08-${d} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};

/** O₂ respirando alrededor de 20.9 %vol, sin cruzar nada. */
const valor = (i: number): number => Number((20.9 - (i % 7) * 0.05).toFixed(2));

async function libro(
  encabezado: string[],
  instantes: number[],
  fila: (i: number) => unknown[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(encabezado);
  for (const i of instantes) ws.addRow(fila(i));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Los cinco exports de la misma jornada, **en el orden en que se suben**. Ese
 * orden importa: el lote los guarda uno detrás de otro, así que decide qué
 * queda dentro y qué queda fuera cuando el proceso muere a mitad. Aquí el
 * Device Report va el último, que es el caso interesante (ver corte B).
 *
 * Los tres obligatorios no traen exactamente las mismas lecturas, igual que en
 * la jornada real —el Device Log trae el stream más completo pero le faltan las
 * que solo grabó el largo—. Cada uno se queda sin una fracción distinta para
 * que cada archivo aporte lecturas que ningún otro respalda: es lo que hace que
 * perder uno pierda datos de verdad y no solo una copia.
 */
async function jornada(): Promise<
  Array<{ nombreArchivo: string; buffer: Buffer }>
> {
  /**
   * Los instantes que trae el archivo `cual` de los tres obligatorios.
   *
   * Casi todos los graban los tres, pero uno de cada `EXCLUSIVO_CADA` lo trae
   * un archivo y solo uno. Así es la jornada real: el Device Log es el stream
   * más completo y aun así le faltan 62 lecturas que solo grabó el largo. Sin
   * ese reparto los tres archivos serían copias exactas, perder uno no
   * costaría ninguna lectura y la medición saldría tranquilizadora por culpa
   * de la fixture, no del producto.
   */
  const EXCLUSIVO_CADA = 30;
  const instantesDe = (cual: 0 | 1 | 2) =>
    Array.from({ length: LECTURAS }, (_, i) => i).filter((i) =>
      i % EXCLUSIVO_CADA === 0
        ? Math.floor(i / EXCLUSIVO_CADA) % 3 === cual
        : true,
    );

  const largo = await libro(
    [
      'Date/Time',
      'Device ID',
      'Sensor Type',
      'Sensor Reading',
      'Peak Reading',
      'STEL Reading',
      'TWA Reading',
      'Sensor Units',
    ],
    instantesDe(0),
    (i) => [t(i), EQUIPO, 'O2', valor(i), '', 0.8, 0.3, '%vol'],
  );
  const deviceLog = await libro(
    [
      'Date/Time',
      'Event Type',
      'Device ID',
      'Sensor 1 Type',
      'Sensor 1 Reading',
      'Sensor 1 Unit',
    ],
    instantesDe(1),
    (i) => [t(i), 'Location', EQUIPO, 'O2', valor(i), '%vol'],
  );
  const deviceReport = await libro(
    [
      'User_DateTime',
      'Event_Type',
      'Unit_ID',
      'Sensor_1_Gas',
      'Sensor_1_Reading',
      'Sensor_1_Unit',
    ],
    instantesDe(2),
    (i) => [t(i), 'Location', EQUIPO, 'O2', valor(i), 'vol'],
  );
  // Los dos pivots son de una fila: solo entran por sus columnas de límite.
  const pivotPromedio = await libro(
    [
      'User',
      'Incident Date',
      'Sensor Type',
      'Promedio de Sensor Reading (Err Adj)',
      'Units',
      'Promedio de Low Limit',
      'Promedio de High Limit',
      'Over Limit',
    ],
    [0],
    () => [EQUIPO, `${DIA} 05:39 AM`, 'O2', 20.9, '%vol', 25, 22.5, 0],
  );
  const pivotTwa = await libro(
    [
      'User',
      'Incident Date',
      'Sensor Type',
      'Promedio de TWA Reading',
      'Units',
      'Promedio de TWA Limit',
      'Over Limit',
    ],
    [0],
    () => [EQUIPO, `${DIA} 05:39 AM`, 'H2S', 0.4, 'ppm', 10, 0],
  );

  return [
    { nombreArchivo: 'STEL.xlsx', buffer: largo },
    { nombreArchivo: 'DeviceLog.xlsx', buffer: deviceLog },
    { nombreArchivo: 'PROMEDIO.xlsx', buffer: pivotPromedio },
    { nombreArchivo: 'TWA.xlsx', buffer: pivotTwa },
    { nombreArchivo: `DATA ${EQUIPO}.xlsx`, buffer: deviceReport },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────

const conectar = () => {
  const cx = postgres(process.env.DATABASE_URL!, { max: 1 });
  return { cx, db: drizzle(cx) };
};

type Db = ReturnType<typeof drizzle>;

const servicioDe = (db: Db, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    { db, programaId: () => Promise.resolve(programaId) },
  );

// ─────────────────────────────────────────────────────────────────────────────
// El hijo: importa y va diciendo por dónde va. Es el que muere.

async function importador(): Promise<void> {
  const programaId = arg('programa', '');
  const dir = arg('dir', '');
  const nombres = arg('archivos', '').split('|').filter(Boolean);
  if (!programaId || !dir || nombres.length === 0)
    throw new Error('faltan --programa, --dir o --archivos');

  const { cx, db } = conectar();
  const svc = servicioDe(db, programaId);
  // Los libros ya están generados en disco: el hijo no los vuelve a armar, así
  // que todo lo que tarde a partir de aquí es leer y escribir en base.
  const archivos = nombres.map((nombreArchivo) => ({
    nombreArchivo,
    buffer: readFileSync(join(dir, `${nombreArchivo}.bin`)),
  }));

  // Su PID de PostgreSQL: es lo que el padre vigila para saber si la
  // transacción de un archivo está abierta. Mirar cualquier conexión de la
  // base confundiría al backend de desarrollo del usuario con este hijo.
  const [{ pid }] = (await db.execute(
    sql`SELECT pg_backend_pid()::int AS pid`,
  )) as unknown as Array<{ pid: number }>;
  process.stdout.write(`PID ${pid}\n`);

  await svc.importarLote(archivos, null);
  process.stdout.write('TERMINADO\n');
  await cx.end();
}

// ─────────────────────────────────────────────────────────────────────────────
// El padre.

/** Lo que hay en base de ese programa ahora mismo. */
async function auditar(db: Db, programaId: string) {
  const [fila] = (await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM gas_importaciones WHERE programa_id = ${programaId}) AS importaciones,
      (SELECT COUNT(*)::int FROM gas_lecturas      WHERE programa_id = ${programaId}) AS lecturas,
      (SELECT COUNT(*)::int FROM gas_lectura_fuentes f
         JOIN gas_lecturas l ON l.id = f.lectura_id
        WHERE l.programa_id = ${programaId})                                          AS fuentes,
      (SELECT COALESCE(SUM(filas_importadas), 0)::int FROM gas_importaciones
        WHERE programa_id = ${programaId})                                            AS declaradas
  `)) as unknown as Array<{
    importaciones: number;
    lecturas: number;
    fuentes: number;
    declaradas: number;
  }>;
  const archivos = (await db.execute(sql`
    SELECT tipo_export, filas_importadas
    FROM gas_importaciones WHERE programa_id = ${programaId}
    ORDER BY created_at
  `)) as unknown as Array<{ tipo_export: string; filas_importadas: number }>;
  return { ...fila, archivos };
}

interface Corte {
  matadoEn: string;
  segundos: number;
}

/**
 * Lanza el hijo, lo mata cuando `cuandoMatar` lo diga y devuelve cuándo fue.
 * SIGKILL, no SIGTERM: un `pm2 stop` da margen para cerrar, pero un corte de
 * luz o un OOM no, y es el peor caso el que hay que medir.
 *
 * `cuandoMatar` recibe el PID de PostgreSQL del hijo —`null` mientras aún no
 * lo ha dicho— y devuelve el motivo con el que matarlo, o `null` para seguir
 * esperando.
 */
function importarYMatar(
  programaId: string,
  dir: string,
  nombres: string[],
  cuandoMatar: (pid: number | null) => Promise<string | null>,
): Promise<Corte | 'terminó'> {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(
      process.execPath,
      [
        '-r',
        'ts-node/register',
        __filename,
        '--importador',
        `--programa=${programaId}`,
        `--dir=${dir}`,
        `--archivos=${nombres.join('|')}`,
      ],
      { cwd: join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] },
    );

    const t0 = Date.now();
    let pid: number | null = null;
    let resuelto = false;
    const acabar = (r: Corte | 'terminó') => {
      if (resuelto) return;
      resuelto = true;
      resolver(r);
    };

    hijo.stdout.on('data', (b: Buffer) => {
      const m = /PID (\d+)/.exec(b.toString());
      if (m) pid = Number(m[1]);
    });
    hijo.on('error', rechazar);
    hijo.on('exit', () => acabar('terminó'));

    void (async () => {
      while (!resuelto) {
        const motivo = await cuandoMatar(pid);
        if (resuelto) return;
        if (motivo) {
          hijo.kill('SIGKILL');
          acabar({ matadoEn: motivo, segundos: (Date.now() - t0) / 1000 });
          return;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    })();
  });
}

const n = (x: number) => x.toLocaleString('es-PE');

async function main(): Promise<void> {
  const { cx, db } = conectar();
  const dir = mkdtempSync(join(tmpdir(), 'qa-pe08-'));
  const programas: string[] = [];

  const nuevoPrograma = async (etiqueta: string): Promise<string> => {
    const [p] = (await db.execute(sql`
      INSERT INTO programas (nombre, codigo)
      VALUES ('QA PE-08 ' || ${etiqueta}, ${`QA-PE08-${randomUUID().slice(0, 8)}`})
      RETURNING id
    `)) as unknown as Array<{ id: string }>;
    programas.push(p.id);
    return p.id;
  };

  try {
    console.log('PE-08 · Recuperación ante caída');
    console.log(
      `Jornada de ${n(LECTURAS)} lecturas por archivo (24 h a 10 s), tres exports obligatorios.\n`,
    );

    process.stdout.write('Generando la jornada... ');
    const archivos = await jornada();
    for (const a of archivos)
      writeFileSync(join(dir, `${a.nombreArchivo}.bin`), a.buffer);
    console.log(
      `${archivos.map((a) => `${a.nombreArchivo} ${(a.buffer.length / 1048576).toFixed(1)} MB`).join(' · ')}\n`,
    );

    // ── Corte A: el proceso muere escribiendo el primer archivo ──────────────
    console.log('── Corte A · el proceso muere a media escritura ──');
    const progA = await nuevoPrograma('corte A');
    const nombres = archivos.map((x) => x.nombreArchivo);
    const corteA = await importarYMatar(progA, dir, nombres, async (pid) => {
      if (pid === null) return null;
      // La fila de `gas_importaciones` se inserta DENTRO de la transacción, así
      // que desde aquí no se ve hasta que confirma: no sirve para saber si ya
      // empezó. Lo que sí se ve es que ese backend tiene transacción abierta.
      const [{ abierta }] = (await db.execute(sql`
        SELECT COALESCE(
          (SELECT xact_start IS NOT NULL FROM pg_stat_activity WHERE pid = ${pid}),
          false
        ) AS abierta
      `)) as unknown as Array<{ abierta: boolean }>;
      return abierta ? 'con la transacción del primer archivo abierta' : null;
    });
    const a = await auditar(db, progA);
    console.log(
      corteA === 'terminó'
        ? '  !! el hijo terminó antes de poder matarlo: sube --lecturas y repite.'
        : `  Matado a los ${corteA.segundos.toFixed(2)} s, ${corteA.matadoEn}.`,
    );
    console.log(
      `  Queda en base: ${a.importaciones} importación(es), ${n(a.lecturas)} lectura(s), ${n(a.fuentes)} fuente(s).`,
    );
    const aLimpio = a.importaciones === 0 && a.lecturas === 0;
    console.log(
      aLimpio
        ? '  [OK] La transacción del archivo se deshizo entera: la base quedó como estaba.'
        : '  [FALLIDO] Quedaron datos de un archivo que nunca terminó de importarse.',
    );

    // ── Corte B: el proceso muere entre dos archivos ─────────────────────────
    console.log('\n── Corte B · el proceso muere entre dos archivos ──');
    const progB = await nuevoPrograma('corte B');
    const corteB = await importarYMatar(progB, dir, nombres, async () => {
      // Una importación solo se ve desde aquí cuando su transacción confirmó,
      // así que contarlas es contar archivos ya terminados. Se corta con los
      // cuatro primeros dentro: el que se queda fuera es el Device Report, un
      // obligatorio, mientras los dos pivots —que son opcionales— sí entraron.
      const [{ n: hechas }] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n FROM gas_importaciones WHERE programa_id = ${progB}
      `)) as unknown as Array<{ n: number }>;
      return hechas >= nombres.length - 1
        ? `con ${nombres.length - 1} de ${nombres.length} archivos confirmados`
        : null;
    });
    const b = await auditar(db, progB);
    console.log(
      corteB === 'terminó'
        ? '  !! el hijo terminó antes de poder matarlo: sube --lecturas y repite.'
        : `  Matado a los ${corteB.segundos.toFixed(2)} s, ${corteB.matadoEn}.`,
    );
    console.log(
      `  Queda en base: ${b.importaciones} importación(es) [${b.archivos.map((x) => x.tipo_export).join(', ')}], ${n(b.lecturas)} lectura(s).`,
    );

    // ¿Se nota que falta un archivo obligatorio?
    const svcB = servicioDe(db, progB);
    const cobertura = await svcB.cobertura();
    const faltanObligatorios = EXPORTS_OBLIGATORIOS_BLACKLINE.filter(
      (t) => !b.archivos.some((x) => x.tipo_export === t),
    );
    console.log(
      `  Exports obligatorios que no llegaron: ${faltanObligatorios.join(', ') || '(ninguno)'}`,
    );
    console.log(
      `  Y el checklist de cobertura dice: cubierto [${cobertura.cubierto.sort().join(', ')}] · falta [${cobertura.falta.join(', ') || 'nada'}]`,
    );
    console.log(
      `  Jornadas que da por incompletas: ${
        cobertura.jornadasIncompletas
          .map(
            (j) => `${j.equipo ?? '(sin equipo)'} sin ${j.faltan.join(', ')}`,
          )
          .join(' | ') || '(ninguna)'
      }`,
    );

    // Cuánto se perdió: se completa la jornada y se mide la diferencia.
    const progC = await nuevoPrograma('jornada completa');
    const svcC = servicioDe(db, progC);
    await svcC.importarLote(
      archivos.map((x) => ({ ...x })),
      null,
    );
    const c = await auditar(db, progC);
    const perdidas = c.lecturas - b.lecturas;
    console.log(
      `  La jornada completa son ${n(c.lecturas)} lecturas; tras el corte hay ${n(b.lecturas)}.`,
    );
    console.log(
      `  Lecturas que se quedan fuera: ${n(perdidas)} lecturas (${((perdidas / c.lecturas) * 100).toFixed(1)} %).`,
    );

    // ¿Avisa el módulo? No vale mirar `falta`: razona por aportes, y el Device
    // Log y el Device Report aportan lo mismo ('lecturas' y 'eventos'), así que
    // por ahí es imposible distinguir "llegaron los dos" de "llegó solo uno".
    // Eso era DEF-05. Lo que hay que mirar es `jornadasIncompletas`, que aplica
    // el juicio de `faltantesBlackline` sobre lo que hay guardado; y no basta
    // con que diga algo: tiene que nombrar al archivo que de verdad se quedó
    // fuera, o estaría avisando de otra cosa.
    const senalados = cobertura.jornadasIncompletas.flatMap((j) => j.faltan);
    const avisa =
      faltanObligatorios.length === 0 ||
      faltanObligatorios.every((t) => senalados.includes(t));
    console.log(
      faltanObligatorios.length === 0
        ? '  [n/a] El corte no dejó fuera ningún obligatorio; repetir con otro orden de subida.'
        : avisa
          ? '  [OK] Falta un obligatorio y el módulo lo señala por su nombre.'
          : `  [FALLIDO] Falta ${faltanObligatorios.join(' y ')}, que es obligatorio, y el módulo\n` +
            '           no lo señala: la jornada se presenta como si estuviera entera.',
    );

    // ── Veredicto ────────────────────────────────────────────────────────────
    console.log('\n── Veredicto PE-08 ──');
    console.log(
      `  Meta del libro: sin datos parciales (acordada). Se cumple si ningún corte deja datos sin avisar.`,
    );
    console.log(
      `  Corte a media escritura de un archivo: ${aLimpio ? 'sin datos parciales' : 'CON datos parciales'}.`,
    );
    console.log(
      `  Corte entre archivos: quedan ${b.importaciones} de ${archivos.length} archivos y se pierden ${n(perdidas)} lecturas; ` +
        `${avisa ? 'el módulo avisa' : 'el módulo NO avisa'}.`,
    );

    // El resultado se deja en disco porque quien escribe la hoja de estrés es
    // `qa-estres.mjs`, y en cada corrida la rehace desde el catálogo: si PE-08
    // escribiera su fila aquí, la siguiente corrida la borraría. Allí hay un
    // escenario PE-08 que lee este archivo y se niega a usarlo si está viejo.
    const fallos: string[] = [];
    if (!aLimpio)
      fallos.push(
        'un corte a media escritura dejó en base datos de un archivo que nunca terminó',
      );
    if (!avisa)
      fallos.push(
        `tras el corte falta ${faltanObligatorios.join(' y ')}, que es obligatorio, ` +
          `y el modulo no lo senala como jornada incompleta`,
      );
    const salida = {
      generadoEn: new Date().toISOString(),
      lecturasPorArchivo: LECTURAS,
      corteA: {
        matadoA: corteA === 'terminó' ? null : corteA.segundos,
        importaciones: a.importaciones,
        lecturas: a.lecturas,
        limpio: aLimpio,
      },
      corteB: {
        matadoA: corteB === 'terminó' ? null : corteB.segundos,
        archivosDentro: b.archivos.map((x) => x.tipo_export),
        obligatoriosFuera: faltanObligatorios,
        coberturaFalta: cobertura.falta,
        jornadasIncompletas: cobertura.jornadasIncompletas,
        lecturas: b.lecturas,
        lecturasCompleta: c.lecturas,
        lecturasPerdidas: perdidas,
        avisa,
      },
      fallos,
      detalle:
        `Corte a media escritura: quedan ${a.importaciones} importaciones y ${n(a.lecturas)} lecturas ` +
        `(la transaccion del archivo ${aLimpio ? 'se deshizo entera' : 'NO se deshizo'}). ` +
        `Corte entre archivos: entran ${b.importaciones} de ${archivos.length} ` +
        `[${b.archivos.map((x) => x.tipo_export).join(', ')}], se queda fuera ` +
        `${faltanObligatorios.join(' y ') || 'ningun obligatorio'}, se pierden ${n(perdidas)} de ${n(c.lecturas)} lecturas, ` +
        `la cobertura por aportes dice falta=[${cobertura.falta.join(', ') || 'nada'}] ` +
        `y el aviso de jornada incompleta dice [${
          cobertura.jornadasIncompletas
            .map(
              (j) => `${j.equipo ?? 'sin equipo'}: sin ${j.faltan.join('+')}`,
            )
            .join(' | ') || 'ninguna'
        }].`,
    };
    const ruta = join(__dirname, '..', 'reportes', 'pe08-resultado.json');
    writeFileSync(ruta, JSON.stringify(salida, null, 2) + '\n', 'utf8');
    console.log(`\n  Resultado para el libro: ${ruta}`);
    console.log(
      '  Para que entre en la hoja de estrés: npm run test:estres -- --incluir=PE-08',
    );
  } finally {
    // Pase lo que pase, no se queda nada. Solo se borran los programas que
    // creó esta corrida, por id, nunca por patrón de nombre.
    let restan = 0;
    for (const id of programas) {
      await db.execute(sql`DELETE FROM programas WHERE id = ${id}`);
      const [{ n: queda }] = (await db.execute(
        sql`SELECT COUNT(*)::int AS n FROM programas WHERE id = ${id}`,
      )) as unknown as Array<{ n: number }>;
      restan += queda;
    }
    console.log(
      `\nLimpieza: ${programas.length - restan} de ${programas.length} programa(s) de prueba borrado(s)` +
        (restan > 0 ? `, ${restan} SIN BORRAR.` : '. No queda nada.'),
    );
    rmSync(dir, { recursive: true, force: true });
    await cx.end();
  }
}

const esImportador = process.argv.includes('--importador');
void (esImportador ? importador() : main()).catch((e: Error) => {
  console.error(esImportador ? `importador: ${e.message}` : e);
  process.exit(1);
});
