/**
 * Reglas de la configuración de espacios. Las dependencias son las reales
 * (0092): apagar `campo` en Cerro Verde tiene que nombrar a todos los que lo
 * usan, y el preset decide el formato de exportación sin excepciones.
 */
import {
  esColorRgbValido,
  formatoExportPermitido,
  modulosCompatiblesConPreset,
  validarModulosActivos,
  type Dependencia,
  type ModuloCatalogo,
} from './reglas-configuracion';

const CATALOGO: ModuloCatalogo[] = [
  { clave: 'inicio', etiqueta: 'Inicio', esCore: true },
  { clave: 'personal', etiqueta: 'Personal', esCore: false },
  { clave: 'cronograma', etiqueta: 'Cronograma', esCore: false },
  { clave: 'campo', etiqueta: 'Fichas de campo', esCore: false },
  { clave: 'cadenas', etiqueta: 'Cadenas', esCore: false },
  { clave: 'base_datos', etiqueta: 'Base de datos', esCore: false },
  { clave: 'informes', etiqueta: 'Informes', esCore: false },
  { clave: 'cadena_multiple', etiqueta: 'Cadena multiple', esCore: false },
  { clave: 'mi_firma', etiqueta: 'Mi firma', esCore: false },
  { clave: 'cadenas_por_firmar', etiqueta: 'Cadenas por firmar', esCore: false },
  { clave: 'analisis_datos', etiqueta: 'Analisis de datos', esCore: false },
];

const DEPENDENCIAS: Dependencia[] = [
  { moduloClave: 'cadenas', requiereClave: 'campo' },
  { moduloClave: 'base_datos', requiereClave: 'campo' },
  { moduloClave: 'informes', requiereClave: 'campo' },
  { moduloClave: 'cadena_multiple', requiereClave: 'campo' },
  { moduloClave: 'mi_firma', requiereClave: 'campo' },
  { moduloClave: 'cronograma', requiereClave: 'personal' },
  { moduloClave: 'cadenas_por_firmar', requiereClave: 'cadenas' },
];

const CV_ACTUAL = ['inicio', 'personal', 'campo', 'cadenas', 'base_datos', 'informes'];

describe('validarModulosActivos', () => {
  it('la configuración actual de Cerro Verde es válida', () => {
    expect(validarModulosActivos(CV_ACTUAL, CATALOGO, DEPENDENCIAS, CV_ACTUAL).ok).toBe(true);
  });

  it('apagar campo se rechaza nombrando cadenas, base_datos e informes', () => {
    const sinCampo = CV_ACTUAL.filter((c) => c !== 'campo');
    const r = validarModulosActivos(sinCampo, CATALOGO, DEPENDENCIAS, CV_ACTUAL);

    expect(r.ok).toBe(false);
    expect(r.bloqueos).toEqual({ campo: ['base_datos', 'cadenas', 'informes'] });
    expect(r.errores[0]).toContain('No se puede apagar «Fichas de campo»');
    expect(r.errores[0]).toContain('Base de datos, Cadenas, Informes');
  });

  it('apagar campo junto con todo lo que depende de él sí se acepta', () => {
    const r = validarModulosActivos(['inicio', 'personal'], CATALOGO, DEPENDENCIAS, CV_ACTUAL);
    expect(r.ok).toBe(true);
  });

  it('encender cronograma sin personal se rechaza como requisito faltante, no como bloqueo', () => {
    const r = validarModulosActivos(['inicio', 'cronograma'], CATALOGO, DEPENDENCIAS, ['inicio']);

    expect(r.ok).toBe(false);
    expect(r.bloqueos).toEqual({});
    expect(r.faltantes).toEqual({ cronograma: ['personal'] });
    expect(r.errores[0]).toBe('«Cronograma» necesita Personal encendido.');
  });

  it('las dependencias encadenadas también cuentan: cadenas_por_firmar necesita cadenas', () => {
    const r = validarModulosActivos(
      ['inicio', 'campo', 'cadenas_por_firmar'],
      CATALOGO,
      DEPENDENCIAS,
      ['inicio', 'campo'],
    );
    expect(r.faltantes).toEqual({ cadenas_por_firmar: ['cadenas'] });
  });

  it('el módulo base no se puede apagar', () => {
    const r = validarModulosActivos(['personal'], CATALOGO, DEPENDENCIAS, ['inicio', 'personal']);
    expect(r.ok).toBe(false);
    expect(r.errores).toContain('«Inicio» es un módulo base y no se puede apagar.');
  });

  it('una clave que no está en el catálogo se rechaza', () => {
    const r = validarModulosActivos(['inicio', 'asistencia'], CATALOGO, DEPENDENCIAS);
    expect(r.ok).toBe(false);
    expect(r.desconocidos).toEqual(['asistencia']);
  });

  it('analisis_datos no depende de nada: se enciende solo', () => {
    const r = validarModulosActivos(['inicio', 'analisis_datos'], CATALOGO, DEPENDENCIAS, ['inicio']);
    expect(r.ok).toBe(true);
  });
});

describe('formatoExportPermitido — la regla dura del preset, por motor', () => {
  it.each([
    ['pdf_descriptor', 'pdf', true],
    ['pdf_descriptor', 'excel', false],
    ['excel_plantilla', 'excel', true],
    ['excel_plantilla', 'pdf', false],
  ] as const)('motor %s pidiendo %s ⇒ %s', (motor, formato, esperado) => {
    expect(formatoExportPermitido(motor, formato)).toBe(esperado);
  });

  it('un programa sin preset no exporta en ningún formato', () => {
    expect(formatoExportPermitido(null, 'pdf')).toBe(false);
    expect(formatoExportPermitido(undefined, 'excel')).toBe(false);
  });
});

describe('modulosCompatiblesConPreset — solo Fichas de campo exige preset', () => {
  it('un programa sin fichas (solo Análisis de datos) nace sin preset', () => {
    expect(modulosCompatiblesConPreset(['inicio', 'analisis_datos'], false)).toBe(true);
  });

  it('encender Fichas de campo sin preset se rechaza', () => {
    expect(modulosCompatiblesConPreset(['inicio', 'campo'], false)).toBe(false);
  });

  it('con preset, Fichas de campo se enciende', () => {
    expect(modulosCompatiblesConPreset(['inicio', 'campo', 'cadenas'], true)).toBe(true);
  });
});

describe('esColorRgbValido', () => {
  it.each(['0, 220, 229', '255,255,255', ' 1 , 2 , 3 '])('acepta "%s"', (c) => {
    expect(esColorRgbValido(c)).toBe(true);
  });
  it.each(['256, 0, 0', '#ffffff', 'rgb(1,2,3)', '1, 2', ''])('rechaza "%s"', (c) => {
    expect(esColorRgbValido(c)).toBe(false);
  });
});
