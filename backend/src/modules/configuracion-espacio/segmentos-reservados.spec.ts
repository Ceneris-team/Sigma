/**
 * Fase 3, tarea 3: ningún módulo puede montarse en un segmento fijo de
 * /espacios/[codigo] (admin se comería el panel). La lista vive en un sitio
 * (segmentos-reservados.ts) y tiene dos copias: el CHECK de la migración 0097
 * y la del frontend. Este test es lo que las mantiene iguales.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { UnprocessableEntityException } from '@nestjs/common';

import { SEGMENTOS_RESERVADOS, validarRutaBase } from './segmentos-reservados';

const RAIZ = join(__dirname, '..', '..', '..');

function lista(texto: string): string[] {
  return [...texto.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).sort();
}

describe('Segmentos reservados de /espacios/[codigo]', () => {
  const esperada = [...SEGMENTOS_RESERVADOS].sort();

  it.each(['admin', 'admin/monitoristas', '/configuracion', 'Usuarios', 'detalles/x'])('rechaza %s', (ruta) => {
    expect(() => validarRutaBase(ruta)).toThrow(UnprocessableEntityException);
  });

  it.each(['campo', 'monitoristas', 'metas-monitoreo', 'administracion', null])('acepta %s', (ruta) => {
    expect(() => validarRutaBase(ruta)).not.toThrow();
  });

  it('el CHECK de la migración 0097 reserva lo mismo', () => {
    const sql = readFileSync(join(RAIZ, 'drizzle', '0097_modulos_segmentos_reservados.sql'), 'utf8');
    const check = /CHECK \(([\s\S]*?)\)\s*\);/.exec(sql)?.[1] ?? '';
    expect(lista(check.slice(check.indexOf('NOT IN')))).toEqual(esperada);
  });

  it('el frontend reserva lo mismo', () => {
    const ts = readFileSync(join(RAIZ, '..', 'frontend', 'lib', 'rutas-espacio.ts'), 'utf8');
    const secciones = /SECCIONES_PANEL = \[([\s\S]*?)\]/.exec(ts)?.[1] ?? '';
    expect(/SEGMENTOS_RESERVADOS = \['admin', \.\.\.SECCIONES_PANEL\]/.test(ts)).toBe(true);
    expect(['admin', ...lista(secciones)].sort()).toEqual(esperada);
  });
});
