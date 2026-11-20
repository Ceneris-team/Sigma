/**
 * Ejecución QA de los casos de prueba más sencillos del libro
 * `QA_Casos_de_Prueba_y_RTM.xlsx` (Jorge Luis Sacayco Rojas, 2026-09-28).
 *
 * Solo entran aquí los casos que se pueden comprobar sin base de datos, sin
 * navegador y sin jornada importada: constantes, parseo en memoria, funciones
 * puras y los guards declarados en el controller.
 */
import { readFileSync } from 'fs';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as ExcelJS from 'exceljs';
import { parsearExcel } from './importacion/parsers/analisis-datos-parser-blackline';
import { REFERENCIA_SSO, UMBRALES_REFERENCIA } from './umbrales/analisis-datos-umbrales';
import {
  AnalisisDatosService,
  faltantesBlackline,
  type Serie,
} from './analisis-datos.service';
import {
  AnalisisDatosAsistenteService,
  construirHechos,
} from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosController } from './analisis-datos.controller';
import { ImportacionGasesService } from './importacion/importacion.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  PermisosGuard,
  PERMISOS_KEY,
} from '../../common/guards/permisos.guard';

const svc = new AnalisisDatosService(null as never);
interface Priv {
  leerArchivo(
    b: Buffer,
    nombre: string,
  ): Promise<{ filas: unknown[]; tipo: string }>;
}
// HT-09: la lectura de archivos vive en el servicio de importación.
const priv = new ImportacionGasesService(null as never) as never as Priv;

