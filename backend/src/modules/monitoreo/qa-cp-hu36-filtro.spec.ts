/**
 * Ejecución QA de MIN-32 (HU-36) · filtrar el rango con fecha y hora.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-hu36-filtro.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
 *
 * CP-033 se ejecutó en navegador; esto es su parte automática, contra el
 * `serie()` y el `seguridad()` de producción: lo que pinta la pantalla al
 * cambiar «Desde» y «Hasta». Tres días de H₂S, cada uno con un valor distinto
 * (1, 2 y 3 ppm) para que se note de qué día sale cada hora, y un pico de
 * 12 ppm el 30/09 a las 10:10.
 */
import {
  describeBase,
  conectarBase,
  enTransaccion,
  programa,
  analisisDe,
  sembrarLecturas,
  cada,
  umbralH2S,
  restos,
} from './qa-sprint2.harness';

conectarBase('CP-033 (parte automática)');

const EQUIPO = 'QA-FILTRO-01';
const jornada = [
  ...cada('2026-09-28T06:00:00', 96, 300, 1),
  ...cada('2026-09-29T06:00:00', 96, 300, 2),
  ...cada('2026-09-30T06:00:00', 50, 300, 3),
  ['2026-09-30 10:10:30', 12] as [string, number],
  ...cada('2026-09-30T10:15:00', 46, 300, 3),
];

/** Corre `fn` con la jornada sembrada y devuelve lo que mide. */
const conJornada = <T>(
  fn: (svc: ReturnType<typeof analisisDe>) => Promise<T>,
): Promise<T> =>
  enTransaccion(async (tx) => {
    const p = await programa(tx, 'QA-HU36');
    await umbralH2S(tx, p.id);
    await sembrarLecturas(tx, p.id, EQUIPO, 'H2S', 'ppm', jornada);
    return fn(analisisDe(tx, p.id));
  });

const horasDe = (
  svc: ReturnType<typeof analisisDe>,
  desde?: string,
  hasta?: string,
) =>
  svc
    .serie({ equipo: EQUIPO, gas: 'H2S', desde, hasta })
    .then((s) =>
      s.horas.map((h) => ({ hora: h.hora, max: h.maximo, n: h.lecturas })),
    );

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-32 · filtro de fecha y hora', () => {
  jest.setTimeout(60_000);

  describe('CP-033 · el rango con fecha y hora acota la serie', () => {
    it('sin rango la serie trae los tres días, con las horas sin medición entre jornadas', async () => {
      const horas = await conJornada((svc) => horasDe(svc));
      const medidas = horas.filter((h) => h.n > 0);
      expect([...new Set(medidas.map((h) => h.hora.slice(0, 10)))]).toEqual([
        '2026-09-28',
        '2026-09-29',
        '2026-09-30',
      ]);
      // 8 + 8 + 9 horas medidas (el 30 llega a las 14:00); el resto son las
      // horas de noche que la tabla muestra como «sin medición».
      expect(medidas).toHaveLength(25);
      expect(horas.filter((h) => h.n === 0).every((h) => h.max === null)).toBe(
        true,
      );
    });

    it('una fecha sola cubre el día entero y solo ese día', async () => {
      const horas = await conJornada((svc) =>
        horasDe(svc, '2026-09-29', '2026-09-29'),
      );
      expect(horas.map((h) => h.hora)).toEqual(
        ['06', '07', '08', '09', '10', '11', '12', '13'].map(
          (h) => `2026-09-29T${h}:00:00`,
        ),
      );
      // Todas las horas son del 29: ninguna trae el 1 ppm del 28 ni el 3 del 30.
      expect(new Set(horas.map((h) => h.max))).toEqual(new Set([2]));
    });

    it('con hora corta en esa hora: 10:00 a 11:00 son la hora 10 y la lectura de las 11:00 en punto', async () => {
      const horas = await conJornada((svc) =>
        horasDe(svc, '2026-09-30T10:00:00', '2026-09-30T11:00:00'),
      );
      expect(horas).toEqual([
        { hora: '2026-09-30T10:00:00', max: 12, n: 12 },
        { hora: '2026-09-30T11:00:00', max: 3, n: 1 },
      ]);
    });

    it('«hasta» incluye su segundo y nada más: 10:59:59 deja fuera la lectura de las 11:00', async () => {
      const horas = await conJornada((svc) =>
        horasDe(svc, '2026-09-30T10:00:00', '2026-09-30T10:59:59'),
      );
      expect(horas.map((h) => h.hora)).toEqual(['2026-09-30T10:00:00']);
    });

    it('un rango sin lecturas devuelve la serie vacía, no horas en cero', async () => {
      const horas = await conJornada((svc) =>
        horasDe(svc, '2026-10-05', '2026-10-06'),
      );
      expect(horas).toEqual([]);
    });

    it('el registro de la jornada respeta el mismo rango', async () => {
      const jornadas = await conJornada((svc) =>
        svc.seguridad({
          equipo: EQUIPO,
          desde: '2026-09-29',
          hasta: '2026-09-30',
        }),
      );
      expect(jornadas.map((j) => j.fecha).sort()).toEqual([
        '2026-09-29',
        '2026-09-30',
      ]);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HU36'])).toBe(0);
    });
  });
});
