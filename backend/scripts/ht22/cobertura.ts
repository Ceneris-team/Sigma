/**
 * SS-43 (DEF-33 · CP-276): cuándo un intento prueba el aislamiento.
 *
 * Una respuesta solo cuenta como «llegó al servicio» si la petición pasó
 * validación y permisos Y el servicio terminó sin error. En estos casos no se
 * puede afirmar nada sobre el aislamiento y el intento queda inconcluso:
 * - 400, 401, 403, 422: se cortó en validación, sesión o permisos;
 * - 429: el límite de peticiones la frenó;
 * - 5xx: el servidor falló (la consulta pudo no ejecutarse o abortar a medias);
 * - 0: no hubo respuesta.
 * 404 y 409 sí cuentan: son la respuesta esperada cuando B pide algo de A.
 */
const CORTADA_ANTES = [400, 401, 403, 422, 429];

export function llegoAlServicio(estado: number): boolean {
  return estado >= 200 && estado < 500 && !CORTADA_ANTES.includes(estado);
}

export interface IntentoCobertura {
  firma: string;
  variante: 'B' | 'ruta-A';
  llegoAlServicio: boolean;
  propioLlegoAlServicio?: boolean;
}

/**
 * Endpoints sin cobertura: ni el ataque con B ni la petición propia de A
 * llegaron al servicio. Solo se admiten si están en EXCEPCIONES con su motivo.
 */
export function endpointsSinCobertura(intentos: IntentoCobertura[]): string[] {
  return [
    ...new Set(
      intentos
        .filter(
          (r) =>
            r.variante === 'B' &&
            !r.llegoAlServicio &&
            r.propioLlegoAlServicio === false,
        )
        .map((r) => r.firma),
    ),
  ].sort();
}

/** Casos sintéticos que la suite comprueba en cada corrida (incluye el 500/500 de CP-276). */
export function verificarClasificador(): string[] {
  const errores: string[] = [];
  const estados: [number, boolean][] = [
    [200, true],
    [201, true],
    [204, true],
    [404, true],
    [409, true],
    [400, false],
    [401, false],
    [403, false],
    [422, false],
    [429, false],
    [500, false],
    [502, false],
    [503, false],
    [504, false],
    [0, false],
  ];
  for (const [estado, esperado] of estados)
    if (llegoAlServicio(estado) !== esperado)
      errores.push(
        `estado ${estado}: se esperaba ${esperado ? 'llega' : 'no llega'}`,
      );

  const intento = (firma: string, b: number, a: number): IntentoCobertura => ({
    firma,
    variante: 'B',
    llegoAlServicio: llegoAlServicio(b),
    propioLlegoAlServicio: llegoAlServicio(a),
  });
  const huecos = endpointsSinCobertura([
    intento('GET /sintetico/500-500', 500, 500),
    intento('GET /sintetico/403-403', 403, 403),
    intento('GET /sintetico/502-0', 502, 0),
    intento('GET /sintetico/404-200', 404, 200),
    intento('GET /sintetico/500-200', 500, 200),
  ]);
  const esperados = [
    'GET /sintetico/403-403',
    'GET /sintetico/500-500',
    'GET /sintetico/502-0',
  ];
  if (JSON.stringify(huecos) !== JSON.stringify(esperados))
    errores.push(
      `huecos ${JSON.stringify(huecos)}; se esperaba ${JSON.stringify(esperados)}`,
    );
  return errores;
}
