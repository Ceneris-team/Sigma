import {
  VINCULACION_POR_REFERENCIA,
  erroresCabecera,
} from './monitoreo-ficha-dinamica.service';

/** HT-43 (SIG-342/343): reglas puras de la ficha única. */
describe('ficha dinámica — reglas puras', () => {
  it('cada tipo de referencia se vincula como el resto de fichas', () => {
    expect(VINCULACION_POR_REFERENCIA).toEqual({
      puesto: 'trabajador',
      area: 'area',
      fuente: 'punto_fisico',
    });
  });

  it('pasar a firmas exige trabajador, área o punto según el agente', () => {
    expect(erroresCabecera('puesto', {}).map((e) => e.clave)).toEqual([
      'cabecera.dniEvaluado',
      'cabecera.nombreEvaluado',
    ]);
    expect(erroresCabecera('area', { areaEvaluado: ' ' })).toEqual([
      { clave: 'cabecera.areaEvaluado', mensaje: 'Este campo es obligatorio.' },
    ]);
    expect(erroresCabecera('fuente', { puntoMonitoreo: 'Chancadora' })).toEqual(
      [],
    );
  });
});
