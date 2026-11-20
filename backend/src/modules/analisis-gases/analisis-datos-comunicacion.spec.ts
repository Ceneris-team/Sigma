import { Logger } from '@nestjs/common';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { config } from 'dotenv';
import { Pool, PoolClient } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import {
  AnalisisDatosAsistenteService,
  analisisPorReglas,
  construirHechos,
} from './asistente/analisis-datos-asistente.service';
import type { JornadaSeguridad, Serie } from './analisis-datos.service';
import type { ProveedorIA } from './asistente/ia/proveedor-ia';
import { evaluarCalidad } from './calidad-medicion';

const params = { equipo: 'detector-20', gas: 'SO2' };
const evento = (
  hora: string,
  evento = 'High threshold detected',
  esPrueba = false,
) => ({
  t: `2026-10-23T${hora}`,
  evento,
  valor: 6,
  esPrueba,
});

function serieBase(): Serie {
  return {
    ...params,
    origen: 'blackline',
    unidad: 'ppm',
    umbral: { limiteInferior: null, limiteSuperior: 2, stel: 5, twa: 1 },
    jornadaHoras: 12,
    horasReparto: 12,
    jornadaMin: 720,
    factorJornada: 0.5,
    twaNorma: 2,
    horas: [
      {
        hora: '2026-10-23T06:00:00',
        lecturas: 12,
        intervalos: 12,
        promedio: 0.5,
        minimo: 0,
        maximo: 1,
        fueraLimite: false,
        horasDesdeAnterior: null,
        inflexion: false,
        justificacion: null,
      },
    ],
    exposicion: {
      pico: { valor: 1, hora: '2026-10-23T06:10:00' },
      minimo: { valor: 0, hora: '2026-10-23T06:00:00' },
      stel: null,
      twa: null,
      aplicaExposicion: true,
      lecturas: 12,
      negativas: 0,
      coberturaMin: 60,
      periodoMin: 60,
    },
    eventos: [],
    rafagas: [],
  } as unknown as Serie;
}

/** Conserva las filas y usa los parámetros SQL reales del filtro de programa/serie. */
function cacheDePrueba() {
  const filas = new Map<string, Record<string, unknown>>();
  const dialecto = new PgDialect();
  const db = {
    select: (columnas?: unknown) => ({
      from: () => ({
        where: (filtro: SQL) => ({
          limit: () =>
            Promise.resolve(
              columnas
                ? [{ iaHabilitada: true }]
                : [
                    filas.get(
                      JSON.stringify(dialecto.sqlToQuery(filtro).params),
                    ),
                  ].filter(Boolean),
            ),
        }),
      }),
    }),
    insert: () => ({
      values: (fila: Record<string, unknown>) => ({
        onConflictDoUpdate: () => {
          const clave = [
            fila.programaId,
            fila.equipo,
            fila.gas,
            fila.desde,
            fila.hasta,
            fila.jornadaHoras,
          ];
          filas.set(JSON.stringify(clave), {
            ...fila,
            createdAt: '2026-10-23T12:00:00Z',
          });
          return Promise.resolve();
        },
      }),
    }),
  };
  return { db, filas };
}

function proveedorDePrueba() {
  const generar = jest.fn().mockResolvedValue({
    texto: JSON.stringify({
      riesgo: 'bajo',
      resumen: 'Resultado de la serie.',
      hallazgos: ['Promedio estable.'],
      recomendaciones: [
        {
          prioridad: 'baja',
          titulo: 'Informar el resultado',
          detalle:
            'Comunicar al destinatario registrado en el reporte del periodo.',
        },
      ],
      decision:
        'Informar al destinatario registrado en el reporte del periodo.',
    }),
    llamadas: [],
    crudo: null,
  });
  const proveedor: ProveedorIA = {
    nombre: 'gemini',
    modelo: 'prueba',
    usaDatosParaMejorar: false,
    generar,
  };
  return { proveedor, generar };
}

function escenario(
  proveedor: ProveedorIA | null = null,
  cache = cacheDePrueba(),
) {
  const serie = serieBase();
  let programaId = 'programa-a';
  const datos = {
    serie: jest.fn(() => Promise.resolve(serie)),
    seguridad: jest.fn((): Promise<JornadaSeguridad[]> => Promise.resolve([])),
    programaId: () => Promise.resolve(programaId),
  };
  return {
    serie,
    datos,
    cache,
    cambiarPrograma: (id: string) => {
      programaId = id;
    },
    servicio: new AnalisisDatosAsistenteService(
      datos as never,
      cache.db as never,
      proveedor,
    ),
  };
}

