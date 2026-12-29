import { rutaSustituta } from './rutas-retiradas';

describe('SS-415: contratos retirados', () => {
  it.each([
    ...['vibracion', 'iluminacion', 'sonometria'].flatMap((tipo) =>
      ['pdf', 'excel'].map((formato) => [
        'GET',
        '/monitoreo/fichas/123/export/' + tipo + '-cv-' + formato,
      ]),
    ),
    ['POST', '/monitoreo/vibracion-cv/extraer-pdf'],
    ['POST', '/monitoreo/fichas/vibracion-cv'],
  ])('orienta a consumidores de %s %s', (metodo, ruta) => {
    expect(rutaSustituta(metodo, ruta)).toBe(ruta.replace('-cv', '-plantilla'));
    expect(rutaSustituta(metodo, ruta.replace('-cv', '-plantilla'))).toBeNull();
    expect(rutaSustituta('DELETE', ruta)).toBeNull();
  });
});
