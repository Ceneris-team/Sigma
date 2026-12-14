import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Injectable, INestApplication, NotFoundException } from '@nestjs/common';
import request from 'supertest';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { UploadController } from './upload.controller';
import { UploadDownloadService } from './upload-download.service';
import { db } from '../../db/client';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { uploadPath } from '../../common/upload-path';

jest.mock('../../db/client', () => ({ db: { execute: jest.fn() } }));

@Injectable()
class TestStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: 'test-only' });
  }
  validate(payload: unknown) { return payload; }
}

describe('Descargas privadas', () => {
  const actor = { sub: 'usuario', rolNombre: 'supervisor', programaId: '00000000-0000-0000-0000-000000000001', permisos: ['campo:fichas_ver', 'cronograma:registrar_dias'] } as JwtPayload;
  const service = new UploadDownloadService();
  let app: INestApplication;
  let carpeta: string;
  let ruta: string;
  beforeAll(async () => {
    mkdirSync(join(process.cwd(), 'uploads'), { recursive: true });
    carpeta = mkdtempSync(join(process.cwd(), 'uploads', 'test-ht17-'));
    writeFileSync(join(carpeta, 'firma.png'), 'imagen de prueba');
    ruta = `/uploads/${carpeta.split(/[\\/]/).pop()}/firma.png`;
    const modulo = await Test.createTestingModule({
      imports: [PassportModule], controllers: [UploadController],
      providers: [ ALMACENAMIENTO_FIXTURE,TestStrategy, UploadDownloadService],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
  });
  afterAll(async () => { await app.close(); rmSync(carpeta, { recursive: true }); });
  beforeEach(() => jest.clearAllMocks());

  it('GET /uploads sin token devuelve 401 antes de consultar entidades', async () => {
    await request(app.getHttpServer()).get(ruta).expect(401);
    expect(db.execute).not.toHaveBeenCalled();
  });
  it('descarga autenticada con permiso y entidad; impide caché compartida', async () => {
    jest.mocked(db.execute).mockResolvedValue({ rows: [{}] } as never);
    const token = new JwtService({ secret: 'test-only' }).sign(actor);
    await request(app.getHttpServer()).get(ruta).set('Authorization', 'Bearer ' + token)
      .expect('Cache-Control', 'private, no-store').expect('X-Content-Type-Options', 'nosniff').expect(200);
  });
  it('sesión válida sin entidad autorizada devuelve 404', async () => {
    jest.mocked(db.execute).mockResolvedValue({ rows: [] } as never);
    const token = new JwtService({ secret: 'test-only' }).sign(actor);
    await request(app.getHttpServer()).get(ruta).set('Authorization', 'Bearer ' + token).expect(404);
  });
  it('rechaza tokens inválidos', async () => {
    await request(app.getHttpServer()).get(ruta).set('Authorization', 'Bearer invalido').expect(401);
  });
  it('rechaza archivos sin entidad del programa activo', async () => {
    jest.mocked(db.execute).mockResolvedValue({ rows: [] } as never);
    await expect(service.leer(ruta.slice(9), actor)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('permite leer del disco cuando la entidad pertenece al programa', async () => {
    jest.mocked(db.execute).mockResolvedValue({ rows: [{}] } as never);
    const resultado = await service.leer(ruta.slice(9), actor);
    expect(resultado.buffer.toString()).toBe('imagen de prueba');
  });
  it('rechaza roles sin permiso aunque conozcan la URL', async () => {
    await expect(service.autorizar('/uploads/sustentos/a.pdf', { ...actor, permisos: [] })).rejects.toBeInstanceOf(NotFoundException);
    expect(db.execute).not.toHaveBeenCalled();
  });
  it('exige un programa activo también al owner', async () => {
    await expect(service.autorizar(ruta, { ...actor, rolNombre: 'owner', programaId: null })).rejects.toBeInstanceOf(NotFoundException);
  });
  it.each(['/uploads/../package.json', '/uploads/a/../../package.json', '/uploads/%2e%2e/a', '/uploads/a\\b', 'https://example.com/a', '/uploads/inexistente.png'])(
    'rechaza rutas inseguras o ausentes: %s', (url) => { expect(() => uploadPath(url)).toThrow(NotFoundException); },
  );

  // HT-14 F-10: certificados médicos y de aptitud.
  describe.each(['/uploads/ausencias/certificado.pdf', '/uploads/habilitaciones/anexo4.pdf'])('documento de salud %s', (url) => {
    it('quien solo ve personal o fichas no lo descarga', async () => {
      await expect(service.autorizar(url, { ...actor, permisos: ['personal:ver', 'campo:fichas_ver', 'campo:fichas_revisar'] }))
        .rejects.toBeInstanceOf(NotFoundException);
      expect(db.execute).not.toHaveBeenCalled();
    });
    it('con personal:editar se busca su dueño entre ausencias y habilitaciones del programa activo', async () => {
      jest.mocked(db.execute).mockResolvedValue({ rows: [{}] } as never);
      await expect(service.autorizar(url, { ...actor, permisos: ['personal:editar'] })).resolves.toBeUndefined();
      const consulta = JSON.stringify(jest.mocked(db.execute).mock.calls[0][0]);
      expect(consulta).toContain('FROM ausencias a WHERE a.documento_respaldo_url');
      expect(consulta).toContain('FROM personal_habilitaciones h WHERE h.archivo_pdf_url');
    });
    it('de otra organización devuelve 404', async () => {
      jest.mocked(db.execute).mockResolvedValue({ rows: [] } as never);
      await expect(service.autorizar(url, { ...actor, permisos: ['personal:editar'] })).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
