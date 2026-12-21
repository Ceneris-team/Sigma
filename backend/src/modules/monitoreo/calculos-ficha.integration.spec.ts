import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { prepararCalculosFicha } from './calculos-ficha.util';
import catalogo from '../agentes/calculos/catalogo-1.0.0.json';
interface DefinicionGuardada {
  calculos?: unknown;
}
interface FilaVersion {
  version: number;
  definicion: DefinicionGuardada;
}
interface FilaCalculada {
  agente_version_id: string;
  agente_definicion: DefinicionGuardada;
  datos_agente: {
    nrrOrejerasCorregidoA: number;
    twaCalculadoDbA: number;
    calculosVersionados: {
      agenteVersionId: string;
      resultados: { twaCalculadoDbA: { formulaVersion: string } };
    };
  };
}

// Base aislada explícita en local; en CI usa el PostgreSQL efímero del workflow.
const url =
  process.env.HT33_TEST_DATABASE_URL ??
  (process.env.CI === 'true' ? process.env.DATABASE_URL : undefined);
const suite = url ? describe : describe.skip;
suite('SS-57: persistencia y publicación con PostgreSQL', () => {
  const namespace = `ht33_${randomUUID().replace(/-/g, '')}`;
  const cliente = postgres(url!, { max: 1, onnotice: () => {} });
  const db = drizzle(cliente, { schema });
  const tenant = randomUUID(),
    ajeno = randomUUID(),
    agente = randomUUID(),
    proyecto = randomUUID();
  const contexto = {
    id: tenant,
    codigo: 'SM',
    esDemo: false,
    plantillaCodigo: null,
  };
  let historica: string;
  const aplicar = async (archivo: string) => {
    await cliente.unsafe(
      readFileSync(join(__dirname, '../../../drizzle', archivo), 'utf8'),
    );
  };
  beforeAll(async () => {
    await cliente.unsafe(
      `CREATE SCHEMA "${namespace}"; SET search_path TO "${namespace}",public`,
    );
    await cliente.unsafe(`
      CREATE TABLE organizaciones(id uuid PRIMARY KEY);
      CREATE TABLE programas(id uuid PRIMARY KEY, tenant_id uuid NOT NULL, UNIQUE(id,tenant_id));
      CREATE TABLE usuarios(id uuid PRIMARY KEY);
      CREATE TABLE agentes_monitoreo(id uuid PRIMARY KEY,tenant_id uuid NOT NULL,programa_id uuid NOT NULL,
        clave text,nombre text,descripcion text,tipo_referencia text,meta_puntos_por_dia integer,UNIQUE(id,tenant_id));
      CREATE TABLE proyectos(id uuid PRIMARY KEY,programa_id uuid NOT NULL);
      CREATE TABLE fichas_monitoreo(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,
        agente_id uuid NOT NULL,proyecto_id uuid NOT NULL,datos_agente jsonb NOT NULL DEFAULT '{}');
    `);
    await cliente`INSERT INTO organizaciones VALUES(${tenant}),(${ajeno})`;
    await cliente`INSERT INTO programas VALUES(${tenant},${tenant}),(${ajeno},${ajeno})`;
    await cliente`INSERT INTO proyectos VALUES(${proyecto},${tenant})`;
    await cliente`INSERT INTO agentes_monitoreo VALUES(${agente},${tenant},${tenant},'dosimetria','Dosimetría',NULL,'puesto',5)`;
    await aplicar('0131_versiones_agente_ficha.sql');
    await aplicar('0132_editor_agentes.sql');
    const [f] =
      await cliente`INSERT INTO fichas_monitoreo(tenant_id,agente_id,proyecto_id) VALUES(${tenant},${agente},${proyecto}) RETURNING id`;
    historica = String(f.id);
    await aplicar('0150_ss57_motor_calculos.sql');
  }, 30000);
  afterAll(async () => {
    try {
      await cliente.unsafe(
        `SET search_path TO public; DROP SCHEMA IF EXISTS "${namespace}" CASCADE`,
      );
    } finally {
      await cliente.end();
    }
  });
  const preparar = (datosAgente: Record<string, unknown>, fichaId?: string) =>
    programaContextoStorage.run(contexto, () =>
      prepararCalculosFicha(db, {
        agenteId: agente,
        proyectoId: proyecto,
        datosAgente,
        fichaId,
      }),
    );

  it('publica una nueva versión y conserva intacta la definición de la ficha histórica', async () => {
    const versiones = await cliente<
      FilaVersion[]
    >`SELECT version,definicion FROM agente_definicion_versiones WHERE agente_id=${agente} ORDER BY version`;
    expect(versiones.map((v) => v.version)).toEqual([1, 2]);
    expect(versiones[0].definicion.calculos).toBeUndefined();
    expect(versiones[1].definicion.calculos).toEqual(
      catalogo.agentes.dosimetria,
    );
    const [ficha] = await cliente<
      { agente_definicion: DefinicionGuardada }[]
    >`SELECT agente_definicion FROM fichas_monitoreo WHERE id=${historica}`;
    expect(ficha.agente_definicion.calculos).toBeUndefined();
    const r = await preparar({ resultadoMedido: 85 }, historica);
    expect(r.datosAgente).toEqual({ resultadoMedido: 85 });
  });
  it('guarda resultados y versión en la misma escritura de la nueva ficha', async () => {
    const r = await preparar({
      ponderacion: 'A',
      protOrejerasNrr: '25',
      dosisPorcentaje: 100,
      nivelCriterio: 90,
      tasaCambio: 5,
    });
    const [fila] = await cliente<
      FilaCalculada[]
    >`INSERT INTO fichas_monitoreo(tenant_id,agente_id,proyecto_id,agente_version_id,datos_agente)
      VALUES(${tenant},${agente},${proyecto},${r.agenteVersionId},${JSON.stringify(r.datosAgente)}::jsonb)
      RETURNING agente_definicion,datos_agente,agente_version_id`;
    expect(fila.datos_agente.nrrOrejerasCorregidoA).toBe(18);
    expect(fila.datos_agente.twaCalculadoDbA).toBe(90);
    expect(fila.datos_agente.calculosVersionados.agenteVersionId).toBe(
      fila.agente_version_id,
    );
    expect(
      fila.datos_agente.calculosVersionados.resultados.twaCalculadoDbA
        .formulaVersion,
    ).toBe('1.0.0');
    expect(fila.agente_definicion.calculos).toEqual(
      catalogo.agentes.dosimetria,
    );
  });
  it('reaplicar la migración no publica versiones duplicadas', async () => {
    await aplicar('0150_ss57_motor_calculos.sql');
    const [{ n }] =
      await cliente`SELECT count(*)::int AS n FROM agente_definicion_versiones WHERE agente_id=${agente}`;
    expect(n).toBe(2);
  });
  it('una publicación entre cálculo e INSERT rechaza la versión obsoleta', async () => {
    const r = await preparar({ ponderacion: 'A', protOrejerasNrr: 25 });
    await cliente`INSERT INTO agente_definicion_versiones(tenant_id,programa_id,agente_id,version,definicion,autor_nombre,motivo,origen)
      SELECT tenant_id,programa_id,agente_id,3,definicion,'QA sintético','Prueba de carrera','publicacion'
      FROM agente_definicion_versiones WHERE id=${r.agenteVersionId}`;
    await expect(cliente`INSERT INTO fichas_monitoreo(tenant_id,agente_id,proyecto_id,agente_version_id,datos_agente)
      VALUES(${tenant},${agente},${proyecto},${r.agenteVersionId},${JSON.stringify(r.datosAgente)}::jsonb)`).rejects.toThrow(
      'versión vigente',
    );
  });
  it('otro espacio no puede obtener la definición ni recalcular fichas ajenas', async () => {
    await expect(
      programaContextoStorage.run({ ...contexto, id: ajeno }, () =>
        prepararCalculosFicha(db, {
          fichaId: historica,
          agenteId: agente,
          proyectoId: proyecto,
          datosAgente: {},
        }),
      ),
    ).rejects.toThrow('no encontrada');
  });
  it('publicaciones anteriores son inmutables', async () => {
    await expect(
      cliente`UPDATE agente_definicion_versiones SET definicion='{}'::jsonb WHERE agente_id=${agente} AND version=2`,
    ).rejects.toThrow('inmutable');
  });
});
