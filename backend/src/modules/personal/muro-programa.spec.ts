import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

import { personal } from '../../db/schema';
import type { ProgramaContexto } from '../../common/programa-contexto';
import { muroPersonal } from './muro-programa';

/** Igual que en programa-contexto.spec: se comprueba el SQL, sin abrir conexión. */
const dialecto = new PgDialect();
const aSql = (c: SQL) => dialecto.sqlToQuery(c);

const SM_ID = '11111111-1111-1111-1111-111111111111';
const CV_ID = '22222222-2222-2222-2222-222222222222';

const SM: ProgramaContexto = { id: SM_ID, codigo: 'SM', esDemo: false, plantillaCodigo: null };
const CV: ProgramaContexto = { id: CV_ID, codigo: 'CV', esDemo: false, plantillaCodigo: null };
const DEMO: ProgramaContexto = {
  id: '33333333-3333-3333-3333-333333333333',
  codigo: 'DEMO-CV',
  esDemo: true,
  plantillaCodigo: 'CV',
};

const muro = (opciones: {
  actorProgramaId?: string | null;
  ctx?: ProgramaContexto | null;
  idProgramaPersonalHistorico?: string | null;
}) =>
  aSql(
    muroPersonal({
      columna: personal.programaOrigenId,
      actorProgramaId: opciones.actorProgramaId ?? null,
      ctx: opciones.ctx ?? null,
      idProgramaPersonalHistorico: opciones.idProgramaPersonalHistorico === undefined ? SM_ID : opciones.idProgramaPersonalHistorico,
    }),
  );

describe('muroPersonal', () => {
  const previo = process.env.TENANCY_ESTRICTA;
  afterEach(() => {
    if (previo === undefined) delete process.env.TENANCY_ESTRICTA;
    else process.env.TENANCY_ESTRICTA = previo;
  });

  describe('bandera apagada (comportamiento histórico)', () => {
    beforeEach(() => {
      delete process.env.TENANCY_ESTRICTA;
    });

    it('un usuario con programa propio ve el suyo, y el null cuenta como San Martín', () => {
      const q = muro({ actorProgramaId: CV_ID });
      expect(q.sql).toContain('coalesce');
      expect(q.params).toEqual([SM_ID, CV_ID]);
    });

    it('el owner dentro de SM o CV los ve TODOS: es el agujero que cierra la bandera', () => {
      const enSm = muro({ ctx: SM });
      const enCv = muro({ ctx: CV });
      expect(enSm.sql).toBe(enCv.sql);
      expect(enSm.params).toEqual(enCv.params);
      expect(enSm.sql).toContain('es_demo');
    });

    it('el owner dentro de un demo ve solo la isla del demo', () => {
      const q = muro({ ctx: DEMO });
      expect(q.params).toEqual([SM_ID, DEMO.id]);
    });
  });

  describe('bandera encendida', () => {
    beforeEach(() => {
      process.env.TENANCY_ESTRICTA = 'true';
    });

    it('el owner ve el programa de su cabecera, y SM y CV dejan de coincidir', () => {
      const enSm = muro({ ctx: SM });
      const enCv = muro({ ctx: CV });
      expect(enSm.params).toEqual([SM_ID, SM_ID]);
      expect(enCv.params).toEqual([SM_ID, CV_ID]);
      expect(enSm.params).not.toEqual(enCv.params);
    });

    it('el programa del JWT manda sobre la cabecera', () => {
      const q = muro({ actorProgramaId: CV_ID, ctx: SM });
      expect(q.params).toEqual([SM_ID, CV_ID]);
    });

    it('sin contexto no devuelve nada: falla cerrado', () => {
      expect(muro({}).sql).toContain('FALSE');
    });

    it('sin el id de San Martín compara en crudo, sin coalesce', () => {
      const q = muro({ ctx: CV, idProgramaPersonalHistorico: null });
      expect(q.sql).not.toContain('coalesce');
      expect(q.params).toEqual([CV_ID]);
    });
  });
});
