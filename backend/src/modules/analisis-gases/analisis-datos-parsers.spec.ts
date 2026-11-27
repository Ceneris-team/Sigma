/**
 * HT-88 · registro de parsers por fabricante.
 *
 * Criterio de aceptación: "agregar un nuevo fabricante solo requiere un nuevo
 * parser que cumpla una interfaz común". La segunda parte de este archivo lo
 * comprueba con un fabricante inventado: se arma un registro con su parser y todo lo que el módulo decide por
 * origen —qué parser lee el archivo, qué se le pide en la cobertura, qué
 * obligatorios faltan y con qué mensaje— sale bien sin tocar nada más.
 */
import type { OrigenLecturas, TipoExport } from './analisis-datos.contrato';
import type {
  FilaLectura,
  ParserDetector,
} from './importacion/parsers/analisis-datos-parser';
import { hashLectura } from './importacion/parsers/analisis-datos-parseo-comun';
import {
  APORTES,
  aportesEsperados,
  esTipoExport,
  origenGuardado,
  PARSER_POR_DEFECTO,
  PARSERS,
  parserDeOrigen,
  parserDeTipo,
  parserPara,
  registroDe,
} from './importacion/parsers/analisis-datos-parsers';
import { parserBlackline } from './importacion/parsers/analisis-datos-parser-blackline';
import { parserCrowcon } from './importacion/parsers/analisis-datos-parser-crowcon';
import {
  coberturaDe,
  EXPORTS_OBLIGATORIOS_BLACKLINE,
  faltantesObligatorios,
  mensajeFaltantes,
} from './importacion/analisis-datos-cobertura';

const vacio = Buffer.alloc(0);

describe('CP-104 · HT-88 · registro de parsers de la aplicación', () => {
  it('el CSV va a Crowcon, el .xls a Hanwei y todo lo demás a Blackline, que es el parser por defecto', () => {
    expect(parserPara('turno.csv', vacio).origen).toBe('crowcon');
    expect(parserPara('TURNO.CSV', vacio).origen).toBe('crowcon');
    expect(parserPara('s4.xls', vacio).origen).toBe('hanwei');
    expect(parserPara('STEL.xlsx', vacio).origen).toBe('blackline');
    expect(parserPara('sin-extension', vacio).origen).toBe('blackline');
    expect(PARSER_POR_DEFECTO).toBe(parserBlackline);
  });

  it('qué aporta cada export no cambió al pasar a declararlo cada parser', () => {
    // La tabla que había en analisis-datos-parser.ts antes de HT-88.
    expect(APORTES).toEqual({
      'device-log': ['lecturas', 'eventos'],
      'device-report': ['lecturas', 'eventos'],
      largo: ['lecturas', 'exposicion'],
      'pivot-promedio': ['limites'],
      'pivot-twa': ['limites'],
      crowcon: ['lecturas'],
      // HU-04, posterior a HT-88.
      hanwei: ['lecturas', 'eventos'],
      desconocido: [],
    });
  });

  it('cada tipo de export tiene un solo fabricante', () => {
    const tipos = PARSERS.flatMap((p) => Object.keys(p.aportes));
    expect(new Set(tipos).size).toBe(tipos.length);
    expect(parserDeTipo('largo')).toBe(parserBlackline);
    expect(parserDeTipo('crowcon')).toBe(parserCrowcon);
    expect(parserDeTipo('desconocido')).toBeNull();
  });

  it('esTipoExport no confunde las propiedades heredadas de un objeto con un tipo', () => {
    expect(esTipoExport('largo')).toBe(true);
    expect(esTipoExport('desconocido')).toBe(true);
    expect(esTipoExport('toString')).toBe(false);
    expect(esTipoExport(null)).toBe(false);
  });

  it('un origen guardado que no se conoce se lee como el del parser por defecto', () => {
    expect(origenGuardado('crowcon')).toBe('crowcon');
    expect(origenGuardado('blackline')).toBe('blackline');
    expect(origenGuardado('hanwei')).toBe('hanwei');
    expect(origenGuardado('otro')).toBe('blackline');
    expect(origenGuardado(null)).toBe('blackline');
  });

  it('a Crowcon solo se le piden lecturas; a Blackline, los cuatro aportes', () => {
    expect(aportesEsperados('crowcon')).toEqual(['lecturas']);
    expect(aportesEsperados('blackline')).toEqual([
      'lecturas',
      'eventos',
      'exposicion',
      'limites',
    ]);
  });

  it('cada parser declara su marca y si el archivo trae la serie', () => {
    expect(parserDeOrigen('blackline')).toMatchObject({
      marca: 'Blackline',
      serieEnArchivo: true,
    });
    expect(parserDeOrigen('crowcon')).toMatchObject({
      marca: 'Crowcon',
      serieEnArchivo: false,
    });
    expect(EXPORTS_OBLIGATORIOS_BLACKLINE).toEqual([
      'largo',
      'device-log',
      'device-report',
    ]);
  });
});

