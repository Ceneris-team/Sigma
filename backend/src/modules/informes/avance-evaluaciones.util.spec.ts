import {
  distribuirEvaluaciones,
  porcentajeCompletado,
  sumarDistribuciones,
} from './avance-evaluaciones.util';

const sinFichas = { aprobadas: 0, porRevisar: 0, observadas: 0, borradores: 0 };

describe('distribuirEvaluaciones', () => {
  it('deja por iniciar lo que no tiene ficha', () => {
    expect(distribuirEvaluaciones(2, { ...sinFichas, borradores: 1 })).toEqual({
      aprobadas: 0,
      porRevisar: 0,
      observadas: 0,
      enBorrador: 1,
      porIniciar: 1,
      fueraDePrograma: 0,
    });
  });

  it('cubre primero con la etapa más avanzada y separa el excedente', () => {
    expect(distribuirEvaluaciones(3, { aprobadas: 1, porRevisar: 1, observadas: 1, borradores: 4 })).toEqual({
      aprobadas: 1,
      porRevisar: 1,
      observadas: 1,
      enBorrador: 0,
      porIniciar: 0,
      fueraDePrograma: 4,
    });
  });

  it('las etapas siempre suman lo programado', () => {
    const d = distribuirEvaluaciones(5, { aprobadas: 9, porRevisar: 2, observadas: 0, borradores: 1 });
    expect(d.aprobadas + d.porRevisar + d.observadas + d.enBorrador + d.porIniciar).toBe(5);
    expect(d.fueraDePrograma).toBe(7);
  });
});

describe('porcentajeCompletado', () => {
  it('no cuenta borradores ni observadas', () => {
    const d = distribuirEvaluaciones(14, { aprobadas: 5, porRevisar: 4, observadas: 1, borradores: 3 });
    expect(porcentajeCompletado(14, d)).toBe(64);
  });

  it('devuelve 0 sin evaluaciones programadas', () => {
    expect(porcentajeCompletado(0, distribuirEvaluaciones(0, sinFichas))).toBe(0);
  });
});

describe('sumarDistribuciones', () => {
  it('suma cada etapa y el excedente', () => {
    const total = sumarDistribuciones([
      distribuirEvaluaciones(2, { ...sinFichas, aprobadas: 3 }),
      distribuirEvaluaciones(2, { ...sinFichas, borradores: 1 }),
    ]);
    expect(total).toMatchObject({ aprobadas: 2, enBorrador: 1, porIniciar: 1, fueraDePrograma: 1 });
  });
});
