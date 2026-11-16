// HU-10
import {
  disponibilidadPorTipoAusencia,
  elegirTrabajadorSync,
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

describe('elegirTrabajadorSync (HT-14, webhook sin organización)', () => {
  const A = '00000000-0000-0000-0000-00000000000a';
  const B = '00000000-0000-0000-0000-00000000000b';

  it('un solo trabajador: lo elige', () => {
    expect(elegirTrabajadorSync([{ id: 'p1', tenantId: A }])).toEqual({
      tipo: 'encontrado',
      personalId: 'p1',
    });
  });

  it('sin coincidencias: no encontrado', () => {
    expect(elegirTrabajadorSync([])).toEqual({ tipo: 'no_encontrado' });
  });

  it('mismo DNI en dos organizaciones: ambiguo, no elige ninguna', () => {
    expect(
      elegirTrabajadorSync([
        { id: 'p1', tenantId: A },
        { id: 'p2', tenantId: B },
      ]),
    ).toEqual({ tipo: 'ambiguo' });
  });
});
