/**
 * Código de subproyecto a partir de la plantilla del programa
 * (`programas.formato_codigo_proyecto`, 0099). Sin BD, para probarlo con
 * literales: `ProyectosService` lee la plantilla y el contador y delega aquí.
 *
 *   {CODIGO} → código del programa
 *   {####}   → correlativo, con tantos dígitos como '#'
 *
 * Con '{CODIGO}-{####}' un programa de código X produce X-0001, X-0002…
 */

const MARCADOR_CORRELATIVO = /\{(#+)\}/;

/** Mensaje de error si la plantilla no sirve; null si es válida. */
export function errorFormatoCodigoProyecto(formato: string): string | null {
  const marcadores = formato.match(/\{#+\}/g) ?? [];
  if (marcadores.length !== 1) {
    return `La plantilla "${formato}" debe llevar exactamente un correlativo {####}.`;
  }
  const sinMarcadores = formato
    .replace(/\{CODIGO\}/g, '')
    .replace(MARCADOR_CORRELATIVO, '');
  if (/[{}]/.test(sinMarcadores)) {
    return `La plantilla "${formato}" tiene llaves que no son {CODIGO} ni {####}.`;
  }
  return null;
}

/** Código con el correlativo `n`. Lanza si la plantilla no es válida. */
export function renderizarCodigoProyecto(
  formato: string,
  codigoPrograma: string,
  n: number,
): string {
  const error = errorFormatoCodigoProyecto(formato);
  if (error) throw new Error(error);
  return formato
    .replace(/\{CODIGO\}/g, codigoPrograma)
    .replace(MARCADOR_CORRELATIVO, (_, almohadillas: string) =>
      String(n).padStart(almohadillas.length, '0'),
    );
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Expresión que reconoce un código válido del programa con esta plantilla. */
export function regexCodigoProyecto(
  formato: string,
  codigoPrograma: string,
): RegExp {
  const error = errorFormatoCodigoProyecto(formato);
  if (error) throw new Error(error);
  const m = MARCADOR_CORRELATIVO.exec(formato)!;
  const lado = (t: string) =>
    escaparRegex(t.replace(/\{CODIGO\}/g, codigoPrograma));
  const antes = lado(formato.slice(0, m.index));
  const despues = lado(formato.slice(m.index + m[0].length));
  return new RegExp(`^${antes}[0-9]{${m[1].length},}${despues}$`);
}

/** ¿`codigo` encaja con la plantilla del programa? */
export function esCodigoProyectoValido(
  codigo: string,
  formato: string,
  codigoPrograma: string,
): boolean {
  return regexCodigoProyecto(formato, codigoPrograma).test(codigo);
}
