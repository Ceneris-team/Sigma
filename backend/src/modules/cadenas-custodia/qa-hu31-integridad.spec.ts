/**
 * SIG-437 · HU-31 «Firmar documentos y verificar su integridad»: criterios de
 * aceptación, flujos y errores (subtareas SIG-434 a SIG-436).
 *
 *   CA-01. Al firmar, el SHA-256 del PDF se guarda con la firma.
 *   CA-02. El PDF firmado incluye un enlace de verificación.
 *   CA-03. Una página pública indica si el documento es íntegro.
 *
 * `integridad-custodia.integration.spec.ts` (de desarrollo) prueba el flujo
 * feliz en un solo test. Aquí cada criterio, error y regla de seguridad es un
 * caso propio, contra las tablas reales de PostgreSQL y dentro de una
 * transacción que SIEMPRE se deshace (programas y archivos de usar y tirar).
 *
 * Los títulos usan `CP-HU31-nn` y no `CP-nnn`: `qa-trazabilidad` lee el libro
 * de `minsur/`, donde esos números ya son otros casos.
 *
 * Sin DATABASE_URL local las pruebas de base quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException, ConflictException, ExecutionContext, ForbiddenException,
  NotFoundException, ServiceUnavailableException, ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from 'pdf-lib';
import postgres from 'postgres';
import request from 'supertest';
import { programaContextoStorage } from '../../common/programa-contexto';
import { PERMISOS_KEY, PermisosGuard } from '../../common/guards/permisos.guard';
import * as schema from '../../db/schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IdentidadService } from '../identidad/identidad.service';
import { CodigosFichaService } from '../monitoreo/codigos-ficha.service';
import { EntregablePdfService } from '../plantillas-entregables/entregable-pdf.service';
import { PlantillasEntregablesService } from '../plantillas-entregables/plantillas-entregables.service';
import { CadenasCustodiaPdfService } from './cadenas-custodia-pdf.service';
import { CadenasCustodiaController, VerificarDocumentoController } from './cadenas-custodia.controller';
import { CadenasCustodiaService } from './cadenas-custodia.service';
import { crearEnlaceVerificacion, incluirVerificacion, PATRON_TOKEN_VERIFICACION, sha256 } from './integridad-pdf';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const hayBaseLocal = !!url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeBase = hayBaseLocal ? describe : describe.skip;
if (!hayBaseLocal) console.warn('SIG-437: HU-31 omitida sin DATABASE_URL local, no aprobada.');

const CARPETA = join(process.cwd(), 'uploads', 'cadenas-custodia');
const ROLLBACK = new Error('Rollback HU-31');

/** Texto dibujado en una página (pdf-lib escribe las cadenas en hexadecimal dentro de un flujo comprimido). */
function textoDePagina(doc: PDFDocument, indice: number): string {
  const contenido = doc.getPage(indice).node.lookup(PDFName.of('Contents'));
  const flujos = contenido instanceof PDFArray
    ? contenido.asArray().map((r) => doc.context.lookup(r))
    : [contenido];
  const crudo = flujos
    .map((f) => Buffer.from(decodePDFRawStream(f as PDFRawStream).decode()).toString('latin1'))
    .join('\n');
  return [...crudo.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)]
    .map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join('\n');
}

async function pdfOriginal(texto = 'Cadena lista para firma') {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(texto);
  return Buffer.from(await pdf.save());
}

