/**
 * El código de un programa es su identificador estable: lo usan las URLs del
 * API, el `plantilla_codigo` de los demos y `crearPrograma`, que busca el
 * programa base de un preset por su código. Renombrar SM dejaba sin base a
 * todo programa nuevo con preset SM. Ahora el código se fija al crear.
 */
import { UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ProgramasService } from './programas.service';
import { ProgramaContextoService } from './programa-contexto.service';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { DB } from '../../db/tokens';

const SM = { id: 'id-sm', codigo: 'SM', nombre: 'San Martín', esDemo: false };
const OWNER = { sub: 'u-owner', rolNombre: 'owner', programaId: null };

async function servicio() {
  const set = jest.fn().mockReturnThis();
  const db = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue([SM]),
    update: jest.fn().mockReturnThis(),
    set,
  };
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ProgramasService,
      { provide: DB, useValue: db },
      { provide: ProgramaContextoService, useValue: { invalidar: jest.fn() } },
      { provide: ConfiguracionEspacioService, useValue: { sembrarPrograma: jest.fn() } },
    ],
  }).compile();
  const service = module.get(ProgramasService);
  jest.spyOn(service, 'obtenerPorCodigo').mockResolvedValue(SM as never);
  return { service, db, set };
}

describe('ProgramasService.actualizar — el código no cambia', () => {
  it('cambiar el código responde 422 y no escribe nada', async () => {
    const { service, db } = await servicio();

    await expect(service.actualizar('SM', { codigo: 'SM2' }, OWNER)).rejects.toThrow(UnprocessableEntityException);
    expect(db.update).not.toHaveBeenCalled();
  });

  it('mandar el mismo código (en otra caja) no es un cambio', async () => {
    const { service, set } = await servicio();

    await expect(service.actualizar('sm', { codigo: 'sm', nombre: 'San Martín 2' }, OWNER)).resolves.toBe(SM);
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'San Martín 2' }));
  });

  it('el nombre se edita y la escritura no lleva código', async () => {
    const { service, set } = await servicio();

    await service.actualizar('SM', { nombre: 'Minera San Martín' }, OWNER);
    expect(set.mock.calls[0][0]).not.toHaveProperty('codigo');
  });
});
