import { PgDialect } from 'drizzle-orm/pg-core';
import { personal } from '../../db/schema';
import { muroPersonal } from './muro-programa';
const dialecto = new PgDialect();
const SM = {
  id: '11111111-1111-1111-1111-111111111111',
  codigo: 'SM',
  esDemo: false,
  plantillaCodigo: null,
};
const CV = { ...SM, id: '22222222-2222-2222-2222-222222222222', codigo: 'CV' };
const muro = (ctx: typeof SM | null, actorProgramaId: string | null = null) =>
  dialecto.sqlToQuery(
    muroPersonal({
      columna: personal.tenantId,
      actorProgramaId,
      ctx,
      idProgramaPersonalHistorico: SM.id,
    }),
  );
describe('HT-20: muro de personal', () => {
  it('separa los espacios del owner', () => {
    expect(muro(SM).params).toEqual([SM.id]);
    expect(muro(CV).params).toEqual([CV.id]);
  });
  it('el programa autenticado manda sobre el contexto recibido', () => {
    expect(muro(SM, CV.id).params).toEqual([CV.id]);
  });
  it('no vuelve a interpretar NULL como personal histórico', () => {
    expect(muro(SM).sql).not.toContain('coalesce');
    expect(muro(SM).sql).not.toContain('IS NULL');
    expect(muro(null).sql).toBe('FALSE');
  });
});
