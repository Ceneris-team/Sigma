import documento from './catalogo-1.0.0.json';
import { compilarCalculos, validarFormulas } from './motor-calculos';

export function formulasDelAgente(clave: string) {
  const agentes: Record<string, unknown> = documento.agentes;
  return validarFormulas(Object.hasOwn(agentes, clave) ? agentes[clave] : []);
}

/** El catálogo no se comparte por referencia con consumidores o editores. */
export function motorCalculosAgente(clave: string) {
  return compilarCalculos(formulasDelAgente(clave));
}
