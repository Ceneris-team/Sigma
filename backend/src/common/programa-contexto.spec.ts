import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

import { agentesMonitoreo, fichasMonitoreo } from '../db/schema';
import {
  filtroPrograma,
  programaIdParaNuevo,
  proyectoDelPrograma,
  tenancyEstricta,
  type ProgramaContexto,
} from './programa-contexto';

/**
 * Las condiciones se comprueban sobre el SQL que generan, no contra la base:
 * no se abre ninguna conexión y los tests corren igual en CI.
 */
const dialecto = new PgDialect();
const aSql = (c: SQL) => dialecto.sqlToQuery(c);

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
  id: '33333333-3333-3333-3333-333333333333',
  codigo: 'DEMO-SM',
  esDemo: true,
  plantillaCodigo: 'SM',
};

describe('programa-contexto · tenancy', () => {
  const previo = process.env.TENANCY_ESTRICTA;
  afterEach(() => {
    if (previo === undefined) delete process.env.TENANCY_ESTRICTA;
    else process.env.TENANCY_ESTRICTA = previo;
  });

  describe('bandera apagada (comportamiento histórico)', () => {
    beforeEach(() => {
      delete process.env.TENANCY_ESTRICTA;
    });

    it('no está estricta', () => {
      expect(tenancyEstricta()).toBe(false);
    });

    it('SM y CV reciben la MISMA condición: es el problema que la Fase 1 cierra', () => {
      const deSm = aSql(filtroPrograma(agentesMonitoreo.programaId, SM));
      const deCv = aSql(filtroPrograma(agentesMonitoreo.programaId, CV));
      expect(deSm.sql).toBe(deCv.sql);
      expect(deSm.params).toEqual(deCv.params);
      expect(deSm.sql).toContain('IS NULL');
    });

    it('un demo sí queda aislado en su isla', () => {
      const q = aSql(filtroPrograma(agentesMonitoreo.programaId, DEMO));
      expect(q.params).toEqual([DEMO.id]);
      expect(q.sql).not.toContain('IS NULL');
    });

    it('una fila nueva de SM nace compartida (programa_id NULL)', () => {
      expect(programaIdParaNuevo(SM)).toBeNull();
      expect(programaIdParaNuevo(DEMO)).toBe(DEMO.id);
    });
  });

  describe('bandera encendida (TENANCY_ESTRICTA=true)', () => {
    beforeEach(() => {
      process.env.TENANCY_ESTRICTA = 'true';
    });

    it('está estricta', () => {
      expect(tenancyEstricta()).toBe(true);
    });

    it('SM y CV dejan de compartir condición, y cada uno filtra por su id', () => {
      const deSm = aSql(filtroPrograma(agentesMonitoreo.programaId, SM));
      const deCv = aSql(filtroPrograma(agentesMonitoreo.programaId, CV));
      expect(deSm.params).toEqual([SM.id]);
      expect(deCv.params).toEqual([CV.id]);
      expect(deSm.params).not.toEqual(deCv.params);
    });

    it('un demo se filtra igual que cualquier otro programa, sin trato especial', () => {
      const q = aSql(filtroPrograma(agentesMonitoreo.programaId, DEMO));
      expect(q.params).toEqual([DEMO.id]);
      expect(q.sql).not.toContain('es_demo');
    });

    it('sin contexto no devuelve NADA: falla cerrado', () => {
      expect(aSql(filtroPrograma(agentesMonitoreo.programaId, null)).sql).toBe('FALSE');
      expect(aSql(proyectoDelPrograma(fichasMonitoreo.proyectoId, null)).sql).toBe('FALSE');
    });

    it('proyectoDelPrograma acota a los proyectos del programa del contexto', () => {
      const q = aSql(proyectoDelPrograma(fichasMonitoreo.proyectoId, CV));
      expect(q.params).toEqual([CV.id]);
      expect(q.sql).toContain('programa_id =');
      expect(q.sql).not.toContain('es_demo');
    });

    it('una fila nueva nace con el programa del contexto, no compartida', () => {
      expect(programaIdParaNuevo(SM)).toBe(SM.id);
      expect(programaIdParaNuevo(CV)).toBe(CV.id);
    });

    it('sin contexto, escribir revienta en vez de dejar una fila sin dueño', () => {
      expect(() => programaIdParaNuevo(null)).toThrow(/TENANCY_ESTRICTA/);
    });
  });
});
