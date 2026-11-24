import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import {
  validarSolicitud,
  METODOS_CADENA,
  MAX_ENTRADA,
  type SolicitudPdf,
} from './contrato';
import { generarPdfRemoto } from './cliente';
import { enWorkerPdf, ejecutarEnWorkerPdf } from './contexto';
import { documentoHtml, escaparHtml } from './html';

const valido = (): SolicitudPdf => ({
  version: 1,
  id: randomUUID(),
  tenantId: randomUUID(),
  tipo: 'cadena',
  metodo: 'generar',
  argumentos: [],
  venceEn: Date.now() + 10000,
});
describe('HT-44: contrato cerrado y API sin renderizado local', () => {
  it.each(METODOS_CADENA)(
    'permite únicamente el método de cadena %s',
    (metodo) =>
      expect(() => validarSolicitud({ ...valido(), metodo })).not.toThrow(),
  );
  it.each([
    { version: 2 },
    { tenantId: '' },
    { id: '../archivo' },
    { tipo: 'constructor' },
    { metodo: '__proto__' },
    { metodo: '_drawHeader' },
    { argumentos: null },
    { venceEn: 0 },
  ])('rechaza sobres inválidos %j', (cambio) => {
    expect(() =>
      validarSolicitud({ ...valido(), ...cambio } as SolicitudPdf),
    ).toThrow();
  });
  it('limita el tamaño de datos antes de encolar', () => {
    expect(() =>
      validarSolicitud({ ...valido(), argumentos: ['x'.repeat(MAX_ENTRADA)] }),
    ).toThrow();
  });
  it('no devuelve PDF ni intenta renderizar sin contexto', () => {
    expect(() => generarPdfRemoto('cadena', 'generar', [])).toThrow(
      ServiceUnavailableException,
    );
  });
  it('no usa fallback local sin Redis', () => {
    const previo = process.env.REDIS_URL;
    delete process.env.REDIS_URL;
    try {
      expect(() =>
        generarPdfRemoto('cadena', 'generar', [], randomUUID()),
      ).toThrow(ServiceUnavailableException);
    } finally {
      if (previo === undefined) delete process.env.REDIS_URL;
      else process.env.REDIS_URL = previo;
    }
  });
  it('el permiso de renderizar es local al trabajo y se restaura', async () => {
    expect(enWorkerPdf()).toBe(false);
    await ejecutarEnWorkerPdf(async () => {
      await Promise.resolve();
      expect(enWorkerPdf()).toBe(true);
    });
    expect(enWorkerPdf()).toBe(false);
  });
  it('escapa todos los datos y declara CSP sin red ni scripts', () => {
    expect(escaparHtml('<script>"&')).toBe('&lt;script&gt;&quot;&amp;');
    const html = documentoHtml('<script>', '<p>Texto autorizado</p>');
    expect(html).toContain('<title>&lt;script&gt;</title>');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('img-src data:');
  });
});
