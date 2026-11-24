import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client';
import { aplicarPerfilTenant, resolverPerfilTenant } from './rol-tenant-sesion';
import { exigirRolEditable, permisosDelegables } from './roles-tenant.reglas';
import { RolesTenantService } from './roles-tenant.service';
import { consultar } from './consulta';
import type { JwtPayload } from '../auth/jwt-payload.interface';

const actor: JwtPayload = {
  sub: 'actor',
  email: 'admin@test.invalid',
  rolNombre: 'administrador',
  rolId: 'global-admin',
  permisos: ['roles:gestionar'],
  programaId: 'espacio-a',
  programaCodigo: 'A',
};
const fila = {
  id: 'rol-a',
  tenant_id: 'tenant-a',
  rol_base_id: 'base-supervisor',
  nombre: 'revisor',
  etiqueta: 'Revisor',
  descripcion: null,
  permisos: ['campo:fichas_ver'],
  protegido: false,
  activo: true,
  es_base: false,
  version: 1,
};
const plantillaSesion = {
  id: 'rol-a',
  etiqueta: 'Revisor',
  permisos: ['campo:fichas_ver'],
  activo: true,
  es_base: false,
  version: 1,
};
function baseMock(respuestas: unknown[][], enArray = false) {
  const llamadas: { sql: string; params: unknown[] }[] = [];
  const ejecutar = jest.fn((q: Parameters<PgDialect['sqlToQuery']>[0]) => {
    llamadas.push(new PgDialect().sqlToQuery(q));
    const filas = respuestas.shift() ?? [];
    return Promise.resolve(enArray ? filas : { rows: filas });
  });
  const consulta = {
    from: () => consulta,
    where: () => consulta,
    limit: () =>
      Promise.resolve([{ id: 'espacio-a', tenantId: 'tenant-a', nombre: 'A' }]),
  };
  const mock = {
    execute: ejecutar,
    select: () => consulta,
    transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
      fn({ execute: ejecutar }),
    ),
  };
  return { db: mock as unknown as Db, mock, llamadas };
}

describe('HU-20: permisos delegables y sesiones vigentes', () => {
  it('normaliza duplicados y limita al catálogo de la plantilla', () => {
    expect(
      permisosDelegables(['campo:ver', 'campo:ver'], ['campo:ver']),
    ).toEqual(['campo:ver']);
    expect(() =>
      permisosDelegables(['roles:gestionar'], ['campo:ver']),
    ).toThrow();
  });
  it('admite un rol sin permisos y protege el administrador base', () => {
    expect(permisosDelegables([], ['campo:ver'])).toEqual([]);
    expect(() => exigirRolEditable(true)).toThrow();
    expect(() => exigirRolEditable(false)).not.toThrow();
  });
  it('rechaza roles inactivos o sin pertenencia demostrada', () => {
    expect(() => aplicarPerfilTenant(actor, null)).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      aplicarPerfilTenant(actor, { ...plantillaSesion, activo: false }),
    ).toThrow(UnauthorizedException);
  });
  it('un rol propio sustituye los permisos globales, no los suma', () => {
    const p = aplicarPerfilTenant(
      { ...actor, permisos: ['roles:gestionar', 'campo:fichas_ver'] },
      plantillaSesion,
    );
    expect(p.permisos).toEqual(['campo:fichas_ver']);
    expect(p.permisosTenant).toBe(true);
    expect(p.rolTenantEtiqueta).toBe('Revisor');
  });
  it('editar una base aplica su lista vigente; las bases intactas conservan híbridos', () => {
    const intacta = aplicarPerfilTenant(actor, {
      ...plantillaSesion,
      permisos: actor.permisos,
      es_base: true,
    });
    expect(intacta.permisosTenant).toBe(false);
    expect(intacta.permisos).toEqual(actor.permisos);
    const cambiada = aplicarPerfilTenant(actor, {
      ...plantillaSesion,
      es_base: true,
      version: 2,
    });
    expect(cambiada.permisosTenant).toBe(true);
    expect(cambiada.permisos).toEqual(['campo:fichas_ver']);
  });
  it('consulta el usuario y espacio firmados, sin usar un tenant enviado por el navegador', async () => {
    const b = baseMock([[plantillaSesion]]);
    const p = await resolverPerfilTenant(b.db, {
      ...actor,
      rolNombre: 'supervisor',
    });
    expect(p.rolTenantId).toBe('rol-a');
    expect(b.llamadas[0].params).toEqual(
      expect.arrayContaining(['actor', 'espacio-a']),
    );
    expect(b.llamadas[0].sql).toContain('m.tenant_id=pr.tenant_id');
  });
  it('owner conserva su identidad global sin hacer una consulta tenant', async () => {
    const b = baseMock([]);
    const p = { ...actor, rolNombre: 'owner' };
    expect(await resolverPerfilTenant(b.db, p)).toBe(p);
    expect(b.mock.execute).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    'normaliza resultados de ambos adaptadores (%s)',
    async (array) => {
      const b = baseMock([[{ id: 'a' }]], array);
      expect(await consultar(b.db, sql`SELECT 1`)).toEqual({
        rows: [{ id: 'a' }],
      });
    },
  );
});

