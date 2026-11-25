/**
 * SIG-205 · HT-03-T04: probar el acceso al módulo de gases en espacios
 * habilitados y no habilitados (padre SIG-34, HT-03).
 *
 * Criterios del padre que se comprueban aquí:
 *   1. El API responde 403 en un espacio sin el módulo `analisis_datos`.
 *   2. El servicio ya no fija el espacio 'CV': usa el de la petición.
 *   3. La página (proxy.ts) también lo restringe, no solo el menú.
 *   4. La restricción sale del plan, contrato o prueba del espacio (HU-48-T01).
 *
 * El API se prueba por HTTP con el controlador real, el `ModuloActivoGuard`
 * global real y `ModulosActivosService` contra PostgreSQL, en un esquema
 * `qa_sig205_<uuid>` que se elimina al terminar. Los servicios del módulo son
 * dobles: lo que se mide es si la petición llega a ellos, no qué responden.
 * La sesión la pone un middleware de prueba, en lugar del JWT.
 *
 * Los títulos no nombran ningún CP: el tablero SIG aún no tiene libro de casos.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  INestApplication,
  NotFoundException,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/postgres-js';
import type { NextFunction, Request, Response } from 'express';
import postgres from 'postgres';
import request from 'supertest';

import {
  ModuloActivoGuard,
  REQUIERE_MODULO_KEY,
} from '../../common/guards/modulo-activo.guard';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import {
  programaContextoStorage,
  type ProgramaContexto,
} from '../../common/programa-contexto';
import { DB } from '../../db/tokens';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ComplementosGasesController } from '../configuracion-espacio/complementos-gases.controller';
import { ComplementosGasesService } from '../configuracion-espacio/complementos-gases.service';
import { ModulosActivosService } from '../configuracion-espacio/modulos-activos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { AnalisisDatosService } from './analisis-datos.service';

dotenv.config({ quiet: true });
const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
if (!process.env.DATABASE_URL)
  console.warn(
    'SIG-205: acceso por API omitido sin DATABASE_URL, no aprobado.',
  );

const RAIZ = join(__dirname, '../../../..');
const FRONTEND = join(RAIZ, 'frontend');
const hayFrontend = existsSync(join(FRONTEND, 'node_modules/next/server.js'));
// OBS-13: el workflow analisis-datos.yml instala el frontend y define
// QA_EXIGIR_FRONTEND; ahí, si falta, la suite falla en vez de omitir el proxy.
if (process.env.QA_EXIGIR_FRONTEND && !hayFrontend)
  throw new Error(
    'SIG-205: QA_EXIGIR_FRONTEND está definido pero falta frontend/node_modules; el bloque proxy.ts no puede omitirse.',
  );
const describeFrontend = hayFrontend ? describe : describe.skip;
if (!hayFrontend)
  console.warn(
    'SIG-205: proxy del frontend omitido sin frontend/node_modules, no aprobado.',
  );

const MODULO = 'analisis_datos';
const BASE = '/monitoreo/analisis-datos';

/** Cada ruta del controlador, leída de sus decoradores: una nueva entra sola. */
function rutasDelControlador(): {
  metodo: string;
  ruta: string;
  handler: string;
}[] {
  const proto = AnalisisDatosController.prototype as unknown as Record<
    string,
    unknown
  >;
  return Object.getOwnPropertyNames(proto)
    .filter(
      (n) =>
        n !== 'constructor' &&
        Reflect.getMetadata(PATH_METADATA, proto[n] as object) !== undefined,
    )
    .map((n) => {
      const ruta = Reflect.getMetadata(
        PATH_METADATA,
        proto[n] as object,
      ) as string;
      const metodo =
        RequestMethod[
          Reflect.getMetadata(METHOD_METADATA, proto[n] as object) as number
        ].toLowerCase();
      // Un uuid sirve para :id (ParseUUIDPipe) y para :gas.
      return {
        metodo,
        ruta: `${BASE}/${ruta.replace(/:\w+/g, randomUUID())}`,
        handler: n,
      };
    });
}

