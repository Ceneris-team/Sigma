import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { db } from '../../db/client';
import { UploadDownloadService } from './upload-download.service';
import {
  exigirSustentoPropio,
  firmaPredefinidaPropia,
} from './propiedad-upload';
import type { JwtPayload } from '../auth/jwt-payload.interface';

jest.mock('../../db/client', () => ({ db: { execute: jest.fn() } }));
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', 'postgres'].includes(new URL(url).hostname);

(local ? describe : describe.skip)(
  'SS-27 · autorización SQL sin tablas de negocio',
  () => {
    const sm = randomUUID(),
      cv = randomUUID(),
      ficha = randomUUID();
    const firma = '/uploads/firmas_monitoristas/Israel Curipuri.jpeg';
    const pdf = '/uploads/sustentos/ejemplo.pdf';
    const servicio = new UploadDownloadService();
    const actor = (programaId: string) =>
      ({ programaId, rolNombre: 'owner' }) as JwtPayload;
    let client: Client;

    beforeAll(async () => {
      client = new Client({ connectionString: url });
      await client.connect();
      const conexion = drizzle(client);
      jest
        .mocked(db.execute)
        .mockImplementation(
          conexion.execute.bind(conexion) as typeof db.execute,
        );
      await client.query(`
      SET search_path TO pg_temp;
      CREATE TEMP TABLE proyectos(id uuid, programa_id uuid, sustento_doc_url text);
      CREATE TEMP TABLE proyecto_sustentos(proyecto_id uuid, doc_url text);
      CREATE TEMP TABLE almacenamiento_subidas(tenant_id uuid, url text, estado text);
      CREATE TEMP TABLE cadenas_custodia(proyecto_id uuid, archivo_pdf_url text);
      CREATE TEMP TABLE informes(id uuid, proyecto_id uuid);
      CREATE TEMP TABLE informe_versiones(informe_id uuid, archivo_url text);
      CREATE TEMP TABLE fichas_monitoreo(id uuid, proyecto_id uuid, tenant_id uuid, datos_agente jsonb, notas_campo text);
      CREATE TEMP TABLE ficha_archivos_equipo(ficha_id uuid, archivo_url text, grafica_url text);
      CREATE TEMP TABLE ficha_fotos(proyecto_id uuid, foto_url text);
      CREATE TEMP TABLE ficha_firmas(ficha_id uuid, firma_imagen_url text);
      CREATE TEMP TABLE usuarios(id uuid, activo boolean, firma_imagen_url text, nombres text, apellidos text);
      CREATE TEMP TABLE usuario_programa_rol(usuario_id uuid, programa_id uuid, activo boolean);
      CREATE TEMP TABLE programas(id uuid, imagen_url text);
      CREATE TEMP TABLE certificados_calibracion(equipo_id uuid, archivo_pdf_url text);
      CREATE TEMP TABLE equipos(id uuid, programa_id uuid);
      CREATE TEMP TABLE proyecto_headcount_importaciones(proyecto_id uuid, archivo_url text);
      CREATE TEMP TABLE ausencias(tenant_id uuid, documento_respaldo_url text);
      CREATE TEMP TABLE personal_habilitaciones(tenant_id uuid, archivo_pdf_url text);
    `);
      await conexion.execute(
        sql`INSERT INTO usuarios VALUES (${cv},true,null,'Israel','Curipuri')`,
      );
      await conexion.execute(
        sql`INSERT INTO usuario_programa_rol VALUES (${cv},${cv},true)`,
      );
      await conexion.execute(
        sql`INSERT INTO proyectos VALUES (${sm},${sm},${firma}),(${cv},${cv},${pdf})`,
      );
      await conexion.execute(
        sql`INSERT INTO proyecto_sustentos VALUES (${sm},${pdf})`,
      );
      await conexion.execute(
        sql`INSERT INTO almacenamiento_subidas VALUES (${cv},${pdf},'limpio')`,
      );
      await conexion.execute(sql`INSERT INTO fichas_monitoreo VALUES
      (${ficha},${sm},${sm},jsonb_build_object('graficoReferencialUrl',${firma}::text),${firma})`);
    });
    afterAll(async () => client?.end());

    it('CP-421/422/426 · una referencia en sustento, gráfico o notas no concede acceso', async () => {
      await expect(servicio.autorizar(firma, actor(sm))).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        servicio.autorizar(firma, actor(cv)),
      ).resolves.toBeUndefined();
      expect(await firmaPredefinidaPropia(firma, sm)).toBe(false);
      expect(await firmaPredefinidaPropia(firma, cv)).toBe(true);
    });

    it('solo permite asociar y descargar el PDF del programa que lo subió', async () => {
      await expect(exigirSustentoPropio(pdf, sm)).rejects.toThrow(
        NotFoundException,
      );
      await expect(servicio.autorizar(pdf, actor(sm))).rejects.toThrow(
        NotFoundException,
      );
      await expect(exigirSustentoPropio(pdf, cv)).resolves.toBeUndefined();
      await expect(servicio.autorizar(pdf, actor(cv))).resolves.toBeUndefined();
    });
  },
);
