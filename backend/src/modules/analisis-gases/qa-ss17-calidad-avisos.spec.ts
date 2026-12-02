/**
 * QA · SS-253 · SS-17 (SS HU-12) · Ronda 1.
 * Aviso de cobertura insuficiente que agregó HU-12 en `evaluarCalidad` (bordes, exclusión con
 * «Indicadores no disponibles», cadencia inválida) y su convivencia con el aviso «Faltan lecturas
 * en parte del periodo» que arma la pantalla con el mismo dato (CA-02: avisos agrupados, sin redundancia).
 */
import { COBERTURA_AVISO_PORCENTAJE, evaluarCalidad } from './calidad-medicion';

const POLITICA = { intervaloMin: 60, cadenciaMaxMin: 5 };
const cobertura = (m: string[]) =>
  m.filter((x) => x.startsWith('Cobertura insuficiente'));
const noDisponibles = (m: string[]) =>
  m.filter((x) => x.startsWith('Indicadores no disponibles'));

/** Réplica literal de la condición de la pantalla (page.tsx: `cobertura < 50` con Math.round). */
const avisoPantalla = (periodoMin: number, coberturaMin: number) =>
  Math.min(100, Math.round((coberturaMin / periodoMin) * 100)) < 50;

describe('QA SS-17 · HU-12 · avisos de calidad del dato', () => {
  describe('CP-352 · aviso de cobertura insuficiente: bordes', () => {
    it('el umbral es 50 %', () => {
      expect(COBERTURA_AVISO_PORCENTAJE).toBe(50);
    });

    it.each([
      [200, 99.9, 1],
      [200, 100, 0],
      [480, 239, 1],
      [480, 240, 0],
      [480, 480, 0],
    ])(
      'periodo %p min, medido %p min → %p aviso(s) de cobertura',
      (periodo, medido, n) => {
        const c = evaluarCalidad(periodo, medido, 1, POLITICA);
        expect(c.indicadoresDisponibles).toBe(true);
        expect(cobertura(c.motivos)).toHaveLength(n);
      },
    );

    it('sin indicadores disponibles no se suma el aviso de cobertura (no se duplica el motivo)', () => {
      const c = evaluarCalidad(480, 30, 1, POLITICA);
      expect(c.indicadoresDisponibles).toBe(false);
      expect(noDisponibles(c.motivos)).toHaveLength(1);
      expect(cobertura(c.motivos)).toHaveLength(0);
    });

    it('el texto está en lenguaje claro y con los minutos redondeados', () => {
      const [m] = cobertura(evaluarCalidad(480, 100.04, 1, POLITICA).motivos);
      expect(m).toContain('se midieron 100 de 480 min');
      expect(m).toContain('Faltan lecturas');
      expect(m).not.toMatch(/undefined|NaN|null/);
    });

    it.each<[number | null]>([[NaN], [0], [-1], [Infinity], [null]])(
      'cadencia %p → «No hay suficientes lecturas…», sin texto con NaN',
      (cad) => {
        const c = evaluarCalidad(480, 480, cad, POLITICA);
        expect(c.cadenciaAdecuada).toBe(false);
        expect(c.motivos).toContain(
          'No hay suficientes lecturas para determinar la cadencia.',
        );
        expect(c.motivos.join(' ')).not.toMatch(/NaN|Infinity/);
      },
    );
  });

  // DEF-40: el mismo hueco de lecturas se avisa dos veces (backend + pantalla). `it.failing` en
  // verde = el defecto sigue; al corregirse, estas pruebas pasan a rojo y se quita el `.failing`.
  describe('CP-352 · convivencia con el aviso de la pantalla (DEF-40)', () => {
    it.failing.each([
      [480, 100],
      [480, 200],
      [200, 90],
    ])(
      'periodo %p, medido %p: un solo aviso de falta de lecturas',
      (periodo, medido) => {
        const back = cobertura(
          evaluarCalidad(periodo, medido, 1, POLITICA).motivos,
        ).length;
        expect(back + Number(avisoPantalla(periodo, medido))).toBe(1);
      },
    );

    it.failing(
      'entre 49,5 % y 50 % backend y pantalla coinciden en avisar o no avisar',
      () => {
        const back = cobertura(
          evaluarCalidad(200, 99.2, 1, POLITICA).motivos,
        ).length;
        expect(back === 1).toBe(avisoPantalla(200, 99.2));
      },
    );
  });
});
