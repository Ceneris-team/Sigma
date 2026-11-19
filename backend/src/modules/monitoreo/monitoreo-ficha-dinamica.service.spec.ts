import { VINCULACION_POR_REFERENCIA } from './monitoreo-ficha-dinamica.service';

/** HT-43 (SIG-342): reglas puras de la ficha única. */
describe('ficha dinámica — reglas puras', () => {
  it('cada tipo de referencia se vincula como el resto de fichas', () => {
    expect(VINCULACION_POR_REFERENCIA).toEqual({
      puesto: 'trabajador',
      area: 'area',
      fuente: 'punto_fisico',
    });
  });
});
