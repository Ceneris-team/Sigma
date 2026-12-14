import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { prepararOriginal, verificarOriginal } from './importacion/archivo-original';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard } from '../../common/guards/permisos.guard';

describe('HU-05 · conservación binaria del original', () => {
  const buffer = Buffer.from('\ufeffTime,SO2 (ppm)\r\n28/10/2026 06:00:00,1\r\n', 'utf8');
  it('conserva BOM, CRLF, bytes y nombre, sin volver a exportar el CSV', () => {
    const original = prepararOriginal(buffer, 'medición "mañana".csv');
    expect(verificarOriginal(original).equals(buffer)).toBe(true);
    expect(original.nombreArchivo).toBe('medición "mañana".csv');
    expect(original.tamanoBytes).toBe(buffer.length);
    expect(original.sha256).toBe(createHash('sha256').update(buffer).digest('hex'));
    expect(original.tipoMime).toBe('text/csv');
  });
  it('preserva bytes binarios que no son texto UTF-8', () => {
    const bytes = Buffer.from([0, 255, 128, 13, 10, 0, 254]);
    const original = prepararOriginal(bytes, 'Equipo.xlsx');
    expect(verificarOriginal(original).equals(bytes)).toBe(true);
    expect(original.tipoMime).toMatch(/spreadsheetml/);
  });
  it('rechaza archivos vacíos o que superan 25 MB', () => {
    expect(() => prepararOriginal(Buffer.alloc(0), 'vacio.csv')).toThrow(BadRequestException);
    expect(() => prepararOriginal(Buffer.alloc(25 * 1024 * 1024 + 1), 'grande.xlsx')).toThrow(BadRequestException);
  });
  it('detecta una alteración de un solo byte aunque el tamaño no cambie', () => {
    const original = prepararOriginal(buffer, 'equipo.csv');
    const contenido = Buffer.from(buffer); contenido[0] ^= 1;
    expect(() => verificarOriginal({ ...original, contenido })).toThrow(ConflictException);
  });
  it('detecta un tamaño o una huella incoherente', () => {
    const original = prepararOriginal(buffer, 'equipo.csv');
    expect(() => verificarOriginal({ ...original, tamanoBytes: buffer.length + 1 })).toThrow(ConflictException);
    expect(() => verificarOriginal({ ...original, sha256: '0'.repeat(64) })).toThrow(ConflictException);
  });
});