describe('CP-111 · HT-88 · cobertura de lo importado (antes en AnalisisDatosService.cobertura)', () => {
  const eq = '3571044063';

  it('sin nada importado se juzga con Blackline y falta todo', () => {
    expect(coberturaDe([])).toEqual({
      origen: 'blackline',
      cubierto: [],
      falta: ['lecturas', 'eventos', 'exposicion', 'limites'],
      jornadasIncompletas: [],
    });
  });

  it('solo Crowcon: está completo con sus lecturas', () => {
    expect(
      coberturaDe([{ origen: 'crowcon', tipo: 'crowcon', equipos: ['X'] }]),
    ).toEqual({
      origen: 'crowcon',
      cubierto: ['lecturas'],
      falta: [],
      jornadasIncompletas: [],
    });
  });

  it('Blackline completo con los cinco exports', () => {
    const c = coberturaDe([
      { origen: 'blackline', tipo: 'largo', equipos: [eq] },
      { origen: 'blackline', tipo: 'device-log', equipos: [eq] },
      { origen: 'blackline', tipo: 'device-report', equipos: [eq] },
      { origen: 'blackline', tipo: 'pivot-promedio', equipos: null },
      { origen: 'blackline', tipo: 'pivot-twa', equipos: [] },
    ]);
    expect(c).toEqual({
      origen: 'blackline',
      cubierto: ['lecturas', 'eventos', 'exposicion', 'limites'],
      falta: [],
      jornadasIncompletas: [],
    });
  });

  it('DEF-05: sin el Device Report los aportes salen completos pero la jornada no', () => {
    const c = coberturaDe([
      { origen: 'blackline', tipo: 'largo', equipos: [eq] },
      { origen: 'blackline', tipo: 'device-log', equipos: [eq] },
      { origen: 'blackline', tipo: 'pivot-twa', equipos: [] },
    ]);
    expect(c.falta).toEqual([]);
    expect(c.jornadasIncompletas).toEqual([
      {
        equipo: eq,
        faltan: ['device-report'],
        nombres: ['Device Report (DATA <n.º de serie>.xlsx)'],
      },
    ]);
  });

  it('mezclado con Crowcon se juzga con Blackline; un tipo desconocido no aporta', () => {
    const c = coberturaDe([
      { origen: 'crowcon', tipo: 'crowcon', equipos: ['X'] },
      { origen: 'blackline', tipo: 'largo', equipos: [eq] },
      { origen: 'blackline', tipo: 'algo-raro', equipos: [eq] },
    ]);
    expect(c.origen).toBe('blackline');
    expect(c.cubierto).toEqual(['lecturas', 'exposicion']);
    expect(c.falta).toEqual(['eventos', 'limites']);
  });

  it('el mensaje de rechazo es el de siempre', () => {
    expect(mensajeFaltantes([{ tipo: 'device-log', equipos: [eq] }])).toBe(
      `No se importó nada: al equipo ${eq} le falta STEL (STEL.xlsx), Device Report (DATA <n.º de serie>.xlsx). ` +
        'De Blackline se suben juntos el STEL, el Device Log y el Device Report de cada equipo; ' +
        'por separado el gráfico muestra huecos que no existieron o cuenta la prueba con gas como exposición. PROMEDIO y TWA son opcionales.',
    );
    expect(mensajeFaltantes([{ tipo: 'crowcon', equipos: ['X'] }])).toBeNull();
  });
});

// ── Un fabricante nuevo ─────────────────────────────────────────────────────

/**
 * Un export inventado, con la forma de un CSV de Hanwei: `fecha;gas;valor;
 * unidad;serie`. Lo que importa no es el formato sino que el parser solo
 * implementa la interfaz común.
 */
const HANWEI = 'hanwei' as OrigenLecturas;
const TIPO_HANWEI = 'hanwei-log' as TipoExport;
const TIPO_HANWEI_LIMITES = 'hanwei-limites' as TipoExport;

