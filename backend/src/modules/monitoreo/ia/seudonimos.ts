/**
 * Seudónimos para lo que sale hacia el proveedor de IA.
 *
 * El modelo no necesita saber cómo se llama la persona que recibió el aviso ni
 * el número de serie del detector: le basta con distinguirlos. Antes de
 * enviar se cambian por `PERSONA-1`, `EQUIPO-1`…, y en la respuesta se
 * deshace el cambio para que la pantalla muestre los nombres reales.
 *
 * No es anonimización perfecta (un texto libre puede traer otros nombres): es
 * el recorte de lo que el sistema sí conoce como dato personal o de cliente.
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
    let salida = texto;
    // Los más largos primero, para que "Juan Pérez" no quede a medias por "Juan".
    const conocidos = [...this.aReal.entries()].sort(
      (a, b) => b[1].length - a[1].length,
    );
    for (const [s, real] of conocidos) salida = salida.split(real).join(s);
    return salida;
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