function libro(encabezado: string[], filas: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(encabezado);
  filas.forEach((f) => ws.addRow(f));
  return wb.xlsx.writeBuffer().then((b) => Buffer.from(b));
}

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-001 · el tipo de export se detecta por las columnas, no por el nombre', () => {
  const LARGO = [
    'Date/Time',
    'Device ID',
    'Sensor Type',
    'Sensor Reading',
    'Sensor Units',
  ];
  const FILA = ['2026-08-24 06:39:24', '3571044063', 'H2S', 1.4, 'ppm'];

  it('un export largo renombrado a "reporte_final.xlsx" se sigue leyendo como largo', async () => {
    const buf = await libro(LARGO, [FILA]);
    const r = await priv.leerArchivo(buf, 'reporte_final.xlsx');
    expect(r.tipo).toBe('largo');
    expect(r.filas).toHaveLength(1);
  });

  it('el mismo libro da el mismo tipo con tres nombres distintos', async () => {
    const buf = await libro(LARGO, [FILA]);
    const tipos = await Promise.all(
      ['STEL.xlsx', 'DeviceLog.xlsx', 'cualquier cosa.xlsx'].map((n) =>
        priv.leerArchivo(buf, n).then((r) => r.tipo),
      ),
    );
    expect(new Set(tipos).size).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-002 · subir solo el export largo avisa de los dos que faltan', () => {
  it('la importación no se completa y el mensaje nombra DeviceLog y Device Report', async () => {
    const buf = await libro(
      [
        'Date/Time',
        'Device ID',
        'Sensor Type',
        'Sensor Reading',
        'Sensor Units',
      ],
      [['2026-08-24 06:39:24', '3571044063', 'H2S', 1.4, 'ppm']],
    );
    // `importar` valida el juego completo antes de escribir nada: por eso se
    // puede ejecutar con la base desconectada.
    const e = await svc.importar(buf, 'STEL.xlsx', null).then(
      () => ({ ok: true as const, err: null }),
      (err: Error) => ({ ok: false as const, err }),
    );
    expect(e.ok).toBe(false);
    if (!e.ok) {
      console.log('    CP-002 · mensaje al usuario:', e.err.message);
      expect(e.err.message).toMatch(/3571044063/);
      expect(e.err.message).toMatch(/Log/i);
      expect(e.err.message).toMatch(/Report|DATA/i);
    }
  });

  it('faltantesBlackline lo dice igual sin pasar por el archivo', () => {
    expect(
      faltantesBlackline([{ tipo: 'largo', equipos: ['3571044063'] }]),
    ).toEqual([
      { equipo: '3571044063', faltan: ['device-log', 'device-report'] },
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-004 · un export con la columna de lectura renombrada se rechaza', () => {
  const MALO = [
    'Date/Time',
    'Device ID',
    'Sensor Type',
    'Valor del sensor',
    'Sensor Units',
  ];
  const FILA = [['2026-08-24 06:39:24', '3571044063', 'H2S', 1.4, 'ppm']];

  it('la importación lo rechaza con un mensaje accionable', async () => {
    const buf = await libro(MALO, FILA);
    const e = await priv.leerArchivo(buf, 'STEL.xlsx').then(
      (r) => ({ ok: true as const, r }),
      (err: Error) => ({ ok: false as const, err }),
    );
    expect(e.ok).toBe(false);
    if (!e.ok) {
      console.log('    CP-004 · mensaje al usuario:', e.err.message);
      // Tiene que nombrar las columnas que sí se esperan, no solo decir "error".
      expect(e.err.message).toMatch(/Sensor Reading/);
      expect(e.err.message).toMatch(/Sensor Type/);
    }
  });

  it('el parseo por sí solo no lanza: devuelve 0 filas y tipo "desconocido"', async () => {
    // Dónde vive la validación importa para el caso: `parsearExcel` no rechaza,
    // es `leerArchivo` quien corta. Si alguien llamara al parser directo, el
    // archivo malo pasaría en silencio.
    const buf = await libro(MALO, FILA);
    const r = await parsearExcel(buf);
    expect(r.filas).toHaveLength(0);
    expect(r.tipo).toBe('desconocido');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-018 · los umbrales sembrados son los del SSOst0026 §6.1.5.A', () => {
  // Tabla del estándar transcrita a mano (alarma baja / alarma alta-evacuación).
  // Es el oráculo del caso: si el código cambia, esto no.
  const NORMA: Record<string, { baja: number; alta: number }> = {
    H2S: { baja: 10, alta: 15 },
    CL2: { baja: 0.5, alta: 1 },
    SO2: { baja: 2, alta: 5 },
    CO2: { baja: 5000, alta: 30000 },
    NH3: { baja: 25, alta: 35 },
    NOX: { baja: 3, alta: 5 },
    CS2: { baja: 10, alta: 30 },
    CO: { baja: 25, alta: 50 },
  };

  const sql = readFileSync('drizzle/0079_gas_umbrales_setpoints.sql', 'utf8');
  function delCodigo(gas: string) {
    const referencia = UMBRALES_REFERENCIA[gas];
    return {
      inferior: referencia.limiteInferior,
      superior: referencia.limiteSuperior,
      evacuacion: referencia.evacuacion,
      citaNorma: referencia.fuenteNorma === REFERENCIA_SSO,
    };
  }

  for (const [gas, n] of Object.entries(NORMA)) {
    it(`${gas}: alarma baja ${n.baja}, alarma alta ${n.alta}`, () => {
      const c = delCodigo(gas);
      expect(c.superior).toBe(n.baja);
      expect(c.evacuacion).toBe(n.alta);
      expect(c.inferior).toBeNull(); // solo el O2 tiene mínimo
      expect(c.citaNorma).toBe(true);
      // Y la migración que siembra la base dice exactamente lo mismo.
      const fila = new RegExp(`\\('${gas}',[^)]*\\)`, 'g').exec(sql);
      expect(fila).not.toBeNull();
      expect(sql).toContain(`'${gas}'`);
      const filas = sql.match(new RegExp(`\\('${gas}',[^)]*\\)`, 'g')) ?? [];
      expect(filas.length).toBeGreaterThanOrEqual(2); // UPDATE + INSERT
      for (const f of filas) {
        const nums = (f.match(/(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g) ?? []).map(
          Number,
        );
        expect(nums).toContain(n.baja);
        expect(nums).toContain(n.alta);
      }
    });
  }

  it('O2 es el único gas con mínimo y máximo (19.5 a 23.5)', () => {
    const o2 = delCodigo('O2');
    expect(o2.inferior).toBe(19.5);
    expect(o2.superior).toBe(23.5);
    expect(o2.evacuacion).toBeNull();
    expect(sql).toMatch(/\('O2',\s*19\.5::numeric,\s*23\.5::numeric/);
  });

  it('el LEL no se presenta como norma: no está en el estándar', () => {
    expect(delCodigo('LEL').citaNorma).toBe(false);
    expect(sql).toMatch(/\('LEL'[^)]*Config\. detectores C1/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-029 · al asistente solo le llegan hechos ya calculados', () => {
  const MARCA = 7.7777; // valor que existe SOLO en las lecturas crudas

  const base = {
    equipo: '3571044063',
    origen: 'blackline',
    gas: 'H2S',
    unidad: 'ppm',
    umbral: { limiteInferior: null, limiteSuperior: 10, stel: 15, twa: 10 },
    eventos: [],
    rafagas: [],
    huecos: [],
    huecosCubiertos: [],
    fuentes: [],
    comparacion: null,
  };

  const serie = {
    ...base,
    horas: [
      {
        hora: '2026-08-24T06:00:00',
        lecturas: 12,
        intervalos: 12,
        promedio: 1.2,
        minimo: 0.4,
        maximo: 2.1,
        fueraLimite: false,
        horasDesdeAnterior: null,
        inflexion: false,
        justificacion: null,
      },
    ],
    exposicion: {
      pico: { valor: 2.1, hora: '2026-08-24T06:39:00' },
      minimo: { valor: 0.4, hora: '2026-08-24T06:05:00' },
      stel: null,
      twa: null,
      aplicaExposicion: true,
      lecturas: 12,
      negativas: 0,
      coberturaMin: 60,
      periodoMin: 60,
    },
    puntos: [
      ['2026-08-24 06:05', MARCA],
      ['2026-08-24 06:10', MARCA],
    ],
    media15: [['2026-08-24 06:05', MARCA]],
    acumulado: [['2026-08-24 06:05', MARCA]],
    intervalos: [{ t: '2026-08-24 06:05', v: MARCA }],
  } as unknown as Serie;

  it('los hechos no llevan ni una lectura cruda', () => {
    const hechos = construirHechos(serie, []);
    expect(JSON.stringify(hechos)).not.toContain(String(MARCA));
    expect(hechos).not.toHaveProperty('puntos');
    expect(hechos).not.toHaveProperty('media15');
    expect(hechos).not.toHaveProperty('intervalos');
    expect(hechos).not.toHaveProperty('acumulado');
  });

  it('sí llevan los agregados que el informe necesita', () => {
    const h = construirHechos(serie, []) as unknown as Record<string, unknown>;
    for (const k of [
      'periodo',
      'cobertura',
      'limites',
      'pico',
      'minimo',
      'horas',
      'alarmas',
    ]) {
      expect(h).toHaveProperty(k);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-030 · sin clave de IA (ni GEMINI_API_KEY ni ANTHROPIC_API_KEY) responde el motor de reglas', () => {
  const serie = {
    equipo: '3571044063',
    origen: 'blackline',
    gas: 'H2S',
    unidad: 'ppm',
    umbral: { limiteInferior: null, limiteSuperior: 10, stel: 15, twa: 10 },
    horas: [
      {
        hora: '2026-08-24T06:00:00',
        lecturas: 12,
        intervalos: 12,
        promedio: 12.5,
        minimo: 11,
        maximo: 14,
        fueraLimite: true,
        horasDesdeAnterior: null,
        inflexion: false,
        justificacion: null,
      },
    ],
    exposicion: {
      pico: { valor: 14, hora: '2026-08-24T06:39:00' },
      minimo: { valor: 11, hora: '2026-08-24T06:05:00' },
      stel: null,
      twa: null,
      aplicaExposicion: true,
      lecturas: 12,
      negativas: 0,
      coberturaMin: 60,
      periodoMin: 60,
    },
    puntos: [],
    media15: [],
    acumulado: [],
    intervalos: [],
    eventos: [],
    rafagas: [],
    huecos: [],
    huecosCubiertos: [],
    fuentes: [],
    comparacion: null,
  } as unknown as Serie;

  const construir = () =>
    new AnalisisDatosAsistenteService(
      {
        serie: () => Promise.resolve(serie),
        seguridad: () => Promise.resolve([]),
      } as never,
      null as never,
      // Sin proveedor de IA: es lo que deja `crearProveedorIA` sin claves.
      null,
    );

  it('devuelve motor "reglas", con la misma estructura y sin error para el usuario', async () => {
    const a = await construir().analizar({
      equipo: '3571044063',
      gas: 'H2S',
    });
    expect(a.motor).toBe('reglas');
    expect(a.aviso).toMatch(/ANTHROPIC_API_KEY/);
    expect(typeof a.resumen).toBe('string');
    expect(a.resumen.length).toBeGreaterThan(0);
    expect(Array.isArray(a.hallazgos)).toBe(true);
    expect(Array.isArray(a.recomendaciones)).toBe(true);
    expect(['critico', 'alto', 'moderado', 'bajo']).toContain(a.riesgo);
    expect(typeof a.decision).toBe('string');
    console.log(
      '    CP-030 · riesgo:',
      a.riesgo,
      '| resumen:',
      a.resumen.slice(0, 90),
    );
  });

  it('no sale a la red: sin clave no se llama a la API', async () => {
    const spy = jest.spyOn(globalThis, 'fetch');
    await construir().analizar({ equipo: '3571044063', gas: 'H2S' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
/** `Reflect.getMetadata` devuelve `any`; aquí sabemos qué forma tiene. */
interface Permiso {
  modulo: string;
  accion: string;
}
const permisoDe = (destino: object): Permiso | undefined =>
  Reflect.getMetadata(PERMISOS_KEY, destino) as Permiso | undefined;

const guards =
  (Reflect.getMetadata('__guards__', AnalisisDatosController) as
    | unknown[]
    | undefined) ?? [];
const proto = AnalisisDatosController.prototype as unknown as Record<
  string,
  object
>;
// Los handlers se descubren solos: así el caso no se queda corto si mañana
// alguien añade un endpoint y olvida anotarlo aquí.
const rutas = Object.getOwnPropertyNames(proto).filter(
  (n) =>
    n !== 'constructor' &&
    typeof proto[n] === 'function' &&
    Reflect.hasMetadata('path', proto[n]),
);

describe('CP-036 · sin sesión ningún endpoint del módulo queda abierto', () => {
  it('los 29 endpoints incluyen identificación, originales, catálogo, flota, configuración y veredicto por jornada', () => {
    console.log('    endpoints:', rutas.join(', '));
    expect(rutas.length).toBe(29);
    // HU-08: el veredicto por jornada hereda el permiso de lectura de la clase.
    expect(rutas).toContain('jornadas');
    expect(permisoDe(proto.jornadas)).toBeUndefined();
    // HU-12: la pantalla de Configuración solo se alimenta con gases_configurar.
    for (const r of ['historialConfiguracion', 'derivaCero'])
      expect(permisoDe(proto[r])).toEqual({
        modulo: 'campo',
        accion: 'gases_configurar',
      });
    expect(rutas).toContain('revisarDetectores');
    expect(rutas).toContain('descargarOriginal');
    expect(rutas).toContain('historialImportaciones');
    expect(rutas).toEqual(
      expect.arrayContaining([
        'detectores',
        'registrarDetector',
        'editarDetector',
        'flota',
      ]),
    );
  });

  it('JwtAuthGuard cubre la clase entera: ningún endpoint queda abierto', () => {
    expect(guards).toContain(JwtAuthGuard);
    for (const r of rutas) {
      // Ningún handler redefine sus guards ni se marca como público.
      expect(Reflect.getMetadata('__guards__', proto[r])).toBeUndefined();
      expect(Reflect.getMetadata('isPublic', proto[r])).toBeUndefined();
    }
  });

  it('el guard de permisos también está, y el de clase se aplica a todos', () => {
    expect(guards).toContain(PermisosGuard);
    expect(permisoDe(AnalisisDatosController)).toEqual({
      modulo: 'campo',
      accion: 'fichas_revisar',
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('CP-035 · editar un umbral sin permiso de configuración debe dar 403', () => {
  /**
   * DEF-01, corregido el 2026-10-09. `PUT umbrales/:gas` declara su propio
   * permiso, `campo:gases_configurar` (migración 0109, SIG-29), y deja de heredar el
   * `campo:fichas_revisar` de la clase, que es el de consultar la serie.
   */
  it('editar un umbral exige un permiso distinto al de solo mirar', () => {
    const deClase = permisoDe(AnalisisDatosController);
    const lectura = permisoDe(proto.serie) ?? deClase;
    const escritura = permisoDe(proto.guardarUmbral) ?? deClase;
    console.log(
      '    CP-035 · permiso para LEER la serie   :',
      JSON.stringify(lectura),
    );
    console.log(
      '    CP-035 · permiso para EDITAR el umbral:',
      JSON.stringify(escritura),
    );
    expect(escritura).toEqual({ modulo: 'campo', accion: 'gases_configurar' });
    expect(escritura).not.toEqual(lectura);
  });

  /**
   * El mismo `PermisosGuard` de producción, con el handler y la clase reales:
   * lo que se comprueba es lo que haría la API, no la metadata leída a mano.
   * Gabinete es un rol que puede ver el módulo y no configurarlo.
   */
  const usuarioCon = (permisos: string[]) => ({
    sub: 'qa-cp-035',
    rolNombre: 'gabinete_qa',
    permisos,
  });
  const contexto = (handler: object, user: object) =>
    ({
      getHandler: () => handler,
      getClass: () => AnalisisDatosController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;
  const guard = new PermisosGuard(new Reflector());

  it('quien solo puede mirar recibe 403 al editar, y sigue pudiendo consultar', async () => {
    const soloMirar = usuarioCon(['campo:fichas_revisar']);
    await expect(
      guard.canActivate(contexto(proto.guardarUmbral, soloMirar)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guard.canActivate(contexto(proto.serie, soloMirar)),
    ).resolves.toBe(true);
  });

  it('con campo:gases_configurar la edición pasa el guard', async () => {
    const configura = usuarioCon([
      'campo:fichas_revisar',
      'campo:gases_configurar',
    ]);
    await expect(
      guard.canActivate(contexto(proto.guardarUmbral, configura)),
    ).resolves.toBe(true);
  });

  it('el historial de cambios sigue siendo de consulta', () => {
    expect(permisoDe(proto.historialUmbral)).toBeUndefined();
  });
});
