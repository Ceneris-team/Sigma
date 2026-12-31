/** El RGB persistido identifica la paleta. Cada modo tiene su propio tono de lectura. */
export const COLORES_PROYECTO = [
  { nombre: 'Blanco', rgb: '240, 244, 248', claro: '#475569', oscuro: '#f0f4f8' },
  { nombre: 'Gris', rgb: '148, 163, 184', claro: '#495b71', oscuro: '#bdccdf' },
  { nombre: 'Cian', rgb: '0, 220, 229', claro: '#00656c', oscuro: '#49e6eb' },
  { nombre: 'Violeta', rgb: '232, 179, 255', claro: '#74428a', oscuro: '#e6b6ef' },
  { nombre: 'Rojo', rgb: '255, 180, 171', claro: '#993d39', oscuro: '#ffb4ab' },
  { nombre: 'Verde', rgb: '34, 197, 94', claro: '#166337', oscuro: '#65df99' },
  { nombre: 'Amarillo', rgb: '255, 225, 108', claro: '#755600', oscuro: '#ffe16c' },
  { nombre: 'Verde petróleo', rgb: '98, 220, 201', claro: '#006b62', oscuro: '#62dcc9' },
];

export function paletaProyecto(rgb: string) {
  return COLORES_PROYECTO.find(c => c.rgb.replaceAll(' ', '') === rgb.replaceAll(' ', ''));
}

/**
 * Acento de cada espacio a partir de `programas.color_rgb` ("r, g, b").
 * Sustituye al Record de acentos cableado por id de espacio: el color lo
 * elige el owner al crear el proyecto y vive en la BD.
 */

/**
 * En modo claro un acento casi blanco (p. ej. el neutro de un proyecto sin
 * color propio, p. ej. un amarillo) desaparece sobre el fondo: se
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
  const paleta = paletaProyecto(rgb);
  const solido = paleta
    ? (modoClaro ? paleta.claro : paleta.oscuro)
    : `rgb(${modoClaro ? legibleEnClaro(rgb) : rgb})`;
  return {
    solido,
    alfa: (a: number) => `color-mix(in srgb, ${solido} ${a * 100}%, transparent)`,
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
    '--lg-accent-on-photo': acento(colorRgb, false).solido,
    '--lg-primary': c.solido,
    '--lg-primary-fixed-dim': c.solido,
    '--lg-primary-container': c.alfa(modoClaro ? 0.14 : 0.22),
    '--lg-primary-fixed': c.alfa(0.14),
    '--lg-on-primary': modoClaro ? '#ffffff' : '#0d1515',
    '--lg-on-primary-container': modoClaro ? c.solido : '#ffffff',
  } as React.CSSProperties;
}
