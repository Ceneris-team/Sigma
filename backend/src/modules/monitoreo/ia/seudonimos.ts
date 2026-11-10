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
export class Seudonimos {
  private readonly aSeudonimo = new Map<string, string>();
  private readonly aReal = new Map<string, string>();
  private readonly contadores = new Map<string, number>();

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
    return s;
  }

  /** Cambia en un texto libre (p. ej. la pregunta) los valores reales ya conocidos. */
  ocultar(texto: string): string {
    const alias = new Map<string, string>();
    for (const [seudonimo, real] of this.aReal) {
      alias.set(real.toLocaleLowerCase('es'), seudonimo);
      if (!seudonimo.startsWith('PERSONA-')) continue;
      const nombre = real.split(/\s+/u)[0];
      if (nombre.length < 3) continue;
      const clave = nombre.toLocaleLowerCase('es');
      // Un nombre de pila compartido no identifica de forma segura a una persona.
      const anterior = alias.get(clave);
      alias.set(clave, anterior && anterior !== seudonimo ? 'PERSONA' : seudonimo);
    }
    if (!alias.size) return texto;
    const escapar = (valor: string) => valor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nombres = [...alias.keys()].sort((a, b) => b.length - a.length);
    const patron = new RegExp(`(^|[^\\p{L}\\p{N}])(${nombres.map(escapar).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'giu');
    return texto.replace(patron, (_coincidencia, prefijo: string, nombre: string) =>
      `${prefijo}${alias.get(nombre.toLocaleLowerCase('es')) ?? nombre}`,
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
