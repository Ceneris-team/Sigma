import { NotFoundException } from '@nestjs/common';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { basename, join } from 'path';
import { optionalUploadPath, uploadPath } from './upload-path';

describe('Almacenamiento local de uploads', () => {
  let carpeta: string;
  let exterior: string;
  let url: string;

  beforeAll(() => {
    mkdirSync(join(process.cwd(), 'uploads'), { recursive: true });
    carpeta = mkdtempSync(join(process.cwd(), 'uploads', 'test-storage-'));
    exterior = mkdtempSync(join(process.cwd(), 'test-storage-'));
    writeFileSync(join(carpeta, 'firma con espacios.png'), 'firma');
    writeFileSync(join(exterior, 'privado.png'), 'privado');
    if (process.env.HT11_OMITIR_SYMLINK !== '1') {
      symlinkSync(exterior, join(carpeta, 'enlace'), 'junction');
    }
    url = `/uploads/${basename(carpeta)}`;
  });

  afterAll(() => {
    rmSync(carpeta, { recursive: true, force: true });
    rmSync(exterior, { recursive: true, force: true });
  });

  it('resuelve archivos existentes con espacios sin recurrir a HTTP', () => {
    expect(uploadPath(`${url}/firma con espacios.png`)).toBe(
      realpathSync(join(carpeta, 'firma con espacios.png')),
    );
  });

  // El CI Linux debe ejecutarlo; solo se omite explícitamente en sandboxes
  // que prohíben crear enlaces. La omisión no se registra como aprobación.
  const probarEnlace = process.env.HT11_OMITIR_SYMLINK === '1' ? it.skip : it;
  probarEnlace('impide seguir un enlace que sale de uploads', () => {
    expect(() => uploadPath(`${url}/enlace/privado.png`)).toThrow(
      NotFoundException,
    );
  });

  it('rechaza directorios como si fueran archivos', () => {
    expect(() => uploadPath(url)).toThrow(NotFoundException);
  });

  it.each([
    '/uploads/../package.json',
    '/uploads/%2e%2e/privado.png',
    'https://example.com/uploads/firma.png',
    'file:///etc/passwd',
    '/uploads/ausente.png',
    '/uploads/a\\b.png',
  ])('omite recursos opcionales ausentes o inseguros: %s', (ruta) => {
    expect(optionalUploadPath(ruta)).toBe('');
  });
});
