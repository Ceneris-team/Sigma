/**
 * Ejecución QA de los casos del libro `QA_Casos_de_Prueba_y_RTM.xlsx` que
 * tratan de lo que escribe la persona encima de la jornada (Jorge Luis Sacayco
 * Rojas, 2026-09-30): CP-021 la justificación de una hora, CP-022 la
 * justificación de un episodio de alarma, CP-024 el portador obligatorio,
 * CP-025 la evacuación declarada y CP-031 el análisis guardado que caduca.
 * CP-065 y CP-066 (2026-10-14) cierran los criterios 3 y 4 de SIG HU-19
 * (SIG-778): el inicio no puede ir después del fin, y la evacuación exige sus
 * dos horas.
 *
 * Todos necesitan base. Lo que hay que verificar no es que un texto se
 * guarde —eso es un INSERT— sino que la hora y el episodio son dos cosas
 * distintas que no se pisan (`gas_justificaciones` contra
 * `gas_alarma_justificaciones`), y que la huella de hechos del asistente
 * cambia cuando cambia un umbral o una nota. Esas reglas viven en `serie()`,
 * en `seguridad()` y en `huellaHechos`; reescribirlas aquí sería probar la
 * copia.
 *
 * La jornada es la real del 2026-08-24 reducida a lo justo: O₂ estable con la
 * caída de 14 segundos a 19.5 %vol, que es exactamente la precondición que
 * pide CP-022 —una alarma mucho más corta que la hora que la contiene—. Para
 * CP-025 hace falta además un cruce de la alarma alta, así que va un día de
 * H₂S por encima de los 15 ppm de evacuación.
 *
 * Salvo la prueba de concurrencia (fixture propio eliminado en finally),
 * todo ocurre dentro de una transacción que SIEMPRE se deshace: al terminar
 * cada caso no queda ni el programa, ni una lectura, ni una nota, ni el
 * análisis cacheado. Nada sobrevive al test, ni siquiera cuando falla.
 *
 * CP-024 y CP-025 iban como `it.failing` mientras DEF-03 y DEF-04 estaban
 * abiertos. Se corrigieron el 2026-10-09 y ahora son pruebas normales.
 *
 * Sin DATABASE_URL todos los casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import leerPdf from 'pdf-parse/lib/pdf-parse.js';
import { Logger } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql, type SQL } from 'drizzle-orm';
import {
  AnalisisDatosService,
  type EpisodioAlarma,
  type GuardarUmbralInput,
  type JornadaSeguridad,
  type ParamsSerie,
} from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { ejecutarEnWorkerPdf } from '../../pdf-worker/contexto';
import * as clientePdf from '../../pdf-worker/cliente';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn(
    'Sin DATABASE_URL: CP-021, CP-022, CP-024, CP-025, CP-031, CP-065 y ' +
      'CP-066 quedan omitidos, no aprobados.',
  );
}

let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;

beforeAll(() => {
  if (!hayBase) return;
  cx = postgres(process.env.DATABASE_URL!, { max: 2 });
  db = drizzle(cx);
});
afterAll(async () => {
  if (cx) await cx.end();
});

async function justificarTodas(svc: AnalisisDatosService) {
  const [j] = await svc.seguridad({ equipo: EQUIPO, desde: DIA, hasta: DIA });
  for (const a of j.alarmas)
    await svc.guardarJustificacionAlarma(
      {
        equipo: EQUIPO,
        gas: a.gas,
        nivel: a.nivel,
        sentido: a.sentido,
        inicio: a.inicio,
        texto: 'Respuesta de campo documentada',
      },
      null,
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// La jornada sembrada.

/** Una lectura de la jornada: instante local y valor. */
type Lectura = [string, number];

/** El umbral del gas, tal como lo tendría `gas_umbrales` para el programa. */
interface Umbrales {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  stel: number | null;
  twa: number | null;
}

/** La cita que lleva un umbral sembrado del estándar, igual que en el arranque. */
let usuarioId: string;

const NORMA_CV = 'SSOst0026 6.1.5.A';

const O2_NORMA: Umbrales = {
  gas: 'O2',
  unidad: '%vol',
  limiteInferior: 19.5,
  limiteSuperior: 23.5,
  evacuacion: null,
  stel: null,
  twa: null,
};
const H2S_NORMA: Umbrales = {
  gas: 'H2S',
  unidad: 'ppm',
  limiteInferior: null,
  limiteSuperior: 10,
  evacuacion: 15,
  stel: 15,
  twa: 10,
};

const EQUIPO = 'QA-DETECTOR-01';
const DIA = '2026-08-24';

/** `n` lecturas desde `inicio`, cada `pasoSeg`, todas con el mismo valor. */
function serieCada(
  inicio: string,
  n: number,
  pasoSeg: number,
  valor: number,
): Lectura[] {
  const t0 = new Date(`${inicio}Z`).getTime();
  return Array.from({ length: n }, (_, i): Lectura => {
    const t = new Date(t0 + i * pasoSeg * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
    return [t, valor];
  });
}

/**
 * La jornada del 2026-08-24: O₂ en 20.9 %vol cada 5 min y, dentro del bloque
 * de las 06:35, la caída de 14 segundos a 19.5 con su lectura de vuelta. Es la
 * precondición literal de CP-022 —«alarma de 14 segundos contenida en una
 * hora»— y la misma serie que fija CP-015 en `qa-cp-jornada.spec.ts`.
 *
 * Las horas quedan en 06 y 07, que es lo que CP-021 necesita: una para
 * justificar y otra para comprobar que la nota no se le pega también.
 */
const CAIDA_O2: Lectura[] = [
  ...serieCada(`${DIA}T06:00:00`, 8, 300, 20.9),
  [`${DIA} 06:39:14`, 19.5],
  [`${DIA} 06:39:24`, 19.5],
  [`${DIA} 06:39:28`, 20.6],
  ...serieCada(`${DIA}T06:40:00`, 8, 300, 20.9),
];

/** El instante de la primera lectura que cruzó: la identidad del episodio. */
const INICIO_ALARMA = `${DIA}T06:39:14`;
const HORA_DE_LA_ALARMA = `${DIA}T06:00:00`;
const HORA_SIGUIENTE = `${DIA}T07:00:00`;

/**
 * El día de H₂S que CP-025 necesita: tranquilo en 2 ppm y un tramo por encima
 * de los 15 ppm de evacuación, que es el cruce que obliga a declarar si se
 * evacuó y a quién se avisó.
 */
const ALTA_H2S: Lectura[] = [
  ...serieCada(`${DIA}T06:00:00`, 6, 300, 2),
  [`${DIA} 06:30:10`, 18],
  [`${DIA} 06:30:20`, 18],
  [`${DIA} 06:30:30`, 3],
  ...serieCada(`${DIA}T06:35:00`, 6, 300, 2),
];

// ─────────────────────────────────────────────────────────────────────────────
// Harness: la jornada dentro de una transacción que se deshace.

/**
 * Señal de que el caso terminó y la transacción tiene que deshacerse. No es un
 * fallo: es la única forma de que `db.transaction` haga ROLLBACK.
 */
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback del registro de QA');
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Un gas sembrado: su fila de `gas_umbrales` y sus lecturas. */
interface GasSembrado {
  umbrales: Umbrales;
  lecturas: Lectura[];
}

/** Lo que recibe cada caso: el servicio de producción y la transacción. */
interface Contexto {
  svc: AnalisisDatosService;
  tx: Tx;
  programaId: string;
  filtro: SQL;
}

/**
 * El servicio de producción apuntando a la jornada sembrada. Se le da la
 * transacción como base: ejecuta su propio SQL, no una copia escrita aquí.
 */
const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    { db: tx, programaId: () => Promise.resolve(programaId) },
  );

