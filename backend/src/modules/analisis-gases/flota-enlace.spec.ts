import { enlaceSerieFlota } from '../../../../frontend/modules/monitoreo/flota-enlace';

describe('HU-23 navegación de flota a serie', () => {
  it('conserva espacio, detector, gas y los dos días completos del periodo', () => {
    const url = new URL(enlaceSerieFlota('MINSUR', 'Detector / 42', 'H2S', '2026-10-01', '2026-10-03'), 'http://localhost');
    expect(url.pathname).toBe('/espacios/MINSUR/analisis-datos');
    expect(Object.fromEntries(url.searchParams)).toEqual({ equipo: 'Detector / 42', gas: 'H2S', desde: '2026-10-01T00:00:00', hasta: '2026-10-03T23:59:59' });
  });
});
