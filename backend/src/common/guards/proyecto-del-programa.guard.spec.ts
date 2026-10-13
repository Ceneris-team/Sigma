/**
 * HT-02: qué recursos mira el ProyectoDelProgramaGuard. Si uno se escapa de
 * aquí, ese endpoint vuelve a leer datos de otro programa con solo conocer el
 * id (así se leían fichas, PDFs de informes y personal de San Martín desde
 * Cerro Verde).
 */
import { NotFoundException } from '@nestjs/common';

import { ProyectoDelProgramaGuard, recursosDeLaPeticion } from './proyecto-del-programa.guard';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

describe('recursosDeLaPeticion', () => {
  it('toma :proyectoId de cualquier controlador', () => {
    expect(recursosDeLaPeticion('cronograma', 'proyectos/:proyectoId/bloques', { proyectoId: P1 }, undefined)).toEqual([
      { tipo: 'proyecto', valor: P1 },
    ]);
  });

  it('toma :id como proyecto bajo proyectos y api/proyectos, no en programa/:codigo', () => {
    expect(recursosDeLaPeticion('proyectos', ':id/personal', { id: P1 }, undefined)).toEqual([
      { tipo: 'proyecto', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('/api/proyectos/', ':id/metas', { id: P1 }, undefined)).toEqual([
      { tipo: 'proyecto', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('proyectos', 'programa/:codigo', { codigo: 'SM' }, undefined)).toEqual([
      { tipo: 'programa', valor: 'SM' },
    ]);
  });

  it('el :id de una ficha es una ficha, también en base-datos/:id', () => {
    expect(recursosDeLaPeticion('monitoreo', 'fichas/:id/ficha-campo/pdf', { id: P1 }, undefined)).toEqual([
      { tipo: 'ficha', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('monitoreo', 'base-datos/:id', { id: P1 }, undefined)).toEqual([
      { tipo: 'ficha', valor: P1 },
    ]);
    expect(
      recursosDeLaPeticion('monitoreo', 'fichas/:fichaId/archivos-equipo/:archivoId/serie', { fichaId: P1 }, undefined),
    ).toEqual([{ tipo: 'ficha', valor: P1 }]);
  });

  it('versiones de informe, equipos, clientes, sedes y cadenas', () => {
    expect(recursosDeLaPeticion('informes', 'version/:versionId/descargar', { versionId: P1 }, undefined)).toEqual([
      { tipo: 'version', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('equipos', ':id/certificados', { id: P1 }, undefined)).toEqual([
      { tipo: 'equipo', valor: P1 },
    ]);
    // `alertas/calibracion/:id` no es un equipo.
    expect(recursosDeLaPeticion('equipos', 'alertas/calibracion/:id/leer', { id: P1 }, undefined)).toEqual([]);
    expect(recursosDeLaPeticion('clientes', ':id', { id: P1 }, undefined)).toEqual([{ tipo: 'cliente', valor: P1 }]);
    expect(recursosDeLaPeticion('sedes-mineras', ':id/config-mes', { id: P1 }, undefined)).toEqual([
      { tipo: 'sede', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('cadenas-custodia', ':id/descargar', { id: P1 }, undefined)).toEqual([
      { tipo: 'cadena', valor: P1 },
    ]);
  });

  it('personal por id, DNI y código SAP', () => {
    expect(recursosDeLaPeticion('', 'personal/:id/jornadas', { id: P1 }, undefined)).toEqual([
      { tipo: 'personal', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('', 'personal/dni/:dni', { dni: '09665887' }, undefined)).toEqual([
      { tipo: 'personalDni', valor: '09665887' },
    ]);
    expect(recursosDeLaPeticion('', 'personal/sap/:codSap', { codSap: '20001063' }, undefined)).toEqual([
      { tipo: 'personalSap', valor: '20001063' },
    ]);
    expect(recursosDeLaPeticion('ausencias', 'personal/:id/asignaciones', { id: P1 }, undefined)).toEqual([
      { tipo: 'personal', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('monitoreo', 'headcount/:dni', { dni: '00516044' }, undefined)).toEqual([
      { tipo: 'personalDni', valor: '00516044' },
    ]);
  });

  it('proyecto en el cuerpo y en la query', () => {
    expect(recursosDeLaPeticion('cadenas-custodia', 'generar', {}, { proyectoId: P2 })).toEqual([
      { tipo: 'proyecto', valor: P2 },
    ]);
    expect(recursosDeLaPeticion('monitoreo', 'personal/:dni', {}, undefined, { proyecto_id: P2 })).toEqual([
      { tipo: 'proyecto', valor: P2 },
    ]);
  });

  it('?programa= en la query es un código de programa (monitoreo/proyectos?programa=SM)', () => {
    expect(recursosDeLaPeticion('monitoreo', 'proyectos', {}, undefined, { programa: 'SM' })).toEqual([
      { tipo: 'programa', valor: 'SM' },
    ]);
    expect(recursosDeLaPeticion('usuarios/monitoristas', '', {}, undefined, { programa: '' })).toEqual([]);
  });

  it('el :id de un controlador sin regla no es nada', () => {
    expect(recursosDeLaPeticion('usuarios', ':id', { id: P1 }, undefined)).toEqual([]);
  });

  it('no repite y descarta lo que no tiene forma de UUID', () => {
    expect(recursosDeLaPeticion('proyectos', ':id', { id: P1, proyectoId: P1 }, { proyectoId: P1 })).toEqual([
      { tipo: 'proyecto', valor: P1 },
    ]);
    expect(recursosDeLaPeticion('proyectos', ':id', { id: 'completados' }, { proyectoId: 42 })).toEqual([]);
  });
});

describe('ProyectoDelProgramaGuard', () => {
  function montar(filas: unknown[], opciones: { publica?: boolean; params?: object } = {}) {
    const limit = jest.fn(async () => filas);
    const db = { select: () => ({ from: () => ({ where: () => ({ limit }) }) }) };
    const reflector = {
      getAllAndOverride: jest.fn(() => opciones.publica ?? false),
      get: jest.fn((_clave: string, objetivo: unknown) => (objetivo === 'clase' ? 'proyectos' : ':id')),
    };
    const guard = new ProyectoDelProgramaGuard(reflector as never, db as never);
    const request = { params: opciones.params ?? { id: P1 }, body: undefined, query: {}, programa: null };
    const context = {
      getType: () => 'http',
      getHandler: () => 'metodo',
      getClass: () => 'clase',
      switchToHttp: () => ({ getRequest: () => request }),
    };
    return { guard, context: context as never, limit };
  }

  it('deja pasar un proyecto del programa de la petición', async () => {
    const { guard, context } = montar([{ uno: P1 }]);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('responde 404 si el proyecto es de otro programa', async () => {
    const { guard, context } = montar([]);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('no consulta nada si la ruta no trae recurso', async () => {
    const { guard, context, limit } = montar([], { params: {} });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(limit).not.toHaveBeenCalled();
  });

  it('no consulta nada en una ruta pública', async () => {
    const { guard, context, limit } = montar([], { publica: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(limit).not.toHaveBeenCalled();
  });
});