describe('HU-20: administración, aislamiento y auditoría transaccional', () => {
  it('crea dentro del tenant resuelto y audita en la misma transacción', async () => {
    const b = baseMock(
      [
        [{ nombre: 'supervisor', activo: true }],
        [{ clave: 'campo:fichas_ver' }],
        [fila],
        [],
      ],
      true,
    );
    const svc = new RolesTenantService(b.db);
    expect(
      await svc.crear(
        'A',
        {
          nombre: 'revisor',
          etiqueta: 'Revisor',
          rolBaseId: fila.rol_base_id,
          permisos: fila.permisos,
        },
        actor,
      ),
    ).toEqual(fila);
    expect(b.mock.transaction).toHaveBeenCalledTimes(1);
    expect(b.llamadas[2].params).toContain('tenant-a');
    expect(b.llamadas[3].sql).toContain('INSERT INTO auditoria_acciones');
    expect(b.llamadas[3].params).toEqual(
      expect.arrayContaining(['actor', 'rol_tenant.crear', 'rol-a']),
    );
  });
  it('otro programa no puede leer los roles de A', async () => {
    const b = baseMock([]);
    await expect(
      new RolesTenantService(b.db).listar('A', {
        ...actor,
        programaId: 'espacio-b',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(b.mock.execute).not.toHaveBeenCalled();
  });
  it('un ID de rol ajeno no se edita ni deja auditoría', async () => {
    const b = baseMock([[]]);
    await expect(
      new RolesTenantService(b.db).editar(
        'A',
        'rol-de-B',
        { activo: false },
        actor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(b.llamadas[0].params).toEqual(
      expect.arrayContaining(['tenant-a', 'rol-de-B']),
    );
    expect(b.mock.execute).toHaveBeenCalledTimes(1);
  });
  it('no usa owner o administrador como plantilla de un rol propio', async () => {
    const b = baseMock([[{ nombre: 'owner', activo: true }]]);
    await expect(
      new RolesTenantService(b.db).crear(
        'A',
        {
          nombre: 'superowner',
          etiqueta: 'Otro',
          rolBaseId: 'owner',
          permisos: [],
        },
        actor,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(b.mock.execute).toHaveBeenCalledTimes(1);
  });
  it('no acepta un usuario ajeno al espacio para la asignación', async () => {
    const b = baseMock([[fila], []]);
    await expect(
      new RolesTenantService(b.db).asignar('A', 'rol-a', 'usuario-B', actor),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(b.llamadas[1].params).toEqual(
      expect.arrayContaining(['tenant-a', 'espacio-a', 'usuario-B']),
    );
    expect(b.mock.execute).toHaveBeenCalledTimes(2);
  });
  it('impide asignaciones entre plantillas funcionales distintas', async () => {
    const b = baseMock([[fila], [{ rol_id: 'otra-base' }]]);
    await expect(
      new RolesTenantService(b.db).asignar('A', 'rol-a', 'u', actor),
    ).rejects.toMatchObject({ status: 409 });
    expect(b.mock.execute).toHaveBeenCalledTimes(2);
  });
  it('desactivar registra el estado anterior y el nuevo en auditoría', async () => {
    const b = baseMock([[fila], [{ ...fila, activo: false, version: 2 }], []]);
    const r = await new RolesTenantService(b.db).editar(
      'A',
      'rol-a',
      { activo: false },
      actor,
    );
    expect(r.activo).toBe(false);
    expect(b.llamadas[2].params).toContain(JSON.stringify(fila));
    expect(b.llamadas[2].params).toContain(
      JSON.stringify({ ...fila, activo: false, version: 2 }),
    );
  });
});
