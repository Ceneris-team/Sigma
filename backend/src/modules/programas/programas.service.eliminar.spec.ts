/**
 * `DELETE /programas/:codigo` es la operación más destructiva de la plataforma:
 * arrastra por CASCADE los proyectos, fichas, equipos, catálogos y usuarios del
 * programa. Estuvo abierta sin sesión, en un controlador `@Public()` de clase.
 *
 * Ahora la cubren dos capas: RolesGuard en el controlador y esta comprobación
 * en el servicio. Estos tests fijan la segunda, que es la que sigue en pie si
 * alguna vez se llama al servicio desde otro sitio.
 */
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ProgramasService } from './programas.service';
import { ProgramaContextoService } from './programa-contexto.service';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { DB } from '../../db/tokens';

const DEMO = { id: 'id-demo', esDemo: true, nombre: 'Demo Minsur' };
const PERMANENTE = { id: 'id-cv', esDemo: false, nombre: 'Cerro Verde' };

/** Mock de Drizzle: la cadena select/from/where/limit resuelve a `filas`. */
function dbConPrograma(filas: unknown[]) {
  const transaction = jest.fn();
  return {
    mock: {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue(filas),
      transaction,
    },
    transaction,
  };
}

async function servicioCon(filas: unknown[]) {
  const { mock, transaction } = dbConPrograma(filas);
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ProgramasService,
      { provide: DB, useValue: mock },
      // `invalidar` limpia la caché de contextos tras borrar el programa.
      { provide: ProgramaContextoService, useValue: { invalidar: jest.fn() } },
      // Solo interviene al CREAR programas; borrar no lo toca.
      { provide: ConfiguracionEspacioService, useValue: { sembrarPrograma: jest.fn() } },
    ],
  }).compile();
  return { service: module.get(ProgramasService), transaction, db: mock };
}

describe('ProgramasService.eliminarDemo — quién puede borrar un programa', () => {
  it('sin rol (petición sin sesión) rechaza con 403 y no consulta la base', async () => {
    const { service, db } = await servicioCon([DEMO]);

    await expect(service.eliminarDemo('DEMO', null)).rejects.toThrow(ForbiddenException);
    // Falla antes de tocar la base: no hay nada que borrar ni que revelar.
    expect(db.select).not.toHaveBeenCalled();
  });

  it.each(['monitorista', 'administrador', 'lider_proyecto', 'supervisor', 'gabinete'])(
    'el rol %s no puede borrar un programa, ni siendo un demo',
    async (rol) => {
      const { service, transaction } = await servicioCon([DEMO]);

      await expect(service.eliminarDemo('DEMO', rol)).rejects.toThrow(ForbiddenException);
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it('el owner sí borra un demo', async () => {
    const { service, transaction } = await servicioCon([DEMO]);
    transaction.mockResolvedValue(undefined);

    await expect(service.eliminarDemo('DEMO', 'owner')).resolves.toBeUndefined();
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('el owner NO borra un programa permanente: Cerro Verde responde 403', async () => {
    const { service, transaction } = await servicioCon([PERMANENTE]);

    await expect(service.eliminarDemo('CV', 'owner')).rejects.toThrow(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('un código que no existe es 404, no un borrado silencioso', async () => {
    const { service, transaction } = await servicioCon([]);

    await expect(service.eliminarDemo('NOEXISTE', 'owner')).rejects.toThrow(NotFoundException);
    expect(transaction).not.toHaveBeenCalled();
  });
});
