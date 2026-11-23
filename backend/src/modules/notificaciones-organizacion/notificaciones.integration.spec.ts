import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import request from 'supertest';
import { comoTenant } from '../../db/contexto-rls';
import { postgresJsConRls } from '../../db/pools-rls';
import * as s from '../../db/schema';
import { reglaInicial } from '../../db/schema/notificaciones-tipos';
import { MonitoreoService } from '../monitoreo/monitoreo.service';
import { ColaTrabajosService } from '../cola-trabajos/cola-trabajos.service';
import { leerConfigColaTrabajos } from '../cola-trabajos/cola-trabajos.config';
import { NotificacionesOrganizacionController } from './notificaciones.controller';
import { NotificacionesOrganizacionService } from './notificaciones.service';
import type { CanalesNotificacionService } from './canales-notificacion.service';

const url = process.env.HU40_TEST_ADMIN_URL;
const appUrl = process.env.HU40_TEST_APP_URL;
const local = (valor?: string) =>
  valor &&
  new URL(valor).hostname === '127.0.0.1' &&
  new URL(valor).pathname === '/sigma_hu40_test';
const conBase = local(url) && local(appUrl) ? describe : describe.skip;
const claveEmo = 'clave-ficticia-para-pruebas-hu40-emo';
const claveRebote = 'clave-ficticia-para-pruebas-hu40-rebotes';

