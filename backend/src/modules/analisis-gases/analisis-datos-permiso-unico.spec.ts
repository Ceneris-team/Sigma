import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { UnauthorizedException } from '@nestjs/common';
import { PERMISOS_BASE, PERMISOS_DE_MIGRACIONES } from '../../db/rbac-catalogo';
import { AnalisisDatosUmbrales } from './umbrales/analisis-datos-umbrales';

describe('SS-12 / DEF-36 y DEF-37', () => {
  it('el catálogo y la siembra no ofrecen el alias retirado', () => {
    for (const permisos of [PERMISOS_BASE, PERMISOS_DE_MIGRACIONES]) {
      expect(
        permisos.some(
          (p: { accion: string }) => p.accion === 'umbrales_editar',
        ),
      ).toBe(false);
      expect(
        permisos.some(
          (p: { accion: string }) => p.accion === 'gases_configurar',
        ),
      ).toBe(true);
    }
  });

  it.each([null, '', '   '])(
    'no debilita el control de autor: %p',
    async (autor) => {
      const programa = jest.fn();
      const transaction = jest.fn();
      const svc = new AnalisisDatosUmbrales({ transaction } as never, programa);
      await expect(
        svc.guardarUmbral(
          'H2S',
          {
            limiteInferior: null,
            limiteSuperior: 10,
            evacuacion: 15,
            holgura: null,
            stel: 15,
            twa: 10,
            umbralCambio: 1,
          },
          autor,
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(programa).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
    },
  );
});

const conBase = process.env.DATABASE_URL ? describe : describe.skip;
conBase('SS-12 / DEF-36 migración real de permisos', () => {
  it('retira el alias sin perder concesiones y es idempotente', async () => {
    const cx = postgres(process.env.DATABASE_URL!, { max: 1 });
    const rollback = new Error('rollback de fixture SS-12');
    try {
      await expect(
        cx.begin(async (tx) => {
          await tx.unsafe(`
          CREATE TEMP TABLE permisos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),modulo text,accion text,descripcion text,UNIQUE(modulo,accion));
          CREATE TEMP TABLE roles_permisos(rol_id uuid,permiso_id uuid REFERENCES permisos(id),UNIQUE(rol_id,permiso_id));
          CREATE TEMP TABLE roles_tenant(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),permisos text[],version int DEFAULT 1,actualizado_en timestamptz);
          INSERT INTO permisos(modulo,accion) VALUES ('campo','umbrales_editar'),('campo','fichas_revisar');
          INSERT INTO roles_permisos SELECT '11111111-1111-4111-8111-111111111111',id FROM permisos;
          INSERT INTO roles_tenant(permisos) VALUES (ARRAY['campo:umbrales_editar','campo:gases_configurar','campo:fichas_revisar']), (ARRAY['campo:fichas_revisar']);
        `);
          const migration = readFileSync(
            join(
              __dirname,
              '../../../drizzle/0147_ss12_retirar_permiso_umbrales_editar.sql',
            ),
            'utf8',
          );
          await tx.unsafe(migration);
          await tx.unsafe(migration);
          expect(
            await tx`SELECT * FROM permisos WHERE accion='umbrales_editar'`,
          ).toHaveLength(0);
          expect(await tx`SELECT * FROM roles_permisos`).toHaveLength(2);
          expect(
            await tx`SELECT * FROM roles_tenant WHERE version=2 AND permisos=ARRAY['campo:fichas_revisar','campo:gases_configurar']`,
          ).toHaveLength(1);
          expect(
            await tx`SELECT * FROM roles_tenant WHERE version=1 AND permisos=ARRAY['campo:fichas_revisar']`,
          ).toHaveLength(1);
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await cx.end();
    }
  });
});
