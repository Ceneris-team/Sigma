import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import {
  Controller,
  Body,
  Param,
  Inject,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
  UnauthorizedException,
  type INestApplication,
  type ExecutionContext,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { diskStorage } from 'multer';
import { FileInterceptor } from './multipart-seguro';
import { ArchivosJsonInterceptor } from './archivos-json.interceptor';
import { AlmacenamientoController } from './almacenamiento.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { Request } from 'express';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AlmacenamientoService } from './almacenamiento.service';
import { AntivirusService } from './antivirus.service';
import { CUOTAS_DEFECTO, MIB } from './cuotas';
import { MonitoreoService } from '../monitoreo/monitoreo.service';

const url = process.env.DATABASE_URL;
const conBase =
  !!url &&
  ['localhost', '127.0.0.1', 'postgres'].includes(new URL(url).hostname);

@Controller('ss31-prueba')
@UseGuards(JwtAuthGuard)
class EntradaPrueba {
  constructor(
    @Inject(MonitoreoService) private readonly monitoreo: MonitoreoService,
  ) {}

  @Post('fotos/:id')
  @UseInterceptors(
    FileInterceptor('foto', {
      storage: diskStorage({
        destination: (_req, _file, cb) =>
          cb(null, join(process.cwd(), 'uploads/monitoreo-fotos')),
        filename: (_req, _file, cb) => cb(null, `${randomUUID()}.png`),
      }),
    }),
  )
  foto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('fotoNombre') nombre: string,
  ) {
    return this.monitoreo.adjuntarFotoFicha(id, file, null, nombre);
  }

  @Post('firma')
  firma(@Body('imagen') imagen: string) {
    return { recibida: !!imagen };
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: MIB },
      storage: diskStorage({
        destination: (_req, _file, cb) =>
          cb(null, join(process.cwd(), 'uploads/sustentos')),
        filename: (_req, _file, cb) => cb(null, `${randomUUID()}.pdf`),
      }),
    }),
  )
  guardar(@UploadedFile() file: Express.Multer.File) {
    return { url: `/uploads/sustentos/${file.filename}`, bytes: file.size };
  }
}