describe('HU-20: recomendación de comunicación', () => {
  beforeEach(() =>
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
  );
  afterEach(() => jest.restoreAllMocks());

  it('informa el resultado del periodo y reconoce que falta registrar un destinatario', () => {
    const a = analisisPorReglas(construirHechos(serieBase()));
    expect(a.riesgo).toBe('bajo');
    expect(a.decision).toMatch(/reporte del periodo/);
    expect(a.decision).toMatch(/no hay ninguno registrado/);
    expect(a.recomendaciones[0].detalle).not.toMatch(
      /ventil|respirador|calibrar/,
    );
  });

  it('conserva la jornada de 12 h y el límite TWA ya ajustado en los hechos enviados', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    await e.servicio.analizar(params);
    const [solicitud] = generar.mock.calls[0] as [
      { turnos: { texto: string }[] },
    ];
    const enviados = JSON.parse(
      solicitud.turnos[0].texto.split('\n').slice(1).join('\n'),
    ) as {
      jornada: unknown;
      limites: { twa: number };
    };
    expect(enviados.jornada).toEqual({
      horas: 12,
      horasReparto: 12,
      factorLimiteTwa: 0.5,
    });
    expect(enviados.limites.twa).toBe(1);
  });

  it('cuenta episodios Blackline y separa pruebas y eventos de fin', () => {
    const s = serieBase();
    s.eventos = [
      evento('06:00:00', 'Gas bump', true),
      evento('06:10:00'),
      evento('06:10:10', 'Peak reading'),
      evento('06:10:15', 'High threshold ended'),
      evento('07:00:00'),
    ];
    const h = construirHechos(s);
    expect(h.alarmas.total).toBe(2);
    expect(h.alarmas.pruebas).toBe(1);
    const a = analisisPorReglas(h);
    expect(a.hallazgos.join(' ')).toMatch(/2 alarmas/);
    expect(a.riesgo).toBe('alto');
    expect(a.decision).toMatch(/alarmas/);
    expect(a.decision).not.toMatch(/no hay nada/);
  });

  it('mantiene el conteo real en los hallazgos aunque la IA omita las alarmas', async () => {
    const { proveedor } = proveedorDePrueba();
    const e = escenario(proveedor);
    e.serie.eventos = [evento('06:10:00')];
    const a = await e.servicio.analizar(params);
    expect(a.motor).toBe('ia');
    expect(a.hallazgos[0]).toMatch(/1 alarma/);
    expect(a.riesgo).toBe('alto');
  });

  it('sin límites no afirma que el periodo fue seguro', () => {
    const s = serieBase();
    s.umbral.limiteSuperior = null;
    const a = analisisPorReglas(construirHechos(s));
    expect(a.riesgo).toBe('moderado');
    expect(a.decision).toMatch(/información insuficiente/);
    expect(a.recomendaciones[0].detalle).toMatch(/no hay límites configurados/);
    expect(a.decision).not.toMatch(/no hay nada/);
  });

  it('sin lecturas no llama a IA ni concluye que no hubo excedencias', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    e.serie.horas = [];
    e.serie.exposicion.lecturas = 0;
    e.serie.exposicion.pico = null;
    e.serie.exposicion.minimo = null;
    const a = await e.servicio.analizar(params);
    expect(generar).not.toHaveBeenCalled();
    expect(a.motor).toBe('reglas');
    expect(a.riesgo).toBe('moderado');
    expect(a.hallazgos.join(' ')).toMatch(/No hay lecturas suficientes/);
    expect(a.decision).toMatch(/falta de lecturas/);
    expect(a.resumen).not.toMatch(/Sin horas fuera/);
  });

  it('HU-14: comunica cobertura insuficiente sin pedir una interpretación al proveedor', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    e.serie.calidad = evaluarCalidad(120, 30, 5);
    const a = await e.servicio.analizar(params);
    expect(a.motor).toBe('reglas');
    expect(a.riesgo).toBe('moderado');
    expect(a.decision).toMatch(/cobertura insuficiente/);
    expect(a.decision).not.toMatch(/límites pendientes/);
    expect(generar).not.toHaveBeenCalled();
  });

  it('advierte cobertura insuficiente en el sustento y la decisión', () => {
    const s = serieBase();
    s.exposicion.coberturaMin = 20;
    const a = analisisPorReglas(construirHechos(s));
    expect(a.riesgo).toBe('moderado');
    expect(a.hallazgos.join(' ')).toMatch(/33 %/);
    expect(a.decision).toMatch(/limitaciones/);
  });

  it.each(['twa', 'stel'] as const)(
    'comunica %s excedido aunque el promedio horario no salga de límite',
    (tipo) => {
      const s = serieBase();
      if (tipo === 'twa')
        s.exposicion.twa = {
          valor: 2,
          fecha: '2026-10-23',
          confiable: true,
        } as Serie['exposicion']['twa'];
      else
        s.exposicion.stel = {
          valor: 6,
          inicio: '2026-10-23T06:10:00',
          confiable: true,
        } as Serie['exposicion']['stel'];
      const a = analisisPorReglas(construirHechos(s));
      expect(a.riesgo).toBe(tipo === 'twa' ? 'critico' : 'alto');
      expect(a.decision).toMatch(/exposición/);
      expect(a.recomendaciones[0].detalle).toContain(tipo.toUpperCase());
      expect(a.decision).not.toMatch(/no hay nada/);
    },
  );

  it('sin proveedor usa reglas, lo indica y persiste el resultado', async () => {
    const e = escenario();
    const a = await e.servicio.analizar(params);
    const b = await e.servicio.analizar(params);
    expect(a.aviso).toMatch(/IA no configurada/);
    expect(a.cacheado).toBe(false);
    expect(b.motor).toBe('reglas');
    expect(b.cacheado).toBe(true);
    expect(b.decision).toBe(a.decision);
    expect(b.generadoEn).toBeTruthy();
    expect(e.cache.filas.size).toBe(1);
  });

  it('reabrir los mismos datos reutiliza IA sin gastar otra llamada', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    await e.servicio.analizar(params);
    expect((await e.servicio.analizar(params)).cacheado).toBe(true);
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('abrir una serie sin análisis devuelve null sin llamar al proveedor', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    expect(await e.servicio.analisisGuardado(params)).toBeNull();
    expect(generar).not.toHaveBeenCalled();
    expect(e.cache.filas.size).toBe(0);
  });

  it('al reabrir muestra lo guardado y rechaza una caché de datos anteriores', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    await e.servicio.analizar(params);
    expect((await e.servicio.analisisGuardado(params))?.cacheado).toBe(true);
    e.serie.eventos.push(evento('06:10:00'));
    expect(await e.servicio.analisisGuardado(params)).toBeNull();
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('volver a analizar omite la caché y genera una respuesta nueva', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    await e.servicio.analizar(params);
    expect(
      (await e.servicio.analizar(params, { refrescar: true })).cacheado,
    ).toBe(false);
    expect(generar).toHaveBeenCalledTimes(2);
  });

  it('cambiar los hechos invalida lo guardado', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    await e.servicio.analizar(params);
    e.serie.eventos.push(evento('06:10:00'));
    expect((await e.servicio.analizar(params)).cacheado).toBe(false);
    expect(generar).toHaveBeenCalledTimes(2);
  });

  it('el mismo equipo en otro programa no reutiliza el análisis ajeno', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor);
    await e.servicio.analizar(params);
    e.cambiarPrograma('programa-b');
    expect((await e.servicio.analizar(params)).cacheado).toBe(false);
    expect(generar).toHaveBeenCalledTimes(2);
    expect(e.cache.filas.size).toBe(2);
  });

  it('un cambio de proveedor conserva el análisis hasta pedir refrescar', async () => {
    const cache = cacheDePrueba();
    await escenario(null, cache).servicio.analizar(params);
    const { proveedor, generar } = proveedorDePrueba();
    const e = escenario(proveedor, cache);
    expect((await e.servicio.analizar(params)).motor).toBe('reglas');
    expect(generar).not.toHaveBeenCalled();
    expect((await e.servicio.analizar(params, { refrescar: true })).motor).toBe(
      'ia',
    );
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('un fallo del proveedor usa reglas, avisa y conserva el respaldo en caché', async () => {
    const { proveedor, generar } = proveedorDePrueba();
    generar.mockRejectedValue(new Error('proveedor no disponible'));
    const e = escenario(proveedor);
    const a = await e.servicio.analizar(params);
    expect(a.motor).toBe('reglas');
    expect(a.aviso).toMatch(/reglas locales/);
    expect((await e.servicio.analizar(params)).cacheado).toBe(true);
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it.each([
    'texto sin JSON',
    JSON.stringify({ resumen: 'Incompleto' }),
    JSON.stringify({
      resumen: 'Resultado',
      recomendaciones: [{ titulo: ' ', detalle: ' ' }],
    }),
  ])('una respuesta inválida del proveedor usa reglas: %s', async (texto) => {
    const { proveedor, generar } = proveedorDePrueba();
    generar.mockResolvedValue({ texto, llamadas: [], crudo: null });
    expect((await escenario(proveedor).servicio.analizar(params)).motor).toBe(
      'reglas',
    );
  });

  it.each([
    'Aumentar la ventilación',
    'Usar un respirador',
    'Detener la actividad',
  ])(
    'descarta medidas de control fuera del alcance de comunicación: %s',
    async (detalle) => {
      const { proveedor, generar } = proveedorDePrueba();
      generar.mockResolvedValue({
        texto: JSON.stringify({
          resumen: 'Resultado',
          recomendaciones: [{ titulo: 'Medida', detalle }],
          decision: detalle,
        }),
        llamadas: [],
        crudo: null,
      });
      const a = await escenario(proveedor).servicio.analizar(params);
      expect(a.motor).toBe('reglas');
      expect(JSON.stringify(a.recomendaciones)).not.toContain(detalle);
    },
  );

  it('un fallo de almacenamiento no impide devolver una recomendación', async () => {
    const e = escenario();
    jest.spyOn(e.cache.db, 'select').mockImplementation(() => {
      throw new Error('sin caché');
    });
    jest.spyOn(e.cache.db, 'insert').mockImplementation(() => {
      throw new Error('sin caché');
    });
    expect((await e.servicio.analizar(params)).decision).toMatch(/Informar/);
  });
});

config({ quiet: true });
const urlBase = process.env.DATABASE_URL;
const esBaseLocal =
  urlBase &&
  ['localhost', '127.0.0.1', '[::1]'].includes(new URL(urlBase).hostname);
const describePostgres = esBaseLocal ? describe : describe.skip;

describePostgres('HU-20: persistencia de caché en PostgreSQL local', () => {
  let pool: Pool;
  let conexion: PoolClient;
  let db: ReturnType<typeof drizzle>;

  beforeAll(async () => {
    pool = new Pool({
      connectionString: urlBase,
      connectionTimeoutMillis: 5000,
    });
    conexion = await pool.connect();
    // La tabla temporal oculta la tabla real solo en esta conexión. No toca datos de negocio.
    await conexion.query(`CREATE TEMP TABLE gas_analisis_ia (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY, programa_id uuid NOT NULL, tenant_id uuid NOT NULL,
      equipo varchar(60) NOT NULL, gas varchar(20) NOT NULL,
      desde varchar(19) NOT NULL DEFAULT '', hasta varchar(19) NOT NULL DEFAULT '',
      jornada_horas smallint NOT NULL DEFAULT 0, hechos_hash char(64) NOT NULL,
      modelo varchar(60) NOT NULL, analisis jsonb NOT NULL, creado_por uuid,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (programa_id, equipo, gas, desde, hasta, jornada_horas)
    )`);
    db = drizzle(conexion) as unknown as typeof db;
  });

  afterAll(async () => {
    if (conexion) conexion.release();
    if (pool) await pool.end();
  });
  beforeEach(async () => {
    await conexion.query('TRUNCATE pg_temp.gas_analisis_ia');
  });

  it('guarda reglas, lee JSON persistido y actualiza la misma fila al refrescar', async () => {
    const datos = {
      serie: () => Promise.resolve(serieBase()),
      seguridad: () => Promise.resolve([]),
      programaId: () => Promise.resolve('00000000-0000-0000-0000-000000000020'),
    };
    const servicio = new AnalisisDatosAsistenteService(
      datos as never,
      db as never,
      null,
    );
    const a = await servicio.analizar(params);
    const b = await servicio.analisisGuardado(params);
    expect(b?.cacheado).toBe(true);
    expect(b?.decision).toBe(a.decision);
    expect(b?.generadoEn).toBeTruthy();
    await servicio.analizar(params, { refrescar: true });
    expect(
      (
        await conexion.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM pg_temp.gas_analisis_ia',
        )
      ).rows[0].n,
    ).toBe(1);
  });

  it('la consulta SQL no devuelve la caché del mismo equipo de otro programa', async () => {
    let programaId = '00000000-0000-0000-0000-000000000020';
    const datos = {
      serie: () => Promise.resolve(serieBase()),
      seguridad: () => Promise.resolve([]),
      programaId: () => Promise.resolve(programaId),
    };
    const servicio = new AnalisisDatosAsistenteService(
      datos as never,
      db as never,
      null,
    );
    await servicio.analizar(params);
    programaId = '00000000-0000-0000-0000-000000000021';
    expect(await servicio.analisisGuardado(params)).toBeNull();
  });
});
