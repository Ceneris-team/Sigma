/**
 * Acento de cada espacio a partir de `programas.color_rgb` ("r, g, b").
 * Sustituye al Record de acentos cableado por id de espacio: el color lo
 * elige el owner al crear el proyecto y vive en la BD.
 */

/**
 * En modo claro un acento casi blanco (p. ej. el neutro de un proyecto sin
 * color propio, o el amarillo de Cerro Verde) desaparece sobre el fondo: se
 * oscurece hasta que se lea.
 */
export function legibleEnClaro(colorRgb: string): string {
  const [r, g, b] = colorRgb.split(',').map((n) => Number(n.trim()));
  if ([r, g, b].some((n) => Number.isNaN(n))) return colorRgb;
  const luz = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (luz <= 0.7) return colorRgb;
  const k = 0.45 / luz;
  return `${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)}`;
}

/** Helpers de color a partir de "r, g, b". Con `modoClaro` garantiza contraste sobre fondo claro. */
export function acento(rgb: string, modoClaro = false) {
  const colorRgb = modoClaro ? legibleEnClaro(rgb) : rgb;
  return {
    solido: `rgb(${colorRgb})`,
    alfa: (a: number) => `rgba(${colorRgb}, ${a})`,
  };
}

/**
 * Variables `--lg-primary*` del tema con el color del espacio, para poner en
 * el `style` del contenedor del espacio. Sin color (aún cargando), nada: manda
 * el primario por defecto del tema.
 */
export function variablesAcento(colorRgb: string | null | undefined, modoClaro: boolean): React.CSSProperties | undefined {
  if (!colorRgb) return undefined;
  const c = acento(colorRgb, modoClaro);
  return {
    '--lg-primary': c.solido,
    '--lg-primary-fixed-dim': c.solido,
    '--lg-primary-container': c.alfa(modoClaro ? 0.14 : 0.22),
    '--lg-primary-fixed': c.alfa(0.14),
    '--lg-on-primary': modoClaro ? '#ffffff' : '#0d1515',
    '--lg-on-primary-container': modoClaro ? c.solido : '#ffffff',
  } as React.CSSProperties;
}