// Solo ejecuta fixtures en PostgreSQL local o el servicio de CI, nunca en una URL remota.
(conBase ? describe : describe.skip)(
  'SS-31: SQL real, cupos concurrentes, cuarentena y consumo aislado',
  () => {
    const a = 'a1000000-0000-4000-8000-000000000001',
      b = 'b1000000-0000-4000-8000-000000000002';
    const ns = `ss31_${process.pid}_${Date.now()}`;
    const rol = `${ns}_app`;
    const cwd = process.cwd();
    let carpeta: string;
    let client: ReturnType<typeof postgres>, otro: ReturnType<typeof postgres>;
    let service: AlmacenamientoService, paralelo: AlmacenamientoService;
    let app: INestApplication<import('node:http').Server>;
    let escanear: jest.Mock;
    const dentro = <T>(id: string, tarea: () => T) =>
      programaContextoStorage.run(
        {
          id,
          codigo: id === a ? 'A' : 'B',
          esDemo: false,
          plantillaCodigo: null,
        },
        tarea,
      );
    beforeAll(async () => {
      client = postgres(url!, {
        max: 2,
        onnotice: () => {},
        connection: { search_path: ns },
      });
      otro = postgres(url!, {
        max: 1,
        onnotice: () => {},
        connection: { search_path: ns },
      });
      await client.unsafe(`CREATE SCHEMA "${ns}"`);
      await client.unsafe(`
      CREATE TABLE organizaciones(id uuid PRIMARY KEY,nombre text,configuracion jsonb DEFAULT '{}',updated_at timestamptz);
      CREATE TABLE programas(id uuid,tenant_id uuid,imagen_url text);
      CREATE TABLE fichas_monitoreo(id uuid PRIMARY KEY,proyecto_id uuid,fecha_campo date);
      CREATE TABLE ficha_fotos(
        tenant_id uuid,
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        ficha_id uuid REFERENCES fichas_monitoreo(id),proyecto_id uuid,fecha_campo date,
        foto_url text,foto_nombre varchar(255),orden smallint,incluir_informe boolean,
        subido_por uuid,created_at timestamptz DEFAULT now()
      );
      CREATE TABLE usuarios(id uuid,firma_imagen_url text);
      CREATE TABLE usuario_programa_rol(usuario_id uuid,programa_id uuid);
      CREATE TABLE retencion_recursos_vivos(programa_id uuid,urls text[]);
      CREATE TABLE retencion_archivos_pendientes(tenant_id uuid,url text,estado text);
      CREATE TABLE gas_archivos_originales(tenant_id uuid,contenido bytea);
      CREATE TABLE ausencias(tenant_id uuid,documento_respaldo_url text);
      CREATE TABLE personal_habilitaciones(tenant_id uuid,archivo_pdf_url text);
      CREATE TABLE auditoria_acciones(usuario_id uuid,accion text,tabla_afectada text,registro_id uuid,datos_antes jsonb,datos_despues jsonb);
    `);
      await client.unsafe(
        await readFile(
          join(cwd, 'drizzle/0149_ss31_cuotas_seguridad_archivos.sql'),
          'utf8',
        ),
      );
      await client.unsafe(
        await readFile(join(cwd, 'drizzle/0153_ss31_reservas.sql'), 'utf8'),
      );
      await client.unsafe(
        `CREATE ROLE "${rol}" NOLOGIN; GRANT USAGE ON SCHEMA "${ns}" TO "${rol}"; GRANT SELECT,INSERT ON almacenamiento_subidas TO "${rol}"`,
      );
      carpeta = await mkdtemp(join(tmpdir(), 'sigma-ss31-'));
      process.chdir(carpeta);
      await mkdir(join(carpeta, 'uploads/sustentos'), { recursive: true });
      escanear = jest.fn().mockResolvedValue('limpio');
      const antivirus = { escanear } as unknown as AntivirusService;
      service = new AlmacenamientoService(
        drizzle(client) as unknown as ParametersConstructor,
        antivirus,
      );
      paralelo = new AlmacenamientoService(
        drizzle(otro) as unknown as ParametersConstructor,
        antivirus,
      );
      const monitoreo = Object.create(
        MonitoreoService.prototype,
      ) as MonitoreoService;
      Object.defineProperty(monitoreo, 'db', { value: drizzle(client) });
      const modulo = await Test.createTestingModule({
        controllers: [EntradaPrueba, AlmacenamientoController],
        providers: [
          { provide: AlmacenamientoService, useValue: service },
          { provide: MonitoreoService, useValue: monitoreo },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate(contexto: ExecutionContext) {
            const req = contexto
              .switchToHttp()
              .getRequest<Request & { user: unknown }>();
            if (!req.headers['x-test-rol']) throw new UnauthorizedException();
            req.user = {
              sub: b,
              programaId: a,
              rolNombre: req.headers['x-test-rol'],
            };
            return true;
          },
        })
        .compile();
      app = modulo.createNestApplication();
      app.use((_req: Request, _res: unknown, next: () => void) =>
        dentro(a, next),
      );
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      app.useGlobalInterceptors(new ArchivosJsonInterceptor(service));
      await app.init();
    }, 30000);
    type ParametersConstructor = ConstructorParameters<
      typeof AlmacenamientoService
    >[0];

    it('RLS real: otro tenant no puede leer ni insertar metadatos ajenos', async () => {
      await client`INSERT INTO almacenamiento_subidas(tenant_id,url,estado,tamano_bytes,sha256)
        VALUES(${a},'/uploads/a.pdf','limpio',1,${'a'.repeat(64)}),(${b},'/uploads/b.pdf','limpio',2,${'b'.repeat(64)})`;
      await client.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL ROLE "${rol}"`);
        await tx`SELECT set_config('app.tenant_id',${a},true)`;
        const visibles = await tx`SELECT tenant_id FROM almacenamiento_subidas`;
        expect(visibles).toHaveLength(1);
        expect(visibles[0].tenant_id).toBe(a);
      });
      await expect(
        client.begin(async (tx) => {
          await tx.unsafe(`SET LOCAL ROLE "${rol}"`);
          await tx`SELECT set_config('app.tenant_id',${a},true)`;
          await tx`INSERT INTO almacenamiento_subidas(tenant_id,url,estado,tamano_bytes,sha256) VALUES(${b},'/uploads/forjado.pdf','limpio',3,${'c'.repeat(64)})`;
        }),
      ).rejects.toMatchObject({ code: '42501' });
    });
    it('HTTP: las firmas en JSON pasan por el mismo análisis', async () => {
      const imagen = `data:image/png;base64,${Buffer.from('firma simulada').toString('base64')}`;
      await request(app.getHttpServer())
        .post('/ss31-prueba/firma')
        .set('x-test-rol', 'owner')
        .send({ imagen })
        .expect(201);
      expect(escanear).toHaveBeenCalledWith(Buffer.from('firma simulada'));
      escanear.mockResolvedValueOnce('infectado');
      await request(app.getHttpServer())
        .post('/ss31-prueba/firma')
        .set('x-test-rol', 'owner')
        .send({ imagen })
        .expect(422);
    });
    it.each(['json', 'form'])(
      'escanea firmas con espacios en %s',
      async (tipo) => {
        escanear.mockResolvedValueOnce('infectado');
        await request(app.getHttpServer())
          .post('/ss31-prueba/firma')
          .set('x-test-rol', 'owner')
          .type(tipo)
          .send({ imagen: ' data:image/png;base64,YWJj ' })
          .expect(422);
        expect(escanear).toHaveBeenCalledWith(Buffer.from('abc'));
      },
    );
    it('informa el límite real del formulario en español', async () => {
      const r = await request(app.getHttpServer())
        .post('/ss31-prueba')
        .set('x-test-rol', 'owner')
        .attach('archivo', Buffer.alloc(MIB + 1), 'grande.pdf')
        .expect(413);
      expect(r.text).toContain('1 MiB');
    });
    beforeEach(async () => {
      escanear.mockReset().mockResolvedValue('limpio');
      await client.unsafe(
        'TRUNCATE organizaciones,almacenamiento_subidas,programas,retencion_recursos_vivos,gas_archivos_originales,auditoria_acciones,fichas_monitoreo CASCADE',
      );
      await client`INSERT INTO organizaciones(id,nombre) VALUES(${a},'Organización A'),(${b},'Organización B')`;
    });
    afterAll(async () => {
      if (app) await app.close();
      process.chdir(cwd);
      if (client) {
        await client.unsafe(`DROP SCHEMA IF EXISTS "${ns}" CASCADE`);
        await client.unsafe(`DROP ROLE IF EXISTS "${rol}"`);
        await client.end();
      }
      if (otro) await otro.end();
      if (carpeta && carpeta.startsWith(join(tmpdir(), 'sigma-ss31-')))
        await rm(carpeta, { recursive: true, force: true });
    });
    it.each([0, 9])(
      'CP-5033: 30 subidas con %i fotos previas conservan diez y limpian los rechazos',
      async (previas) => {
        const ficha = randomUUID();
        const dir = join(carpeta, 'uploads/monitoreo-fotos');
        await mkdir(dir, { recursive: true });
        const antes = await readdir(dir);
        await client`INSERT INTO fichas_monitoreo VALUES(${ficha},${randomUUID()},current_date)`;
        const subir = (nombre: string) =>
          request(app.getHttpServer())
            .post(`/ss31-prueba/fotos/${ficha}`)
            .set('x-test-rol', 'owner')
            .field('fotoNombre', nombre)
            .attach('foto', Buffer.from('foto'), 'foto.png');
        for (let i = 0; i < previas; i++)
          await subir(`previa-${i}`).expect(201);
        const respuestas = await Promise.all(
          Array.from({ length: 30 }, (_, i) => subir(`nueva-${i}`)),
        );
        expect(respuestas.filter((r) => r.status === 201)).toHaveLength(
          10 - previas,
        );
        const rechazadas = respuestas.filter((r) => r.status === 400);
        expect(rechazadas).toHaveLength(20 + previas);
        expect(
          rechazadas.every((r) => r.text.includes('Máximo 10 fotografías')),
        ).toBe(true);
        const fotos = await client<
          { foto_url: string; orden: number }[]
        >`SELECT foto_url,orden FROM ficha_fotos WHERE ficha_id=${ficha}`;
        expect(fotos).toHaveLength(10);
        expect(new Set(fotos.map((f) => f.orden)).size).toBe(10);
        expect(
          (await readdir(dir)).filter((f) => !antes.includes(f)).sort(),
        ).toEqual(fotos.map((f) => String(f.foto_url).split('/').pop()).sort());
        expect(
          await client`SELECT id FROM almacenamiento_reservas`,
        ).toHaveLength(0);
        expect(
          await client`SELECT id FROM almacenamiento_subidas`,
        ).toHaveLength(10);
        if (previas) {
          await Promise.all([
            subir('previa-0').expect(201),
            subir('previa-0').expect(201),
          ]);
          const finales = await client<
            { foto_nombre: string; orden: number }[]
          >`SELECT foto_nombre,orden FROM ficha_fotos WHERE ficha_id=${ficha}`;
          expect(finales).toHaveLength(10);
          expect(
            finales.filter((f) => f.foto_nombre === 'previa-0'),
          ).toHaveLength(1);
          expect(new Set(finales.map((f) => f.orden)).size).toBe(10);
        }
      },
      60000,
    );
    it('mide archivos heredados, deduplica firmas y no suma originales de otro tenant', async () => {
      await writeFile(
        join(carpeta, 'uploads/sustentos/heredado.pdf'),
        Buffer.alloc(80),
      );
      await client`INSERT INTO retencion_recursos_vivos VALUES(${a},ARRAY['/uploads/sustentos/heredado.pdf','/uploads/sustentos/heredado.pdf'])`;
      await client`INSERT INTO gas_archivos_originales VALUES(${a},${Buffer.alloc(20)}),(${b},${Buffer.alloc(200)})`;
      expect(await dentro(a, () => service.consumo())).toMatchObject({
        tenantId: a,
        usadosBytes: 100,
        discoBytes: 80,
        originalesBytes: 20,
      });
      expect(await dentro(b, () => service.consumo())).toMatchObject({
        tenantId: b,
        usadosBytes: 200,
        discoBytes: 0,
      });
    });
    it('rechaza falta de contexto sin consultar datos de otro cliente', async () => {
      await expect(service.consumo()).rejects.toMatchObject({ status: 403 });
    });
    it('bloquea antes de escanear o invocar el negocio cuando no cabe la subida', async () => {
      await client`UPDATE organizaciones SET configuracion=${JSON.stringify({ archivos: { ...CUOTAS_DEFECTO, cuotaBytes: MIB } })}::jsonb WHERE id=${a}`;
      await client`INSERT INTO gas_archivos_originales VALUES(${a},${Buffer.alloc(MIB)})`;
      const negocio = jest.fn();
      await expect(
        dentro(a, () =>
          service.proteger(
            [{ nombre: 'datos.csv', buffer: Buffer.from('dato') }],
            () => Promise.resolve(),
            negocio,
          ),
        ),
      ).rejects.toMatchObject({ status: 413 });
      expect(negocio).not.toHaveBeenCalled();
      expect(escanear).not.toHaveBeenCalled();
    });
    it('registra solo el archivo limpio persistido; una importación temporal no consume almacenamiento', async () => {
      const file = { path: '' } as Express.Multer.File;
      await dentro(a, () =>
        service.proteger(
          [{ nombre: 'archivo.pdf', buffer: Buffer.alloc(60), file }],
          async () => {
            file.path = join(carpeta, 'uploads/sustentos/limpio.pdf');
            await writeFile(file.path, Buffer.alloc(60));
          },
          () => Promise.resolve({ url: '/uploads/sustentos/limpio.pdf' }),
        ),
      );
      expect(await dentro(a, () => service.consumo())).toMatchObject({
        usadosBytes: 60,
      });
      await dentro(a, () =>
        service.proteger(
          [{ nombre: 'catalogo.xlsx', buffer: Buffer.alloc(40) }],
          () => Promise.resolve(),
          () => Promise.resolve('importado'),
        ),
      );
      expect(await dentro(a, () => service.consumo())).toMatchObject({
        usadosBytes: 60,
      });
    });
    it('confirma la cuarentena aunque responda 422, sin publicar bytes ni procesar el lote', async () => {
      escanear
        .mockResolvedValueOnce('infectado')
        .mockResolvedValueOnce('limpio');
      const negocio = jest.fn(),
        materializar = jest.fn();
      await expect(
        dentro(a, () =>
          service.proteger(
            [
              {
                nombre: '../../ejecutable.pdf',
                buffer: Buffer.from('muestra simulada'),
              },
              { nombre: 'valido.pdf', buffer: Buffer.from('limpio') },
            ],
            materializar,
            negocio,
          ),
        ),
      ).rejects.toMatchObject({ status: 422 });
      expect(negocio).not.toHaveBeenCalled();
      expect(materializar).not.toHaveBeenCalled();
      const [r] =
        await client`SELECT * FROM almacenamiento_subidas WHERE tenant_id=${a}`;
      expect(r.estado).toBe('cuarentena');
      expect(r.url).toBeNull();
      expect(
        await readFile(
          join(carpeta, '.sigma-quarantine', String(r.id)),
          'utf8',
        ),
      ).toBe('muestra simulada');
      expect(await dentro(a, () => service.consumo())).toMatchObject({
        cuarentenaBytes: 16,
        archivosEnCuarentena: 1,
      });
      expect(await dentro(b, () => service.consumo())).toMatchObject({
        cuarentenaBytes: 0,
      });
    });
    it('no materializa ni guarda metadatos si el antivirus falla', async () => {
      escanear.mockRejectedValue(new Error('daemon no disponible'));
      const destino = jest.fn();
      await expect(
        dentro(a, () =>
          service.proteger(
            [{ nombre: 'x.pdf', buffer: Buffer.from('x') }],
            destino,
            () => Promise.resolve('ok'),
          ),
        ),
      ).rejects.toThrow();
      expect(destino).not.toHaveBeenCalled();
      expect(await client`SELECT * FROM almacenamiento_subidas`).toHaveLength(
        0,
      );
    });
    it('elimina el archivo temporal y revierte el registro si falla el negocio', async () => {
      const file = { path: '' } as Express.Multer.File;
      await expect(
        dentro(a, () =>
          service.proteger(
            [{ nombre: 'fallo.pdf', buffer: Buffer.alloc(12), file }],
            async () => {
              file.path = join(carpeta, 'uploads/sustentos/fallo.pdf');
              await writeFile(file.path, Buffer.alloc(12));
            },
            () => Promise.reject(new Error('contenido inválido')),
          ),
        ),
      ).rejects.toThrow('contenido inválido');
      expect(await readdir(join(carpeta, 'uploads/sustentos'))).not.toContain(
        'fallo.pdf',
      );
      expect(await client`SELECT * FROM almacenamiento_subidas`).toHaveLength(
        0,
      );
    });
    it('acepta diez subidas simultáneas y libera sus reservas', async () => {
      await Promise.all(
        Array.from({ length: 10 }, () =>
          dentro(a, () =>
            service.proteger(
              [{ nombre: 'foto', buffer: Buffer.alloc(1024) }],
              () => Promise.resolve(),
              () => Promise.resolve('ok'),
            ),
          ),
        ),
      );
      expect(await client`SELECT * FROM almacenamiento_reservas`).toHaveLength(
        0,
      );
    });
    it('una importación reserva su cupo y permite subidas concurrentes con saldo', async () => {
      let liberar!: () => void, inicio!: () => void;
      const iniciado = new Promise<void>((r) => {
        inicio = r;
      });
      const espera = new Promise<void>((r) => {
        liberar = r;
      });
      await client`UPDATE organizaciones SET configuracion=${JSON.stringify({ archivos: { ...CUOTAS_DEFECTO, cuotaBytes: MIB } })}::jsonb WHERE id=${a}`;
      const primera = dentro(a, () =>
        service.proteger(
          [{ nombre: 'a.pdf', buffer: Buffer.from('a') }],
          () => Promise.resolve(),
          async () => {
            inicio();
            await espera;
            return 'ok';
          },
        ),
      );
      await iniciado;
      try {
        await expect(
          dentro(a, () =>
            paralelo.proteger(
              [{ nombre: 'b.pdf', buffer: Buffer.from('b') }],
              () => Promise.resolve(),
              () => Promise.resolve('ok'),
            ),
          ),
        ).resolves.toBe('ok');
        await expect(
          dentro(a, () =>
            paralelo.proteger(
              [{ nombre: 'lleno.pdf', buffer: Buffer.alloc(MIB) }],
              () => Promise.resolve(),
              () => Promise.resolve('no'),
            ),
          ),
        ).rejects.toMatchObject({ status: 413 });
        // El bloqueo de A no impide subir en B.
        await expect(
          dentro(b, () =>
            paralelo.proteger(
              [{ nombre: 'b.pdf', buffer: Buffer.from('b') }],
              () => Promise.resolve(),
              () => Promise.resolve('ok'),
            ),
          ),
        ).resolves.toBe('ok');
      } finally {
        liberar();
        await primera;
      }
    });
    it('cambia cuotas con auditoría y prohíbe dejarlas por debajo del uso real', async () => {
      const actual = await dentro(a, () =>
        service.configurar(
          {
            cuotaBytes: 2 * MIB,
            maxArchivoBytes: MIB,
            maxPeticionBytes: 2 * MIB,
          },
          b,
        ),
      );
      expect(actual.cuotaBytes).toBe(2 * MIB);
      const [audit] = await client`SELECT * FROM auditoria_acciones`;
      expect(audit.registro_id).toBe(a);
      expect(audit.usuario_id).toBe(b);
      await client`INSERT INTO gas_archivos_originales VALUES(${a},${Buffer.alloc(2 * MIB)})`;
      await expect(
        dentro(a, () =>
          service.configurar({ ...CUOTAS_DEFECTO, cuotaBytes: MIB }, b),
        ),
      ).rejects.toMatchObject({ status: 400 });
    });
    it('HTTP: sin sesión 401; otro rol 403; administrador consulta pero solo owner amplía la cuota', async () => {
      await request(app.getHttpServer()).get('/almacenamiento').expect(401);
      await request(app.getHttpServer())
        .get('/almacenamiento')
        .set('x-test-rol', 'supervisor')
        .expect(403);
      await request(app.getHttpServer())
        .get('/almacenamiento')
        .set('x-test-rol', 'administrador')
        .expect(200);
      await request(app.getHttpServer())
        .put('/almacenamiento/cuotas')
        .set('x-test-rol', 'administrador')
        .send(CUOTAS_DEFECTO)
        .expect(403);
      await request(app.getHttpServer())
        .put('/almacenamiento/cuotas')
        .set('x-test-rol', 'owner')
        .send({ ...CUOTAS_DEFECTO, cuotaBytes: 2 * MIB })
        .expect(200);
      await request(app.getHttpServer())
        .put('/almacenamiento/cuotas')
        .set('x-test-rol', 'owner')
        .send({ ...CUOTAS_DEFECTO, tenantId: b })
        .expect(400);
    });
    it('HTTP: Multer real no publica antes del análisis y conserva el contrato del archivo limpio', async () => {
      escanear.mockImplementation(async () => {
        const presentes = await readdir(join(carpeta, 'uploads/sustentos'));
        expect(
          presentes.filter((x) => /^[0-9a-f-]{36}\.pdf$/.test(x)),
        ).toHaveLength(0);
        return 'limpio';
      });
      const r = await request(app.getHttpServer())
        .post('/ss31-prueba')
        .set('x-test-rol', 'owner')
        .attach('archivo', Buffer.from('documento sintético'), 'prueba.pdf')
        .expect(201);
      expect((r.body as { bytes: number }).bytes).toBe(
        Buffer.byteLength('documento sintético'),
      );
      expect(await dentro(a, () => service.consumo())).toMatchObject({
        usadosBytes: (r.body as { bytes: number }).bytes,
      });
    });
    it('HTTP: infección 422 y cuota 413 no dejan un archivo público', async () => {
      const antes = await readdir(join(carpeta, 'uploads/sustentos'));
      escanear.mockResolvedValueOnce('infectado');
      const infectado = await request(app.getHttpServer())
        .post('/ss31-prueba')
        .set('x-test-rol', 'owner')
        .attach(
          'archivo',
          Buffer.from('muestra de prueba'),
          'no-se-publica.pdf',
        )
        .expect(422);
      expect((infectado.body as { codigo: string }).codigo).toBe(
        'ARCHIVO_INFECTADO',
      );
      await client`UPDATE organizaciones SET configuracion=${JSON.stringify({ archivos: { ...CUOTAS_DEFECTO, maxArchivoBytes: 1 } })}::jsonb WHERE id=${a}`;
      const exceso = await request(app.getHttpServer())
        .post('/ss31-prueba')
        .set('x-test-rol', 'owner')
        .attach('archivo', Buffer.from('excede'), 'grande.pdf')
        .expect(413);
      expect((exceso.body as { codigo: string }).codigo).toBe(
        'ARCHIVO_DEMASIADO_GRANDE',
      );
      expect(await readdir(join(carpeta, 'uploads/sustentos'))).toEqual(antes);
    });
  },
);