const parserHanwei: ParserDetector = {
  origen: HANWEI,
  marca: 'Hanwei',
  aportes: {
    [TIPO_HANWEI]: ['lecturas', 'eventos'],
    [TIPO_HANWEI_LIMITES]: ['limites'],
  },
  serieEnArchivo: true,
  obligatorios: {
    tipos: [TIPO_HANWEI, TIPO_HANWEI_LIMITES],
    nombres: {
      [TIPO_HANWEI]: 'Registro (.hwl)',
      [TIPO_HANWEI_LIMITES]: 'Límites (.hwt)',
    },
    explicacion: 'De Hanwei se suben juntos el registro y los límites.',
  },
  acepta: (nombre) => /\.hw[lt]$/i.test(nombre),
  parsear(buffer) {
    const filas: FilaLectura[] = buffer
      .toString('utf8')
      .split('\n')
      .filter(Boolean)
      .map((linea) => {
        const [fecha, gas, valor, unidad, serie] = linea.split(';');
        return {
          gas,
          equipo: serie,
          origen: HANWEI,
          usuario: null,
          organizacion: null,
          grupo: null,
          zona: null,
          fechaLocal: fecha,
          zonaHoraria: null,
          modo: null,
          bomba: null,
          valor: Number(valor),
          unidad,
          longitud: null,
          latitud: null,
          evento: null,
          eventos: [],
          esPrueba: false,
          stelEquipo: null,
          twaEquipo: null,
          hash: hashLectura(gas, serie, fecha, Number(valor), unidad),
        };
      });
    return { filas, total: filas.length, omitidas: 0, tipo: TIPO_HANWEI };
  },
  mensajeSinDatos: 'El archivo de Hanwei no tiene lecturas.',
  comprobarCadencia: () => true,
};

describe('CP-105 · HT-88 · un fabricante nuevo solo necesita su parser', () => {
  const registro = registroDe(
    [parserHanwei, parserCrowcon, parserBlackline],
    parserBlackline,
  );

  it('sus archivos van a su parser y los demás siguen donde estaban', () => {
    expect(registro.parserPara('turno.hwl', vacio)).toBe(parserHanwei);
    expect(registro.parserPara('turno.csv', vacio)).toBe(parserCrowcon);
    expect(registro.parserPara('STEL.xlsx', vacio)).toBe(parserBlackline);
  });

  it('su parser entrega lecturas con el mismo formato que los demás', async () => {
    const r = await registro
      .parserPara('turno.hwl', vacio)
      .parsear(Buffer.from('2026-08-24T06:39:14;CO;31;ppm;HW-001\n'));
    expect(r.tipo).toBe(TIPO_HANWEI);
    expect(r.filas[0]).toMatchObject({
      origen: HANWEI,
      equipo: 'HW-001',
      fechaLocal: '2026-08-24T06:39:14',
      valor: 31,
      hash: hashLectura('CO', 'HW-001', '2026-08-24T06:39:14', 31, 'ppm'),
    });
  });

  it('sus tipos de export y su origen quedan reconocidos', () => {
    expect(registro.esTipoExport(TIPO_HANWEI)).toBe(true);
    expect(registro.esOrigen(HANWEI)).toBe(true);
    expect(registro.origenGuardado('hanwei')).toBe(HANWEI);
    expect(registro.parserDeOrigen(HANWEI).marca).toBe('Hanwei');
    expect(registro.aportes[TIPO_HANWEI]).toEqual(['lecturas', 'eventos']);
  });

  it('la cobertura le pide lo que su consola puede dar', () => {
    const c = coberturaDe(
      [{ origen: 'hanwei', tipo: TIPO_HANWEI, equipos: ['HW-001'] }],
      registro,
    );
    expect(c.origen).toBe(HANWEI);
    expect(c.cubierto).toEqual(['lecturas', 'eventos']);
    expect(c.falta).toEqual(['limites']);
    expect(c.jornadasIncompletas).toEqual([
      {
        equipo: 'HW-001',
        faltan: [TIPO_HANWEI_LIMITES],
        nombres: ['Límites (.hwt)'],
      },
    ]);
  });

  it('sus obligatorios se exigen con su propio mensaje, sin tocar los de Blackline', () => {
    const lote = [{ tipo: TIPO_HANWEI, equipos: ['HW-001'] }];
    expect(faltantesObligatorios(lote, registro)).toEqual([
      { equipo: 'HW-001', faltan: [TIPO_HANWEI_LIMITES] },
    ]);
    expect(mensajeFaltantes(lote, registro)).toBe(
      'No se importó nada: al equipo HW-001 le falta Límites (.hwt). ' +
        'De Hanwei se suben juntos el registro y los límites.',
    );
    // Un lote completo de Hanwei y otro completo de Blackline conviven.
    expect(
      faltantesObligatorios(
        [
          { tipo: TIPO_HANWEI, equipos: ['HW-001'] },
          { tipo: TIPO_HANWEI_LIMITES, equipos: ['HW-001'] },
          { tipo: 'largo', equipos: ['B'] },
          { tipo: 'device-log', equipos: ['B'] },
          { tipo: 'device-report', equipos: ['B'] },
        ],
        registro,
      ),
    ).toEqual([]);
  });
});
