import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import * as schema from '../../db/schema';
import {
  bloqueaPorSuspension,
  mensajeOrganizacionSuspendida,
} from '../auth/organizacion-suspendida';
import { planesConfigurados } from '../usuarios/cupo-usuarios';
import {
  CambiarPlanDto,
  MotivoOperacionDto,
} from './dto/operaciones-organizacion.dto';
import {
  ACCION_AUDITORIA,
  armarListado,
  estadoVisible,
  reglaCambioPlan,
  reglaReactivar,
  reglaSuspender,
  type OrganizacionListado,
} from './organizaciones.logic';
import { OrganizacionesService } from './organizaciones.service';

const ID = '11111111-1111-4111-8111-111111111111';
const OWNER = {
  usuarioId: '22222222-2222-4222-8222-222222222222',
  ip: '10.0.0.7',
};

type FilaOrg = typeof schema.organizaciones.$inferSelect;

function filaOrg(parcial: Partial<FilaOrg> = {}): FilaOrg {
  return {
    id: ID,
    nombre: 'MINSUR',
    plan: 'estandar',
    estado: 'activo',
    configuracion: {},
    suspendidaEn: null,
    motivoSuspension: null,
    suspendidaPor: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...parcial,
  };
}

/**
 * Base falsa: guarda la fila de la organización, aplica los UPDATE y anota
 * los INSERT de auditoría. Solo si la transacción termina sin error se
 * "confirman"; si lanza, se descartan, como en Postgres.
 */
function baseFalsa(inicial: FilaOrg | null) {
  let fila = inicial;
  const auditoria: Record<string, unknown>[] = [];
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({ for: () => Promise.resolve(fila ? [fila] : []) }),
      }),
    }),
    update: () => ({
      set: (cambios: Partial<FilaOrg>) => ({
        where: () => ({
          returning: () => {
            const nueva = { ...fila!, ...limpiarSql(cambios) };
            pendientes.fila = nueva;
            return Promise.resolve([nueva]);
          },
        }),
      }),
    }),
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        pendientes.auditoria.push(v);
        return Promise.resolve();
      },
    }),
  };
  const pendientes: {
    fila: FilaOrg | null;
    auditoria: Record<string, unknown>[];
  } = {
    fila: null,
    auditoria: [],
  };
  const db = {
    transaction: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => {
      pendientes.fila = null;
      pendientes.auditoria = [];
      const r = await fn(tx);
      if (pendientes.fila) fila = pendientes.fila;
      auditoria.push(...pendientes.auditoria);
      return r;
    },
  };
  return { db, auditoria, fila: () => fila };
}

/** `sql\`now()\`` llega como objeto SQL de drizzle: aquí basta con una fecha fija. */
function limpiarSql(cambios: Partial<FilaOrg>): Partial<FilaOrg> {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cambios)) {
    r[k] = v !== null && typeof v === 'object' ? '2026-11-18T15:00:00.000Z' : v;
  }
  return r;
}

function servicio(inicial: FilaOrg | null) {
  const base = baseFalsa(inicial);
  const svc = new OrganizacionesService(base.db as never);
  return { svc, ...base };
}

