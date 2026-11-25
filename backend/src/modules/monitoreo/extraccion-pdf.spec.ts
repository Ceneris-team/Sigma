import type { FormularioEsquema } from '../agentes/formulario-esquema';
import { aplicarReglasPdf, detectarPlantilla, leerTextoPdf } from './extraccion-pdf';

const formulario: FormularioEsquema = {
  version: 1,
  secciones: [{
    id: 'medicion', titulo: 'Medición', campos: [
      { id: 'nivel', clave: 'nivel', etiqueta: 'Nivel', tipo: 'numero', unidad: 'dBA', obligatorio: true },
      { id: 'nota', clave: 'nota', etiqueta: 'Nota', tipo: 'texto', obligatorio: false },
    ],
  }],
};
const reglaNivel = { campo: 'nivel', rotulo: 'Nivel equivalente', lineaSiguiente: false };
const eq = { marca: 'Acústica Norte', modelo: 'SN-23', identificadores: [] };

describe('HU-39 · detección y reglas por equipo', () => {
  it('detecta marca y modelo con límites de palabra y sin depender de tildes o guiones', () => {
    expect(detectarPlantilla('ACUSTICA NORTE\nReporte SN 23', [eq])).toBe(eq);
    expect(() => detectarPlantilla('ACUSTICA NORTE\nReporte SN 230', [eq])).toThrow('No se identificó el equipo');
  });

  it('usa todos los identificadores personalizados y rechaza las coincidencias múltiples', () => {
    const plantilla = { ...eq, identificadores: ['Informe de evaluación', 'Firmware 2.0'] };
    expect(detectarPlantilla('Informe de evaluacion — Firmware 2.0', [plantilla])).toBe(plantilla);
    expect(() => detectarPlantilla('Informe de evaluacion', [plantilla])).toThrow('No se identificó el equipo');
    expect(() => detectarPlantilla('Acústica Norte SN-23', [eq, { ...eq }]))
      .toThrow('varias plantillas');
  });

  it('extrae números con el separador elegido, unidades y rótulos en otra línea', () => {
    const r = aplicarReglasPdf('Nivel equivalente: 72,5 dBA\nNota:\nRuido estable', [
      reglaNivel, { campo: 'nota', rotulo: 'Nota', lineaSiguiente: true },
    ], ',', formulario);
    expect(r).toEqual({ valores: { nivel: 72.5, nota: 'Ruido estable' }, advertencias: [] });
    expect(aplicarReglasPdf('Nivel equivalente:72.5 dBA', [
      { ...reglaNivel, rotulo: 'Nivel equivalente:' },
    ], '.', formulario).valores).toEqual({ nivel: 72.5 });
  });

  it('informa conflictos, unidades inesperadas y reglas que quedaron fuera del esquema', () => {
    expect(aplicarReglasPdf('Nivel equivalente: 72\nNivel equivalente: 73', [reglaNivel], '.', formulario))
      .toMatchObject({ valores: {}, advertencias: [{ campo: 'nivel', mensaje: expect.stringContaining('varios') }] });
    expect(aplicarReglasPdf('Nivel equivalente: 72 dBC', [
      reglaNivel, { campo: 'obsoleto', rotulo: 'Obsoleto', lineaSiguiente: false },
    ], '.', formulario)).toEqual({
      valores: {}, advertencias: [
        { campo: 'obsoleto', mensaje: 'El campo no existe en esta versión de la ficha.' },
        { campo: 'nivel', mensaje: 'Debe ser un número.' },
      ],
    });
  });

  it('no toma el encabezado de otra página como valor de un rótulo sin dato', () => {
    const r = aplicarReglasPdf('Nota:\n\nInforme de la página siguiente', [
      { campo: 'nota', rotulo: 'Nota', lineaSiguiente: true },
    ], '.', formulario);
    expect(r).toEqual({ valores: {}, advertencias: [{ campo: 'nota', mensaje: 'No se encontró un valor junto al rótulo.' }] });
  });

  it('rechaza un archivo que no es PDF', async () => {
    await expect(leerTextoPdf(Buffer.from('sin PDF'))).rejects.toThrow('archivo PDF válido');
  });
});
