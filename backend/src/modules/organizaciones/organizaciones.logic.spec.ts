import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ListarOrganizacionesDto } from './dto/listar-organizaciones.dto';
import { OrganizacionesController } from './organizaciones.controller';
import {
  armarListado,
  filtrarOrganizaciones,
  normalizarTexto,
  type OrganizacionListado,
} from './organizaciones.logic';

function org(
  parcial: Partial<OrganizacionListado> &
    Pick<OrganizacionListado, 'nombre' | 'codigo'>,
): OrganizacionListado {
  return {
    id: parcial.codigo,
    plan: 'estandar',
    estado: 'activo',
    tipo: 'real',
    visibleEnSelector: true,
    creadaEn: '2026-01-01T00:00:00.000Z',
    uso: { usuarios: 0, cupoUsuarios: 25, proyectos: 0, ultimoAcceso: null },
    suspension: null,
    ...parcial,
  };
}

const TODAS = [
  org({
    nombre: 'Demo Minsur',
    codigo: 'DEMO1',
    tipo: 'demo',
    estado: 'en_construccion',
  }),
  org({ nombre: 'Cerro Verde', codigo: 'CV', plan: 'empresarial' }),
  org({ nombre: 'Minera San Martín', codigo: 'SM' }),
  org({ nombre: 'MINSUR', codigo: 'MINSUR', estado: 'inactivo' }),
];

describe('HU-46 SIG-594: listado y filtros de organizaciones', () => {
  it('sin filtros devuelve todas, reales primero y por nombre', () => {
    const r = armarListado(TODAS, {});
    expect(r.total).toBe(4);
    expect(r.items.map((o) => o.codigo)).toEqual([
      'CV',
      'SM',
      'MINSUR',
      'DEMO1',
    ]);
  });

  it('el texto busca en nombre y código, sin mayúsculas ni tildes', () => {
    expect(
      filtrarOrganizaciones(TODAS, { q: 'martin' }).map((o) => o.codigo),
    ).toEqual(['SM']);
    expect(
      filtrarOrganizaciones(TODAS, { q: 'minsur' })
        .map((o) => o.codigo)
        .sort(),
    ).toEqual(['DEMO1', 'MINSUR']);
    expect(
      filtrarOrganizaciones(TODAS, { q: '  cv ' }).map((o) => o.codigo),
    ).toEqual(['CV']);
    expect(normalizarTexto('Martín')).toBe('martin');
  });

  it('filtra por plan, estado y tipo, y los combina con Y', () => {
    expect(
      filtrarOrganizaciones(TODAS, { plan: 'empresarial' }).map(
        (o) => o.codigo,
      ),
    ).toEqual(['CV']);
    expect(
      filtrarOrganizaciones(TODAS, { estado: 'inactivo' }).map((o) => o.codigo),
    ).toEqual(['MINSUR']);
    expect(
      filtrarOrganizaciones(TODAS, { tipo: 'demo' }).map((o) => o.codigo),
    ).toEqual(['DEMO1']);
    expect(
      filtrarOrganizaciones(TODAS, { q: 'minsur', tipo: 'real' }).map(
        (o) => o.codigo,
      ),
    ).toEqual(['MINSUR']);
    expect(
      filtrarOrganizaciones(TODAS, { plan: 'empresarial', estado: 'inactivo' }),
    ).toEqual([]);
  });

  it('las opciones de los desplegables salen del conjunto completo, no del filtrado', () => {
    const r = armarListado(TODAS, { plan: 'empresarial' });
    expect(r.items).toHaveLength(1);
    expect(r.total).toBe(4);
    expect(r.opciones.planes).toEqual(['empresarial', 'estandar']);
    expect(r.opciones.estados).toEqual([
      'activo',
      'en_construccion',
      'completado',
      'inactivo',
      'suspendido',
    ]);
  });

  it('un tipo fuera de real/demo es 400; un estado desconocido solo deja la lista vacía', async () => {
    const malTipo = plainToInstance(ListarOrganizacionesDto, {
      tipo: 'piloto',
    });
    expect(await validate(malTipo)).toHaveLength(1);
    const estadoRaro = plainToInstance(ListarOrganizacionesDto, {
      estado: 'suspendido',
      q: 'x',
    });
    expect(await validate(estadoRaro)).toHaveLength(0);
    expect(filtrarOrganizaciones(TODAS, { estado: 'suspendido' })).toEqual([]);
  });

  describe('acceso: solo el owner (super-admin de Ceneris)', () => {
    const guard = new RolesGuard(new Reflector());
    const ctx = (rolNombre: string) =>
      ({
        // El guard solo lee metadatos del método; no se invoca, así que `this` no importa.
        // eslint-disable-next-line @typescript-eslint/unbound-method
        getHandler: () => OrganizacionesController.prototype.listar,
        getClass: () => OrganizacionesController,
        switchToHttp: () => ({ getRequest: () => ({ user: { rolNombre } }) }),
      }) as unknown as ExecutionContext;

    it('el owner pasa', () => {
      expect(guard.canActivate(ctx('owner'))).toBe(true);
    });

    it.each(['administrador', 'lider_proyecto', 'monitorista'])(
      '%s recibe 403',
      (rol) => {
        expect(() => guard.canActivate(ctx(rol))).toThrow(ForbiddenException);
      },
    );
  });
});