describe('HU-05 · descarga HTTP y autor de eliminación', () => {
  let app: INestApplication;
  const id = '11111111-1111-4111-8111-111111111111';
  const usuarioId = '22222222-2222-4222-8222-222222222222';
  const contenido = Buffer.from([0, 255, 13, 10, 128, 0]);
  const sha256 = createHash('sha256').update(contenido).digest('hex');
  const servicio = {
    importar: jest.fn().mockResolvedValue({}),
    importarLote: jest.fn().mockResolvedValue({}),
    descargarOriginal: jest.fn().mockResolvedValue({ nombreArchivo: 'Medición "mañana".xlsx',
      tipoMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sha256, contenido }),
    eliminarImportacion: jest.fn().mockResolvedValue(undefined),
    limpiarImportaciones: jest.fn().mockResolvedValue({ eliminadas: 2 }),
    historialImportaciones: jest.fn().mockResolvedValue([]),
  };
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ controllers: [AnalisisDatosController], providers: [ ALMACENAMIENTO_FIXTURE,
      { provide: AnalisisDatosService, useValue: servicio },
      { provide: AnalisisDatosAsistenteService, useValue: {} },
      { provide: AnalisisDatosReporteService, useValue: {} },
    ] }).overrideGuard(JwtAuthGuard).useValue({ canActivate: (ctx) => {
      const req = ctx.switchToHttp().getRequest();
      if (req.headers.authorization !== 'Bearer prueba-hu05') throw new UnauthorizedException();
      req.user = { sub: usuarioId }; return true;
    } }).overrideGuard(PermisosGuard).useValue({ canActivate: () => true }).compile();
    app = modulo.createNestApplication(); await app.init();
  });
  afterAll(async () => { await app?.close(); });
  it('envía el Buffer exacto, nombre UTF-8, tamaño y huella, sin caché pública', async () => {
    const r = await request(app.getHttpServer()).get(`/monitoreo/analisis-datos/importaciones/${id}/original`)
      .set('Authorization', 'Bearer prueba-hu05').buffer(true).parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
        res.on('error', callback);
      }).expect(200);
    expect(Buffer.from(r.body).equals(contenido)).toBe(true);
    expect(r.headers['content-length']).toBe(String(contenido.length));
    expect(r.headers['content-disposition']).toContain("filename*=UTF-8''");
    expect(r.headers['content-disposition']).toContain(encodeURIComponent('Medición "mañana".xlsx'));
    expect(r.headers['x-archivo-sha256']).toBe(sha256);
    expect(r.headers['cache-control']).toBe('private, no-store');
  });
  it('sin sesión rechaza la descarga y la consulta de historial', async () => {
    await request(app.getHttpServer()).get(`/monitoreo/analisis-datos/importaciones/${id}/original`).expect(401);
    await request(app.getHttpServer()).get('/monitoreo/analisis-datos/importaciones/historial').expect(401);
  });
  it('valida el UUID antes de buscar el archivo', async () => {
    await request(app.getHttpServer()).get('/monitoreo/analisis-datos/importaciones/invalido/original')
      .set('Authorization', 'Bearer prueba-hu05').expect(400);
  });
  it('transmite al servicio el usuario autenticado y su IP, en borrado individual y masivo', async () => {
    await request(app.getHttpServer()).delete(`/monitoreo/analisis-datos/importaciones/${id}`)
      .set('Authorization', 'Bearer prueba-hu05').expect(204);
    expect(servicio.eliminarImportacion).toHaveBeenLastCalledWith(id, usuarioId, expect.any(String));
    await request(app.getHttpServer()).delete('/monitoreo/analisis-datos/importaciones')
      .set('Authorization', 'Bearer prueba-hu05').expect(200);
    expect(servicio.limpiarImportaciones).toHaveBeenLastCalledWith(usuarioId, expect.any(String));
  });
  it('recibe el nombre UTF-8 y los bytes exactos en la importación individual', async () => {
    await request(app.getHttpServer()).post('/monitoreo/analisis-datos/importar')
      .set('Authorization', 'Bearer prueba-hu05').attach('archivo', contenido, { filename: 'Medición mañana.csv' }).expect(201);
    const [buffer, nombre, actor] = servicio.importar.mock.lastCall!;
    expect(Buffer.from(buffer).equals(contenido)).toBe(true);
    expect(nombre).toBe('Medición mañana.csv');
    expect(actor).toBe(usuarioId);
  });
  it('recibe nombres UTF-8 y bytes independientes para cada archivo del lote', async () => {
    await request(app.getHttpServer()).post('/monitoreo/analisis-datos/importar-lote')
      .set('Authorization', 'Bearer prueba-hu05')
      .attach('archivos', contenido, { filename: 'Medición mañana.csv' })
      .attach('archivos', Buffer.from([255, 0, 1]), { filename: 'Equipo 日本.xlsx' }).expect(201);
    const [archivos, actor] = servicio.importarLote.mock.lastCall!;
    expect(archivos.map((a) => a.nombreArchivo)).toEqual(['Medición mañana.csv', 'Equipo 日本.xlsx']);
    expect(Buffer.from(archivos[0].buffer).equals(contenido)).toBe(true);
    expect(Buffer.from(archivos[1].buffer).equals(Buffer.from([255, 0, 1]))).toBe(true);
    expect(actor).toBe(usuarioId);
  });
});
