import {
  fechaLegible,
  filasCabecera,
  nombreArchivoFicha,
  seccionesExport,
  valorLegible,
  type CabeceraFichaExport,
} from './ficha-dinamica-export.util';
import type { FormularioEsquema } from '../agentes/formulario-esquema';

/** HT-43-T04 (SIG-345): exportación de fichas con formulario diseñado. */
describe('exportación de la ficha dinámica', () => {
  const formulario: FormularioEsquema = {
    version: 1,
    secciones: [
      {
        id: 's1',
        titulo: 'Resultados',
        campos: [
          { id: 'c1', clave: 'resultado', etiqueta: 'Resultado', tipo: 'numero', obligatorio: true, unidad: 'Bq/m³' },
          { id: 'c2', clave: 'usa_epp', etiqueta: '¿Usa EPP?', tipo: 'si_no', obligatorio: false },
          { id: 'c3', clave: 'calibrado', etiqueta: 'Calibrado el', tipo: 'fecha', obligatorio: false },
          { id: 'c4', clave: 'obs', etiqueta: 'Observaciones', tipo: 'texto_largo', obligatorio: false },
        ],
      },
    ],
  };

  it('muestra cada campo del formulario, en su orden y legible', () => {
    expect(
      seccionesExport(formulario, { resultado: 82.5, usa_epp: 'si', calibrado: '2026-10-01', extra: 'x' }),
    ).toEqual([
      {
        titulo: 'Resultados',
        filas: [
          { etiqueta: 'Resultado', valor: '82.5 Bq/m³' },
          { etiqueta: '¿Usa EPP?', valor: 'Sí' },
          { etiqueta: 'Calibrado el', valor: '01/10/2026' },
          { etiqueta: 'Observaciones', valor: '—' },
        ],
      },
    ]);
  });

  it('un cero es un valor, no un vacío', () => {
    expect(valorLegible(formulario.secciones[0].campos[0], 0)).toBe('0 Bq/m³');
    expect(fechaLegible('')).toBe('—');
  });

  const base: CabeceraFichaExport = {
    agente: 'Radón',
    version: 2,
    codigoCadena: '19.11_RAD-01',
    proyecto: 'SM-0001 — Monitoreo',
    fechaCampo: '2026-11-19',
    horaInicio: '07:00:00',
    horaFin: '15:00:00',
    equipo: 'RadonEye · S-01',
    tipoReferencia: 'area',
    dniEvaluado: null,
    nombreEvaluado: null,
    puestoEvaluado: null,
    areaEvaluado: 'Chancado',
    puntoMonitoreo: null,
    monitorista: 'Ana Pérez',
    estado: 'borrador',
  };

  it('la cabecera pide lo evaluado según el tipo de referencia', () => {
    const etiquetas = (t: CabeceraFichaExport['tipoReferencia']) =>
      filasCabecera({ ...base, tipoReferencia: t }).map((f) => f.etiqueta);
    expect(etiquetas('puesto')).toEqual(expect.arrayContaining(['DNI del trabajador', 'Trabajador evaluado']));
    expect(etiquetas('area')).toContain('Área evaluada');
    expect(etiquetas('area')).not.toContain('Trabajador evaluado');
    expect(etiquetas('fuente')).toContain('Punto / fuente evaluada');
    expect(filasCabecera(base)).toEqual(
      expect.arrayContaining([
        { etiqueta: 'Horario', valor: '07:00 – 15:00' },
        { etiqueta: 'Fecha de campo', valor: '19/11/2026' },
        { etiqueta: 'Definición', valor: 'v2' },
      ]),
    );
  });

  it('el nombre del archivo es ASCII', () => {
    expect(nombreArchivoFicha({ codigoCadena: '19.11_RAD-01_Área 2', agente: 'Radón' }, 'xlsx')).toBe(
      'Ficha_Campo_19.11_RAD-01_Area_2_Radon.xlsx',
    );
    expect(nombreArchivoFicha({ codigoCadena: null, agente: '' }, 'pdf')).toBe('Ficha_Campo_ficha.pdf');
  });
});
