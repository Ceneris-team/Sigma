export function textoAgente(valor: unknown): string {
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'number' || typeof valor === 'boolean')
    return String(valor);
  return '';
}

/**
 * Igual que `String(valor)`, para valores sin tipo de `datos_agente`. Conserva
 * el texto que ya salía en PDF y Excel; a diferencia de `textoAgente`, no
 * vacía los objetos.
 */
export function aTexto(valor: unknown): string {
  return String(valor);
}
