import type { Umbral } from './analisis-datos.contrato';
import { ExposicionGasesService } from './exposicion/exposicion.service';
import {
  armarJornadas,
  type FilaGasJornada,
} from './jornadas/analisis-datos-veredicto';

const servicio = new ExposicionGasesService();
function lecturas(fecha: string, minutos: number, conCorte = false, paso = 1) {
  const inicio = Date.parse(`${fecha}T06:00:00Z`);
  return Array.from(
    { length: Math.floor(minutos / paso) + 1 },
    (_, i) => i * paso,
  )
    .filter((m) => !conCorte || m <= 120 || m >= 300)
    .map((m) => ({
      t: new Date(inicio + m * 60000).toISOString().slice(0, 19),
      s: inicio / 1000 + m * 60,
      v: 0.6,
    }));
}
function medir(
  filas: ReturnType<typeof lecturas>,
  gas = 'PID',
  horasSimuladas?: number,
) {
  return servicio.calcular(filas, {
    gas,
    umbral: {
      gas,
      unidad: 'ppm',
      limiteInferior: null,
      limiteSuperior: 10,
      evacuacion: 15,
      holgura: null,
      stel: 15,
      twa: 10,
      umbralCambio: 1,
      toleranciaDeriva: 0,
      fuenteNorma: null,
      equipo: null,
      norma: null,
    } satisfies Umbral,
    horasSimuladas,
  });
}
function veredicto(r: ReturnType<typeof medir>, gas = 'PID') {
  return armarJornadas(
    r.jornadas.map(
      (j) =>
        ({
          equipo: 'SS19',
          fecha: j.fecha,
          gas,
          unidad: 'ppm',
          lecturas: j.lecturas,
          primera: j.inicio.slice(11, 16),
          ultima: j.fin.slice(11, 16),
          usuario: null,
          periodo_min: j.jornadaMin,
          cobertura_min: j.coberturaMin,
          cadencia_min: j.calidad.cadenciaMin,
          maximo: 0.6,
          maximo_en: j.inicio,
          minimo: 0.6,
          minimo_en: j.inicio,
          limite_inferior: null,
          limite_superior: 10,
          evacuacion: 15,
          inicio: j.inicio,
          fin: j.fin,
          dosis: 0.6 * j.coberturaMin * 60,
          limite_twa: 10,
        }) satisfies FilaGasJornada,
    ),
    [],
    [],
  );
}

describe('SS-19 / DEF-45: cobertura necesaria para confiar en el TWA', () => {
  it('2 h continuas tienen aviso concreto aunque cubran el 100 % del registro y no son conformes', () => {
    const r = medir(lecturas('2026-11-25', 120));
    expect(r.exposicion.coberturaMin).toBe(120);
    expect(r.exposicion.periodoMin).toBe(120);
    expect(r.calidad.motivos).toEqual([
      'Cobertura insuficiente para el TWA: se midieron 120 min; se requieren al menos 360 min medidos.',
    ]);
    expect(r.exposicion.twa?.confiable).toBe(false);
    expect(r.jornadas[0].motivo).toBe(r.calidad.motivos[0]);
    expect(veredicto(r)[0].estado).toBe('incompleta');
  });
  it('8 h con un corte de 3 h advierten por los minutos realmente medidos', () => {
    const r = medir(lecturas('2026-11-25', 480, true));
    expect(r.jornadas[0].coberturaMin).toBe(305);
    expect(r.calidad.motivos.join(' ')).toMatch(/305 min.*360 min medidos/);
    expect(r.exposicion.twa?.confiable).toBe(false);
    expect(veredicto(r)[0].estado).toBe('incompleta');
  });
  it.each([360, 480])(
    '%s min completos no generan avisos y son conformes',
    (minutos) => {
      const r = medir(lecturas('2026-11-25', minutos));
      expect(r.calidad.motivos).toEqual([]);
      expect(r.exposicion.twa?.confiable).toBe(true);
      expect(veredicto(r)[0].estado).toBe('conforme');
    },
  );
  it('359 min aún requieren cobertura; simular 8 h no inventa minutos medidos', () => {
    const r = medir(lecturas('2026-11-25', 359), 'PID', 8);
    expect(r.calidad.motivos.join(' ')).toMatch(/359 min.*360 min medidos/);
    expect(r.exposicion.twa?.confiable).toBe(false);
  });
  it.each(['O2', 'LEL'])(
    '%s no recibe el requisito de cobertura TWA',
    (gas) => {
      const r = medir(lecturas('2026-11-25', 120), gas);
      expect(r.calidad.motivos).toEqual([]);
      expect(r.exposicion.twa).toBeNull();
      expect(veredicto(r, gas)[0].estado).toBe('conforme');
    },
  );
  it('la cobertura relativa y la de TWA se explican en un solo aviso', () => {
    const filas = [
      ...lecturas('2026-11-25', 120),
      ...lecturas('2026-11-25', 480).slice(-2),
    ];
    const r = medir(filas);
    expect(
      r.calidad.motivos.filter((m) => m.startsWith('Cobertura insuficiente')),
    ).toHaveLength(1);
    expect(r.calidad.motivos[0]).toMatch(/menos del 50 %.*360 min medidos/);
  });
  it('una cadencia de 10 min mantiene su aviso y evita una jornada conforme', () => {
    const r = medir(lecturas('2026-11-25', 720, false, 10));
    expect(r.calidad.motivos.join(' ')).toMatch(/Cadencia insuficiente/);
    expect(veredicto(r)[0].estado).toBe('incompleta');
  });
});

describe('SS-19 / DEF-46: avisos de todas las jornadas del Panel', () => {
  it('incluye los 40 min del segundo día aunque la referencia sea el primero completo', () => {
    const r = medir([
      ...lecturas('2026-11-25', 480),
      ...lecturas('2026-11-26', 40),
    ]);
    expect(r.exposicion.twa?.fecha).toBe('2026-11-25');
    expect(r.calidad.motivos).toEqual([
      '2026-11-26: Indicadores no disponibles: hay 40 min medidos en un periodo de 40 min; se requieren al menos 60 min medidos.',
    ]);
    expect(veredicto(r).map((j) => [j.fecha, j.estado])).toEqual([
      ['2026-11-26', 'incompleta'],
      ['2026-11-25', 'conforme'],
    ]);
  });
  it('con dos días completos la noche no genera un aviso de calidad', () => {
    const r = medir([
      ...lecturas('2026-11-25', 480),
      ...lecturas('2026-11-26', 480),
    ]);
    expect(r.calidad.motivos).toEqual([]);
  });
  it('cada aviso conserva su fecha y la insuficiencia de cada jornada', () => {
    const r = medir([
      ...lecturas('2026-11-25', 120),
      ...lecturas('2026-11-26', 40),
    ]);
    expect(r.calidad.motivos).toHaveLength(2);
    expect(r.calidad.motivos[0]).toMatch(
      /^2026-11-25: Cobertura insuficiente para el TWA/,
    );
    expect(r.calidad.motivos[1]).toMatch(
      /^2026-11-26: Indicadores no disponibles/,
    );
  });
});
