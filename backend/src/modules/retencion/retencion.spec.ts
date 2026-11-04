import { mkdtemp, mkdir, writeFile, readFile, unlink, rmdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RetencionService } from './retencion.service';
import { BloqueoRetencionDto, MotivoRetencionDto, PoliticaRetencionDto } from './retencion.dto';
import { eliminarArchivoRetenido } from './retencion-archivo';
import { RetencionController } from './retencion.controller';
import { exigirAdministrarPrograma } from '../../common/acceso-programa';

describe('HU-SA65 · validación, autorización y cron', () => {
  it.each([0, -1, 36501, 1.5, '30', null])('rechaza plazo inválido %s', async dias => {
    expect(await validate(plainToInstance(PoliticaRetencionDto, { dias, activa: true, version: 0 }))).not.toHaveLength(0);
  });
  it('no permite motivos vacíos ni identificadores inválidos', async () => {
    expect(await validate(plainToInstance(MotivoRetencionDto, { motivo: '   ' }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(BloqueoRetencionDto, { motivo: 'Proceso judicial', proyectoId: 'no-uuid' }))).not.toHaveLength(0);
  });
  it.each(['estado', 'recursos', 'guardar', 'bloquear', 'liberar', 'ejecutar'] as const)('comprueba organización antes de %s', async metodo => {
    const servicio = Object.fromEntries(['estado','recursos','guardar','bloquear','liberar','ejecutar'].map(k => [k, jest.fn()]));
    const espacios = { programaAdministrable: jest.fn(async (_c, actor) => {
      const programa = { id: 'otra-organizacion', nombre: 'Otra organización' };
      exigirAdministrarPrograma(actor, programa); return programa;
    }) };
    const controller = new RetencionController(servicio as any, espacios as any);
    const actor = { sub: 'usuario', rolNombre: 'administrador', programaId: 'mi-organizacion' };
    const args: Record<string, unknown[]> = { estado: ['otra',actor], recursos: ['otra',actor], guardar: ['otra','fichas',{},actor],
      bloquear: ['otra',{},actor], liberar: ['otra','id',{motivo:'Legal'},actor], ejecutar: ['otra',actor] };
    await expect((controller[metodo] as Function)(...args[metodo])).rejects.toThrow(/Solo el owner/);
    expect(servicio[metodo]).not.toHaveBeenCalled();
  });
  it('el cron ejecuta reglas activas con origen automático y continúa si una organización falla', async () => {
    const db = { execute: jest.fn().mockResolvedValue([{ programa_id: 'a' }, { programa_id: 'b' }]) };
    const s = new RetencionService(db as any);
    const ejecutar = jest.spyOn(s, 'ejecutar').mockRejectedValueOnce(new Error('Fallo aislado')).mockResolvedValueOnce({} as any);
    const logger = jest.spyOn((s as any).logger, 'error').mockImplementation(() => {});
    await s.automatica();
    expect(ejecutar.mock.calls).toEqual([['a','cron',null], ['b','cron',null]]);
    logger.mockRestore();
  });
});

describe('HU-SA65 · borrado seguro de archivos regulares (texto, sin imágenes)', () => {
  let root: string;
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'sigma-retencion-')); });
  afterEach(async () => { await rmdir(root); });
  it('elimina bytes del disco y admite reintento tras archivo ausente', async () => {
    await writeFile(join(root, 'original.txt'), 'evidencia de prueba');
    expect(await eliminarArchivoRetenido('/uploads/original.txt', root)).toBe('eliminado');
    await expect(readFile(join(root, 'original.txt'))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await eliminarArchivoRetenido('/uploads/original.txt', root)).toBe('ausente');
  });
  it.each(['/uploads/../externo.txt', '/uploads/%2e%2e/externo.txt', '/uploads/a\\b', '/uploads//a', 'https://host/a', '/uploads/a?x=1'])('rechaza ruta %s', async ruta => {
    await expect(eliminarArchivoRetenido(ruta, root)).rejects.toThrow();
  });
  it('rechaza directorios y no usa borrado recursivo', async () => {
    await mkdir(join(root, 'directorio'));
    await expect(eliminarArchivoRetenido('/uploads/directorio', root)).rejects.toThrow();
    await rmdir(join(root, 'directorio'));
  });
  it('rechaza enlaces a carpetas externas y conserva el archivo externo', async () => {
    const externo = await mkdtemp(join(tmpdir(), 'sigma-externo-'));
    const enlace = join(root, 'enlace');
    await writeFile(join(externo, 'protegido.txt'), 'conservar');
    try {
      await symlink(externo, enlace, process.platform === 'win32' ? 'junction' : 'dir');
      await expect(eliminarArchivoRetenido('/uploads/enlace/protegido.txt', root)).rejects.toThrow(/enlaces/);
      expect(await readFile(join(externo, 'protegido.txt'), 'utf8')).toBe('conservar');
    } finally {
      if (process.platform === 'win32') await rmdir(enlace); else await unlink(enlace);
      await unlink(join(externo, 'protegido.txt')); await rmdir(externo);
    }
  });
});
