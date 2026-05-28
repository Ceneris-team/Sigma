// HU-10
import {
  disponibilidadPorTipoAusencia,
  esEstadoBloqueante,
  esEstadoCancelado,
  mapEstadoSync,
} from './ausencias-sync.logic';

describe('ausencias-sync.logic (HU-10)', () => {
  it('bloquea solo con aprobada', () => {
    expect(esEstadoBloqueante('aprobada')).toBe(true);
    expect(esEstadoBloqueante('pendiente_rrhh')).toBe(false);
  });

  it('mapea disponibilidad por tipo', () => {
    expect(disponibilidadPorTipoAusencia('enfermedad')).toBe('ausente');
    expect(disponibilidadPorTipoAusencia('vacaciones')).toBe('vacaciones');
  });

  it('cancelar fuerza rechazada', () => {
    expect(mapEstadoSync('aprobada', 'cancelar')).toBe('rechazada');
    expect(esEstadoCancelado('rechazada')).toBe(true);
  });
});
