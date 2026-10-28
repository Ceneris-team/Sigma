import { PgDialect } from 'drizzle-orm/pg-core';
import { agentesMonitoreo, fichasMonitoreo } from '../db/schema';
import {
  filtroPrograma,
  programaIdParaNuevo,
  proyectoDelPrograma,
  tenancyEstricta,
  programaContextoStorage,
  type ProgramaContexto,
} from './programa-contexto';

const dialecto = new PgDialect();
const SM: ProgramaContexto = {
  id: '11111111-1111-1111-1111-111111111111',
  codigo: 'SM',
  esDemo: false,
  plantillaCodigo: null,
};
const CV: ProgramaContexto = {
  id: '22222222-2222-2222-2222-222222222222',
  codigo: 'CV',
  esDemo: false,
  plantillaCodigo: null,
};
const DEMO: ProgramaContexto = {
  ...CV,
  id: '33333333-3333-3333-3333-333333333333',
  codigo: 'DEMO-CV',
  esDemo: true,
  plantillaCodigo: 'CV',
};

describe.each([undefined, 'false', 'true'])(
  'HT-20: TENANCY_ESTRICTA=%s no permite compartir datos',
  (bandera) => {
    const previo = process.env.TENANCY_ESTRICTA;
    beforeEach(() => {
      if (bandera === undefined) delete process.env.TENANCY_ESTRICTA;
      else process.env.TENANCY_ESTRICTA = bandera;
    });
    afterEach(() => {
      if (previo === undefined) delete process.env.TENANCY_ESTRICTA;
      else process.env.TENANCY_ESTRICTA = previo;
    });

    it('aísla los dos clientes y el demo por su UUID', () => {
      expect(tenancyEstricta()).toBe(true);
      for (const ctx of [SM, CV, DEMO]) {
        const q = dialecto.sqlToQuery(
          filtroPrograma(agentesMonitoreo.tenantId, ctx),
        );
        expect(q.params).toEqual([ctx.id]);
        expect(q.sql).not.toContain('IS NULL');
        expect(programaIdParaNuevo(ctx)).toBe(ctx.id);
      }
    });
    it('sin contexto falla cerrado para lectura y escritura', () => {
      expect(
        dialecto.sqlToQuery(filtroPrograma(agentesMonitoreo.tenantId, null))
          .sql,
      ).toBe('FALSE');
      expect(
        dialecto.sqlToQuery(
          proyectoDelPrograma(fichasMonitoreo.proyectoId, null),
        ).sql,
      ).toBe('FALSE');
      expect(() => programaIdParaNuevo(null)).toThrow(/organización/);
    });
    it('usa tenant_id para comprobar los proyectos', () => {
      const q = dialecto.sqlToQuery(
        proyectoDelPrograma(fichasMonitoreo.proyectoId, CV),
      );
      expect(q.sql).toContain('tenant_id =');
      expect(q.params).toEqual([CV.id]);
    });
    it('conserva separado el contexto de peticiones concurrentes', async () => {
      const comprobar = (ctx: ProgramaContexto) =>
        programaContextoStorage.run(ctx, async () => {
          await Promise.resolve();
          return programaIdParaNuevo();
        });
      expect(await Promise.all([comprobar(SM), comprobar(CV)])).toEqual([
        SM.id,
        CV.id,
      ]);
    });
  },
);
