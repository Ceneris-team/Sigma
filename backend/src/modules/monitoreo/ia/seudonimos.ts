/**
 * Seudónimos para lo que sale hacia el proveedor de IA.
 *
 * El modelo no necesita saber cómo se llama la persona que recibió el aviso ni
 * el número de serie del detector: le basta con distinguirlos. Antes de
 * enviar se cambian por `PERSONA-1`, `EQUIPO-1`…, y en la respuesta se
 * deshace el cambio para que la pantalla muestre los nombres reales.
 *
 * Los campos libres se omiten por completo antes de usar esta clase: pueden
 * contener nombres que el sistema no conoce y no se pueden seudonimizar aquí.
 */
/** Partículas de un nombre compuesto: solas no identifican a nadie. */
const PARTICULAS = new Set(['del', 'las', 'los', 'van', 'von', 'san', 'santa']);

export class Seudonimos {
  private readonly aSeudonimo = new Map<string, string>();
  private readonly aReal = new Map<string, string>();
  private readonly contadores = new Map<string, number>();
  /** Cada forma en que puede aparecer un nombre en un texto (minúsculas) → su seudónimo. */
  private readonly alias = new Map<string, string>();

  /** Seudónimo estable de `real` dentro de la categoría (`PERSONA`, `EQUIPO`…). */
  de(real: string | null | undefined, categoria: string): string | null {
    const limpio = real?.trim();
    if (!limpio) return null;
    const clave = `${categoria}\u0000${limpio.toLowerCase()}`;
    const ya = this.aSeudonimo.get(clave);
    if (ya) return ya;
    const n = (this.contadores.get(categoria) ?? 0) + 1;
    this.contadores.set(categoria, n);
    const s = `${categoria}-${n}`;
    this.aSeudonimo.set(clave, s);
    this.aReal.set(s, limpio);
    this.alias.set(limpio.toLowerCase(), s);
    // De una persona también se esconden el nombre de pila y el apellido
    // sueltos: en un texto libre rara vez se escribe el nombre completo.
    if (categoria === 'PERSONA') {
      for (const parte of limpio.split(/\s+/)) {
        const p = parte.toLowerCase();
        if (p.length < 3 || PARTICULAS.has(p)) continue;
        const anterior = this.alias.get(p);
        this.alias.set(p, anterior && anterior !== s ? 'PERSONA' : s);
      }
    }
    return s;
  }

  /**
   * Cambia en un texto libre (p. ej. la pregunta) los valores reales ya
   * conocidos, sin distinguir mayúsculas y también por nombre de pila o
   * apellido sueltos.
   */
  ocultar(texto: string): string {
    if (!this.alias.size) return texto;
    const escapar = (valor: string) => valor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nombres = [...this.alias.keys()].sort((a, b) => b.length - a.length);
    const patron = new RegExp(`(^|[^\\p{L}\\p{N}])(${nombres.map(escapar).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'giu');
    return texto.replace(patron, (_coincidencia, prefijo: string, nombre: string) =>
      `${prefijo}${this.alias.get(nombre.toLocaleLowerCase('es')) ?? nombre}`,
    );
  }

  /** Devuelve los nombres reales en lo que redactó el modelo. */
  restaurar(texto: string): string {
    // `PERSONA-10` antes que `PERSONA-1`.
    const claves = [...this.aReal.keys()].sort((a, b) => b.length - a.length);
    let salida = texto;
    for (const s of claves)
      salida = salida.split(s).join(this.aReal.get(s) ?? s);
    return salida;
  }
}
