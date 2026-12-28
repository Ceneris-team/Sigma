import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  sqlAgrupacionJornadas,
  type ConsultaAgrupacionJornadas,
} from './jornadas/agrupacion-jornadas';
import { fechasCalendarioDeJornadas, paginaDeJornadas } from '../../../../frontend/modules/monitoreo/rango-agrupacion';

const conBase = process.env.DATABASE_URL ? describe : describe.skip;
conBase(
  'SS-18 / DEF-48: rango del cliente contra controller y PostgreSQL',
  () => {
    let app: INestApplication;
    let cx: ReturnType<typeof postgres>;
    const programa = '00000000-0000-4000-8000-000000000001';
    const fuente = sql`SELECT * FROM (VALUES
    (${programa}::uuid,'A','CO',timestamp '2026-01-01 06:00:00',false),
    (${programa}::uuid,'A','CO',timestamp '2026-01-31 18:00:00',false),
    (${programa}::uuid,'A','CO',timestamp '2026-02-01 05:59:59',false),
    (${programa}::uuid,'A','CO',timestamp '2026-02-01 06:00:00',false),
    ('00000000-0000-4000-8000-000000000002'::uuid,'AJENO','CO',timestamp '2026-01-31 18:00:00',false)
  ) datos(programa_id,equipo,gas,fecha_local,es_prueba)
  UNION ALL
  SELECT ${programa}::uuid, 'CP410', 'CO', fecha, false
  FROM generate_series(timestamp '2026-01-01 06:00', timestamp '2026-05-01 06:00', interval '1 day') fecha`;
    beforeAll(async () => {
      cx = postgres(process.env.DATABASE_URL!, { max: 1 });
      const db = drizzle(cx);
      const modulo = await Test.createTestingModule({
        controllers: [AnalisisDatosController],
        providers: [ ALMACENAMIENTO_FIXTURE,
          {
            provide: AnalisisDatosService,
            useValue: {
              jornadasAgrupadas: (params: ConsultaAgrupacionJornadas) =>
                db.execute(sqlAgrupacionJornadas(programa, params, fuente)),
            },
          },
          { provide: AnalisisDatosAsistenteService, useValue: {} },
          { provide: AnalisisDatosReporteService, useValue: {} },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate: (contexto: ExecutionContext) => {
            const r = contexto.switchToHttp().getRequest<{ user: unknown }>();
            r.user = {
              sub: programa,
              rolNombre: 'supervisor',
              permisos: ['campo:fichas_revisar'],
            };
            return true;
          },
        })
        .compile();
      app = modulo.createNestApplication();
      await app.init();
    });
    afterAll(async () => {
      if (app) await app.close();
      if (cx) await cx.end();
    });
    it.each(['dia', 'turno12', 'turno8'])('CP-410: 121 jornadas en dos páginas (%s)', async (modo) => {
      const inicios = new Set<string>();
      for (const indice of [0, 1]) {
        const { desde, hasta } = paginaDeJornadas('2026-01-01', '2026-05-01T23:59', indice);
        const respuesta = await request(app.getHttpServer() as Server)
          .get('/monitoreo/analisis-datos/jornadas/agrupadas')
          .query({ desde, hasta, equipo: 'CP410', gas: 'CO',
            agrupacion: modo === 'dia' ? 'dia' : 'turno',
            horasTurno: modo === 'turno8' ? 8 : 12, inicioTurno: '06:00' })
          .expect(200);
        const filas = respuesta.body as Array<{ inicio: string; lecturas: number }>;
        expect(filas).toHaveLength(indice === 0 ? 93 : 28);
        for (const fila of filas) {
          expect(fila.lecturas).toBe(1);
          inicios.add(fila.inicio.slice(0, 10));
        }
      }
      expect(inicios.size).toBe(121);
    });
    it.each([
      ['dia', 12],
      ['turno', 12],
      ['turno', 8],
    ] as const)(
      '%s / %i h: fecha y hora del filtro no producen 400 ni excluyen el último turno',
      async (agrupacion, horasTurno) => {
        const params = fechasCalendarioDeJornadas({
          desde: '2026-01-01T00:00',
          hasta: '2026-01-31T23:59',
          agrupacion,
          horasTurno,
          inicioTurno: '06:00',
          equipo: 'A',
          gas: 'CO',
        });
        const respuesta = await request(app.getHttpServer() as Server)
          .get('/monitoreo/analisis-datos/jornadas/agrupadas')
          .query(params)
          .expect(200);
        const filas = respuesta.body as Array<{
          inicio: string;
          fin: string;
          ultimaLectura: string;
          lecturas: number;
          equipo: string;
        }>;
        expect(filas.length).toBeGreaterThan(0);
        expect(filas.every((f) => f.equipo === 'A')).toBe(true);
        if (agrupacion === 'turno') {
          const ultimo = filas[filas.length - 1];
          expect(ultimo.fin).toBe('2026-02-01T06:00:00');
          expect(ultimo.ultimaLectura).toBe('2026-02-01T05:59:59');
        } else
          expect(filas[filas.length - 1].ultimaLectura).toBe(
            '2026-01-31T18:00:00',
          );
      },
    );
    it('conserva la validación estricta de la API: un datetime sin convertir sigue siendo 400', async () => {
      await request(app.getHttpServer() as Server)
        .get('/monitoreo/analisis-datos/jornadas/agrupadas')
        .query({ desde: '2026-01-01', hasta: '2026-01-31T23:59' })
        .expect(400);
    });
    it('las fechas imposibles siguen siendo rechazadas', async () => {
      await request(app.getHttpServer() as Server)
        .get('/monitoreo/analisis-datos/jornadas/agrupadas')
        .query(
          fechasCalendarioDeJornadas({
            desde: '2026-02-30T06:00',
            hasta: '2026-03-01T23:59',
          }),
        )
        .expect(400);
    });
  },
);
