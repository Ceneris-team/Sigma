import {
  encontrarAusenciaContenedora,
  esRangoContenidoEnExistente,
} from './ausencias-solape.logic';

describe('ausencias-solape.logic', () => {
  const existente = {
    id: '1',
    tipo: 'enfermedad',
    fechaInicio: '2026-05-23',
    fechaFin: '2026-05-29',
  };

  it('bloquea rango contenido dentro del existente (24–28 dentro de 23–29)', () => {
    expect(
      esRangoContenidoEnExistente('2026-05-24', '2026-05-28', '2026-05-23', '2026-05-29'),
    ).toBe(true);
  });

  it('permite extender fecha fin (hasta 31/05)', () => {
    expect(
      esRangoContenidoEnExistente('2026-05-24', '2026-05-31', '2026-05-23', '2026-05-29'),
    ).toBe(false);
    expect(
      esRangoContenidoEnExistente('2026-05-23', '2026-05-31', '2026-05-23', '2026-05-29'),
    ).toBe(false);
  });

  it('bloquea duplicado exacto de fechas', () => {
    expect(
      esRangoContenidoEnExistente('2026-05-23', '2026-05-29', '2026-05-23', '2026-05-29'),
    ).toBe(true);
  });

  it('encuentra ausencia contenedora en lista', () => {
    const conflicto = encontrarAusenciaContenedora(
      [existente],
      '2026-05-24',
      '2026-05-28',
    );
    expect(conflicto?.id).toBe('1');
  });

  it('no encuentra conflicto si extiende fin', () => {
    const conflicto = encontrarAusenciaContenedora(
      [existente],
      '2026-05-24',
      '2026-05-31',
    );
    expect(conflicto).toBeUndefined();
  });

  it('excluye la misma ausencia al actualizar', () => {
    const conflicto = encontrarAusenciaContenedora(
      [existente],
      '2026-05-24',
      '2026-05-28',
      existente.id,
    );
    expect(conflicto).toBeUndefined();
  });
});
