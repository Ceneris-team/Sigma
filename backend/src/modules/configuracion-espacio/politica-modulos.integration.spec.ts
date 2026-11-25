import { IdentidadService } from '../identidad/identidad.service';
import { comoTenant } from '../../db/contexto-rls';
import { randomUUID } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import { config } from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';
import { ModulosActivosService } from './modulos-activos.service';

config({ quiet: true });
const local =
  process.env.DATABASE_URL &&
  ['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(process.env.DATABASE_URL).hostname,
  );
const describeBase = local ? describe : describe.skip;
describeBase(
  'HT-25: persistencia, contrato y navegación sin reinicio (BD local aislada)',
  () => {
    const esquema = 'qa_ht25_' + randomUUID().replaceAll('-', '');
    // programas_tenant_identidad_check (0117): el programa y su organización comparten id.
    const tenantA = randomUUID(),
      tenantB = randomUUID(),
      programaA = tenantA,
      programaB = tenantB;
    const owner = {
      sub: randomUUID(),
      rolNombre: 'owner',
      programaId: programaA,
    };
    let admin: ReturnType<typeof postgres>, cx: ReturnType<typeof postgres>;
    let db: ReturnType<typeof drizzle>,
      flags: ModulosActivosService,
      servicio: ConfiguracionEspacioService;
    beforeAll(async () => {
      admin = postgres(process.env.DATABASE_URL!, {
        max: 1,
        connect_timeout: 3,
      });
      await admin.unsafe('CREATE SCHEMA ' + esquema);
      cx = postgres(process.env.DATABASE_URL!, {
        max: 1,
        connect_timeout: 3,
        connection: { search_path: esquema },
      });
      db = drizzle(cx);
      // Solo estructura local; no se copian ni modifican datos del origen.
      for (const tabla of [
        'organizaciones',
        'modulos',
        'modulo_dependencias',
        'programa_modulos',
        'auditoria_acciones',
      ]) {
        await cx.unsafe(
          'CREATE TABLE ' +
            tabla +
            ' (LIKE public.' +
            tabla +
            ' INCLUDING DEFAULTS INCLUDING INDEXES)',
        );
      }
      await cx.unsafe(
        'CREATE TABLE programas (id uuid PRIMARY KEY, tenant_id uuid NOT NULL)',
      );
      flags = new ModulosActivosService(db as never);
      servicio = new ConfiguracionEspacioService(new IdentidadService(db as never), db as never, flags);
      const interno = servicio as unknown as {
        _programa(codigo: string): Promise<unknown>;
      };
      jest.spyOn(interno, '_programa').mockImplementation((codigo) =>
        Promise.resolve({
          id: codigo === 'A' ? programaA : programaB,
          codigo,
          nombre: codigo,
          presetFicha: null,
          motorExport: null,
        }),
      );
      await cx.unsafe(
        "INSERT INTO modulos (clave, etiqueta, es_core, orden) VALUES ('inicio', 'Inicio', true, 1), ('personal', 'Personal', false, 2), ('cronograma', 'Cronograma', false, 3)",
      );
      await cx.unsafe(
        "INSERT INTO modulo_dependencias (modulo_clave, requiere_clave) VALUES ('cronograma', 'personal')",
      );
    });
    beforeEach(async () => {
      await cx.unsafe(
        'TRUNCATE programa_modulos, programas, organizaciones, auditoria_acciones',
      );
      await cx.unsafe(
        'INSERT INTO organizaciones (id, nombre, plan, configuracion) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)',
        [
          tenantA,
          'Tenant A',
          'estandar',
          JSON.stringify({ otroAjuste: true }),
          tenantB,
          'Tenant B',
          'estandar',
          '{}',
        ],
      );
      await cx.unsafe('INSERT INTO programas VALUES ($1, $2), ($3, $4)', [
        programaA,
        tenantA,
        programaB,
        tenantB,
      ]);
      for (const [programa, tenant] of [
        [programaA, tenantA],
        [programaB, tenantB],
      ]) {
        await cx.unsafe(
          'INSERT INTO programa_modulos (tenant_id, programa_id, modulo_clave, activo) SELECT $1, $2, clave, true FROM modulos',
          [tenant, programa],
        );
      }
    });
    afterAll(async () => {
      try {
        if (cx) await cx.end();
      } finally {
        if (admin) {
          try {
            await admin.unsafe('DROP SCHEMA IF EXISTS ' + esquema + ' CASCADE');
          } finally {
            await admin.end();
          }
        }
      }
    });
    it('guarda el contrato, conserva otros ajustes y audita quién lo cambió', async () => {
      await servicio.guardarPoliticaModulos(
        'A',
        'estandar',
        ['inicio', 'personal'],
        owner,
      );
      const filas = await cx.unsafe(
        'SELECT configuracion FROM organizaciones WHERE id = $1',
        [tenantA],
      );
      expect(filas[0].configuracion).toEqual({
        otroAjuste: true,
        modulosPorPlan: { estandar: ['inicio', 'personal'] },
      });
      const auditoria = await cx.unsafe(
        'SELECT usuario_id, accion FROM auditoria_acciones',
      );
      expect(auditoria[0]).toMatchObject({
        usuario_id: owner.sub,
        accion: 'organizacion.modulos_plan.actualizar',
      });
    });
    it('desactivar y reactivar se aplica en el guard y el menú sin reiniciar servicios', async () => {
      expect((await flags.activos(programaA)).has('cronograma')).toBe(true);
      await servicio.guardarPoliticaModulos('A', 'estandar', ['inicio'], owner);
      expect([...(await flags.activos(programaA))]).toEqual(['inicio']);
      // c01fcb88: la navegación lee la identidad visual, que exige el contexto RLS del tenant.
      const nav = await comoTenant(tenantA, () => servicio.navegacion('A', owner));
      expect(nav.modulosActivos).toEqual(['inicio']);
      expect(nav.modulos.map((m) => m.clave)).toEqual(['inicio']);
      await servicio.guardarPoliticaModulos(
        'A',
        'estandar',
        ['inicio', 'personal', 'cronograma'],
        owner,
      );
      expect((await flags.activos(programaA)).has('cronograma')).toBe(true);
    });
    it('el contrato de A no limita el tenant B', async () => {
      await servicio.guardarPoliticaModulos('A', 'estandar', ['inicio'], owner);
      expect((await flags.activos(programaB)).has('cronograma')).toBe(true);
    });
    it('un administrador no amplía su contrato', async () => {
      await expect(
        servicio.guardarPoliticaModulos('A', 'estandar', ['inicio'], {
          ...owner,
          rolNombre: 'administrador',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(await cx.unsafe('SELECT * FROM auditoria_acciones')).toHaveLength(
        0,
      );
    });
    it('rechaza dependencias inválidas y no deja una configuración parcial', async () => {
      await expect(
        servicio.guardarPoliticaModulos(
          'A',
          'estandar',
          ['inicio', 'cronograma'],
          owner,
        ),
      ).rejects.toMatchObject({ status: 422 });
      expect((await flags.activos(programaA)).has('cronograma')).toBe(true);
      expect(await cx.unsafe('SELECT * FROM auditoria_acciones')).toHaveLength(
        0,
      );
    });
    it('un proceso distinto consulta el mismo estado y un plan no configurado cierra extras', async () => {
      await servicio.guardarPoliticaModulos(
        'A',
        'estandar',
        ['inicio', 'personal'],
        owner,
      );
      const otroProceso = new ModulosActivosService(db as never);
      expect((await otroProceso.activos(programaA)).has('personal')).toBe(true);
      await cx.unsafe("UPDATE organizaciones SET plan = 'otro' WHERE id = $1", [
        tenantA,
      ]);
      expect([...(await flags.activos(programaA))]).toEqual(['inicio']);
      expect([...(await otroProceso.activos(programaA))]).toEqual(['inicio']);
    });
  },
);
