import { evaluarCalidad, politicaCalidad } from './calidad-medicion';
import { ExposicionGasesService } from './exposicion/exposicion.service';
import { mapJornadaExposicion } from './exposicion/analisis-datos-jornada-twa';

const calculo = new ExposicionGasesService();
function jornada(fecha: string, fin: number, paso = 5, corte = false) {
  const inicio = Date.parse(`${fecha}T06:00:00Z`);
  return Array.from({ length: Math.floor(fin / paso) + 1 }, (_, i) => i * paso)
    .filter((m) => !corte || m < 20 || m > 100)
    .map((m) => ({
      t: new Date(inicio + m * 60000).toISOString().slice(0, 19),
      s: (inicio + m * 60000) / 1000,
      v: 1,
    }));
}
function medir(lecturas: ReturnType<typeof jornada>) {
  return calculo
    .jornadasMedidas(calculo.pasos(lecturas))
    .map((fila) => mapJornadaExposicion(fila, 10));
}

describe('HU-15: calidad calculada desde registros de cada jornada', () => {
  it('acepta datos completos y los límites exactos de cobertura y cadencia', () => {
    const [dia] = medir(jornada('2026-11-01', 360));
    expect(dia.coberturaMin).toBe(360);
    expect(dia.calidad.cadenciaMin).toBe(5);
    expect(dia.calidad.motivos).toEqual([]);
    expect(dia.confiable).toBe(true);
    expect(
      evaluarCalidad(60, 60, 5, politicaCalidad({})).indicadoresDisponibles,
    ).toBe(true);
  });

  it('no habilita indicadores con una jornada incompleta y explica los minutos', () => {
    const [dia] = medir(jornada('2026-11-01', 55));
    expect(dia.calidad.indicadoresDisponibles).toBe(false);
    expect(dia.twa).toBeNull();
    expect(dia.calidad.motivos.join(' ')).toMatch(
      /55 min medidos.*60 min medidos/,
    );
  });

  it('las interrupciones no se rellenan como minutos medidos', () => {
    const [dia] = medir(jornada('2026-11-01', 120, 5, true));
    expect(dia.jornadaMin).toBe(120);
    expect(dia.coberturaMin).toBeLessThan(60);
    expect(dia.calidad.indicadoresDisponibles).toBe(false);
    expect(dia.calidad.motivos.length).toBeGreaterThan(0);
  });

  it('advierte baja cobertura aunque alcance el mínimo absoluto', () => {
    const c = evaluarCalidad(480, 120, 5, politicaCalidad({}));
    expect(c.indicadoresDisponibles).toBe(true);
    expect(c.motivos.join(' ')).toMatch(/120 de 480 min.*50 %/);
    expect(evaluarCalidad(120, 60, 5, politicaCalidad({})).motivos).toEqual([]);
  });

  it('detecta cadencia lenta desde las marcas de tiempo, no desde la malla', () => {
    const [dia] = medir(jornada('2026-11-01', 120, 10));
    expect(dia.calidad.cadenciaMin).toBe(10);
    expect(dia.calidad.cadenciaAdecuada).toBe(false);
    expect(dia.calidad.motivos.join(' ')).toMatch(/una lectura cada 10 min/);
  });

  it('una jornada completa no oculta la incompleta del día siguiente', () => {
    const dias = medir([
      ...jornada('2026-11-01', 360),
      ...jornada('2026-11-02', 30),
    ]);
    expect(dias).toHaveLength(2);
    expect(dias[0].calidad.indicadoresDisponibles).toBe(true);
    expect(dias[1].calidad.indicadoresDisponibles).toBe(false);
  });

  it.each([null, 0, -1, NaN, Infinity])(
    'no confía en una cadencia inválida: %p',
    (cadencia) => {
      const c = evaluarCalidad(120, 120, cadencia);
      expect(c.cadenciaAdecuada).toBe(false);
      expect(c.motivos.join(' ')).toMatch(/determinar la cadencia/);
    },
  );
});
