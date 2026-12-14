import { HttpException } from '@nestjs/common';
import {
  archivosBase64,
  CUOTAS_DEFECTO,
  exigirCupo,
  MIB,
  validarCuotas,
} from './cuotas';

describe('SS-31 / cuotas y archivos JSON', () => {
  const cuotas = {
    cuotaBytes: 10 * MIB,
    maxArchivoBytes: 2 * MIB,
    maxPeticionBytes: 4 * MIB,
  };
  it('permite completar la cuota exactamente', () =>
    expect(() =>
      exigirCupo(cuotas, 6 * MIB, [2 * MIB, 2 * MIB]),
    ).not.toThrow());
  it.each([
    [0, [2 * MIB + 1], 'ARCHIVO_DEMASIADO_GRANDE'],
    [0, [2 * MIB, 2 * MIB, 1], 'LOTE_DEMASIADO_GRANDE'],
    [9 * MIB, [MIB + 1], 'CUOTA_ALMACENAMIENTO_AGOTADA'],
  ] as const)(
    'rechaza con 413 y motivo claro: %s, %s',
    (usado, tamanos, codigo) => {
      try {
        exigirCupo(cuotas, usado, [...tamanos]);
        throw new Error('Debió rechazar');
      } catch (e) {
        expect(e).toBeInstanceOf(HttpException);
        expect((e as HttpException).getStatus()).toBe(413);
        expect((e as HttpException).getResponse()).toMatchObject({
          codigo,
        });
      }
    },
  );
  it.each([0, -1, NaN, Infinity, 1.5, 2 ** 53])(
    'rechaza una cuota inválida %s',
    (cuotaBytes) => {
      expect(() => validarCuotas({ ...CUOTAS_DEFECTO, cuotaBytes })).toThrow();
    },
  );
  it('rechaza lote menor que un archivo y límites que superan el techo', () => {
    expect(() => validarCuotas({ ...cuotas, maxPeticionBytes: MIB })).toThrow();
    expect(() =>
      validarCuotas({ ...cuotas, maxArchivoBytes: 26 * MIB }),
    ).toThrow();
  });
  it('extrae firmas y logos anidados sin descargar URLs', () => {
    const b = Buffer.from('firma sintética');
    const data = `data:image/png;base64,${b.toString('base64')}`;
    const resultado = archivosBase64({
      url: 'https://externo.example/imagen',
      firmas: [{ imagen: data }],
      logo: data,
    });
    expect(resultado).toHaveLength(2);
    expect(resultado[0].buffer).toEqual(b);
  });
  it('procesa una imagen grande sin desbordar la validación base64', () => {
    const bytes = Buffer.alloc(4 * MIB, 42);
    expect(
      archivosBase64({
        imagen: 'data:image/png;base64,' + bytes.toString('base64'),
      })[0].buffer.equals(bytes),
    ).toBe(true);
  });
  it('incluye gráficos de monitoreo enviados como base64 puro', () => {
    expect(
      archivosBase64({
        datosAgente: {
          graficaBase64: Buffer.from('grafico').toString('base64'),
        },
      })[0].buffer.toString(),
    ).toBe('grafico');
  });
  it('rechaza base64 malformado y cuerpos con profundidad excesiva', () => {
    expect(() =>
      archivosBase64({ firma: 'data:image/png;base64,***' }),
    ).toThrow();
    let body: unknown = 'dato';
    for (let i = 0; i < 45; i++) body = { hijo: body };
    expect(() => archivosBase64(body)).toThrow();
  });
});
