import {
  errorFormatoCodigoProyecto,
  esCodigoProyectoValido,
  renderizarCodigoProyecto,
} from './codigo-proyecto';

describe('codigo-proyecto', () => {
  const FORMATO = '{CODIGO}-{####}';

  it('reproduce el formato histórico para el programa cuyo código lleva', () => {
    expect(renderizarCodigoProyecto(FORMATO, 'AB', 14)).toBe('AB-0014');
  });

  it('un programa nuevo obtiene su propio prefijo sin tocar la BD', () => {
    expect(renderizarCodigoProyecto(FORMATO, 'NUEVO-X', 1)).toBe(
      'NUEVO-X-0001',
    );
  });

  it('el correlativo crece más allá de los dígitos de la plantilla sin truncarse', () => {
    expect(renderizarCodigoProyecto(FORMATO, 'AB', 12345)).toBe('AB-12345');
  });

  it('valida códigos contra la plantilla del programa', () => {
    expect(esCodigoProyectoValido('AB-0001', FORMATO, 'AB')).toBe(true);
    expect(esCodigoProyectoValido('AB-1', FORMATO, 'AB')).toBe(false);
    expect(esCodigoProyectoValido('ZZ-0001', FORMATO, 'AB')).toBe(false);
    // El código del programa se escapa: un punto no es comodín.
    expect(esCodigoProyectoValido('AXB-0001', '{CODIGO}-{####}', 'A.B')).toBe(
      false,
    );
    expect(esCodigoProyectoValido('A.B-0001', '{CODIGO}-{####}', 'A.B')).toBe(
      true,
    );
  });

  it('admite texto fijo alrededor del correlativo', () => {
    const f = 'PRY/{CODIGO}/{###}';
    expect(renderizarCodigoProyecto(f, 'AB', 7)).toBe('PRY/AB/007');
    expect(esCodigoProyectoValido('PRY/AB/007', f, 'AB')).toBe(true);
  });

  it('rechaza plantillas sin correlativo, con dos o con llaves sueltas', () => {
    expect(errorFormatoCodigoProyecto('{CODIGO}')).toMatch(
      /exactamente un correlativo/,
    );
    expect(errorFormatoCodigoProyecto('{##}-{##}')).toMatch(
      /exactamente un correlativo/,
    );
    expect(errorFormatoCodigoProyecto('{CLIENTE}-{##}')).toMatch(/llaves/);
    expect(errorFormatoCodigoProyecto(FORMATO)).toBeNull();
  });
});