describe('HU-46 SIG-595: cambiar plan, suspender y reactivar con auditoría', () => {
  const envAntes = process.env.LIMITES_USUARIOS_POR_PLAN;
  beforeEach(() => {
    process.env.LIMITES_USUARIOS_POR_PLAN = JSON.stringify({
      estandar: 25,
      profesional: 100,
    });
  });
  afterAll(() => {
    if (envAntes === undefined) delete process.env.LIMITES_USUARIOS_POR_PLAN;
    else process.env.LIMITES_USUARIOS_POR_PLAN = envAntes;
  });

  describe('reglas', () => {
    it('el plan debe existir en el catálogo y ser distinto del actual', () => {
      const disponibles = ['estandar', 'profesional'];
      expect(reglaCambioPlan('estandar', 'profesional', disponibles)).toEqual({
        ok: true,
      });
      expect(reglaCambioPlan('estandar', 'oro', disponibles)).toMatchObject({
        ok: false,
        tipo: 'invalido',
      });
      expect(
        reglaCambioPlan('estandar', 'estandar', disponibles),
      ).toMatchObject({ ok: false, tipo: 'conflicto' });
    });

    it('no se suspende dos veces ni se reactiva lo que no está suspendido', () => {
      expect(reglaSuspender(null)).toEqual({ ok: true });
      expect(reglaSuspender('2026-11-18T00:00:00Z')).toMatchObject({
        ok: false,
        tipo: 'conflicto',
      });
      expect(reglaReactivar('2026-11-18T00:00:00Z')).toEqual({ ok: true });
      expect(reglaReactivar(null)).toMatchObject({
        ok: false,
        tipo: 'conflicto',
      });
    });

    it('el catálogo son "estandar" y las claves de LIMITES_USUARIOS_POR_PLAN', () => {
      expect(planesConfigurados()).toEqual(['estandar', 'profesional']);
      delete process.env.LIMITES_USUARIOS_POR_PLAN;
      expect(planesConfigurados()).toEqual(['estandar']);
      process.env.LIMITES_USUARIOS_POR_PLAN = '{roto';
      expect(planesConfigurados()).toEqual(['estandar']);
    });

    it('una suspendida se lista como "suspendido" y se puede filtrar así', () => {
      expect(estadoVisible('activo', null)).toBe('activo');
      expect(estadoVisible('activo', '2026-11-18T00:00:00Z')).toBe(
        'suspendido',
      );
      const base: OrganizacionListado = {
        id: 'a',
        nombre: 'A',
        codigo: 'A',
        plan: 'estandar',
        estado: 'activo',
        tipo: 'real',
        visibleEnSelector: true,
        creadaEn: '2026-01-01T00:00:00.000Z',
        uso: {
          usuarios: 0,
          cupoUsuarios: 25,
          proyectos: 0,
          ultimoAcceso: null,
        },
        suspension: null,
      };
      const suspendida = {
        ...base,
        id: 'b',
        codigo: 'B',
        estado: 'suspendido',
        suspension: { desde: 'x', motivo: 'Impago' },
      };
      const r = armarListado([base, suspendida], { estado: 'suspendido' }, [
        'estandar',
        'profesional',
      ]);
      expect(r.items.map((o) => o.codigo)).toEqual(['B']);
      expect(r.opciones.planesDisponibles).toEqual(['estandar', 'profesional']);
      expect(r.opciones.planes).toEqual(['estandar', 'profesional']);
    });
  });

  describe('el motivo es obligatorio', () => {
    it.each([
      [{}],
      [{ motivo: '' }],
      [{ motivo: '    ' }],
      [{ motivo: 'abc' }],
      [{ motivo: 'x'.repeat(501) }],
    ])('%j se rechaza', async (cuerpo) => {
      expect(
        await validate(plainToInstance(MotivoOperacionDto, cuerpo)),
      ).not.toHaveLength(0);
    });

    it('se recorta y se acepta; cambiar plan pide además el plan', async () => {
      const dto = plainToInstance(MotivoOperacionDto, {
        motivo: '  Impago de octubre  ',
      });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.motivo).toBe('Impago de octubre');
      expect(
        await validate(
          plainToInstance(CambiarPlanDto, { motivo: 'Upgrade pedido' }),
        ),
      ).not.toHaveLength(0);
    });
  });

  describe('servicio: cada operación queda auditada en la misma transacción', () => {
    it('cambiar plan actualiza y audita antes/después, motivo, autor e IP', async () => {
      const { svc, auditoria, fila } = servicio(filaOrg());
      const r = await svc.cambiarPlan(
        ID,
        'profesional',
        'Upgrade pedido por el cliente',
        OWNER,
      );
      expect(r.plan).toBe('profesional');
      expect(fila()!.plan).toBe('profesional');
      expect(auditoria).toEqual([
        {
          usuarioId: OWNER.usuarioId,
          accion: ACCION_AUDITORIA.cambiarPlan,
          tablaAfectada: 'organizaciones',
          registroId: ID,
          datosAntes: { plan: 'estandar' },
          datosDespues: {
            plan: 'profesional',
            motivo: 'Upgrade pedido por el cliente',
          },
          ipOrigen: OWNER.ip,
        },
      ]);
    });

    it('suspender guarda motivo y autor, devuelve "suspendido" y audita', async () => {
      const { svc, auditoria, fila } = servicio(filaOrg());
      const r = await svc.suspender(ID, 'Impago de octubre', OWNER);
      expect(r.estado).toBe('suspendido');
      expect(r.suspension?.motivo).toBe('Impago de octubre');
      expect(fila()).toMatchObject({
        motivoSuspension: 'Impago de octubre',
        suspendidaPor: OWNER.usuarioId,
      });
      expect(fila()!.suspendidaEn).not.toBeNull();
      expect(auditoria).toHaveLength(1);
      expect(auditoria[0]).toMatchObject({
        accion: ACCION_AUDITORIA.suspender,
        datosAntes: { suspendida: false },
        datosDespues: { suspendida: true, motivo: 'Impago de octubre' },
      });
    });

    it('reactivar limpia la suspensión y audita cuál era', async () => {
      const { svc, auditoria, fila } = servicio(
        filaOrg({
          suspendidaEn: '2026-11-01T00:00:00.000Z',
          motivoSuspension: 'Impago',
          suspendidaPor: OWNER.usuarioId,
        }),
      );
      const r = await svc.reactivar(ID, 'Pago recibido', OWNER);
      expect(r.estado).toBe('activo');
      expect(r.suspension).toBeNull();
      expect(fila()).toMatchObject({
        suspendidaEn: null,
        motivoSuspension: null,
        suspendidaPor: null,
      });
      expect(auditoria[0]).toMatchObject({
        accion: ACCION_AUDITORIA.reactivar,
        datosAntes: {
          suspendida: true,
          suspendidaEn: '2026-11-01T00:00:00.000Z',
          motivoSuspension: 'Impago',
        },
        datosDespues: { suspendida: false, motivo: 'Pago recibido' },
      });
    });

    it('una operación rechazada no cambia nada ni deja auditoría', async () => {
      const suspendida = filaOrg({
        suspendidaEn: '2026-11-01T00:00:00.000Z',
        motivoSuspension: 'Impago',
      });
      const a = servicio(suspendida);
      await expect(
        a.svc.suspender(ID, 'Otra vez', OWNER),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(a.auditoria).toHaveLength(0);

      const b = servicio(filaOrg());
      await expect(
        b.svc.reactivar(ID, 'Sin motivo real', OWNER),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        b.svc.cambiarPlan(ID, 'estandar', 'Mismo plan', OWNER),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        b.svc.cambiarPlan(ID, 'oro', 'Plan inventado', OWNER),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(b.auditoria).toHaveLength(0);
      expect(b.fila()!.plan).toBe('estandar');

      const c = servicio(null);
      await expect(
        c.svc.suspender(ID, 'No existe', OWNER),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('acceso de una organización suspendida', () => {
    it('bloquea a todos sus roles salvo al owner, y nada si no está suspendida', () => {
      const desde = '2026-11-18T00:00:00Z';
      for (const rol of [
        'administrador',
        'lider_proyecto',
        'monitorista',
        'supervisor',
      ]) {
        expect(bloqueaPorSuspension(rol, desde)).toBe(true);
      }
      expect(bloqueaPorSuspension('owner', desde)).toBe(false);
      expect(bloqueaPorSuspension('administrador', null)).toBe(false);
      expect(bloqueaPorSuspension(undefined, undefined)).toBe(false);
    });

    it('el mensaje nombra la organización', () => {
      expect(mensajeOrganizacionSuspendida('MINSUR')).toBe(
        'La organización MINSUR está suspendida. Comunícate con Ceneris para reactivarla.',
      );
      expect(mensajeOrganizacionSuspendida(null)).toMatch(
        /^Tu organización está suspendida/,
      );
    });
  });
});