describe('QA · SIG-205 el controlador de gases no deja ninguna ruta sin el módulo', () => {
  const reflector = new Reflector();
  const proto = AnalisisDatosController.prototype as unknown as Record<
    string,
    () => void
  >;
  const rutas = rutasDelControlador();

  it('encuentra las rutas del controlador', () => {
    expect(rutas.length).toBeGreaterThanOrEqual(19);
  });

  it.each(rutas.map((r) => [r.handler, r]))(
    '%s exige analisis_datos y no es pública',
    (_n, r) => {
      const handler = proto[r.handler];
      expect(
        reflector.getAllAndOverride(REQUIERE_MODULO_KEY, [
          handler,
          AnalisisDatosController,
        ]),
      ).toEqual([MODULO]);
      expect(
        reflector.getAllAndOverride(IS_PUBLIC_KEY, [
          handler,
          AnalisisDatosController,
        ]),
      ).toBeFalsy();
    },
  );

  it('el guard y el contexto de programa son globales en app.module', () => {
    const app = readFileSync(join(__dirname, '../../app.module.ts'), 'utf8');
    expect(app).toMatch(
      /provide:\s*APP_GUARD,\s*useClass:\s*ModuloActivoGuard/,
    );
    expect(app).toMatch(
      /apply\(ProgramaContextoMiddleware\)\.forRoutes\('\*'\)/,
    );
  });
});

