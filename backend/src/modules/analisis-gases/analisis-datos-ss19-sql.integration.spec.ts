import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';
import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import { ModuloActivoGuard } from '../../common/guards/modulo-activo.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModulosActivosService } from '../configuracion-espacio/modulos-activos.service';
import { ProgramaContextoMiddleware } from '../programas/programa-contexto.middleware';
import { RolTenantPermisosGuard } from '../roles-tenant/rol-tenant-permisos.guard';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const conBase = local ? describe : describe.skip;

function csv(fecha: string, minutos: number, corte = false) {
  const inicio = Date.parse(`${fecha}T06:00:00Z`);
  return Array.from({ length: minutos + 1 }, (_, m) => m)
    .filter((m) => !corte || m <= 120 || m >= 300)
    .map((m) => {
      const t = new Date(inicio + m * 60000).toISOString();
      return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} ${t.slice(11, 19)},0.6`;
    });
}

conBase('SS-19: importación CSV y consultas reales de Panel y Jornadas', () => {
  jest.setTimeout(60000);
  class Revertir extends Error {}
  async function comprobar(
    filas: string[],
    prueba: (s: AnalisisDatosService, programaId: string, actorId: string) => Promise<void>,
  ) {
    const cx = postgres(url!, { max: 1, onnotice: () => {} });
    const db = drizzle(cx);
    const revertir = new Revertir();
    try {
      await db.transaction(async (tx) => {
        const [p] = await tx.execute(sql`
          INSERT INTO programas (nombre, codigo, norma_gases)
          VALUES ('Prueba SS-19', ${`SS19-${randomUUID().slice(0, 8)}`}, 'SSOst0026 6.1.5.A') RETURNING id
        `);
        const programaId = p.id as string;
        const [actor] = await tx.execute(sql`
          INSERT INTO usuarios (programa_id, rol_id, nombres, apellidos, email, password_hash)
          SELECT ${programaId}, id, 'Actor', 'QA', ${`${randomUUID()}@sigma.test`}, 'inutilizable-prueba'
          FROM roles WHERE nombre = 'monitorista' RETURNING id
        `);
        const svc = new AnalisisDatosService(tx as never);
        await programaContextoStorage.run(
          {
            id: programaId,
            codigo: 'SS19',
            esDemo: false,
            plantillaCodigo: null,
          },
          async () => {
            await svc.importarLote(
              [
                {
                  nombreArchivo: 'SS19.csv',
                  buffer: Buffer.from(['Time,PID (ppm)', ...filas].join('\n')),
                },
              ],
              null,
              false,
              [{ clave: 'archivo:0', numeroSerie: 'SS19', registrar: true }],
            );
            await prueba(svc, programaId, actor.id as string);
          },
        );
        throw revertir;
      });
    } catch (error) {
      if (error !== revertir) throw error;
    } finally {
      await cx.end();
    }
  }

  it.each([
    ['2 h', csv('2026-11-25', 120)],
    ['8 h con corte', csv('2026-11-25', 480, true)],
  ] as const)(
    'DEF-45: %s aparece con motivo en Panel y Jornadas y veredicto incompleto',
    async (_, filas) => {
      await comprobar([...filas], async (svc) => {
        const serie = await svc.serie({ equipo: 'SS19', gas: 'PID' });
        const dias = await svc.seguridad({ equipo: 'SS19' });
        const resumen = await svc.jornadas({ equipo: 'SS19' });
        expect(serie.calidad.motivos.join(' ')).toMatch(
          /Cobertura insuficiente para el TWA.*360 min medidos/,
        );
        expect(
          dias[0].calidadPorGas.find((c) => c.gas === 'PID')?.calidad.motivos,
        ).toEqual(serie.calidad.motivos);
        expect(resumen.jornadas[0].estado).toBe('incompleta');
      });
    },
  );
  it('DEF-46: el Panel conserva el aviso del día de 40 min junto a otro completo', async () => {
    await comprobar(
      [...csv('2026-11-25', 480), ...csv('2026-11-26', 40)],
      async (svc) => {
        const serie = await svc.serie({ equipo: 'SS19', gas: 'PID' });
        expect(serie.jornadas).toHaveLength(2);
        expect(serie.calidad.motivos.join(' ')).toMatch(
          /2026-11-26: Indicadores no disponibles: hay 40 min.*60 min medidos/,
        );
        const solo = await svc.serie({
          equipo: 'SS19',
          gas: 'PID',
          desde: '2026-11-25',
          hasta: '2026-11-25',
        });
        expect(solo.calidad.motivos).toEqual([]);
        const dias = await svc.seguridad({ equipo: 'SS19' });
        expect(
          dias.find((d) => d.fecha === '2026-11-26')?.calidadPorGas[0].calidad
            .indicadoresDisponibles,
        ).toBe(false);
      },
    );
  });

  it('SS-307: Panel y Jornadas devuelven los mismos avisos al monitorista y al supervisor', async () => {
    await comprobar(csv('2026-11-25', 120), async (servicio, programaId, actorId) => {
      const propio = { id: programaId, codigo: 'SS19', esDemo: false, plantillaCodigo: null };
      const porCodigoPrograma = jest.fn();
      const config = new ConfigService({ JWT_SECRET: 'clave-local-ss307-para-prueba' });
      const jwt = new JwtService({ secret: config.get<string>('JWT_SECRET') });
      const middleware = new ProgramaContextoMiddleware(jwt, config, {
        porProgramaId: async (id: string) => id === propio.id ? propio : null,
        porCodigoPrograma,
      } as never);
      const modulo = await Test.createTestingModule({
        controllers: [AnalisisDatosController],
        providers: [
          ALMACENAMIENTO_FIXTURE,
          { provide: AnalisisDatosService, useValue: servicio },
          { provide: AnalisisDatosAsistenteService, useValue: {} },
          { provide: AnalisisDatosReporteService, useValue: {} },
          { provide: ModulosActivosService, useValue: {
            activos: async () => new Set(['analisis_datos']),
            rolEfectivo: async (_id: string, rol: string) => rol,
            ocultos: async () => new Set(),
          } },
          { provide: APP_GUARD, useClass: ModuloActivoGuard },
          { provide: APP_GUARD, useClass: RolTenantPermisosGuard },
        ],
      }).overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true }).compile();
      const app = modulo.createNestApplication();
      app.use((req: Request, res: Response, next: NextFunction) => {
        Object.assign(req, { user: jwt.verify(req.headers.authorization!.slice(7)) });
        void middleware.use(req, res, next);
      });
      await app.init();
      const api = request(app.getHttpServer());
      const base = '/monitoreo/analisis-datos';
      const token = (rolNombre: string, permisos: string[]) => `Bearer ${jwt.sign({
        sub: actorId, programaId, rolNombre, permisos, permisosTenant: true,
      })}`;
      const monitorista = token('monitorista', ['campo:gases_consultar']);
      const supervisor = token('supervisor', ['campo:fichas_revisar']);
      try {
        const rutas = ['resumen', 'cobertura', 'serie?equipo=SS19&gas=PID',
          'jornadas?equipo=SS19', 'seguridad?equipo=SS19'];
        for (const ruta of rutas) {
          const anterior = await api.get(`${base}/${ruta}`).set('Authorization', supervisor).expect(200);
          await api.get(`${base}/${ruta}`).set('Authorization', monitorista)
            .set('X-Programa', 'AJENO').expect(200, anterior.body);
          if (ruta.startsWith('serie')) expect(anterior.body.calidad.motivos).not.toHaveLength(0);
        }
        expect(porCodigoPrograma).not.toHaveBeenCalled();
        for (const ruta of ['umbrales/PID', 'seguridad', 'justificaciones', 'alarmas/justificaciones']) {
          await api.put(`${base}/${ruta}`).set('Authorization', monitorista).send({}).expect(403);
        }
        const importador = token('monitorista', ['campo:gases_consultar', 'campo:gases_importar']);
        const csv = Buffer.from('Time,SO2 (ppm)\n23/10/2026 06:00:00,1\n23/10/2026 06:01:00,2');
        for (const ruta of ['revisar-detectores', 'importar-lote']) {
          await api.post(`${base}/${ruta}`).set('Authorization', monitorista).expect(403);
        }
        await api.post(`${base}/revisar-detectores`).set('Authorization', importador)
          .set('X-Programa', 'AJENO').attach('archivos', csv, 'turno.csv').expect(200);
        const resultado = await api.post(`${base}/importar-lote`).set('Authorization', importador)
          .set('X-Programa', 'AJENO')
          .field('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: 'SS21-CROWCON', registrar: true }]))
          .attach('archivos', csv, 'turno.csv').expect(201);
        expect(resultado.body.archivos[0]).toMatchObject({ error: null, importacion: { filasImportadas: 2 } });
        expect(porCodigoPrograma).not.toHaveBeenCalled();
        await api.put(`${base}/umbrales/PID`).set('Authorization', importador).send({}).expect(403);
        await api.delete(`${base}/importaciones`).set('Authorization', importador).expect(403);
        await api.post(`${base}/importar`).set('Authorization', importador).expect(403);
        await api.get(`${base}/configuracion/historial`).set('Authorization', monitorista).expect(403);
        await api.get(`${base}/resumen`).set('Authorization', token('solo_lectura', ['campo:fichas_ver'])).expect(403);
      } finally {
        await app.close();
      }
    });
  });
});