conBase(
  'HU-40 · enrutamiento, preferencias y trazabilidad con PostgreSQL y RLS',
  () => {
    it('respeta la organización, procesa eventos de negocio y registra el resultado de cada canal', async () => {
      const adminSql = postgres(url!, { onnotice: () => {} });
      const appSql = postgres(appUrl!, { onnotice: () => {} });
      const admin = drizzle(adminSql, { schema: s });
      const db = drizzle(postgresJsConRls(appSql), { schema: s });
      const transportes = {
        correo: jest.fn().mockResolvedValue({ estado: 'aceptado' }),
        movil: jest
          .fn()
          .mockResolvedValue({ estado: 'rebotado', rebote: true }),
      };
      const servicio = new NotificacionesOrganizacionService(
        db,
        transportes as unknown as CanalesNotificacionService,
        new ColaTrabajosService(leerConfigColaTrabajos({})),
      );
      const [a, b] = await admin
        .insert(s.programas)
        .values(
          ['HU-40 A', 'HU-40 B'].map((nombre) => ({
            nombre,
            codigo: `QA-${randomUUID().slice(0, 8).toUpperCase()}`,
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
          [a, b].map((org, i) => ({
            programaId: org.id,
            rolId: rol.id,
            nombres: i === 0 ? 'Ana' : 'Beto',
            apellidos: 'QA',
            email: `${randomUUID()}@hu40.test`,
            passwordHash: 'solo-prueba',
          })),
        )
        .returning();
      await admin
        .insert(s.usuarioProgramaRol)
        .values([
          { usuarioId: ana.id, programaId: a.id, rolId: rol.id },
          { usuarioId: beto.id, programaId: b.id, rolId: rol.id },
        ])
        .onConflictDoNothing();

      const modulo = await Test.createTestingModule({
        controllers: [NotificacionesOrganizacionController],
        providers: [
          { provide: NotificacionesOrganizacionService, useValue: servicio },
          {
            provide: ConfigService,
            useValue: new ConfigService({
              NOTIFICACIONES_EMO_SECRET: claveEmo,
              NOTIFICACIONES_REBOTE_SECRET: claveRebote,
            }),
          },
        ],
      }).compile();
      const app = modulo.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      );
      app.use((req, _res, next) => {
        const otro = req.headers['x-qa-tenant'] === 'b';
        const usuario = otro ? beto : ana;
        const org = otro ? b : a;
        req.user = {
          sub: usuario.id,
          programaId: org.id,
          rolNombre: req.headers['x-qa-rol'] ?? 'administrador',
        };
        return comoTenant(org.id, next);
      });
      await app.init();

      try {
        const http = request(app.getHttpServer());
        const api = '/notificaciones-organizacion';
        const reglasA = `${api}/${a.codigo}/configuracion`;
        const regla = {
          ...reglaInicial('calibracion'),
          canales: ['correo', 'push'],
          destinatarios: [ana.id],
          plantillas: {
            correo: {
              titulo: 'Correo de {{organizacion}}',
              mensaje: 'Vence {{referencia}}',
            },
            push: {
              titulo: 'Push de {{organizacion}}',
              mensaje: 'Fecha {{fecha}}',
            },
          },
        };

        await http.get(reglasA).set('x-qa-tenant', 'b').expect(404);
        await http
          .put(`${reglasA}/calibracion`)
          .set('x-qa-rol', 'monitorista')
          .send(regla)
          .expect(403);
        await http
          .put(`${reglasA}/calibracion`)
          .send({ ...regla, destinatarios: [beto.id] })
          .expect(400);
        await http
          .put(`${reglasA}/calibracion`)
          .send({ ...regla, canales: ['sms'] })
          .expect(400);
        await http.put(`${reglasA}/calibracion`).send(regla).expect(200);
        const confB = await http
          .get(`${api}/${b.codigo}/configuracion`)
          .set('x-qa-tenant', 'b')
          .expect(200);
        expect(confB.body.reglas.calibracion.canales).toEqual([]);

        const pref = `${api}/mis-preferencias`;
        await http
          .put(`${pref}/calibracion`)
          .set('x-qa-rol', 'monitorista')
          .send({ canales: ['correo'] })
          .expect(200);
        const prefA = await http.get(pref).expect(200);
        expect(prefA.body.calibracion).toEqual(['correo']);
        const prefB = await http.get(pref).set('x-qa-tenant', 'b').expect(200);
        expect(prefB.body.calibracion).toEqual(['correo', 'push']);

        const fecha = sql<string>`(now() AT TIME ZONE 'America/Lima')::date + 15`;
        const [tipo] = await admin
          .insert(s.tiposEquipo)
          .values({ programaId: a.id, nombre: 'Dosímetro QA' })
          .returning();
        const serie = `HU40-${randomUUID().slice(0, 8)}`;
        await admin.insert(s.equipos).values({
          programaId: a.id,
          numeroSerie: serie.toLowerCase(),
          tipoEquipoId: tipo.id,
          fechaProximaCalibracion: sql<string>`(now() AT TIME ZONE 'America/Lima')::date + 25`,
        });
        await admin
          .insert(s.gasDetectores)
          .values({ programaId: a.id, serie, fechaVencimiento: fecha });
        await comoTenant(a.id, async () => {
          await servicio.registrarCalibraciones(a.id);
          await servicio.registrarCalibraciones(a.id);
        });

        const [cliente] = await admin
          .insert(s.clientes)
          .values({ programaId: a.id, razonSocial: 'HU-40 QA' })
          .returning();
        const [sede] = await admin
          .insert(s.sedesMineras)
          .values({ programaId: a.id, nombre: 'QA sede' })
          .returning();
        const [proyecto] = await admin
          .insert(s.proyectos)
          .values({
            programaId: a.id,
            clienteId: cliente.id,
            sedeMineraId: sede.id,
            nombre: 'Proyecto QA',
            fechaInicio: '2026-10-01',
            fechaFin: '2026-12-31',
          })
          .returning();
        const [agente] = await admin
          .insert(s.agentesMonitoreo)
          .values({
            programaId: a.id,
            nombre: 'Agente QA',
            clave: 'hu40-qa',
          })
          .returning();
        const [ficha] = await admin
          .insert(s.fichasMonitoreo)
          .values({
            proyectoId: proyecto.id,
            agenteId: agente.id,
            creadoPor: ana.id,
            unidad: 'dB',
            fechaCampo: '2026-11-10',
            horaInicio: '08:00',
            horaFin: '09:00',
            estado: 'completa',
            codigoCadena: 'HU40 QA',
            vinculacionTipo: 'fuente',
          })
          .returning();
        const monitoreo = new MonitoreoService(db, {} as never, {} as never);
        await http
          .put(`${reglasA}/ficha_aprobada`)
          .send({
            ...reglaInicial('ficha_aprobada'),
            canales: ['correo'],
            autorFicha: true,
          })
          .expect(200);
        await comoTenant(a.id, async () => {
          await monitoreo.observarFicha(
            ficha.id,
            'Observación reservada',
            ana.id,
            'administrador',
            a.id,
          );
          await monitoreo.aprobarFicha(ficha.id, ana.id, 'administrador', a.id);
        });

        const emo = `${api}/integracion/emo`;
        const payloadEmo = {
          tenantId: a.id,
          eventoId: randomUUID(),
          fecha: '2026-12-01',
        };
        await http.post(emo).send(payloadEmo).expect(401);
        await http
          .post(emo)
          .set('Authorization', `Bearer ${claveRebote}`)
          .send(payloadEmo)
          .expect(401);
        await http
          .put(`${reglasA}/emo`)
          .send({
            ...reglaInicial('emo'),
            canales: ['correo'],
            destinatarios: [ana.id],
          })
          .expect(200);
        await http
          .post(emo)
          .set('Authorization', `Bearer ${claveEmo}`)
          .send(payloadEmo)
          .expect(202);
        await http
          .post(emo)
          .set('Authorization', `Bearer ${claveEmo}`)
          .send(payloadEmo)
          .expect(202);

        await comoTenant(a.id, () =>
          Promise.all([
            servicio.procesarOrganizacion(a),
            servicio.procesarOrganizacion(a),
          ]),
        );
        expect(transportes.correo).toHaveBeenCalledTimes(3);
        expect(transportes.correo).toHaveBeenCalledWith(
          expect.any(String),
          ana.email,
          'Correo de HU-40 A',
          `Vence ${serie}`,
        );
        expect(transportes.movil).toHaveBeenCalledTimes(1);
        expect(transportes.movil).toHaveBeenCalledWith(
          ana.id,
          'Ficha observada',
          expect.stringContaining('HU40 QA'),
          ficha.id,
        );
        const log = `${api}/${a.codigo}/historial`;
        const envios = (await http.get(log).expect(200)).body;
        expect(envios).toHaveLength(5);
        expect(
          envios.find((e) => e.evento === 'calibracion' && e.canal === 'push'),
        ).toMatchObject({
          estado: 'omitido',
          detalle: 'preferencia_del_usuario',
        });
        expect(
          envios.find((e) => e.evento === 'ficha_observada'),
        ).toMatchObject({
          estado: 'rebotado',
          rebotadoEn: expect.any(String),
        });
        const envioCorreo = envios.find((e) => e.evento === 'emo');
        const rebote = `${api}/integracion/rebote`;
        await http.post(rebote).send({ envioId: envioCorreo.id }).expect(401);
        await http
          .post(rebote)
          .set('Authorization', `Bearer ${claveRebote}`)
          .send({ envioId: envioCorreo.id })
          .expect(204);
        expect(
          (await http.get(log).expect(200)).body.find(
            (e) => e.id === envioCorreo.id,
          ),
        ).toMatchObject({
          estado: 'rebotado',
          enviadoEn: expect.any(String),
          rebotadoEn: expect.any(String),
        });
        await http.get(log).set('x-qa-tenant', 'b').expect(404);
        expect(
          await comoTenant(b.id, () => db.select().from(s.notificacionEnvios)),
        ).toEqual([]);
      } finally {
        try {
          await app.close();
          const ids = [a.id, b.id];
          await admin
            .delete(s.notificacionEnvios)
            .where(inArray(s.notificacionEnvios.tenantId, ids));
          await admin
            .delete(s.notificacionEventos)
            .where(inArray(s.notificacionEventos.tenantId, ids));
          await admin
            .delete(s.notificacionReglas)
            .where(inArray(s.notificacionReglas.tenantId, ids));
          await admin
            .delete(s.fichasMonitoreo)
            .where(inArray(s.fichasMonitoreo.tenantId, ids));
          await admin
            .delete(s.proyectos)
            .where(inArray(s.proyectos.tenantId, ids));
          await admin
            .delete(s.clientes)
            .where(inArray(s.clientes.tenantId, ids));
          await admin
            .delete(s.usuarios)
            .where(inArray(s.usuarios.id, [ana.id, beto.id]));
          // Programas retira el espacio y su trigger archiva la organización raíz.
          await admin.delete(s.programas).where(inArray(s.programas.id, ids));
        } finally {
          await Promise.all([adminSql.end(), appSql.end()]);
        }
      }
    }, 30_000);
  },
);
