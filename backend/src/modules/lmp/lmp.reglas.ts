export const CAMPOS_LMP =
  /^(valorMin|valorMax|valorPico|valorTwa|datosAgente\.[a-zA-Z][a-zA-Z0-9_]{0,79})$/;
export type LimiteLmp = {
  codigo: string;
  version: string;
  parametro: string;
  campo: string;
  unidad: string;
  comparador: 'maximo' | 'minimo';
  valor: string;
  fuente: string;
};
export type EvaluacionLmp = LimiteLmp & {
  resultado: string | null;
  unidadResultado: string;
  estado: 'excedido' | 'conforme' | 'sin_resultado' | 'unidad_incompatible';
};

function numero(valor: unknown): number | null {
  if (typeof valor !== 'number' && typeof valor !== 'string') return null;
  if (
    typeof valor === 'string' &&
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(valor.trim())
  )
    return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}
export function evaluarLmp(
  limite: LimiteLmp,
  ficha: Record<string, unknown>,
): EvaluacionLmp {
  if (!CAMPOS_LMP.test(limite.campo))
    throw new Error('Campo de resultado LMP inválido.');
  const datos = ficha.datosAgente;
  const crudo = limite.campo.startsWith('datosAgente.')
    ? datos && typeof datos === 'object' && !Array.isArray(datos)
      ? (datos as Record<string, unknown>)[limite.campo.slice(12)]
      : undefined
    : ficha[limite.campo];
  const resultado = numero(crudo);
  const unidadResultado =
    typeof ficha.unidad === 'string' ? ficha.unidad.trim() : '';
  const unidadValida =
    unidadResultado.normalize('NFKC').toLowerCase() ===
    limite.unidad.trim().normalize('NFKC').toLowerCase();
  const estado =
    resultado === null
      ? 'sin_resultado'
      : !unidadValida
        ? 'unidad_incompatible'
        : (
              limite.comparador === 'maximo'
                ? resultado > Number(limite.valor)
                : resultado < Number(limite.valor)
            )
          ? 'excedido'
          : 'conforme';
  return {
    ...limite,
    resultado: resultado === null ? null : String(crudo),
    unidadResultado,
    estado,
  };
}
export function limiteMasEstricto(
  valor: number,
  base: number,
  comparador: 'maximo' | 'minimo',
): boolean {
  return (
    Number.isFinite(valor) &&
    Number.isFinite(base) &&
    (comparador === 'maximo' ? valor <= base : valor >= base)
  );
}
