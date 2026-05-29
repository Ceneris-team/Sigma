import {
  calcularImpactoProyecto,
  diasInclusivosEntreFechas,
} from './ausencias-impacto.logic';

describe('calcularImpactoProyecto (HU-45)', () => {
  it('calcula retraso cuando hay capacidad restante', () => {
    const r = calcularImpactoProyecto({
      proyectoId: 'p1',
      proyectoNombre: 'Proyecto Alpha',
      fechaFinActual: '2026-06-01',
      puntosTotalesMonitoreo: 30,
      puntosAsignadosMetas: 10,
      monitoristasAsignados: 3,
    });

    expect(r.puntosPendientes).toBe(20);
    expect(r.monitoristasRestantes).toBe(2);
    expect(r.diasRetrasoEstimados).toBe(2);
    expect(r.horasRetrasoEstimadas).toBe(48);
    expect(r.fechaFinProyectada).toBe('2026-06-03');
    expect(r.mensajeAlerta).toContain('Proyecto Alpha');
    expect(r.mensajeAlerta).toContain('20 puntos');
  });

  it('aumenta el retraso cuando la ausencia es más larga', () => {
    const base = {
      proyectoId: 'p3',
      proyectoNombre: 'Gamma',
      fechaFinActual: '2026-08-19',
      puntosTotalesMonitoreo: 32,
      puntosAsignadosMetas: 27,
      monitoristasAsignados: 3,
    };

    const corta = calcularImpactoProyecto({ ...base, diasAusencia: 1 });
    const larga = calcularImpactoProyecto({ ...base, diasAusencia: 83 });

    expect(larga.diasRetrasoEstimados).toBeGreaterThan(corta.diasRetrasoEstimados);
    expect(diasInclusivosEntreFechas('2026-05-29', '2026-08-19')).toBe(83);
  });

  it('advierte cuando no queda capacidad en el mix', () => {
    const r = calcularImpactoProyecto({
      proyectoId: 'p2',
      proyectoNombre: 'Beta',
      fechaFinActual: '2026-05-15',
      puntosTotalesMonitoreo: 12,
      puntosAsignadosMetas: 4,
      monitoristasAsignados: 1,
    });

    expect(r.monitoristasRestantes).toBe(0);
    expect(r.mensajeAlerta).toContain('sin capacidad restante');
  });
});