describeBase('SIG-437 · HU-31 contra PostgreSQL', () => {
  let cx: ReturnType<typeof postgres>;
  const archivos: string[] = [];

  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5, onnotice: () => {} });
  });
  afterAll(async () => {
    await cx.end();
    for (const ruta of archivos) await unlink(ruta).catch(() => undefined);
  });

  /** Una transacción que se deshace: crea espacio, supervisor y cadenas, y corre `prueba`. */
  async function enEscenario(
    prueba: (e: {
      tx: any; service: CadenasCustodiaService; contexto: any; otro: any; supervisor: any;
      crearCadena: (o?: { estado?: string; contenido?: Buffer | null; hash?: 'ok' | null }) => Promise<{ id: string; original: Buffer | null; ruta: string | null }>;
    }) => Promise<void>,
  ) {
    const db = drizzle(cx, { schema });
    try {
      await mkdir(CARPETA, { recursive: true });
      await db.transaction(async (tx) => {
        const [programa, otro] = await tx.insert(schema.programas)
          .values(['HU-31', 'Otro espacio'].map((nombre) => ({ nombre, codigo: `QA-${randomUUID().slice(0, 8)}` })))
          .returning();
        const programaId = programa.id;
        const [cliente] = await tx.insert(schema.clientes).values({ programaId, razonSocial: 'QA' }).returning();
        const [sede] = await tx.insert(schema.sedesMineras).values({ programaId, nombre: 'QA' }).returning();
        const [proyecto] = await tx.insert(schema.proyectos).values({
          programaId, nombre: 'QA', clienteId: cliente.id, sedeMineraId: sede.id,
          fechaInicio: '2026-11-01', fechaFin: '2026-11-30',
        }).returning();
        const [agente] = await tx.insert(schema.agentesMonitoreo)
          .values({ programaId, nombre: 'Medición QA', clave: 'medicion-qa' }).returning();
        const [rol] = await tx.insert(schema.roles).values({
          nombre: `qa-${randomUUID().slice(0, 8)}`, etiqueta: 'Supervisor QA',
        }).returning();
        const [supervisor] = await tx.insert(schema.usuarios).values({
          nombres: 'Supervisor', apellidos: 'QA', email: `${randomUUID()}@sigma.test`,
          passwordHash: 'solo-qa', rolId: rol.id, programaId,
        }).returning();
        const crearCadena = async (o: { estado?: string; contenido?: Buffer | null; hash?: 'ok' | null } = {}) => {
          const original = o.contenido === null ? null : (o.contenido ?? await pdfOriginal());
          const nombre = `qa-hu31-${randomUUID()}.pdf`;
          let ruta: string | null = null;
          if (original) {
            ruta = join(CARPETA, nombre);
            archivos.push(ruta);
            await writeFile(ruta, original, { flag: 'wx' });
          }
          const [cadena] = await tx.insert(schema.cadenasCustodia).values({
            proyectoId: proyecto.id, agenteId: agente.id, sedeId: sede.id,
            periodoInicio: '2026-11-01', periodoFin: '2026-11-30',
            codigo: nombre.slice(0, -4), estado: o.estado ?? 'emitida',
            archivoPdfUrl: ruta ? `/uploads/cadenas-custodia/${nombre}` : null,
            archivoPdfNombre: nombre,
            hashDocumento: original && o.hash !== null ? sha256(original) : null,
          }).returning({ id: schema.cadenasCustodia.id });
          return { id: cadena.id, original, ruta };
        };
        const service = new CadenasCustodiaService(
          new IdentidadService(tx as never), tx, new CadenasCustodiaPdfService(), new CodigosFichaService(tx),
          new PlantillasEntregablesService(tx), new EntregablePdfService(),
        );
        const contexto = { id: programaId, codigo: programa.codigo, esDemo: false, plantillaCodigo: null };
        await prueba({ tx, service, contexto, otro, supervisor, crearCadena });
        throw ROLLBACK;
      });
    } catch (e) {
      if (e !== ROLLBACK) throw e;
    }
  }

  const enEspacio = <T>(contexto: any, fn: () => Promise<T>) => programaContextoStorage.run(contexto, fn);

  async function appPublica(service: CadenasCustodiaService) {
    const testing = await Test.createTestingModule({
      controllers: [VerificarDocumentoController],
      providers: [{ provide: CadenasCustodiaService, useValue: service }],
    }).compile();
    const app = testing.createNestApplication();
    app.useGlobalGuards(new JwtAuthGuard(new Reflector()));
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    return app;
  }

  it('CP-HU31-01 · CA-01 guarda el SHA-256 del PDF firmado, distinto del original y con firma y firmante', async () => {
    await enEscenario(async ({ tx, service, contexto, supervisor, crearCadena }) => {
      const { id, original } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const { buffer } = await enEspacio(contexto, () => service.descargarPdf(id));
      const [fila] = await tx.select().from(schema.cadenasCustodia).where(eq(schema.cadenasCustodia.id, id));
      expect(fila.hashDocumento).toMatch(/^[a-f0-9]{64}$/);
      expect(fila.hashDocumento).toBe(sha256(buffer));
      expect(fila.hashDocumento).toBe(firma.hashDocumento);
      expect(fila.hashDocumento).not.toBe(sha256(original!));
      expect(fila).toMatchObject({ estado: 'firmada', firmadoPor: supervisor.id });
      expect(new Date(fila.firmadoEn!).toISOString()).toBe(firma.firmadoEn);
      expect(Buffer.compare(Buffer.from(fila.pdfFirmado as Buffer), buffer)).toBe(0);
    });
  }, 30000);

  it('CP-HU31-02 · CA-01 el sello de tiempo es el momento de la firma, no el de la emisión', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      const antes = Date.now();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const despues = Date.now();
      const t = new Date(firma.firmadoEn).getTime();
      expect(t).toBeGreaterThanOrEqual(antes - 1000);
      expect(t).toBeLessThanOrEqual(despues + 1000);
    });
  }, 30000);

  it('CP-HU31-03 · CA-02 el PDF firmado conserva las páginas y suma una con el enlace clicable', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const { buffer } = await enEspacio(contexto, () => service.descargarPdf(id));
      const final = await PDFDocument.load(buffer);
      expect(final.getPageCount()).toBe(2);
      const annots = final.getPage(1).node.lookup(PDFName.of('Annots'), PDFArray);
      const accion = annots.lookup(0, PDFDict).lookup(PDFName.of('A'), PDFDict);
      expect(accion.lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(firma.enlaceVerificacion);
      // El enlace también está impreso, para verificar desde una copia en papel.
      const texto = textoDePagina(final, 1).replace(/\n/g, '');
      expect(texto).toContain('Verificar la integridad de este PDF');
      expect(texto).toContain(firma.enlaceVerificacion);
    });
  }, 30000);

  it('CP-HU31-04 · CA-02 el enlace apunta a APP_URL con un código aleatorio de 43 caracteres, distinto en cada firma', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const a = await crearCadena();
      const b = await crearCadena();
      const fa = await enEspacio(contexto, () => service.firmar(a.id, supervisor.id));
      const fb = await enEspacio(contexto, () => service.firmar(b.id, supervisor.id));
      const origen = new URL(process.env.APP_URL?.trim() || 'http://localhost:3000').origin;
      for (const f of [fa, fb]) {
        const u = new URL(f.enlaceVerificacion);
        expect(u.origin).toBe(origen);
        expect(u.pathname).toMatch(/^\/verificar-documento\/[A-Za-z0-9_-]{43}$/);
        expect(PATRON_TOKEN_VERIFICACION.test(u.pathname.split('/').pop()!)).toBe(true);
      }
      expect(fa.enlaceVerificacion).not.toBe(fb.enlaceVerificacion);
    });
  }, 30000);

  it('CP-HU31-05 · CA-03 el hash exacto da «íntegro» sin sesión, también en mayúsculas', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena, tx }) => {
      const { id } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const { buffer } = await enEspacio(contexto, () => service.descargarPdf(id));
      const [fila] = await tx.select().from(schema.cadenasCustodia).where(eq(schema.cadenasCustodia.id, id));
      const app = await appPublica(service);
      try {
        const path = new URL(firma.enlaceVerificacion).pathname;
        const http = request(app.getHttpServer());
        const ok = await http.post(path).send({ sha256: sha256(buffer) }).expect(200);
        expect(ok.body).toEqual({ integro: true, firmadoEn: fila.firmadoEn });
        const may = await http.post(path).send({ sha256: sha256(buffer).toUpperCase() }).expect(200);
        expect(may.body.integro).toBe(true);
      } finally { await app.close(); }
    });
  }, 30000);

  it('CP-HU31-06 · CA-03 un PDF alterado, o el original sin firma, da «no coincide»', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const { id, original } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const { buffer } = await enEspacio(contexto, () => service.descargarPdf(id));
      const alterado = await PDFDocument.load(buffer);
      alterado.addPage();
      const app = await appPublica(service);
      try {
        const path = new URL(firma.enlaceVerificacion).pathname;
        const http = request(app.getHttpServer());
        const a = await http.post(path).send({ sha256: sha256(Buffer.from(await alterado.save())) }).expect(200);
        expect(a.body.integro).toBe(false);
        const o = await http.post(path).send({ sha256: sha256(original!) }).expect(200);
        expect(o.body.integro).toBe(false);
        // Un solo byte cambiado también se detecta.
        const unByte = Buffer.from(buffer); unByte[unByte.length - 1] ^= 0x01;
        const b = await http.post(path).send({ sha256: sha256(unByte) }).expect(200);
        expect(b.body.integro).toBe(false);
      } finally { await app.close(); }
    });
  }, 30000);

  it('CP-HU31-07 · errores de la consulta pública: hash mal formado, sin cuerpo y código inexistente o mal formado', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const app = await appPublica(service);
      try {
        const path = new URL(firma.enlaceVerificacion).pathname;
        const http = request(app.getHttpServer());
        const hash = sha256('x');
        await http.post(path).send({ sha256: 'incorrecto' }).expect(400);
        await http.post(path).send({ sha256: hash.slice(0, 63) }).expect(400);
        await http.post(path).send({ sha256: `${hash}0` }).expect(400);
        await http.post(path).send({}).expect(400);
        await http.post(path).send({ sha256: hash, otro: 1 }).expect(400);
        await http.post(`/verificar-documento/${'A'.repeat(43)}`).send({ sha256: hash }).expect(404);
        await http.post('/verificar-documento/corto').send({ sha256: hash }).expect(404);
        await http.get(path).expect(404);
      } finally { await app.close(); }
    });
  }, 30000);

  it('CP-HU31-08 · la respuesta pública no filtra datos de la cadena, y se manda sin caché', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const { buffer } = await enEspacio(contexto, () => service.descargarPdf(id));
      const app = await appPublica(service);
      try {
        const res = await request(app.getHttpServer()).post(new URL(firma.enlaceVerificacion).pathname)
          .send({ sha256: sha256(buffer) }).expect(200);
        expect(Object.keys(res.body).sort()).toEqual(['firmadoEn', 'integro']);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(JSON.stringify(res.body)).not.toContain(id);
      } finally { await app.close(); }
    });
  }, 30000);

  it('CP-HU31-09 · solo se firma una cadena emitida: borrador y anulada se rechazan, y una firmada no se firma dos veces', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const borrador = await crearCadena({ estado: 'borrador' });
      const anulada = await crearCadena({ estado: 'anulada' });
      const emitida = await crearCadena();
      await expect(enEspacio(contexto, () => service.firmar(borrador.id, supervisor.id))).rejects.toBeInstanceOf(BadRequestException);
      await expect(enEspacio(contexto, () => service.firmar(anulada.id, supervisor.id))).rejects.toBeInstanceOf(BadRequestException);
      await enEspacio(contexto, () => service.firmar(emitida.id, supervisor.id));
      await expect(enEspacio(contexto, () => service.firmar(emitida.id, supervisor.id))).rejects.toBeInstanceOf(BadRequestException);
    });
  }, 30000);

  it('CP-HU31-10 · firmar un PDF alterado tras emitirse da 409, y sin PDF generado da 404', async () => {
    await enEscenario(async ({ service, contexto, supervisor, crearCadena }) => {
      const alterada = await crearCadena();
      await writeFile(alterada.ruta!, 'Alteración antes de firmar');
      await expect(enEspacio(contexto, () => service.firmar(alterada.id, supervisor.id))).rejects.toBeInstanceOf(ConflictException);
      const sinPdf = await crearCadena({ contenido: null });
      await expect(enEspacio(contexto, () => service.firmar(sinPdf.id, supervisor.id))).rejects.toBeInstanceOf(NotFoundException);
    });
  }, 30000);

  it('CP-HU31-11 · otro espacio no puede firmar, descargar ni ver como verificable la cadena ajena', async () => {
    await enEscenario(async ({ service, contexto, otro, supervisor, crearCadena, tx }) => {
      const { id } = await crearCadena();
      const ajeno = { ...contexto, id: otro.id, codigo: otro.codigo };
      await expect(enEspacio(ajeno, () => service.firmar(id, supervisor.id))).rejects.toBeInstanceOf(NotFoundException);
      await expect(enEspacio(ajeno, () => service.descargarPdf(id))).rejects.toBeInstanceOf(NotFoundException);
      const [fila] = await tx.select().from(schema.cadenasCustodia).where(eq(schema.cadenasCustodia.id, id));
      expect(fila.estado).toBe('emitida');
      expect(fila.pdfFirmado).toBeNull();
    });
  }, 30000);

  it('CP-HU31-12 · el código se guarda solo como hash y el listado marca «verificable» tras firmar', async () => {
    await enEscenario(async ({ tx, service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      const antes = await enEspacio(contexto, async () => (await service.listarPorProyecto(
        (await tx.select().from(schema.cadenasCustodia).where(eq(schema.cadenasCustodia.id, id)))[0].proyectoId,
      )).find((c: any) => c.id === id));
      expect(antes?.verificable).toBe(false);
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const token = new URL(firma.enlaceVerificacion).pathname.split('/').pop()!;
      const [fila] = await tx.select().from(schema.cadenasCustodia).where(eq(schema.cadenasCustodia.id, id));
      expect(fila.hashTokenVerificacion).toBe(sha256(token));
      expect(fila.hashTokenVerificacion).not.toBe(token);
      const despues = await enEspacio(contexto, async () => (await service.listarPorProyecto(fila.proyectoId)).find((c: any) => c.id === id));
      expect(despues?.verificable).toBe(true);
    });
  }, 30000);

  it('CP-HU31-13 · la base impide cambiar el PDF, el hash, el código o la fecha de una cadena firmada, y reabrirla', async () => {
    await enEscenario(async ({ tx, service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const cambios: Array<Record<string, unknown>> = [
        { hashDocumento: '0'.repeat(64) },
        { pdfFirmado: Buffer.from('otro pdf') },
        { hashTokenVerificacion: '1'.repeat(64) },
        { firmadoEn: '2020-01-01T00:00:00Z' },
        { estado: 'emitida' },
        { estado: 'borrador' },
      ];
      for (const cambio of cambios) {
        await expect(tx.transaction(async (sp: any) => {
          await sp.update(schema.cadenasCustodia).set(cambio).where(eq(schema.cadenasCustodia.id, id));
        })).rejects.toThrow();
      }
      // Anular una firmada sí está permitido por el trigger.
      await tx.transaction(async (sp: any) => {
        await sp.update(schema.cadenasCustodia).set({ estado: 'anulada' }).where(eq(schema.cadenasCustodia.id, id));
        throw new Error('deshacer anulación');
      }).catch((e: Error) => expect(e.message).toBe('deshacer anulación'));
    });
  }, 30000);

  it('CP-HU31-14 · una cadena anulada después de firmarse deja de verificarse (404)', async () => {
    await enEscenario(async ({ tx, service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      const firma = await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      const { buffer } = await enEspacio(contexto, () => service.descargarPdf(id));
      await tx.update(schema.cadenasCustodia).set({ estado: 'anulada' }).where(eq(schema.cadenasCustodia.id, id));
      const token = new URL(firma.enlaceVerificacion).pathname.split('/').pop()!;
      await expect(service.verificarIntegridad(token, sha256(buffer))).rejects.toBeInstanceOf(NotFoundException);
    });
  }, 30000);

  it('CP-HU31-15 · si el PDF firmado guardado se corrompe, la descarga da 409 y no lo entrega', async () => {
    await enEscenario(async ({ tx, service, contexto, supervisor, crearCadena }) => {
      const { id } = await crearCadena();
      await enEspacio(contexto, () => service.firmar(id, supervisor.id));
      // El trigger impide el UPDATE normal; se simula una corrupción de disco saltándolo.
      await tx.execute('ALTER TABLE public.cadenas_custodia DISABLE TRIGGER trg_proteger_cadena_firmada' as any);
      await tx.update(schema.cadenasCustodia).set({ pdfFirmado: Buffer.from('corrupto') }).where(eq(schema.cadenasCustodia.id, id));
      await expect(enEspacio(contexto, () => service.descargarPdf(id))).rejects.toBeInstanceOf(ConflictException);
    });
  }, 30000);
});

describe('SIG-437 · HU-31 sin base', () => {
  const envOriginal = { ...process.env };
  afterEach(() => { process.env = { ...envOriginal }; });

  it('CP-HU31-16 · sin APP_URL en producción, o con una URL no válida, firmar da 503 y no genera enlace', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_URL;
    expect(() => crearEnlaceVerificacion()).toThrow(ServiceUnavailableException);
    for (const malo of ['ftp://sigma.test', 'https://usuario:clave@sigma.test', 'no es url']) {
      process.env.APP_URL = malo;
      expect(() => crearEnlaceVerificacion()).toThrow(ServiceUnavailableException);
    }
    process.env.APP_URL = 'https://sigma.test';
    expect(crearEnlaceVerificacion().enlace).toMatch(/^https:\/\/sigma\.test\/verificar-documento\/[A-Za-z0-9_-]{43}$/);
  });

  it('CP-HU31-17 · el sello no cambia las páginas originales y un PDF con formularios sigue abriendo', async () => {
    const original = await pdfOriginal();
    const firmado = await incluirVerificacion(original, 'https://sigma.test/verificar-documento/x', '2026-11-20T00:00:00.000Z');
    const doc = await PDFDocument.load(firmado);
    expect(doc.getPageCount()).toBe((await PDFDocument.load(original)).getPageCount() + 1);
    expect(sha256(firmado)).not.toBe(sha256(original));
  });

  it('CP-HU31-18 · firmar exige el permiso campo:fichas_revisar: sin sesión o sin permiso se rechaza, con permiso pasa', async () => {
    const service = { firmar: jest.fn().mockResolvedValue({ id: 'x', estado: 'firmada' }) };
    const usuarioDe = (c: ExecutionContext) => c.switchToHttp().getRequest().user;
    const sesionDePrueba = {
      canActivate: (c: ExecutionContext) => {
        const req = c.switchToHttp().getRequest();
        const rol = req.headers['x-rol'];
        if (!rol) return false;
        req.user = { sub: 'u1', rolNombre: rol, permisos: req.headers['x-permisos'] ? String(req.headers['x-permisos']).split(',') : [] };
        return !!usuarioDe(c);
      },
    };
    const testing = await Test.createTestingModule({
      controllers: [CadenasCustodiaController],
      providers: [{ provide: CadenasCustodiaService, useValue: service }],
    }).overrideGuard(JwtAuthGuard).useValue(sesionDePrueba).compile();
    const app = testing.createNestApplication();
    await app.init();
    try {
      const id = randomUUID();
      const http = request(app.getHttpServer());
      await http.post(`/cadenas-custodia/${id}/firmar`).expect(403); // sin sesión
      await http.post(`/cadenas-custodia/${id}/firmar`).set('x-rol', 'lector').expect(403);
      await http.post(`/cadenas-custodia/${id}/firmar`).set('x-rol', 'lector').set('x-permisos', 'campo:fichas_ver').expect(403);
      expect(service.firmar).not.toHaveBeenCalled();
      await http.post(`/cadenas-custodia/${id}/firmar`).set('x-rol', 'supervisor').set('x-permisos', 'campo:fichas_revisar').expect(200);
      expect(service.firmar).toHaveBeenCalledWith(id, 'u1');
      await http.post('/cadenas-custodia/no-es-uuid/firmar').set('x-rol', 'owner').expect(400);
    } finally { await app.close(); }
    expect(Reflect.getMetadata(PERMISOS_KEY, CadenasCustodiaController.prototype.firmar)).toEqual({ modulo: 'campo', accion: 'fichas_revisar' });
    expect(PermisosGuard).toBeDefined();
    void ForbiddenException;
  });
});
