import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import { randomUUID } from 'node:crypto';
import { ConflictException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { config } from 'dotenv';
import { count } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import PDFDocument from 'pdfkit';
import postgres from 'postgres';
import request from 'supertest';
import { programaContextoStorage } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { CodigosFichaService } from './codigos-ficha.service';
import { MonitoreoFichaDinamicaService } from './monitoreo-ficha-dinamica.service';
import { PlantillasExtraccionPdfController } from './plantillas-extraccion-pdf.controller';
import { PlantillasExtraccionPdfService } from './plantillas-extraccion-pdf.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const describeSql = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  ? describe : describe.skip;

function crearPdfEquipo(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ compress: false });
    const partes: Buffer[] = [];
    pdf.on('data', (parte: Buffer) => partes.push(parte));
    pdf.on('end', () => resolve(Buffer.concat(partes)));
    pdf.on('error', reject);
    pdf.text('Acustica Norte SN-23').moveDown(2).text('Nivel equivalente: 72,5 dBA');
    pdf.end();
  });
}

describeSql('HU-39 · plantillas y extracción de un PDF en PostgreSQL', () => {
  it('protege la configuración y devuelve valores revisables sin guardar una ficha', async () => {
    const cx = postgres(url!, { max: 1, connect_timeout: 5 });
    const db = drizzle(cx, { schema });
    const rollback = new Error('Rollback HU-39');
    const archivo = await crearPdfEquipo();
    try {
      await db.transaction(async (tx) => {
        const programas = await tx.insert(schema.programas).values(['HU-39', 'Otro programa'].map((nombre) => ({
          nombre, codigo: `QA-${randomUUID().slice(0, 9)}`,
        }))).returning();
        const agentes = await tx.insert(schema.agentesMonitoreo).values(programas.map((programa) => ({
          programaId: programa.id, nombre: 'Medición QA', clave: 'medicion-qa',
          formularioEsquema: {
            version: 1,
            secciones: [{ id: 'medicion', titulo: 'Medición', campos: [
              { id: 'nivel', clave: 'nivel', etiqueta: 'Nivel', tipo: 'numero', unidad: 'dBA', obligatorio: true },
            ] }],
          },
        }))).returning();
        const [antes] = await tx.select({ total: count() }).from(schema.fichasMonitoreo);
        const service = new PlantillasExtraccionPdfService(
          tx, new MonitoreoFichaDinamicaService(tx, new CodigosFichaService(tx)),
        );
        const testing = await Test.createTestingModule({
          controllers: [PlantillasExtraccionPdfController],
          providers: [ ALMACENAMIENTO_FIXTURE,{ provide: PlantillasExtraccionPdfService, useValue: service }],
        }).compile();
        const app = testing.createNestApplication();
        app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
        app.use((req, _res, next) => {
          const p = programas[req.headers['x-qa-programa'] === 'otro' ? 1 : 0];
          req.user = { rolNombre: req.headers['x-qa-rol'] ?? 'monitorista' };
          programaContextoStorage.run({ id: p.id, codigo: p.codigo, esDemo: false, plantillaCodigo: null }, next);
        });
        await app.init();
        try {
          const api = '/monitoreo/plantillas-extraccion-pdf';
          const http = request(app.getHttpServer());
          const plantilla = {
            agenteId: agentes[0].id, marca: 'Acústica Norte', modelo: 'SN-23', identificadores: [],
            separadorDecimal: ',', reglas: [{ campo: 'nivel', rotulo: 'Nivel equivalente', lineaSiguiente: false }], activa: true,
          };
          await http.post(api).send(plantilla).expect(403);
          const creada = await http.post(api).set('x-qa-rol', 'administrador').send(plantilla).expect(201);
          expect(creada.body.id).toEqual(expect.any(String));
          const programa = programas[0];
          await expect(tx.transaction((sp) => programaContextoStorage.run(
            { id: programa.id, codigo: programa.codigo, esDemo: false, plantillaCodigo: null },
            () => new PlantillasExtraccionPdfService(sp, new MonitoreoFichaDinamicaService(sp, new CodigosFichaService(sp)))
              .guardar({ ...plantilla, modelo: 'sn-23', separadorDecimal: ',' }),
          ))).rejects.toBeInstanceOf(ConflictException);
          await http.get(api).set('x-qa-rol', 'administrador').set('x-qa-programa', 'otro').expect(200, []);
          await http.patch(`${api}/${creada.body.id}`).set('x-qa-rol', 'administrador').set('x-qa-programa', 'otro')
            .send({ ...plantilla, agenteId: agentes[1].id }).expect(404);

          const extraer = () => http.post(`${api}/extraer`).query({ agenteId: agentes[0].id })
            .attach('pdf', archivo, { filename: 'medicion.pdf', contentType: 'application/pdf' });
          const resultado = await extraer().expect(200);
          expect(resultado.body).toEqual({
            plantilla: { id: creada.body.id, marca: plantilla.marca, modelo: plantilla.modelo },
            valores: { nivel: 72.5 }, advertencias: [],
          });
          await http.patch(`${api}/${creada.body.id}`).set('x-qa-rol', 'administrador').send({ ...plantilla, activa: false }).expect(200);
          await extraer().expect(404);
          const [despues] = await tx.select({ total: count() }).from(schema.fichasMonitoreo);
          expect(despues).toEqual(antes);
        } finally {
          await app.close();
        }
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    } finally {
      await cx.end();
    }
  }, 30000);
});