describe('QA · SIG-205 el servicio usa el espacio de la petición, no CV fijo', () => {
  // HT-09: el reporte y el asistente viven en su carpeta; el título del caso
  // sigue siendo el nombre del archivo.
  const rutas: Record<string, string> = {
    'analisis-datos.service.ts': 'analisis-datos.service.ts',
    'analisis-datos-reporte.service.ts':
      'reporte/analisis-datos-reporte.service.ts',
    'analisis-datos-asistente.service.ts':
      'asistente/analisis-datos-asistente.service.ts',
    'analisis-datos.controller.ts': 'analisis-datos.controller.ts',
  };
  const fuentes = Object.keys(rutas);

  it.each(fuentes)(
    "%s no contiene el código 'CV' ni codigoProgramaEfectivo",
    (archivo) => {
      const codigo = readFileSync(join(__dirname, rutas[archivo]), 'utf8');
      expect(codigo).not.toMatch(/['"`]CV['"`]/);
      expect(codigo).not.toMatch(/codigoProgramaEfectivo/);
    },
  );

  it('programaId() devuelve el programa de la petición', async () => {
    const svc = new AnalisisDatosService({} as never);
    const minsur: ProgramaContexto = {
      id: randomUUID(),
      codigo: 'MINSUR',
      esDemo: false,
      plantillaCodigo: null,
    };
    await expect(
      programaContextoStorage.run(minsur, () => svc.programaId()),
    ).resolves.toBe(minsur.id);
  });

  it('sin espacio en la petición responde 404 en vez de caer a CV', async () => {
    const svc = new AnalisisDatosService({} as never);
    await expect(
      programaContextoStorage.run(null, () => svc.programaId()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describeBase(
  'QA · SIG-205 acceso por API a espacios habilitados y no habilitados',
  () => {
    const esquema = `qa_sig205_${randomUUID().replace(/-/g, '')}`;
    let admin: ReturnType<typeof postgres>;
    let cx: ReturnType<typeof postgres>;
    let app: INestApplication;
    let modulosActivos: ModulosActivosService;

    // Los tres espacios reales: solo MINSUR tiene el módulo; CV lo tiene
    // apagado y SM ni siquiera tiene fila.
    const espacios: Record<string, ProgramaContexto> = {
      MINSUR: {
        id: randomUUID(),
        codigo: 'MINSUR',
        esDemo: false,
        plantillaCodigo: null,
      },
      CV: {
        id: randomUUID(),
        codigo: 'CV',
        esDemo: false,
        plantillaCodigo: null,
      },
      SM: {
        id: randomUUID(),
        codigo: 'SM',
        esDemo: false,
        plantillaCodigo: null,
      },
    };
    const rolMonitorista = randomUUID();
    const rutaComplemento = (codigo: string) =>
      `/configuracion-espacio/${codigo}/complementos/gases`;
    const llamadas: string[] = [];

    /** Doble de los servicios: registra la llamada y devuelve algo servible. */
    const doble = () =>
      new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (typeof prop !== 'string' || prop === 'then') return undefined;
            return () => {
              llamadas.push(prop);
              if (prop === 'generarPdf')
                return Promise.resolve({
                  buffer: Buffer.from('%PDF'),
                  nombreArchivo: 'qa.pdf',
                });
              if (prop === 'descargarOriginal')
                return Promise.resolve({
                  contenido: Buffer.from('original de prueba'),
                  nombreArchivo: 'original.csv',
                  tipoMime: 'text/csv',
                  sha256: 'a'.repeat(64),
                });
              return Promise.resolve({});
            };
          },
        },
      );

    /** Sesión de prueba: `X-QA-Espacio` y `X-QA-Rol` hacen de JWT. */
    function sesion(req: Request, _res: Response, next: NextFunction) {
      const ctx = espacios[String(req.headers['x-qa-espacio'] ?? '')] ?? null;
      const r = req as unknown as Record<string, unknown>;
      r.programa = ctx;
      r.user = {
        sub: randomUUID(),
        rolNombre: String(req.headers['x-qa-rol'] ?? 'administrador'),
      };
      programaContextoStorage.run(ctx, next);
    }

    const pedir = (
      metodo: string,
      ruta: string,
      espacio: string,
      rol = 'administrador',
    ) =>
      (
        request(app.getHttpServer()) as unknown as Record<
          string,
          (r: string) => request.Test
        >
      )
        [metodo](ruta)
        .set('X-QA-Espacio', espacio)
        .set('X-QA-Rol', rol);

    beforeAll(async () => {
      admin = postgres(process.env.DATABASE_URL!, { max: 1 });
      await admin`CREATE SCHEMA ${admin(esquema)}`;
      cx = postgres(process.env.DATABASE_URL!, {
        max: 4,
        connection: { search_path: esquema },
      });
      await cx.unsafe(`
      CREATE TABLE organizaciones (id uuid PRIMARY KEY, plan text NOT NULL);
      CREATE TABLE programas (id uuid PRIMARY KEY, tenant_id uuid NOT NULL, codigo text NOT NULL UNIQUE);
      CREATE TABLE complementos_gases (programa_id uuid PRIMARY KEY, tenant_id uuid NOT NULL,
        contratado_en timestamptz, prueba_hasta timestamptz);
      CREATE TABLE programa_modulos (programa_id uuid, modulo_clave varchar(60), activo boolean NOT NULL DEFAULT false,
        PRIMARY KEY (programa_id, modulo_clave));
      CREATE TABLE roles (id uuid PRIMARY KEY, nombre varchar(60));
      CREATE TABLE programa_rol_modulos (programa_id uuid, rol_id uuid, modulo_clave varchar(60), visible boolean NOT NULL DEFAULT true,
        PRIMARY KEY (programa_id, rol_id, modulo_clave));
      CREATE TABLE usuarios (id uuid PRIMARY KEY, hibrido boolean NOT NULL DEFAULT false, hibrido_expira_en timestamptz);`);
      await cx.unsafe(
        readFileSync(
          join(
            __dirname,
            '../../../drizzle/0151_cancelacion_complemento_gases.sql',
          ),
          'utf8',
        ),
      );
      for (const espacio of Object.values(espacios)) {
        await cx`INSERT INTO organizaciones VALUES (${espacio.id}, 'qa-sin-gases')`;
        await cx`INSERT INTO programas VALUES (${espacio.id}, ${espacio.id}, ${espacio.codigo})`;
      }
      await cx`INSERT INTO complementos_gases VALUES (${espacios.MINSUR.id}, ${espacios.MINSUR.id}, now(), null)`;
      await cx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
      VALUES (${espacios.MINSUR.id}, ${MODULO}, true), (${espacios.CV.id}, ${MODULO}, false)`;
      await cx`INSERT INTO roles (id, nombre) VALUES (${rolMonitorista}, 'monitorista')`;
      await cx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
      VALUES (${espacios.MINSUR.id}, ${rolMonitorista}, ${MODULO}, false)`;

      const pasa = { canActivate: () => true };
      const ref = await Test.createTestingModule({
        controllers: [AnalisisDatosController, ComplementosGasesController],
        providers: [
          { provide: AnalisisDatosService, useValue: doble() },
          { provide: AnalisisDatosAsistenteService, useValue: doble() },
          { provide: AnalisisDatosReporteService, useValue: doble() },
          { provide: DB, useValue: drizzle(cx) },
          ModulosActivosService,
          ComplementosGasesService,
          { provide: APP_GUARD, useClass: ModuloActivoGuard },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue(pasa)
        .overrideGuard(PermisosGuard)
        .useValue(pasa)
        .compile();
      app = ref.createNestApplication({ logger: false });
      app.use(sesion);
      app.useGlobalPipes(
        new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
      );
      await app.init();
      modulosActivos = app.get(ModulosActivosService);
    });
    beforeEach(() => {
      llamadas.length = 0;
      modulosActivos?.invalidar();
    });
    afterAll(async () => {
      try {
        if (app) await app.close();
        if (cx) await cx.end();
      } finally {
        if (admin) {
          try {
            await admin`DROP SCHEMA IF EXISTS ${admin(esquema)} CASCADE`;
            const [resto] =
              await admin`SELECT COUNT(*)::int AS n FROM pg_namespace WHERE nspname = ${esquema}`;
            expect(resto.n).toBe(0);
          } finally {
            await admin.end();
          }
        }
      }
    });

    const rutas = rutasDelControlador();

    describe.each(['CV', 'SM'])('espacio %s, sin el módulo', (espacio) => {
      it.each(
        rutas.map((r) => [
          `${r.metodo.toUpperCase()} ${r.ruta.replace(/[0-9a-f-]{36}/, ':param')}`,
          r,
        ]),
      )('%s responde 403 y no llega al servicio', async (_n, r) => {
        const res = await pedir(r.metodo, r.ruta, espacio);
        expect(res.status).toBe(403);
        expect((res.body as Record<string, unknown>).moduloInactivo).toEqual([
          MODULO,
        ]);
        expect((res.body as Record<string, unknown>).message).toBe(
          `El módulo ${MODULO} no está activo en ${espacio}.`,
        );
        expect(llamadas).toEqual([]);
      });
    });

    describe('espacio MINSUR, con el módulo', () => {
      it.each(
        rutas.map((r) => [
          `${r.metodo.toUpperCase()} ${r.ruta.replace(/[0-9a-f-]{36}/, ':param')}`,
          r,
        ]),
      )('%s no responde 403', async (_n, r) => {
        const res = await pedir(r.metodo, r.ruta, 'MINSUR');
        expect(res.status).not.toBe(403);
      });

      it('GET resumen llega al servicio y responde 200', async () => {
        const res = await pedir('get', `${BASE}/resumen`, 'MINSUR');
        expect(res.status).toBe(200);
        expect(llamadas).toEqual(['resumen']);
      });
    });

    it('el owner tampoco entra a un espacio sin el módulo', async () => {
      const res = await pedir('post', `${BASE}/importar`, 'CV', 'owner');
      expect(res.status).toBe(403);
      expect((res.body as Record<string, unknown>).moduloInactivo).toEqual([
        MODULO,
      ]);
    });

    it('un rol con el módulo oculto en MINSUR recibe 403, no solo pierde el menú', async () => {
      const res = await pedir(
        'get',
        `${BASE}/resumen`,
        'MINSUR',
        'monitorista',
      );
      expect(res.status).toBe(403);
      expect((res.body as Record<string, unknown>).moduloNoPermitido).toEqual([
        MODULO,
      ]);
      expect(llamadas).toEqual([]);
    });

    it('ignora el interruptor manual aun cuando está encendido', async () => {
      const cv = espacios.CV.id;
      try {
        await cx`UPDATE programa_modulos SET activo = true WHERE programa_id = ${cv} AND modulo_clave = ${MODULO}`;
        await pedir('get', BASE + '/resumen', 'CV').expect(403);
      } finally {
        await cx`UPDATE programa_modulos SET activo = false WHERE programa_id = ${cv} AND modulo_clave = ${MODULO}`;
      }
    });

    it.each([14, 30])(
      'habilita una única prueba de %i días, la vence y permite contratar',
      async (dias) => {
        const ruta = rutaComplemento('CV');
        try {
          await pedir('post', ruta + '/prueba', 'CV')
            .send({ dias })
            .expect(403);
          await pedir('post', ruta + '/prueba', 'CV', 'owner')
            .send({ dias: 15 })
            .expect(400);
          const antes = Date.now();
          const { body } = await pedir('post', ruta + '/prueba', 'CV', 'owner')
            .send({ dias })
            .expect(201);
          const expiracion = Date.parse(body.pruebaHasta);
          const duracion = dias * 24 * 60 * 60 * 1000;
          expect(expiracion).toBeGreaterThanOrEqual(antes + duracion - 1);
          expect(expiracion).toBeLessThanOrEqual(Date.now() + duracion);
          await pedir('get', BASE + '/resumen', 'CV').expect(200);
          await pedir('get', BASE + '/resumen', 'SM').expect(403);
          const consulta = await pedir('get', ruta, 'CV', 'owner').expect(200);
          expect(consulta.body.pruebaVigente).toBe(true);

          await cx`UPDATE complementos_gases SET prueba_hasta = now() - interval '1 second'
          WHERE programa_id = ${espacios.CV.id}`;
          await pedir('get', BASE + '/resumen', 'CV').expect(403);
          await pedir('post', ruta + '/prueba', 'CV', 'owner')
            .send({ dias })
            .expect(409);

          const contrato = await pedir(
            'post',
            ruta + '/contratar',
            'CV',
            'owner',
          ).expect(201);
          const reintento = await pedir(
            'post',
            ruta + '/contratar',
            'CV',
            'owner',
          ).expect(201);
          expect(reintento.body.contratadoEn).toBe(contrato.body.contratadoEn);
          await pedir('get', BASE + '/resumen', 'CV').expect(200);
        } finally {
          await cx`DELETE FROM complementos_gases WHERE programa_id = ${espacios.CV.id}`;
        }
      },
    );

    it.each(['contratar', 'prueba'])(
      'deja consulta y descarga disponibles después de cancelar tras %s',
      async (operacion) => {
        const ruta = rutaComplemento('CV');
        try {
          await pedir('post', ruta + '/cancelar', 'CV', 'owner').expect(409);
          await pedir('post', ruta + '/' + operacion, 'CV', 'owner')
            .send(operacion === 'prueba' ? { dias: 14 } : {})
            .expect(201);
          await pedir('post', ruta + '/cancelar', 'CV').expect(403);
          const baja = await pedir(
            'post',
            ruta + '/cancelar',
            'CV',
            'owner',
          ).expect(201);
          const reintento = await pedir(
            'post',
            ruta + '/cancelar',
            'CV',
            'owner',
          ).expect(201);
          expect(reintento.body.canceladoEn).toBe(baja.body.canceladoEn);
          const estado = await pedir('get', ruta, 'CV', 'owner').expect(200);
          expect(estado.body).toMatchObject({
            acceso: 'solo_lectura',
            pruebaVigente: false,
          });

          await pedir('get', BASE + '/resumen', 'CV').expect(200);
          await pedir('get', BASE + '/reporte', 'CV')
            .expect(200)
            .expect('Content-Disposition', /attachment.*qa\.pdf/);
          await pedir(
            'get',
            BASE + '/importaciones/' + randomUUID() + '/original',
            'CV',
          )
            .expect(200)
            .expect('Content-Disposition', /attachment.*original\.csv/);
          llamadas.length = 0;
          for (const { metodo, ruta: endpoint } of rutasDelControlador().filter(
            (r) => r.metodo !== 'get',
          )) {
            await pedir(metodo, endpoint, 'CV', 'owner').expect(403);
          }
          expect(llamadas).toEqual([]);
          await pedir('get', BASE + '/resumen', 'SM').expect(403);

          await pedir('post', ruta + '/prueba', 'CV', 'owner')
            .send({ dias: 30 })
            .expect(409);
          await pedir('post', ruta + '/contratar', 'CV', 'owner').expect(201);
          const reactivado = await pedir('get', ruta, 'CV', 'owner').expect(
            200,
          );
          expect(reactivado.body).toMatchObject({
            acceso: 'completo',
            canceladoEn: null,
          });
          // Sin adjuntar archivos el controlador responde 400: el guard ya dejó pasar.
          await pedir('post', BASE + '/importar', 'CV', 'owner').expect(400);
        } finally {
          await cx`DELETE FROM complementos_gases WHERE programa_id = ${espacios.CV.id}`;
        }
      },
    );

    it('habilita gases al cambiar a un plan que incluye el módulo', async () => {
      const previo = process.env.PLANES_CON_GASES;
      process.env.PLANES_CON_GASES = 'qa-con-gases';
      try {
        await pedir(
          'post',
          rutaComplemento('SM') + '/contratar',
          'SM',
          'owner',
        ).expect(201);
        await cx`UPDATE organizaciones SET plan = 'qa-con-gases' WHERE id = ${espacios.SM.id}`;
        await pedir(
          'post',
          rutaComplemento('SM') + '/cancelar',
          'SM',
          'owner',
        ).expect(201);
        const estado = await pedir(
          'get',
          rutaComplemento('SM'),
          'SM',
          'owner',
        ).expect(200);
        expect(estado.body).toMatchObject({
          incluidoEnPlan: true,
          acceso: 'completo',
        });
        await pedir('get', BASE + '/resumen', 'SM').expect(200);
        await pedir('post', rutaComplemento('SM') + '/prueba', 'SM', 'owner')
          .send({ dias: 14 })
          .expect(409);
        await pedir('get', BASE + '/resumen', 'CV').expect(403);
      } finally {
        await cx`DELETE FROM complementos_gases WHERE programa_id = ${espacios.SM.id}`;
        if (previo === undefined) delete process.env.PLANES_CON_GASES;
        else process.env.PLANES_CON_GASES = previo;
        await cx`UPDATE organizaciones SET plan = 'qa-sin-gases' WHERE id = ${espacios.SM.id}`;
      }
    });

    it('sin espacio en la petición responde 403 antes del servicio', async () => {
      const res = await pedir('get', BASE + '/resumen', 'NINGUNO');
      expect(res.status).toBe(403);
      expect(llamadas).toEqual([]);
    });
  },
);

describeFrontend(
  'QA · SIG-205 la página del frontend también restringe (proxy.ts)',
  () => {
    type Proxy = (req: unknown) => Promise<Response & { headers: Headers }>;
    let NextRequest: new (
      url: string,
      init?: { headers?: Record<string, string> },
    ) => unknown;
    let proxy: Proxy;
    let moduloDeRuta: (p: string) => string | null;

    // En `beforeAll` y no en el cuerpo del describe: Jest ejecuta el cuerpo
    // de un `describe.skip` igual, y en el CI, sin frontend/node_modules, el
    // require de next/server tumbaba la suite entera.
    beforeAll(() => {
      /* eslint-disable @typescript-eslint/no-require-imports */
      ({ NextRequest } = require(
        join(FRONTEND, 'node_modules/next/server'),
      ) as {
        NextRequest: typeof NextRequest;
      });
      ({ proxy } = require(join(FRONTEND, 'proxy')) as { proxy: Proxy });
      ({ moduloDeRuta } = require(join(FRONTEND, 'lib/modulos-rutas')) as {
        moduloDeRuta: typeof moduloDeRuta;
      });
      /* eslint-enable @typescript-eslint/no-require-imports */
    });

    /** Lo que devuelve GET /configuracion-espacio/:codigo/navegacion por espacio. */
    const navegacion: Record<string, string[]> = {
      MINSUR: ['inicio', 'campo', MODULO],
      CV: ['inicio', 'campo', 'base_datos'],
      SM: ['inicio', 'campo'],
    };
    const fetchOriginal = global.fetch;
    let pedidos: { url: string; programa: string | null }[] = [];

    beforeEach(() => {
      pedidos = [];
      global.fetch = jest.fn((url: string | URL, init?: RequestInit) => {
        const codigo = decodeURIComponent(
          /configuracion-espacio\/([^/]+)\/navegacion/.exec(String(url))![1],
        );
        pedidos.push({
          url: String(url),
          programa: new Headers(init?.headers).get('X-Programa'),
        });
        return Promise.resolve(
          new Response(
            JSON.stringify({
              modulos: (navegacion[codigo] ?? []).map((clave) => ({ clave })),
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }) as typeof fetch;
    });
    afterAll(() => {
      global.fetch = fetchOriginal;
    });

    /** JWT sin firmar: el proxy solo lo decodifica; la firma la comprueba el backend. */
    const token = (rolNombre: string) => {
      const b64 = (o: object) =>
        Buffer.from(JSON.stringify(o)).toString('base64url');
      return `${b64({ alg: 'none' })}.${b64({ sub: randomUUID(), rolNombre, programaCodigo: 'MINSUR' })}.x`;
    };
    const abrir = (ruta: string, conSesion = true) =>
      proxy(
        new NextRequest(`http://localhost:3000${ruta}`, {
          headers: conSesion
            ? { cookie: `sigma_token=${token('administrador')}` }
            : {},
        }),
      );
    const reescritaA = (res: { headers: Headers }) =>
      res.headers.get('x-middleware-rewrite');

    it('la ruta /analisis-datos es del módulo analisis_datos', () => {
      expect(moduloDeRuta('/espacios/CV/analisis-datos')).toBe(MODULO);
    });

    it.each(['CV', 'SM'])(
      '/espacios/%s/analisis-datos se reescribe a la página 404',
      async (codigo) => {
        const res = await abrir(`/espacios/${codigo}/analisis-datos`);
        expect(reescritaA(res)).toMatch(/\/_modulo-no-disponible$/);
        expect(pedidos).toHaveLength(1);
        expect(pedidos[0].url).toContain(
          `/configuracion-espacio/${codigo}/navegacion`,
        );
        expect(pedidos[0].programa).toBe(codigo);
      },
    );

    it('/espacios/MINSUR/analisis-datos sirve la página', async () => {
      const res = await abrir('/espacios/MINSUR/analisis-datos');
      expect(reescritaA(res)).toBeNull();
      expect(res.headers.get('x-middleware-next')).toBe('1');
    });

    it.each(['red', '500', 'respuesta inválida'])(
      'no abre gases si falla la comprobación de módulos: %s',
      async (fallo) => {
        global.fetch = jest.fn(() =>
          fallo === 'red'
            ? Promise.reject(new Error('Sin conexión'))
            : Promise.resolve(
                new Response(fallo === '500' ? '{}' : '{"modulos":null}', {
                  status: fallo === '500' ? 500 : 200,
                }),
              ),
        ) as typeof fetch;
        const res = await abrir('/espacios/MINSUR/analisis-datos');
        expect(res.status).toBe(503);
        expect(res.headers.get('x-middleware-next')).toBeNull();
        expect(res.headers.get('Cache-Control')).toBe('no-store');
      },
    );

    // OBS-53: el 503 es una página con el aspecto de SIGMA y dos salidas.
    type RespuestaHtml = {
      status: number;
      headers: { get(nombre: string): string | null };
      text(): Promise<string>;
    };
    const abrirHtml = async (ruta: string) =>
      (await abrir(ruta)) as unknown as RespuestaHtml;

    it('el 503 es una página HTML con Reintentar y Volver al inicio', async () => {
      global.fetch = jest.fn(() =>
        Promise.reject(new Error('Sin conexión')),
      ) as typeof fetch;
      const res = await abrirHtml('/espacios/MINSUR/analisis-datos');
      expect(res.status).toBe(503);
      expect(res.headers.get('Content-Type')).toContain('text/html');
      const html = await res.text();
      expect(html).toContain('SIGMA');
      expect(html).toContain(
        'href="/espacios/MINSUR/analisis-datos">Reintentar',
      );
      expect(html).toContain('href="/espacios/MINSUR/inicio">Volver al inicio');
      expect(html).not.toContain('<script');
    });

    it('la página de error escapa el HTML de sus textos', () => {
      type Opciones = {
        codigo: number;
        titulo: string;
        mensaje: string;
        acciones: { texto: string; href: string }[];
      };
      /* eslint-disable-next-line @typescript-eslint/no-require-imports */
      const { paginaError } = require(join(FRONTEND, 'lib/pagina-error')) as {
        paginaError: (o: Opciones) => string;
      };
      const html = paginaError({
        codigo: 503,
        titulo: '<b>t</b>',
        mensaje: 'a & "b"',
        acciones: [{ texto: '<i>x</i>', href: '/e/"><script>1</script>' }],
      });
      expect(html).toContain('&lt;b&gt;t&lt;/b&gt;');
      expect(html).toContain('a &amp; &quot;b&quot;');
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<i>x</i>');
    });

    it('el 503 no inyecta como HTML el código del espacio de la URL', async () => {
      global.fetch = jest.fn(() =>
        Promise.reject(new Error('Sin conexión')),
      ) as typeof fetch;
      const res = await abrirHtml(
        '/espacios/%3Cimg%20src%3Dx%20onerror%3D1%3E/analisis-datos',
      );
      expect(res.status).toBe(503);
      const html = await res.text();
      expect(html).not.toContain('<img');
      expect(html).not.toContain('onerror=1>');
    });

    it('sin sesión redirige a /login antes de mirar el módulo', async () => {
      const res = await abrir('/espacios/MINSUR/analisis-datos', false);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain(
        '/login?next=%2Fespacios%2FMINSUR%2Fanalisis-datos',
      );
      expect(pedidos).toHaveLength(0);
    });
  },
);
