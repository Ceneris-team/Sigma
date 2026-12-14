import { chromium } from 'playwright';
import { renderizarHtml, cerrarNavegadorPdf } from './html';
import { ejecutarEnWorkerPdf } from './contexto';
jest.mock('playwright', () => ({ chromium: { launch: jest.fn() } }));
const lanzar = jest.spyOn(chromium, 'launch');

describe('SS-55: HTML solo se renderiza dentro del worker', () => {
  afterEach(async () => {
    await cerrarNavegadorPdf();
    jest.clearAllMocks();
  });
  it('la API no puede lanzar Chromium directamente', async () => {
    await expect(renderizarHtml('<p>Documento</p>')).rejects.toThrow(
      'worker PDF independiente',
    );
    expect(lanzar).not.toHaveBeenCalled();
  });
  it('rechaza entradas grandes antes de abrir el navegador', async () => {
    await expect(
      ejecutarEnWorkerPdf(() =>
        renderizarHtml('x'.repeat(8 * 1024 * 1024 + 1)),
      ),
    ).rejects.toThrow('HTML inválido');
    expect(lanzar).not.toHaveBeenCalled();
  });
  it('dos trabajos comparten navegador y utilizan contextos aislados que se cierran', async () => {
    const contextos = Array.from({ length: 2 }, () => ({
      route: jest.fn(),
      close: jest.fn(),
      newPage: jest.fn().mockResolvedValue({
        setContent: jest.fn(),
        emulateMedia: jest.fn(),
        pdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.7')),
      }),
    }));
    const navegador = {
      on: jest.fn(),
      close: jest.fn(),
      newContext: jest
        .fn()
        .mockResolvedValueOnce(contextos[0])
        .mockResolvedValueOnce(contextos[1]),
    };
    lanzar.mockResolvedValue(navegador as never);
    await Promise.all(
      [1, 2].map((n) =>
        ejecutarEnWorkerPdf(() => renderizarHtml(`<p>${n}</p>`)),
      ),
    );
    expect(lanzar).toHaveBeenCalledTimes(1);
    expect(navegador.newContext).toHaveBeenCalledTimes(2);
    expect(navegador.newContext).toHaveBeenCalledWith({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    for (const contexto of contextos)
      expect(contexto.close).toHaveBeenCalledTimes(1);
  });
});
