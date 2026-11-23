import {
  CLAVE_SIN_COLABORADOR,
  VINCULACION_POR_REFERENCIA,
  datosFueraDelFormulario,
  erroresCabecera,
  prefijoCadena,
} from './monitoreo-ficha-dinamica.service';
import { CLAVES_DATOS_AGENTE_TECNICAS } from './ficha-campos-agente.schema';

/** HT-43 (SIG-342/343/344): reglas puras de la ficha única. */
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

  it('el prefijo de la cadena por día sale de la clave del agente (multicadena CV)', () => {
    expect(prefijoCadena('ruido-impacto')).toBe('RI');
    expect(prefijoCadena('radon')).toBe('RAD');
    expect(prefijoCadena('polvo-total-fraccion-fina-extra')).toBe('PTFF');
    expect(prefijoCadena('')).toBe('AG');
  });

  it('al editar conserva lo que guardan otros flujos y reemplaza lo del formulario', () => {
    const formulario = {
      version: 1 as const,
      secciones: [
        {
          id: 's',
          titulo: 'R',
          campos: [
            { id: 'c', clave: 'resultado', etiqueta: 'R', tipo: 'numero' as const, obligatorio: true },
          ],
        },
      ],
    };
    expect(
      datosFueraDelFormulario(formulario, {
        resultado: 10,
        monitorista: 'Ana',
        monitoristaPersonalId: 'p1',
      }),
    ).toEqual({ monitorista: 'Ana', monitoristaPersonalId: 'p1' });
    expect(datosFueraDelFormulario(formulario, null)).toEqual({});
    expect(datosFueraDelFormulario(formulario, [1])).toEqual({});
  });

  it('la marca de "sin colaborador" es una clave técnica: no se exige como campo', () => {
    expect(CLAVES_DATOS_AGENTE_TECNICAS.has(CLAVE_SIN_COLABORADOR)).toBe(true);
  });
});
