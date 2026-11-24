import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { and, eq, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import { comoTenant } from '../../db/contexto-rls';
import { programaContextoStorage } from '../../common/programa-contexto';
import { postgresJsConRls } from '../../db/pools-rls';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { ModuloActivoGuard } from '../../common/guards/modulo-activo.guard';
import { RolTenantPermisosGuard } from '../roles-tenant/rol-tenant-permisos.guard';
import { MonitoreoService } from '../monitoreo/monitoreo.service';
import { LmpService } from './lmp.service';
import { LmpController } from './lmp.controller';
import { NotificacionesOrganizacionService } from '../notificaciones-organizacion/notificaciones.service';
import { CanalesNotificacionService } from '../notificaciones-organizacion/canales-notificacion.service';
import { ColaTrabajosService } from '../cola-trabajos/cola-trabajos.service';
import { leerConfigColaTrabajos } from '../cola-trabajos/cola-trabajos.config';
import { reglaInicial } from '../../db/schema/notificaciones-tipos';

const adminUrl = process.env.HU42_TEST_ADMIN_URL,
  appUrl = process.env.HU42_TEST_APP_URL;
const local = (u?: string) =>
  u &&
  new URL(u).hostname === '127.0.0.1' &&
  new URL(u).pathname === '/sigma_hu42_test';
const conBase = local(adminUrl) && local(appUrl) ? describe : describe.skip;

conBase(
  'HU-42 / SIG-658..660: aprobación, catálogo, reporte y notificaciones con PostgreSQL/RLS',
  () => {
    it('conserva la normativa, aísla tenants y confirma aprobación, evaluación y alerta de forma atómica', async () => {
      const adminSql = postgres(adminUrl!, { max: 2, onnotice: () => {} });
      const appSql = postgres(appUrl!, { max: 6, onnotice: () => {} });
      const admin = drizzle(adminSql, { schema: s });
      const db = drizzle(postgresJsConRls(appSql), { schema: s });
      let app: INestApplication | undefined;
      try {
        const [perfil] =
          await appSql`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
        expect(perfil).toMatchObject({ rolsuper: false, rolbypassrls: false });
        const [a, b] = await admin
          .insert(s.programas)
          .values(
            ['A', 'B'].map((n) => ({
              nombre: 'HU42 ' + n,
              codigo: 'QA42-' + randomUUID().slice(0, 8),
            })),
          )
          .returning();
        const [rol] = await admin
          .select()
          .from(s.roles)
          .where(eq(s.roles.nombre, 'administrador'));
        const [ana, beto] = await admin
          .insert(s.usuarios)
          .values(
            [a, b].map((p, i) => ({
              programaId: p.id,
              rolId: rol.id,
              nombres: i ? 'Beto' : 'Ana',
              apellidos: 'QA42',
              email: randomUUID() + '@qa.invalid',
              passwordHash: 'solo-qa',
            })),
          )
          .returning();
        await admin
          .insert(s.usuarioProgramaRol)
          .values([
            { programaId: a.id, usuarioId: ana.id, rolId: rol.id },
            { programaId: b.id, usuarioId: beto.id, rolId: rol.id },
          ])
          .onConflictDoNothing();
        const [agA, agB] = await admin
          .insert(s.agentesMonitoreo)
          .values(
            [a, b].map((p) => ({
              programaId: p.id,
              clave: 'agente-qa42',
              nombre: 'Agente ficticio QA42',
            })),
          )
          .returning();
        const [clA, clB] = await admin
          .insert(s.clientes)
          .values(
            [a, b].map((p) => ({
              programaId: p.id,
              razonSocial: 'QA ficticia',
            })),
          )
          .returning();
        const [sedeA, sedeB] = await admin
          .insert(s.sedesMineras)
          .values(
            [a, b].map((p) => ({ programaId: p.id, nombre: 'Sede QA42' })),
          )
          .returning();
        const [pA, pB] = await admin
          .insert(s.proyectos)
          .values(
            [a, b].map((p, i) => ({
              programaId: p.id,
              clienteId: i ? clB.id : clA.id,
              sedeMineraId: i ? sedeB.id : sedeA.id,
              nombre: 'Proyecto QA42',
              codigo: randomUUID(),
              fechaInicio: '2026-01-01',
              fechaFin: '2026-12-31',
            })),
          )
          .returning();
        const servicio = new LmpService(db);
        const modulo = await Test.createTestingModule({
          controllers: [LmpController],
          providers: [{ provide: LmpService, useValue: servicio }],
        }).compile();
        app = modulo.createNestApplication();
        app.useGlobalPipes(
          new ValidationPipe({
            transform: true,
            whitelist: true,
            forbidNonWhitelisted: true,
          }),
        );
        const reflector = new Reflector();
        app.useGlobalGuards(
          new PermisosGuard(reflector),
          new RolTenantPermisosGuard(reflector),
          new ModuloActivoGuard(reflector, {
            activos: () => Promise.resolve(new Set(['campo'])),
            ocultos: () => Promise.resolve(new Set()),
            rolEfectivo: () => Promise.resolve('administrador'),
          } as never),
        );
        app.use((req: Request, res: Response, next: NextFunction) => {
          const otro = req.headers['x-qa-tenant'] === 'b',
            p = otro ? b : a,
            u = otro ? beto : ana;
          req.user = {
            sub: u.id,
            programaId: p.id,
            rolNombre: String(req.headers['x-qa-rol'] ?? 'administrador'),
            permisos: ['campo:fichas_revisar'],
          };
          const contexto = {
            id: p.id,
            codigo: p.codigo,
            esDemo: false,
            plantillaCodigo: null,
          };
          (req as Request & { programa: typeof contexto }).programa = contexto;
          programaContextoStorage.run(contexto, () => {
            void comoTenant(p.id, () => next());
          });
        });
        await app.init();
        const http = request(app.getHttpServer() as Server);
        await http.get('/lmp/normas').expect(200, []);
        const norma = {
          codigo: 'QA42-FICTICIA',
          version: 'v1',
          agenteClave: 'agente-qa42',
          parametro: 'Promedio QA',
          campo: 'valorTwa',
          unidad: 'dB',
          comparador: 'maximo',
          valor: 10,
          fuente:
            'Norma ficticia QA. No es una referencia legal ni dato de producción.',
        };
        await http.post('/lmp/normas').send(norma).expect(403);
        await http
          .post('/lmp/normas')
          .set('x-qa-rol', 'owner')
          .send({ ...norma, valor: null })
          .expect(400);
        const n = (
          await http
            .post('/lmp/normas')
            .set('x-qa-rol', 'owner')
            .send(norma)
            .expect(201)
        ).body as typeof s.lmpNormas.$inferSelect;
        await http
          .post('/lmp/normas')
          .set('x-qa-rol', 'owner')
          .send(norma)
          .expect(409);
        await http
          .patch('/lmp/normas/' + n.id)
          .set('x-qa-rol', 'owner')
          .send({ activo: true, valor: 999 })
          .expect(400);
        await expect(
          comoTenant(a.id, () =>
            db.insert(s.lmpNormas).values({ ...norma, valor: '12' }),
          ),
        ).rejects.toThrow();
        const regla = { normaId: n.id, valor: 8, activo: true };
        await http
          .put('/lmp/agentes/' + agA.id)
          .set('x-qa-rol', 'supervisor')
          .send(regla)
          .expect(403);
        await http
          .put('/lmp/agentes/' + agB.id)
          .send(regla)
          .expect(404);
        await http
          .put('/lmp/agentes/' + agA.id)
          .send({ ...regla, valor: 11 })
          .expect(400);
        await http
          .put('/lmp/agentes/' + agA.id)
          .send(regla)
          .expect(200);
        await http
          .put('/lmp/agentes/' + agB.id)
          .set('x-qa-tenant', 'b')
          .send({ ...regla, valor: 10 })
          .expect(200);
        const transporte = {
          correo: jest.fn().mockResolvedValue({ estado: 'aceptado' }),
          movil: jest.fn().mockResolvedValue({ estado: 'aceptado' }),
        };
        const notificaciones = new NotificacionesOrganizacionService(
          db,
          transporte as unknown as CanalesNotificacionService,
          new ColaTrabajosService(leerConfigColaTrabajos({})),
        );
        await comoTenant(a.id, () =>
          notificaciones.guardarRegla(a.id, 'ficha_excedencia', {
            ...reglaInicial('ficha_excedencia'),
            canales: ['correo'],
            destinatarios: [ana.id],
            autorFicha: false,
          }),
        );
        const crearFicha = async (
          tenant: 'a' | 'b',
          valor: string | null,
          unidad = 'dB',
          codigo = 'Ficha QA42',
        ) => {
          const [f] = await admin
            .insert(s.fichasMonitoreo)
            .values({
              proyectoId: tenant === 'a' ? pA.id : pB.id,
              agenteId: tenant === 'a' ? agA.id : agB.id,
              creadoPor: tenant === 'a' ? ana.id : beto.id,
              unidad,
              fechaCampo: '2026-11-24',
              horaInicio: '08:00',
              horaFin: '09:00',
              estado: 'completa',
              vinculacionTipo: 'fuente',
              codigoCadena: codigo,
              valorTwa: valor,
              valorMax: '999',
              superaLimite: false,
            })
            .returning();
          return f;
        };
        const fA = await crearFicha('a', '9'),
          fB = await crearFicha('b', '9'),
          igual = await crearFicha('a', '8'),
          sinDato = await crearFicha('a', null),
          otraUnidad = await crearFicha('a', '9', 'ppm');
        expect(
          await admin
            .select()
            .from(s.notificacionEventos)
            .where(eq(s.notificacionEventos.evento, 'ficha_excedencia')),
        ).toHaveLength(0);
        const monitoreo = new MonitoreoService(db, {} as never, {} as never);
        const aprobar = async (f: typeof fA, tenant: 'a' | 'b' = 'a') => {
          const p = tenant === 'a' ? a : b,
            u = tenant === 'a' ? ana : beto;
          return programaContextoStorage.run(
            {
              id: p.id,
              codigo: p.codigo,
              esDemo: false,
              plantillaCodigo: null,
            },
            () =>
              comoTenant(p.id, () =>
                monitoreo.aprobarFicha(f.id, u.id, 'administrador', p.id),
              ),
          );
        };
        await aprobar(fA);
        await aprobar(fB, 'b');
        await aprobar(igual);
        await aprobar(sinDato);
        await aprobar(otraUnidad);
        await expect(aprobar(fA)).rejects.toThrow();
        const registros = await admin.select().from(s.lmpEvaluaciones);
        expect(registros).toHaveLength(5);
        const registroA = registros.find((r) => r.fichaId === fA.id);
        if (!registroA) throw new Error('Falta la evaluación de A.');
        const [configB] = await admin
          .select()
          .from(s.lmpConfiguraciones)
          .where(eq(s.lmpConfiguraciones.tenantId, b.id));
        await expect(
          comoTenant(a.id, () =>
            db.insert(s.lmpEvaluaciones).values({
              tenantId: a.id,
              fichaId: fA.id,
              aprobacionId: registroA.aprobacionId,
              configuracionId: configB.id,
              estado: 'excedido',
              detalle: registroA.detalle,
            }),
          ),
        ).rejects.toThrow();
        await expect(
          admin
            .update(s.lmpNormas)
            .set({ valor: '999' })
            .where(eq(s.lmpNormas.id, n.id)),
        ).rejects.toThrow();
        await expect(
          comoTenant(a.id, () =>
            db
              .update(s.lmpEvaluaciones)
              .set({ estado: 'conforme' })
              .where(eq(s.lmpEvaluaciones.id, registroA.id)),
          ),
        ).rejects.toThrow();

        expect(registros.find((r) => r.fichaId === fA.id)).toMatchObject({
          estado: 'excedido',
          detalle: { valor: '8.00000000', resultado: '9.0000', version: 'v1' },
        });
        expect(registros.find((r) => r.fichaId === fB.id)?.estado).toBe(
          'conforme',
        );
        expect(registros.find((r) => r.fichaId === igual.id)?.estado).toBe(
          'conforme',
        );
        expect(registros.find((r) => r.fichaId === sinDato.id)?.estado).toBe(
          'sin_resultado',
        );
        expect(registros.find((r) => r.fichaId === otraUnidad.id)?.estado).toBe(
          'unidad_incompatible',
        );
        const reporte = (await http.get('/lmp/reporte').expect(200))
          .body as Awaited<ReturnType<LmpService['reporte']>>;
        expect(reporte.filas).toHaveLength(1);
        expect(reporte.filas[0].detalle.valor).toBe('8.00000000');
        await http
          .get('/lmp/reporte?estado=todos&desde=2026-12-01&hasta=2026-01-01')
          .expect(400);
        expect(
          (
            (await http.get('/lmp/reporte').set('x-qa-tenant', 'b').expect(200))
              .body as typeof reporte
          ).filas,
        ).toEqual([]);
        expect(
          await comoTenant(b.id, () => db.select().from(s.lmpEvaluaciones)),
        ).toHaveLength(1);
        expect(await db.select().from(s.lmpEvaluaciones)).toEqual([]);
        await comoTenant(a.id, () =>
          Promise.all([
            notificaciones.procesarOrganizacion(a),
            notificaciones.procesarOrganizacion(a),
          ]),
        );
        expect(transporte.correo).toHaveBeenCalledTimes(1);
        expect(
          await admin
            .select()
            .from(s.notificacionEventos)
            .where(eq(s.notificacionEventos.evento, 'ficha_excedencia')),
        ).toHaveLength(1);
        // Configurar una nueva versión no reescribe las evaluaciones anteriores.
        const v2 = (
          await http
            .post('/lmp/normas')
            .set('x-qa-rol', 'owner')
            .send({ ...norma, version: 'v2', valor: 7 })
            .expect(201)
        ).body as typeof n;
        await http
          .put('/lmp/agentes/' + agA.id)
          .send({ normaId: v2.id, valor: 6, activo: true })
          .expect(200);
        expect(
          ((await http.get('/lmp/reporte').expect(200)).body as typeof reporte)
            .filas[0].detalle.version,
        ).toBe('v1');
        // Forzar fallo del outbox prueba que se revierten aprobación, historial y evaluación.
        const fallo = await crearFicha('a', '9', 'dB', 'ROLLBACK-QA42');
        await admin.execute(
          sql.raw(
            `CREATE FUNCTION qa42_fallar_evento() RETURNS trigger LANGUAGE plpgsql AS $x$ BEGIN IF NEW.evento='ficha_excedencia' AND NEW.datos->>'referencia'='ROLLBACK-QA42' THEN RAISE EXCEPTION 'Fallo QA42'; END IF; RETURN NEW; END $x$; CREATE TRIGGER qa42_fallar BEFORE INSERT ON notificacion_eventos FOR EACH ROW EXECUTE FUNCTION qa42_fallar_evento();`,
          ),
        );
        await expect(aprobar(fallo)).rejects.toThrow();
        const [revertida] = await admin
          .select()
          .from(s.fichasMonitoreo)
          .where(eq(s.fichasMonitoreo.id, fallo.id));
        expect(revertida.estado).toBe('completa');
        expect(
          await admin
            .select()
            .from(s.lmpEvaluaciones)
            .where(eq(s.lmpEvaluaciones.fichaId, fallo.id)),
        ).toEqual([]);
        expect(
          await admin
            .select()
            .from(s.historialFicha)
            .where(
              and(
                eq(s.historialFicha.fichaId, fallo.id),
                eq(s.historialFicha.accion, 'aprobada'),
              ),
            ),
        ).toEqual([]);
      } finally {
        await app?.close();
        await Promise.all([adminSql.end(), appSql.end()]);
      }
    }, 60000);
  },
);