/** Siembra los gases, corre `fn` contra ellos y lo deshace todo. */
async function enJornadaCon<T>(
  gases: GasSembrado[],
  fn: (c: Contexto) => Promise<T>,
): Promise<T> {
  const codigo = `QA-REG-${randomUUID().slice(0, 8)}`;
  try {
    await db.transaction(async (tx) => {
      const [programa] = (await tx.execute(sql`
        INSERT INTO programas (nombre, codigo, ia_habilitada) VALUES ('QA registro', ${codigo}, true)
        RETURNING id
      `)) as unknown as { id: string }[];
      const programaId = programa.id;
      // SS-12 / DEF-37: autor real, creado y revertido con la fixture.
      const [rolActor] = await tx.execute(
        sql`INSERT INTO roles(nombre, etiqueta) VALUES (${`ss12_${randomUUID().slice(0, 8)}`}, 'Actor SS-12') RETURNING id`,
      );
      const [actor] = await tx.execute(
        sql`INSERT INTO usuarios(rol_id, programa_id, nombres, apellidos, email, password_hash) VALUES (${rolActor.id}, ${programaId}, 'Actor', 'SS12', ${`ss12-${randomUUID()}@sigma.test`}, 'inutilizable-prueba') RETURNING id`,
      );
      usuarioId = actor.id as string;

      const [importacion] = (await tx.execute(sql`
        INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programaId}, 'qa-registro.xlsx')
        RETURNING id
      `)) as unknown as { id: string }[];

      for (const { umbrales: u } of gases) {
        await tx.execute(sql`
          INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior,
                                    evacuacion, stel, twa, fuente_norma)
          VALUES (${programaId}, ${u.gas}, ${u.unidad},
                  ${u.limiteInferior}, ${u.limiteSuperior},
                  ${u.evacuacion}, ${u.stel}, ${u.twa}, ${NORMA_CV})
        `);
      }

      // El `hash` es único por programa: en producción sale del contenido de
      // la fila; aquí basta con que dos lecturas no choquen entre sí.
      let n = 0;
      const filas = gases.flatMap(({ umbrales: u, lecturas }) =>
        lecturas.map(
          ([t, v]) =>
            sql`(${programaId}, ${importacion.id}, ${u.gas}, ${EQUIPO},
               ${t}::timestamp, ${v}, ${u.unidad}, false,
               ${`qa${String(n++).padStart(6, '0')}`})`,
        ),
      );
      await tx.execute(sql`
        INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                                  valor, unidad, es_prueba, hash)
        VALUES ${sql.join(filas, sql`, `)}
      `);

      const filtro = sql`
        l.programa_id = ${programaId} AND l.equipo = ${EQUIPO} AND NOT l.es_prueba
      `;
      throw new Deshacer(
        await fn({ svc: servicioDe(tx, programaId), tx, programaId, filtro }),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

/** Atajo para los casos de un solo gas, que son casi todos. */
const enJornada = <T>(
  umbrales: Umbrales,
  lecturas: Lectura[],
  fn: (c: Contexto) => Promise<T>,
): Promise<T> => enJornadaCon([{ umbrales, lecturas }], fn);

/** El rango de la pantalla para la jornada sembrada. */
const PARAMS_O2: ParamsSerie = {
  equipo: EQUIPO,
  gas: 'O2',
  desde: DIA,
  hasta: DIA,
};

/** La hora `hh` de la serie, tal como la recibe la tabla de la pantalla. */
const horaDe = async (svc: AnalisisDatosService, hora: string) =>
  (await svc.serie(PARAMS_O2)).horas.find((h) => h.hora === hora);

/** El episodio de alarma del día, tal como lo recibe la pantalla. */
async function episodioDe(
  svc: AnalisisDatosService,
  gas = 'O2',
): Promise<EpisodioAlarma> {
  const [jornada] = await svc.seguridad({
    equipo: EQUIPO,
    desde: DIA,
    hasta: DIA,
  });
  const episodio = jornada.alarmas.find((a) => a.gas === gas);
  if (!episodio)
    throw new Error(`la jornada sembrada no trae alarma de ${gas}`);
  return episodio;
}

// ─────────────────────────────────────────────────────────────────────────────

// El título de este describe no puede nombrar ningún caso: `qa-trazabilidad`
// se queda con el primer CP-nnn de los títulos padre, así que listarlos aquí
// le atribuiría a uno solo las pruebas de los cinco.
describeBase('QA · lo que la persona registra sobre la jornada', () => {
  jest.setTimeout(60_000);

  describe('CP-021 · la justificación de una hora persiste donde se escribió', () => {
    it('vuelve con la hora a la que se escribió, y solo con esa', async () => {
      const { escrita, siguiente } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => {
          await svc.guardarJustificacion(
            {
              equipo: EQUIPO,
              gas: 'O2',
              hora: HORA_DE_LA_ALARMA,
              texto: 'Texto de prueba: purga de la bomba a las 06:39.',
            },
            null,
          );
          // Se vuelve a pedir la serie entera, que es lo que hace la pantalla
          // al recargar: la nota no se lee de una variable en memoria.
          const serie = await svc.serie(PARAMS_O2);
          return {
            escrita: serie.horas.find((h) => h.hora === HORA_DE_LA_ALARMA)
              ?.justificacion,
            siguiente: serie.horas.find((h) => h.hora === HORA_SIGUIENTE)
              ?.justificacion,
          };
        },
      );

      expect(escrita).toBe('Texto de prueba: purga de la bomba a las 06:39.');
      // La hora de al lado sigue limpia: la nota es de una hora, no del día.
      expect(siguiente).toBeNull();
    });

    it('volver a escribir en la misma hora reemplaza, no acumula', async () => {
      const { texto, filas } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc, tx, programaId }) => {
          const guardar = (texto: string) =>
            svc.guardarJustificacion(
              { equipo: EQUIPO, gas: 'O2', hora: HORA_DE_LA_ALARMA, texto },
              null,
            );
          await guardar('Primera redacción.');
          await guardar('Segunda redacción, la que vale.');
          const [{ n: filas }] = (await tx.execute(sql`
            SELECT COUNT(*)::int AS n FROM gas_justificaciones
            WHERE programa_id = ${programaId} AND equipo = ${EQUIPO} AND gas = 'O2'
          `)) as unknown as { n: number }[];
          return {
            texto: (await horaDe(svc, HORA_DE_LA_ALARMA))?.justificacion,
            filas,
          };
        },
      );

      expect(texto).toBe('Segunda redacción, la que vale.');
      // Una hora tiene una nota: el UNIQUE por (programa, equipo, gas, hora).
      expect(filas).toBe(1);
    });

    it('guardar el texto vacío la borra, y la hora queda como si nunca se hubiera escrito', async () => {
      const { antes, despues, filas } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc, tx, programaId }) => {
          await svc.guardarJustificacion(
            {
              equipo: EQUIPO,
              gas: 'O2',
              hora: HORA_DE_LA_ALARMA,
              texto: 'Se escribió por error.',
            },
            null,
          );
          const antes = (await horaDe(svc, HORA_DE_LA_ALARMA))?.justificacion;
          await svc.guardarJustificacion(
            { equipo: EQUIPO, gas: 'O2', hora: HORA_DE_LA_ALARMA, texto: '  ' },
            null,
          );
          const [{ n: filas }] = (await tx.execute(sql`
            SELECT COUNT(*)::int AS n FROM gas_justificaciones
            WHERE programa_id = ${programaId}
          `)) as unknown as { n: number }[];
          return {
            antes,
            despues: (await horaDe(svc, HORA_DE_LA_ALARMA))?.justificacion,
            filas,
          };
        },
      );

      expect(antes).toBe('Se escribió por error.');
      expect(despues).toBeNull();
      // No queda una fila con el texto en blanco: se borra de verdad.
      expect(filas).toBe(0);
    });
  });

  describe('CP-022 · la justificación se pega al episodio, no a la hora que lo contiene', () => {
    /**
     * El caso crítico de RQ-14, y la razón de que haya dos tablas. La alarma
     * del 2026-08-24 duró 14 segundos dentro de una hora cuyo promedio es
     * 20.86 %vol: mirando la hora no pasó nada. Si la explicación se guardara
     * por horas, o el informe no tendría qué sustentar, o habría que explicar
     * una hora entera por culpa de catorce segundos.
     */
    it('la alarma dura 14 s y el promedio de su hora no delata nada', async () => {
      const { episodio, hora } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => ({
          episodio: await episodioDe(svc),
          hora: await horaDe(svc, HORA_DE_LA_ALARMA),
        }),
      );

      expect(episodio.duracionSeg).toBe(14);
      expect(episodio.inicio).toBe(INICIO_ALARMA);
      // La hora que la contiene sale con un promedio muy por encima del
      // límite: es la precondición del caso.
      expect(hora!.promedio).toBeGreaterThan(O2_NORMA.limiteInferior!);
      // Que esa hora quede marcada `fueraLimite` no la contradice: la marca
      // mira el extremo de la hora (aquí el mínimo de 19.5, el de la propia
      // alarma), no su promedio. Es justo lo que hace que 14 segundos no se
      // puedan explicar con una nota de hora.
      expect(hora!.minimo).toBe(19.5);
      expect(hora!.fueraLimite).toBe(true);
    });

    it('lo escrito en el episodio no aparece como justificación de la hora', async () => {
      const { episodio, hora } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => {
          await svc.guardarJustificacionAlarma(
            {
              equipo: EQUIPO,
              gas: 'O2',
              nivel: 'baja',
              sentido: 'bajo',
              inicio: INICIO_ALARMA,
              texto: 'Entrada a la labor con el ventilador todavía parado.',
            },
            null,
          );
          return {
            episodio: await episodioDe(svc),
            hora: await horaDe(svc, HORA_DE_LA_ALARMA),
          };
        },
      );

      expect(episodio.justificacion).toBe(
        'Entrada a la labor con el ventilador todavía parado.',
      );
      // La hora sigue sin justificación propia: son dos campos distintos y la
      // pantalla no debe dar por explicada la hora porque se explicó la alarma.
      expect(hora!.justificacion).toBeNull();
    });

    it('las dos conviven sin mezclarse: cada una vuelve con su texto', async () => {
      const { episodio, hora } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => {
          await svc.guardarJustificacionAlarma(
            {
              equipo: EQUIPO,
              gas: 'O2',
              nivel: 'baja',
              sentido: 'bajo',
              inicio: INICIO_ALARMA,
              texto: 'Lo del episodio.',
            },
            null,
          );
          await svc.guardarJustificacion(
            {
              equipo: EQUIPO,
              gas: 'O2',
              hora: HORA_DE_LA_ALARMA,
              texto: 'Lo de la hora.',
            },
            null,
          );
          return {
            episodio: await episodioDe(svc),
            hora: await horaDe(svc, HORA_DE_LA_ALARMA),
          };
        },
      );

      expect(episodio.justificacion).toBe('Lo del episodio.');
      expect(hora!.justificacion).toBe('Lo de la hora.');
    });

    it('borrar la nota del episodio no toca la de la hora', async () => {
      const { episodio, hora } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => {
          const alarma = (texto: string) =>
            svc.guardarJustificacionAlarma(
              {
                equipo: EQUIPO,
                gas: 'O2',
                nivel: 'baja',
                sentido: 'bajo',
                inicio: INICIO_ALARMA,
                texto,
              },
              null,
            );
          await alarma('Lo del episodio.');
          await svc.guardarJustificacion(
            {
              equipo: EQUIPO,
              gas: 'O2',
              hora: HORA_DE_LA_ALARMA,
              texto: 'Lo de la hora.',
            },
            null,
          );
          await alarma('');
          return {
            episodio: await episodioDe(svc),
            hora: await horaDe(svc, HORA_DE_LA_ALARMA),
          };
        },
      );

      expect(episodio.justificacion).toBeNull();
      expect(hora!.justificacion).toBe('Lo de la hora.');
    });

    /**
     * El PDF es el tercer paso del caso. Se comprueba sobre los datos que
     * reúne el informe, no sobre el PDF dibujado: lo que hay que verificar es
     * que el episodio llega con su propia explicación, y eso lo decide
     * `reunirDatos`.
     *
     * OBSERVACIÓN para el libro: el informe recoge la nota del episodio y NO
     * la de la hora —no consulta `gas_justificaciones` en ningún momento—. Se
     * presentan por separado en el sentido literal del caso, pero conviene
     * decidir en la reunión si la nota de hora tiene que salir también, porque
     * hoy se escribe y no se imprime.
     */
    it('el informe recoge la explicación del episodio, no la de la hora', async () => {
      const { deEpisodio, deHora } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc, tx }) => {
          await svc.guardarJustificacionAlarma(
            {
              equipo: EQUIPO,
              gas: 'O2',
              nivel: 'baja',
              sentido: 'bajo',
              inicio: INICIO_ALARMA,
              texto: 'Lo del episodio, que es lo que sustenta el informe.',
            },
            null,
          );
          await svc.guardarJustificacion(
            {
              equipo: EQUIPO,
              gas: 'O2',
              hora: HORA_DE_LA_ALARMA,
              texto: 'Lo de la hora.',
            },
            null,
          );

          const reporte = Object.assign(
            Object.create(
              AnalisisDatosReporteService.prototype,
            ) as AnalisisDatosReporteService,
            { db: tx, analisis: svc },
          ) as unknown as {
            reunirDatos(p: {
              equipo: string;
              desde: string;
              hasta: string;
            }): Promise<
              Array<{
                episodios: Array<{ justificacion: string | null }>;
                jornadas: JornadaSeguridad[];
              }>
            >;
          };
          const [bloque] = await reporte.reunirDatos({
            equipo: EQUIPO,
            desde: DIA,
            hasta: DIA,
          });
          return {
            deEpisodio: bloque.episodios.map((e) => e.justificacion),
            deHora: (await horaDe(svc, HORA_DE_LA_ALARMA))?.justificacion,
          };
        },
      );

      expect(deEpisodio).toEqual([
        'Lo del episodio, que es lo que sustenta el informe.',
      ]);
      // La de la hora sigue guardada y visible en la tabla: no se perdió, es
      // que el informe no la usa.
      expect(deHora).toBe('Lo de la hora.');
    });
  });

  describe('CP-031 · el análisis guardado caduca cuando cambian los hechos', () => {
    /**
     * La caché de `gas_analisis_ia` existe porque cada redacción se paga por
     * tokens. Lo que el caso verifica es que ese ahorro no llegue a devolver
     * un texto que describe otros datos.
     *
     * Aquí se sustituye la única cosa que no puede correr en QA —la llamada de
     * red al proveedor de IA— por una respuesta numerada, y se deja intacto
     * todo lo demás: `construirHechos`, la huella SHA-256, el UPSERT y la
     * comparación al leer. Sin clave el servicio ni siquiera toca la caché
     * (cae a reglas), así que se le pone una de mentira.
     */
    const respuesta = (n: number) =>
      JSON.stringify({
        riesgo: 'bajo',
        resumen: `Redacción número ${n}.`,
        hallazgos: [`Hallazgo de la redacción ${n}.`],
        recomendaciones: [
          {
            prioridad: 'media',
            titulo: 'Recomendación de prueba',
            detalle: 'Detalle de la recomendación de prueba.',
          },
        ],
        decision: 'Decisión de prueba.',
      });

    /**
     * El asistente de producción, con la llamada de red sustituida. Se asigna
     * sobre el prototipo en lugar de construirlo porque `proveedor` es privado:
     * `Object.assign` tipado sobre la clase no admite sobrescribirlo.
     */
    function asistenteDe(svc: AnalisisDatosService, tx: Tx) {
      let llamadas = 0;
      const asistente = Object.create(
        AnalisisDatosAsistenteService.prototype,
      ) as AnalisisDatosAsistenteService;
      Object.assign(asistente as unknown as Record<string, unknown>, {
        analisisDatos: svc,
        db: tx,
        // Un proveedor falso: basta con que no sea null para que se use la caché.
        proveedor: {
          nombre: 'gemini',
          modelo: 'qa-modelo',
          usaDatosParaMejorar: false,
          generar: () =>
            Promise.resolve({
              texto: respuesta(++llamadas),
              llamadas: [],
              crudo: null,
            }),
        },
        logger: new Logger('QA asistente'),
      });
      return { asistente, redacciones: () => llamadas };
    }

    const UMBRAL_O2: GuardarUmbralInput = {
      limiteInferior: 19.5,
      limiteSuperior: 23.5,
      evacuacion: null,
      holgura: null,
      stel: null,
      twa: null,
      umbralCambio: 0.5,
    };

    it('la segunda consulta sale de la caché: el mismo texto sin volver a redactar', async () => {
      const { uno, dos, redacciones } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc, tx }) => {
          const { asistente, redacciones } = asistenteDe(svc, tx);
          const uno = await asistente.analizar(PARAMS_O2);
          const dos = await asistente.analizar(PARAMS_O2);
          return { uno, dos, redacciones: redacciones() };
        },
      );

      // La primera se redacta y se guarda.
      expect(uno.cacheado).toBe(false);
      expect(uno.resumen).toBe('Redacción número 1.');
      // La segunda no se paga: mismo texto, marcado como guardado.
      expect(dos.cacheado).toBe(true);
      expect(dos.resumen).toBe('Redacción número 1.');
      expect(redacciones).toBe(1);
    });

    it('cambiar un umbral tira la caché y se vuelve a redactar', async () => {
      const { antes, despues, otraVez } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc, tx }) => {
          const { asistente } = asistenteDe(svc, tx);
          await asistente.analizar(PARAMS_O2);
          const antes = await asistente.analizar(PARAMS_O2);

          // Lo que haría el ingeniero desde la pantalla: mover el punto de
          // ajuste del O₂. Con 19.6 la caída de 19.5 sigue fuera, pero los
          // límites que vio el modelo ya no son los de ahora.
          await svc.guardarUmbral(
            'O2',
            {
              ...UMBRAL_O2,
              limiteInferior: 19.6,
            },
            usuarioId,
          );

          return {
            antes,
            despues: await asistente.analizar(PARAMS_O2),
            otraVez: await asistente.analizar(PARAMS_O2),
          };
        },
      );

      // Antes del cambio se estaba sirviendo lo guardado.
      expect(antes.cacheado).toBe(true);
      expect(antes.resumen).toBe('Redacción número 1.');
      // Después, el texto guardado describe otros límites: se descarta.
      expect(despues.cacheado).toBe(false);
      expect(despues.resumen).toBe('Redacción número 2.');
      // Y la nueva redacción pasa a ser la que se reutiliza.
      expect(otraVez.cacheado).toBe(true);
      expect(otraVez.resumen).toBe('Redacción número 2.');
    });

    it('escribir una justificación tira la caché, y corregir su texto también', async () => {
      const { conNota, notaCorregida, sinCambios } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc, tx }) => {
          const { asistente } = asistenteDe(svc, tx);
          await asistente.analizar(PARAMS_O2);

          const nota = (texto: string) =>
            svc.guardarJustificacion(
              { equipo: EQUIPO, gas: 'O2', hora: HORA_DE_LA_ALARMA, texto },
              null,
            );

          await nota('Purga de la bomba.');
          const conNota = await asistente.analizar(PARAMS_O2);

          // Corregir el texto no cambia cuántas horas están justificadas, solo
          // lo que dicen. Si la huella solo contara, el análisis seguiría
          // citando la redacción vieja.
          await nota('No fue la purga: entrada con el ventilador parado.');
          const notaCorregida = await asistente.analizar(PARAMS_O2);

          return {
            conNota,
            notaCorregida,
            sinCambios: await asistente.analizar(PARAMS_O2),
          };
        },
      );

      expect(conNota.cacheado).toBe(false);
      expect(conNota.resumen).toBe('Redacción número 2.');
      expect(notaCorregida.cacheado).toBe(false);
      expect(notaCorregida.resumen).toBe('Redacción número 3.');
      // Y sin tocar nada vuelve a servirse lo guardado: la caché sigue viva.
      expect(sinCambios.cacheado).toBe(true);
      expect(sinCambios.resumen).toBe('Redacción número 3.');
    });
  });

  /** CP-024: guardar avances sin portador; cerrar solo con evidencia completa. */
  describe('CP-024 - borrador parcial y cierre obligatorio (HU-SA86)', () => {
    const registro = (monitorista: string | null) => ({
      equipo: EQUIPO,
      fecha: DIA,
      horaInicio: '06:00',
      horaFin: '07:15',
      monitorista,
      acompanante: null,
      evacuacion: false,
      evacuacionHora: null,
      comunicadoA: null,
      comunicacionHora: null,
      observaciones: null,
    });
    it('guarda avances sin trabajador ni comunicacion; conserva campos omitidos', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) => {
        const r = await svc.guardarRegistroSeguridad(
          {
            ...registro(null),
            evacuacion: true,
            observaciones: 'Avance de campo',
          },
          null,
        );
        expect(r.estado).toBe('borrador');
        expect(r.cerradoEn).toBeNull();
        await svc.guardarRegistroSeguridad(
          { equipo: EQUIPO, fecha: DIA, acompanante: 'Asistente' },
          null,
        );
        const [j] = await svc.seguridad({
          equipo: EQUIPO,
          desde: DIA,
          hasta: DIA,
        });
        expect(j.registro).toMatchObject({
          monitorista: null,
          observaciones: 'Avance de campo',
          acompanante: 'Asistente',
          evacuacion: true,
          estado: 'borrador',
        });
      });
    });
    it.each([null, '   '])(
      'no cierra sin portador (%s) ni pierde avances',
      async (monitorista) => {
        await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) => {
          await svc.guardarRegistroSeguridad(
            { ...registro(monitorista), observaciones: 'Conservar' },
            null,
          );
          await expect(
            svc.guardarRegistroSeguridad(
              { equipo: EQUIPO, fecha: DIA, estado: 'cerrada' },
              null,
            ),
          ).rejects.toThrow(/trabajador/);
          const [j] = await svc.seguridad({
            equipo: EQUIPO,
            desde: DIA,
            hasta: DIA,
          });
          expect(j.registro).toMatchObject({
            estado: 'borrador',
            observaciones: 'Conservar',
          });
        });
      },
    );
    it('exige alarmas justificadas, persiste cerrada y bloquea cambios posteriores', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ svc, tx, programaId }) => {
        const r = { ...registro('Trabajador'), estado: 'cerrada' as const };
        await expect(svc.guardarRegistroSeguridad(r, null)).rejects.toThrow(
          /Justifica/,
        );
        await justificarTodas(svc);
        const cerrado = await svc.guardarRegistroSeguridad(r, null);
        expect(cerrado.estado).toBe('cerrada');
        expect(cerrado.cerradoEn).toBeTruthy();
        const [fila] = await tx.execute(
          sql`SELECT estado, cerrado_en FROM gas_registro_seguridad WHERE programa_id = ${programaId} AND equipo = ${EQUIPO}`,
        );
        expect(fila.estado).toBe('cerrada');
        expect(fila.cerrado_en).toBeTruthy();
        await expect(
          svc.guardarRegistroSeguridad(registro(null), null),
        ).rejects.toThrow(/cerrada/);
        const a = await episodioDe(svc, 'O2');
        await svc.guardarJustificacionAlarma(
          {
            equipo: EQUIPO,
            gas: a.gas,
            nivel: a.nivel,
            sentido: a.sentido,
            inicio: a.inicio,
            texto: '',
          },
          null,
        );
        const [j] = await svc.seguridad({
          equipo: EQUIPO,
          desde: DIA,
          hasta: DIA,
        });
        expect(j.registro).toMatchObject({
          estado: 'borrador',
          cerradoEn: null,
        });
      });
    });
    it('rechaza versiones obsoletas sin pisar cambios de otra sesion', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) => {
        const r = await svc.guardarRegistroSeguridad(registro(null), null);
        await svc.guardarRegistroSeguridad(
          {
            equipo: EQUIPO,
            fecha: DIA,
            version: r.version,
            observaciones: 'Otra sesion',
          },
          null,
        );
        await expect(
          svc.guardarRegistroSeguridad(
            {
              equipo: EQUIPO,
              fecha: DIA,
              version: r.version,
              observaciones: 'Obsoleto',
            },
            null,
          ),
        ).rejects.toThrow(/otra sesión/);
      });
    });
    it('una alarma alta impide cerrar sin evacuacion aun con portador', async () => {
      await enJornada(H2S_NORMA, ALTA_H2S, async ({ svc }) => {
        await expect(
          svc.guardarRegistroSeguridad(
            { ...registro('Trabajador'), estado: 'cerrada' },
            null,
          ),
        ).rejects.toThrow(/alarma alta/);
      });
    });
    it('el PDF diferencia un borrador de una jornada cerrada', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ svc, tx }) => {
        const reporte = Object.assign(
          Object.create(AnalisisDatosReporteService.prototype) as object,
          { db: tx, analisis: svc },
        ) as unknown as AnalisisDatosReporteService;
        // Sustituye solo el transporte de la cola; el worker dibuja y se
        // interpreta un PDF real con los datos consultados en PostgreSQL.
        const transporte = jest
          .spyOn(clientePdf, 'generarPdfRemoto')
          .mockImplementation((tipo, metodo, args) => {
            expect(tipo).toBe('reporte-gases');
            expect(metodo).toBe('renderizarDatos');
            return ejecutarEnWorkerPdf(() =>
              reporte.renderizarDatos(
                ...(args as Parameters<
                  AnalisisDatosReporteService['renderizarDatos']
                >),
              ),
            );
          });
        try {
          // Una copia Uint8Array independiente del pool de Buffer evita errores
          // XRef del lector PDF antiguo en el runner de CI.
          const parsePdf = leerPdf as (
            bytes: Uint8Array,
          ) => Promise<{ text: string }>;
          await svc.guardarRegistroSeguridad(registro('Trabajador'), null);
          // Este caso verifica el PDF dibujado; ejecuta el renderizador real
          // como lo hace el worker, sin requerir Redis ni omitir el PDF.
          const borrador = await ejecutarEnWorkerPdf(() =>
            reporte.generarPdf({
              equipo: EQUIPO,
              desde: DIA,
              hasta: DIA,
            }),
          );
          expect(
            (await parsePdf(Uint8Array.from(borrador.buffer))).text,
          ).toContain('BORRADOR');
          await justificarTodas(svc);
          await svc.guardarRegistroSeguridad(
            { equipo: EQUIPO, fecha: DIA, estado: 'cerrada' },
            null,
          );
          const cerrado = await ejecutarEnWorkerPdf(() =>
            reporte.generarPdf({
              equipo: EQUIPO,
              desde: DIA,
              hasta: DIA,
            }),
          );
          expect(
            (await parsePdf(Uint8Array.from(cerrado.buffer))).text,
          ).toContain('CERRADA');
        } finally {
          transporte.mockRestore();
        }
      });
    });
    it('dos sesiones concurrentes no crean ni cierran dos veces la misma jornada', async () => {
      const [p] = await db.execute(
        sql`INSERT INTO programas (nombre, codigo) VALUES ('QA concurrencia', ${'QA-CON-' + randomUUID().slice(0, 8)}) RETURNING id`,
      );
      try {
        const [imp] = await db.execute(
          sql`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${p.id}, 'qa-concurrente.csv') RETURNING id`,
        );
        await db.execute(
          sql`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior) VALUES (${p.id}, 'O2', '%vol', 19.5)`,
        );
        await db.execute(sql`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${p.id}, ${imp.id}, 'O2', ${EQUIPO}, ${DIA + ' 06:00:00'}::timestamp, 20.9, '%vol', false, ${randomUUID()})`);
        const svc = Object.assign(
          Object.create(AnalisisDatosService.prototype) as object,
          { db, programaId: () => Promise.resolve(p.id as string) },
        ) as unknown as AnalisisDatosService;
        const crear = () =>
          svc.guardarRegistroSeguridad(
            { ...registro('Trabajador'), version: null },
            null,
          );
        const creaciones = await Promise.allSettled([crear(), crear()]);
        expect(creaciones.filter((r) => r.status === 'fulfilled')).toHaveLength(
          1,
        );
        expect(creaciones.filter((r) => r.status === 'rejected')).toHaveLength(
          1,
        );
        const cerrar = () =>
          svc.guardarRegistroSeguridad(
            { equipo: EQUIPO, fecha: DIA, estado: 'cerrada', version: 1 },
            null,
          );
        const cierres = await Promise.allSettled([cerrar(), cerrar()]);
        expect(cierres.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(cierres.filter((r) => r.status === 'rejected')).toHaveLength(1);
        const [r] = await db.execute(
          sql`SELECT estado, version FROM gas_registro_seguridad WHERE programa_id = ${p.id}`,
        );
        expect(r).toMatchObject({ estado: 'cerrada', version: 2 });
      } finally {
        await db.execute(sql`DELETE FROM programas WHERE id = ${p.id}`);
      }
    });
    it.each(['lecturas', 'umbrales'])(
      'cambiar %s invalida el cierre conservando datos',
      async (tipo) => {
        await enJornada(O2_NORMA, CAIDA_O2, async ({ svc, tx, programaId }) => {
          await justificarTodas(svc);
          const cerrado = await svc.guardarRegistroSeguridad(
            { ...registro('Trabajador'), estado: 'cerrada' },
            null,
          );
          if (tipo === 'lecturas') {
            await tx.execute(
              sql`UPDATE gas_lecturas SET valor = valor + 0.01 WHERE programa_id = ${programaId}`,
            );
          } else {
            await tx.execute(
              sql`UPDATE gas_umbrales SET limite_inferior = 19.6 WHERE programa_id = ${programaId}`,
            );
          }
          const [j] = await svc.seguridad({
            equipo: EQUIPO,
            desde: DIA,
            hasta: DIA,
          });
          expect(j.registro).toMatchObject({
            estado: 'borrador',
            cerradoEn: null,
            monitorista: 'Trabajador',
          });
          expect(j.registro!.version).toBeGreaterThan(cerrado.version);
        });
      },
    );
    it('las alarmas de otro gas tambien impiden cerrar', async () => {
      await enJornadaCon(
        [
          { umbrales: O2_NORMA, lecturas: CAIDA_O2 },
          { umbrales: H2S_NORMA, lecturas: ALTA_H2S },
        ],
        async ({ svc }) => {
          const a = await episodioDe(svc, 'O2');
          await svc.guardarJustificacionAlarma(
            {
              equipo: EQUIPO,
              gas: a.gas,
              nivel: a.nivel,
              sentido: a.sentido,
              inicio: a.inicio,
              texto: 'Solo O2',
            },
            null,
          );
          await expect(
            svc.guardarRegistroSeguridad(
              {
                ...registro('Trabajador'),
                estado: 'cerrada',
                evacuacion: true,
                evacuacionHora: '06:35',
                comunicacionHora: '06:36',
                comunicadoA: 'Supervisor',
              },
              null,
            ),
          ).rejects.toThrow(/Justifica/);
        },
      );
    });
    it('sin alarmas se cierra sin inventar una evacuacion', async () => {
      await enJornada(
        O2_NORMA,
        CAIDA_O2.map(([t]) => [t, 20.9] as Lectura),
        async ({ svc }) => {
          const r = await svc.guardarRegistroSeguridad(
            { ...registro('Trabajador'), estado: 'cerrada' },
            null,
          );
          expect(r).toMatchObject({ estado: 'cerrada', evacuacion: false });
        },
      );
    });
    it('un cierre sin horas se rechaza, pero permite guardar esas observaciones', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) => {
        await svc.guardarRegistroSeguridad(
          {
            equipo: EQUIPO,
            fecha: DIA,
            monitorista: 'Trabajador',
            observaciones: 'Pendiente horas',
          },
          null,
        );
        await expect(
          svc.guardarRegistroSeguridad(
            { equipo: EQUIPO, fecha: DIA, estado: 'cerrada' },
            null,
          ),
        ).rejects.toThrow(/inicio y fin/);
      });
    });
    it('la base rechaza una cerrada sin portador incluso por SQL directo', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ tx, programaId }) => {
        await expect(
          tx.transaction(async (sp) => {
            await sp.execute(sql`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha, estado, cerrado_en, hora_inicio, hora_fin)
            VALUES (${programaId}, ${EQUIPO}, ${DIA}, 'cerrada', now(), '06:00', '07:15')`);
          }),
        ).rejects.toMatchObject({
          cause: { code: '23514', constraint_name: 'gas_jornada_cierre_check' },
        });
      });
    });
    it('invalidar un espacio no reabre cierres de otro espacio', async () => {
      await enJornada(O2_NORMA, CAIDA_O2, async ({ tx, programaId }) => {
        const [otro] = await tx.execute(
          sql`INSERT INTO programas (nombre, codigo) VALUES ('Otro QA', ${'QA-OTRO-' + randomUUID().slice(0, 8)}) RETURNING id`,
        );
        await tx.execute(sql`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha, estado, cerrado_en, hora_inicio, hora_fin, monitorista)
          VALUES (${otro.id}, ${EQUIPO}, ${DIA}, 'cerrada', now(), '06:00', '07:15', 'Otro trabajador')`);
        await tx.execute(
          sql`UPDATE gas_umbrales SET limite_inferior = 19.6 WHERE programa_id = ${programaId}`,
        );
        const [r] = await tx.execute(
          sql`SELECT estado FROM gas_registro_seguridad WHERE programa_id = ${otro.id}`,
        );
        expect(r.estado).toBe('cerrada');
      });
    });
    it.each(['24:00', '06:61', 'abc'])(
      'rechaza una hora invalida %s sin llegar a SQL',
      async (horaInicio) => {
        await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) => {
          await expect(
            svc.guardarRegistroSeguridad(
              { ...registro(null), horaInicio },
              null,
            ),
          ).rejects.toThrow(/Hora/);
        });
      },
    );
    it.each(['2026-02-30', '2026-13-01'])(
      'rechaza fecha invalida %s',
      async (fecha) => {
        await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) => {
          await expect(
            svc.guardarRegistroSeguridad({ equipo: EQUIPO, fecha }, null),
          ).rejects.toThrow(/fecha/);
        });
      },
    );
  });

  /**
   * CP-025 (DEF-04, corregido el 2026-10-09). Un día que cruzó la alarma alta
   * —H₂S ≥ 15 ppm— exige declarar la evacuación y a quién se comunicó. La API
   * rechaza la evacuación sin destinatario, y el formulario la cuenta como
   * pendiente: la jornada ya no puede presentarse «Completa» sin ese dato.
   */
  describe('CP-025 · la evacuación declarada exige a quién se comunicó', () => {
    const conEvacuacion = (comunicadoA: string | null) => ({
      estado: 'cerrada' as const,
      equipo: EQUIPO,
      fecha: DIA,
      horaInicio: '06:00',
      horaFin: '07:05',
      monitorista: 'Trabajador de prueba',
      acompanante: null,
      evacuacion: true,
      evacuacionHora: '06:35',
      comunicadoA,
      comunicacionHora: comunicadoA ? '06:36' : null,
      observaciones: null,
    });

    it('el día cruzó el nivel de evacuación, y sin destinatario no se guarda', async () => {
      const { error, tuvoAlarmaAlta } = await enJornada(
        H2S_NORMA,
        ALTA_H2S,
        async ({ svc }) => {
          const episodio = await episodioDe(svc, 'H2S');
          const error = await svc
            .guardarRegistroSeguridad(conEvacuacion(null), null)
            .then(
              () => null,
              (e: Error) => e.message,
            );
          return { error, tuvoAlarmaAlta: episodio.nivel };
        },
      );

      // La precondición del caso se cumple: el día cruzó el nivel de
      // evacuación del H₂S.
      expect(tuvoAlarmaAlta).toBe('alta');
      expect(error).toMatch(/comunic/);
    });

    it('con el destinatario se guarda y vuelve con la jornada', async () => {
      const registro = await enJornada(H2S_NORMA, ALTA_H2S, async ({ svc }) => {
        await justificarTodas(svc);
        await svc.guardarRegistroSeguridad(
          conEvacuacion('Supervisor de turno'),
          null,
        );
        const [jornada] = await svc.seguridad({
          equipo: EQUIPO,
          desde: DIA,
          hasta: DIA,
        });
        return jornada.registro;
      });

      expect(registro?.evacuacion).toBe(true);
      expect(registro?.comunicadoA).toBe('Supervisor de turno');
    });
  });

  /**
   * CP-065 (SIG HU-19, criterio 3; SIG-778). La jornada es de un solo día: si
   * la hora de inicio es posterior a la de fin, la API no la guarda. Inicio y
   * fin iguales sí se aceptan: «posterior» no incluye el mismo minuto.
   */
  describe('CP-065 · la jornada no se guarda con el inicio después del fin', () => {
    const conHoras = (horaInicio: string, horaFin: string) => ({
      equipo: EQUIPO,
      fecha: DIA,
      horaInicio,
      horaFin,
      monitorista: 'Trabajador de prueba',
      acompanante: null,
      evacuacion: false,
      evacuacionHora: null,
      comunicadoA: null,
      comunicacionHora: null,
      observaciones: null,
    });

    it('inicio 07:15 y fin 06:00 se rechaza nombrando las horas, y no queda nada guardado', async () => {
      const { error, guardado } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => {
          const error = await svc
            .guardarRegistroSeguridad(conHoras('07:15', '06:00'), null)
            .then(
              () => null,
              (e: Error) => e.message,
            );
          const [jornada] = await svc.seguridad({
            equipo: EQUIPO,
            desde: DIA,
            hasta: DIA,
          });
          return { error, guardado: jornada.registro };
        },
      );

      expect(error).toMatch(/inicio.*posterior.*fin/);
      expect(guardado).toBeNull();
    });

    it('un minuto de diferencia basta para rechazarlo', async () => {
      const error = await enJornada(O2_NORMA, CAIDA_O2, async ({ svc }) =>
        svc.guardarRegistroSeguridad(conHoras('06:01', '06:00'), null).then(
          () => null,
          (e: Error) => e.message,
        ),
      );
      expect(error).toMatch(/posterior/);
    });

    it('inicio antes del fin, o en el mismo minuto, se guarda', async () => {
      const [normal, igual] = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async ({ svc }) => [
          await svc.guardarRegistroSeguridad(conHoras('06:00', '07:15'), null),
          await svc.guardarRegistroSeguridad(conHoras('06:30', '06:30'), null),
        ],
      );
      expect([normal.horaInicio, normal.horaFin]).toEqual(['06:00', '07:15']);
      expect([igual.horaInicio, igual.horaFin]).toEqual(['06:30', '06:30']);
    });
  });

  /**
   * CP-066 (SIG HU-19, criterio 4; SIG-778). Un día que cruzó la alarma alta y
   * se declaró evacuado exige también la hora de evacuación y la de la
   * comunicación: sin ellas la evacuación no se puede ubicar frente a la
   * alarma que la obligó. Complementa a CP-025, que exige el destinatario.
   */
  describe('CP-066 · la evacuación declarada exige sus dos horas', () => {
    const conEvacuacion = (
      evacuacionHora: string | null,
      comunicacionHora: string | null,
    ) => ({
      estado: 'cerrada' as const,
      equipo: EQUIPO,
      fecha: DIA,
      horaInicio: '06:00',
      horaFin: '07:05',
      monitorista: 'Trabajador de prueba',
      acompanante: null,
      evacuacion: true,
      evacuacionHora,
      comunicadoA: 'Supervisor de turno',
      comunicacionHora,
      observaciones: null,
    });

    it.each([
      ['sin hora de evacuación', null, '06:36'],
      ['sin hora de comunicación', '06:35', null],
      ['sin ninguna de las dos', null, null],
    ])(
      'el día cruzó el nivel de evacuación y, %s, no se guarda',
      async (_caso, evacuacionHora, comunicacionHora) => {
        const { error, tuvoAlarmaAlta, guardado } = await enJornada(
          H2S_NORMA,
          ALTA_H2S,
          async ({ svc }) => {
            const episodio = await episodioDe(svc, 'H2S');
            const error = await svc
              .guardarRegistroSeguridad(
                conEvacuacion(evacuacionHora, comunicacionHora),
                null,
              )
              .then(
                () => null,
                (e: Error) => e.message,
              );
            const [jornada] = await svc.seguridad({
              equipo: EQUIPO,
              desde: DIA,
              hasta: DIA,
            });
            return {
              error,
              tuvoAlarmaAlta: episodio.nivel,
              guardado: jornada.registro,
            };
          },
        );

        expect(tuvoAlarmaAlta).toBe('alta');
        expect(error).toMatch(
          /hora de evacuación y la hora de la comunicación/,
        );
        expect(guardado).toBeNull();
      },
    );

    it('con las dos horas se guarda y vuelve con la jornada', async () => {
      const registro = await enJornada(H2S_NORMA, ALTA_H2S, async ({ svc }) => {
        await justificarTodas(svc);
        await svc.guardarRegistroSeguridad(
          conEvacuacion('06:35', '06:36'),
          null,
        );
        const [jornada] = await svc.seguridad({
          equipo: EQUIPO,
          desde: DIA,
          hasta: DIA,
        });
        return jornada.registro;
      });

      expect(registro?.evacuacionHora).toBe('06:35');
      expect(registro?.comunicacionHora).toBe('06:36');
    });
  });

  /**
   * CP-027 · crítico. Pide una jornada con AL MENOS DOS episodios y comparar,
   * uno por uno, lo que dice la pantalla contra el informe PDF: cantidad, hora
   * de inicio, duración y pico. La jornada real del 24/08 trae uno solo, así
   * que aquí se siembran dos tramos de H₂S separados por 20 minutos —más que
   * los 10 que fusionan dos cruces en un episodio (CP-016/CP-017)—.
   *
   * La pantalla los lee de `seguridad()`, que es lo que pinta la tarjeta
   * «Registro de la jornada» con su duración (OBS-05 se anotó mirando los KPI,
   * no esa tarjeta). El PDF los lee de `reunirDatos()`. Lo que se compara es
   * lo que sale de las dos, no la consulta que comparten.
   */
  describe('CP-027 · las alarmas de la pantalla y las del PDF son las mismas', () => {
    const DOS_EPISODIOS: Lectura[] = [
      ...serieCada(`${DIA}T06:00:00`, 6, 300, 2),
      [`${DIA} 06:30:10`, 18],
      [`${DIA} 06:30:40`, 21],
      [`${DIA} 06:31:05`, 3],
      ...serieCada(`${DIA}T06:35:00`, 4, 300, 2),
      [`${DIA} 06:51:00`, 16],
      [`${DIA} 06:51:30`, 17],
      [`${DIA} 06:52:20`, 4],
      ...serieCada(`${DIA}T06:55:00`, 6, 300, 2),
    ];

    it('coinciden en cantidad, hora de inicio, duración y pico', async () => {
      const { pantalla, pdf } = await enJornada(
        H2S_NORMA,
        DOS_EPISODIOS,
        async ({ svc, tx }) => {
          const [jornada] = await svc.seguridad({
            equipo: EQUIPO,
            desde: DIA,
            hasta: DIA,
          });
          const reporte = Object.assign(
            Object.create(
              AnalisisDatosReporteService.prototype,
            ) as AnalisisDatosReporteService,
            { db: tx, analisis: svc },
          ) as unknown as {
            reunirDatos(p: {
              equipo: string;
              desde: string;
              hasta: string;
            }): Promise<
              Array<{
                episodios: Array<{
                  inicio: string;
                  duracionSeg: number;
                  pico: number;
                  nivel: string;
                }>;
              }>
            >;
          };
          const [bloque] = await reporte.reunirDatos({
            equipo: EQUIPO,
            desde: DIA,
            hasta: DIA,
          });
          // El PDF escribe la hora con espacio y la pantalla con «T»: es formato,
          // no otra hora.
          return {
            pantalla: jornada.alarmas.map((a) => ({
              inicio: a.inicio,
              duracionSeg: a.duracionSeg,
              pico: a.pico,
              nivel: a.nivel,
            })),
            pdf: bloque.episodios.map((e) => ({
              inicio: e.inicio.replace(' ', 'T'),
              duracionSeg: e.duracionSeg,
              pico: e.pico,
              nivel: e.nivel,
            })),
          };
        },
      );

      console.log('    CP-027 · pantalla:', JSON.stringify(pantalla));
      console.log('    CP-027 · PDF     :', JSON.stringify(pdf));
      // La precondición: dos episodios, no uno partido en dos eventos.
      expect(pantalla).toHaveLength(2);
      expect(pdf).toEqual(pantalla);
      // Y cada uno con su duración real, no cero: es el dato que faltaba comparar.
      expect(pantalla.every((a) => a.duracionSeg > 0)).toBe(true);
    });
  });
});
