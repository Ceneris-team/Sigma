/**
 * Un administrador gestiona los usuarios de SU programa y de ningún otro.
 * Antes `/usuarios` no miraba el programa: una administradora de Cerro Verde
 * podía listar, crear, editar o borrar usuarios de San Martín, y un
 * administrador de SM podía cambiarle la contraseña al owner (adscrito a SM).
 */
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { LLAMADA_INTERNA, UsuariosService } from './usuarios.service';
import { DB } from '../../db/tokens';
import { programaContextoStorage } from '../../common/programa-contexto';

const CV = 'id-cv';
const SM = 'id-sm';
const owner = { sub: 'u-owner', rolNombre: 'owner', programaId: null };
const adminCv = { sub: 'u-jennie', rolNombre: 'administrador', programaId: CV };

/** Drizzle de mentira: toda consulta `...limit()` devuelve `fila`; `delete().where()` resuelve. */
async function servicioConUsuario(fila: { programaId: string | null; rolNombre: string; activo?: boolean } | null) {
  const where = jest.fn().mockReturnThis();
  const resolver = () => Promise.resolve(fila ? [fila] : []);
  const limit = () => Object.assign(resolver(), { for: resolver });
  const db = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where,
    limit: jest.fn(limit),
    transaction: jest.fn(async (fn: (tx: object) => Promise<unknown>) => fn({ ...db })),
    delete: jest.fn(() => ({ where: jest.fn().mockResolvedValue(undefined) })),
    update: jest.fn(() => ({ set: jest.fn(() => ({ where: jest.fn().mockResolvedValue(undefined) })) })),
    insert: jest.fn(() => ({ values: jest.fn().mockResolvedValue(undefined) })),
  };
  const module: TestingModule = await Test.createTestingModule({
    providers: [UsuariosService, { provide: DB, useValue: db }],
  }).compile();
  return { service: module.get(UsuariosService), db };
}

describe('UsuariosService — un administrador solo toca su programa', () => {
  it('la administradora de CV borra un usuario de CV', async () => {
    const { service, db } = await servicioConUsuario({ programaId: CV, rolNombre: 'gabinete' });

    await expect(service.eliminar('u-cv', adminCv)).resolves.toBeUndefined();
    expect(db.delete).toHaveBeenCalled();
  });

  it('la administradora de CV NO borra un usuario de SM', async () => {
    const { service, db } = await servicioConUsuario({ programaId: SM, rolNombre: 'gabinete' });

    await expect(service.eliminar('u-sm', adminCv)).rejects.toThrow(ForbiddenException);
    expect(db.delete).not.toHaveBeenCalled();
  });

  it('un administrador NO toca al owner, aunque esté adscrito a su programa', async () => {
    const { service } = await servicioConUsuario({ programaId: SM, rolNombre: 'owner' });
    const adminSm = { ...adminCv, programaId: SM };

    await expect(service.resetearContrasena('u-owner', { contrasena: 'x'.repeat(12) }, adminSm)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('el owner borra usuarios de cualquier programa', async () => {
    const { service, db } = await servicioConUsuario({ programaId: SM, rolNombre: 'gabinete' });

    await expect(service.eliminar('u-sm', owner)).resolves.toBeUndefined();
    expect(db.delete).toHaveBeenCalled();
  });

  it('el panel de monitoristas da de baja la cuenta sin eliminarla', async () => {
    const { service, db } = await servicioConUsuario({ programaId: SM, rolNombre: 'monitorista', activo: true });
    const programa = { id: SM, codigo: 'SM', esDemo: false, plantillaCodigo: null };
    await expect(programaContextoStorage.run(programa, () => service.eliminar('u-sm', LLAMADA_INTERNA))).resolves.toBeUndefined();
    expect(db.update).toHaveBeenCalled();
    expect(db.delete).not.toHaveBeenCalled();
  });

  it('la administradora de CV no lista usuarios de SM', async () => {
    const { service } = await servicioConUsuario(null);
    // `_resolverPrograma('SM')` lee `{ id }` con el mismo `limit` de mentira.
    jest.spyOn(service as never, '_resolverPrograma' as never).mockResolvedValue({ id: SM } as never);

    await expect(service.listar('SM', adminCv)).rejects.toThrow(ForbiddenException);
  });

  it('la administradora de CV no crea usuarios en SM, y lo rechaza antes de mirar el email', async () => {
    const { service } = await servicioConUsuario(null);
    jest.spyOn(service as never, '_resolverPrograma' as never).mockResolvedValue({ id: SM } as never);
    const email = jest.spyOn(service as never, '_verificarEmailDisponible' as never);

    await expect(
      service.crear(
        { nombres: 'A', apellidos: 'B', email: 'a@b.pe', contrasena: 'x'.repeat(12), rol: 'gabinete', programa: 'SM' },
        adminCv,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(email).not.toHaveBeenCalled();
  });
});
