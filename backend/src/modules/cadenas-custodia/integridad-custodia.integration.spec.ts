import { IdentidadService } from '../identidad/identidad.service';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BadRequestException, ConflictException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import postgres from 'postgres';
import request from 'supertest';
import { programaContextoStorage } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CodigosFichaService } from '../monitoreo/codigos-ficha.service';
import { EntregablePdfService } from '../plantillas-entregables/entregable-pdf.service';
import { PlantillasEntregablesService } from '../plantillas-entregables/plantillas-entregables.service';
import { CadenasCustodiaPdfService } from './cadenas-custodia-pdf.service';
import { VerificarDocumentoController } from './cadenas-custodia.controller';
import { CadenasCustodiaService } from './cadenas-custodia.service';
import { sha256 } from './integridad-pdf';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const describeSql = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  ? describe : describe.skip;

describeSql('HU-31 · integridad de cadenas de custodia', () => {
  it('sella el PDF original, permite comprobarlo sin sesión y detecta una modificación posterior', async () => {
    const cx = postgres(url!, { max: 1, connect_timeout: 5 });
    const db = drizzle(cx, { schema });
    const rollback = new Error('Rollback HU-31');
    const carpeta = join(process.cwd(), 'uploads', 'cadenas-custodia');
    const nombre = `qa-hu31-${randomUUID()}.pdf`;
    const ruta = join(carpeta, nombre);
    try {
      await mkdir(carpeta, { recursive: true });
      const pdf = await PDFDocument.create();
      pdf.addPage().drawText('Cadena lista para firma');
      const original = Buffer.from(await pdf.save());
      await writeFile(ruta, original, { flag: 'wx' });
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
        const [cadena] = await tx.insert(schema.cadenasCustodia).values({
          proyectoId: proyecto.id, agenteId: agente.id, sedeId: sede.id,
          periodoInicio: '2026-11-01', periodoFin: '2026-11-30',
          codigo: nombre.slice(0, -4), estado: 'emitida',
          archivoPdfUrl: `/uploads/cadenas-custodia/${nombre}`, archivoPdfNombre: nombre, hashDocumento: sha256(original),
        }).returning({ id: schema.cadenasCustodia.id });
        const service = new CadenasCustodiaService(
          new IdentidadService(tx as never), tx, new CadenasCustodiaPdfService(), new CodigosFichaService(tx),
          new PlantillasEntregablesService(tx), new EntregablePdfService(),
        );
        const contexto = { id: programaId, codigo: programa.codigo, esDemo: false, plantillaCodigo: null };
        await programaContextoStorage.run({ ...contexto, id: otro.id }, async () => {
          await expect(service.firmar(cadena.id, supervisor.id)).rejects.toBeInstanceOf(NotFoundException);
        });

        await writeFile(ruta, 'Alteración antes de firmar');
        await expect(programaContextoStorage.run(contexto, () => service.firmar(cadena.id, supervisor.id)))
          .rejects.toBeInstanceOf(ConflictException);
        await writeFile(ruta, original);
        const firma = await programaContextoStorage.run(contexto, () => service.firmar(cadena.id, supervisor.id));
        await expect(programaContextoStorage.run(contexto, () => service.firmar(cadena.id, supervisor.id)))
          .rejects.toBeInstanceOf(BadRequestException);
        await writeFile(ruta, 'Reemplazo del archivo de la emisión');
        const descarga = await programaContextoStorage.run(contexto, () => service.descargarPdf(cadena.id));
        const [registro] = await tx.select().from(schema.cadenasCustodia).where(eq(schema.cadenasCustodia.id, cadena.id));
        expect(registro).toMatchObject({ estado: 'firmada', firmadoPor: supervisor.id, hashDocumento: sha256(descarga.buffer) });
        expect(new Date(registro.firmadoEn!).toISOString()).toBe(firma.firmadoEn);

        const final = await PDFDocument.load(descarga.buffer);
        expect(final.getPageCount()).toBe(2);
        const annots = final.getPage(1).node.lookup(PDFName.of('Annots'), PDFArray);
        const accion = annots.lookup(0, PDFDict).lookup(PDFName.of('A'), PDFDict);
        expect(accion.lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(firma.enlaceVerificacion);

        const testing = await Test.createTestingModule({
          controllers: [VerificarDocumentoController],
          providers: [{ provide: CadenasCustodiaService, useValue: service }],
        }).compile();
        const app = testing.createNestApplication();
        app.useGlobalGuards(new JwtAuthGuard(new Reflector()));
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
        await app.init();
        try {
          const path = new URL(firma.enlaceVerificacion).pathname;
          const http = request(app.getHttpServer());
          const correcta = await http.post(path).send({ sha256: sha256(descarga.buffer) }).expect(200);
          expect(correcta.body).toEqual({ integro: true, firmadoEn: registro.firmadoEn });
          expect(correcta.headers['cache-control']).toBe('no-store');
          final.addPage();
          const modificada = await http.post(path).send({ sha256: sha256(Buffer.from(await final.save())) }).expect(200);
          expect(modificada.body.integro).toBe(false);
          await http.post(path).send({ sha256: 'incorrecto' }).expect(400);
          await http.post(`/verificar-documento/${'A'.repeat(43)}`).send({ sha256: sha256(original) }).expect(404);
        } finally {
          await app.close();
        }

        await expect(tx.transaction(async (sp) => {
          await sp.update(schema.cadenasCustodia).set({ hashDocumento: '0'.repeat(64) })
            .where(eq(schema.cadenasCustodia.id, cadena.id));
        })).rejects.toThrow();
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    } finally {
      await cx.end();
      await unlink(ruta).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e;
      });
    }
  }, 30000);
});
