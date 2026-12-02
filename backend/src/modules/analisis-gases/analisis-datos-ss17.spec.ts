import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postgres from 'postgres';
import {
  FUENTE_O2,
  REFERENCIA_SSO,
  referenciaDeNorma,
} from './umbrales/normas-gases.catalogo';

describe('SS-17 / DEF-43: referencia pública de la norma', () => {
  it('el catálogo conserva la advertencia de fuente pendiente sin códigos internos de QA', () => {
    expect(FUENTE_O2).toContain('pendiente de validación');
    expect(FUENTE_O2).not.toMatch(/OBS-\d|CP-\d|DEF-\d/);
    expect(referenciaDeNorma(REFERENCIA_SSO, 'O2').fuenteNorma).toBe(FUENTE_O2);
    expect(referenciaDeNorma(REFERENCIA_SSO, 'O2').limiteSuperior).toBe(23.5);
  });
});

const conBase = process.env.DATABASE_URL ? it : it.skip;
conBase(
  'SS-17: migra solo la cita O2 heredada, conserva límites/fuentes propias y audita una sola vez',
  async () => {
    const cx = postgres(process.env.DATABASE_URL!, { max: 1 });
    try {
      await cx.begin(async (tx) => {
        await tx.unsafe(`
        CREATE TEMP TABLE gas_umbrales (id uuid, programa_id uuid, gas text, fuente_norma text, limite_superior numeric, updated_at timestamptz) ON COMMIT DROP;
        CREATE TEMP TABLE auditoria_acciones (usuario_id uuid, accion text, tabla_afectada text, registro_id uuid, datos_antes jsonb, datos_despues jsonb) ON COMMIT DROP;
      `);
        const vieja =
          'SSOst0026 §6.1.5.A: mínimo O2; máximo O2 pendiente de fuente validada (OBS-02/CP-018)';
        const p = '00000000-0000-4000-8000-000000000001';
        for (let i = 1; i <= 4; i++) {
          await tx`INSERT INTO gas_umbrales VALUES (${`10000000-0000-4000-8000-00000000000${i}`}::uuid, ${p}::uuid,
          ${i === 4 ? 'PID' : 'O2'}, ${i === 3 ? 'Fuente propia validada' : vieja}, ${23 + i}, now())`;
        }
        const migracion = readFileSync(
          resolve(
            process.cwd(),
            'drizzle/0148_ss17_fuente_o2_lenguaje_claro.sql',
          ),
          'utf8',
        );
        await tx.unsafe(migracion);
        const filas = await tx<
          { gas: string; fuente_norma: string; limite_superior: string }[]
        >`SELECT gas, fuente_norma, limite_superior FROM gas_umbrales ORDER BY id`;
        expect(filas.map((f) => f.fuente_norma)).toEqual([
          FUENTE_O2,
          FUENTE_O2,
          'Fuente propia validada',
          vieja,
        ]);
        expect(filas.map((f) => Number(f.limite_superior))).toEqual([
          24, 25, 26, 27,
        ]);
        await tx.unsafe(migracion);
        const auditoria = await tx<
          { datos_despues: { origen: string } }[]
        >`SELECT datos_despues FROM auditoria_acciones`;
        expect(auditoria).toHaveLength(2);
        expect(
          auditoria.every((f) => f.datos_despues.origen === 'SS-17/DEF-43'),
        ).toBe(true);
      });
    } finally {
      await cx.end();
    }
  },
);
