import { BadRequestException, Injectable, Logger } from '@nestjs/common';
// pdf-parse no trae tipos propios utilizables con `import * as`; se usa require.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require('pdf-parse');

export interface ExtraccionPdfVibracionCv {
  numeroSerie: string | null;
  vibrometroModelo: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  /** Resultados de evaluación — fila "AEQ" (aceleración durante toda la medición). */
  aeqEjeX: string | null;
  aeqEjeY: string | null;
  aeqEjeZ: string | null;
  nivelAccion: string | null;
  /** Resultados de evaluación — fila "AEQ(8)" (normalizado a jornada de 8h). */
  aeq8EjeX: string | null;
  aeq8EjeY: string | null;
  aeq8EjeZ: string | null;
  lmp: string | null;
  /** Coeficiente de frecuencia, serie 1 (los "Factores k" del reporte). */
  coefEjeX1: string | null;
  coefEjeY1: string | null;
  coefEjeZ1: string | null;
}

/**
 * Extrae datos de los reportes "HVM Informe Sumario" (Larson Davis HVM200) que
 * usan los monitoristas de Cerro Verde para Vibración Cuerpo Completo.
 *
 * A diferencia del reporte de Dosimetría (Spartan 730), este PDF **no trae
 * ninguna imagen embebida**: el gráfico "Historia del tiempo" de la página 2 está
 * dibujado con operadores de trazo vectorial (m/l/c/re/S — 861 en la muestra
 * verificada), no como un XObject de imagen. Verificado exhaustivamente: cero
 * imágenes en todo el documento (ni por página, ni recorriendo los objetos
 * indirectos). Reconstruir ese gráfico exigiría un rasterizador de PDF (no hay
 * poppler ni navegador headless en el proyecto — mismo límite que el export a
 * PDF de Dosimetría), así que **el gráfico queda manual**: el cliente confirmó
 * que está bien dejarlo así ("lo podemos dejar así como está para que lo
 * rellene el monitorista, no hay ningún problema").
 *
 * "Serie 2" del coeficiente de frecuencia tampoco se completa: el reporte solo
 * trae un set de "Factores k" (uno por eje), no dos.
 */
@Injectable()
export class VibracionCvPdfService {
  private readonly logger = new Logger(VibracionCvPdfService.name);

  async extraer(buffer: Buffer): Promise<ExtraccionPdfVibracionCv> {
    let texto: string;
    try {
      const data = await pdfParse(buffer);
      texto = data.text as string;
    } catch {
      throw new BadRequestException('No se pudo leer el PDF. Verifica que el archivo no esté dañado.');
    }

    const numeroSerie = this.ultimaCaptura(texto, /Número de Serie\s*(\S+)/);
    const vibrometroModelo = this.ultimaCaptura(texto, /^Modelo(\S+)$/m);

    const horaInicioMatch = this.ultimoMatch(
      texto,
      /Tiempo de inicio\d{4}-\w+\.-\d{2}\s+(\d{2}):(\d{2}):\d{2}/,
    );
    const duracionMatch = this.ultimoMatch(texto, /Tiempo de ejecucion \(hh:mm:ss\)(\d{2}):(\d{2}):(\d{2})/);
    const horaInicio = horaInicioMatch ? `${horaInicioMatch[1]}:${horaInicioMatch[2]}` : null;
    const horaFin =
      horaInicioMatch && duracionMatch
        ? this.sumarDuracion(horaInicioMatch[1], horaInicioMatch[2], duracionMatch[1], duracionMatch[2], duracionMatch[3])
        : null;

    // Umbrales fijos del reporte (no por eje): aparecen una sola vez, en la
    // sección "Puesta en Marcha".
    const nivelAccion = this.ultimaCaptura(texto, /Accion Exposicion\s*([\d.]+)/);
    const lmp = this.ultimaCaptura(texto, /Limite de exposicion\s*([\d.]+)/);

    // Los tres valores por eje vienen concatenados sin separador, cada uno con el
    // formato fijo "d.dddd" (1 dígito, punto, 4 decimales) que usa este reporte
    // para aRMS y los factores k. A veces el valor queda en la misma línea que la
    // etiqueta y a veces en la siguiente (por eso el `\r?\n?` opcional).
    const NUM = '(\\d\\.\\d{4})';
    const aRMS = this.ultimoMatch(texto, new RegExp(`aRMS\\r?\\n?${NUM}${NUM}${NUM}${NUM}m/s²`));
    const factoresK = this.ultimoMatch(texto, new RegExp(`Factores k${NUM}${NUM}${NUM}`));

    // AEQ(8) NO es la fila "A(8)" del propio PDF. Se probó cruzando este parser
    // contra el Excel CEN.VB-01 realmente emitido (20.07_VIBCC-01_..._73065.xlsx):
    // la fila "A(8)" del PDF da 0.1657/0.1230/0.1889, pero el Excel oficial trae
    // 0.33152/0.24598/0.3778 en esas celdas. La relación exacta es
    // **AEQ(8) = AEQ (aRMS) × Factor k**, por eje: 0.2368×1.4=0.33152,
    // 0.1757×1.4=0.24598, 0.3778×1.0=0.3778 — coincide al quinto decimal en los 3
    // ejes. Por eso se calcula aquí en vez de leer la fila "A(8)" del PDF, que
    // corresponde a otra métrica (el A(8) normalizado por duración de exposición
    // que reporta el propio equipo, no el que usa este formato).
    const aeq = [aRMS?.[1], aRMS?.[2], aRMS?.[3]];
    const k = [factoresK?.[1], factoresK?.[2], factoresK?.[3]];
    const aeq8 = aeq.map((a, i) => this.multiplicar(a, k[i]));

    return {
      numeroSerie,
      vibrometroModelo,
      horaInicio,
      horaFin,
      aeqEjeX: aeq[0] ?? null,
      aeqEjeY: aeq[1] ?? null,
      aeqEjeZ: aeq[2] ?? null,
      nivelAccion,
      aeq8EjeX: aeq8[0],
      aeq8EjeY: aeq8[1],
      aeq8EjeZ: aeq8[2],
      lmp,
      coefEjeX1: k[0] ?? null,
      coefEjeY1: k[1] ?? null,
      coefEjeZ1: k[2] ?? null,
    };
  }

  /** `0.2368 × 1.4 → "0.33152"`. Redondea a 5 decimales (precisión del reporte). */
  private multiplicar(a: string | undefined, b: string | undefined): string | null {
    if (a === undefined || b === undefined) return null;
    const producto = Number(a) * Number(b);
    return Number.isFinite(producto) ? String(Math.round(producto * 1e5) / 1e5) : null;
  }

  /** `08:00` + `02:00:00` → `10:00`, con acarreo de día (mod 24h). */
  private sumarDuracion(hh: string, mm: string, dh: string, dm: string, ds: string): string {
    const inicioMin = Number(hh) * 60 + Number(mm);
    const duracionMin = Number(dh) * 60 + Number(dm) + Number(ds) / 60;
    const finMin = Math.round(inicioMin + duracionMin) % (24 * 60);
    const finH = Math.floor(finMin / 60);
    const finM = finMin % 60;
    return `${String(finH).padStart(2, '0')}:${String(finM).padStart(2, '0')}`;
  }

  private ultimoMatch(texto: string, regex: RegExp): RegExpMatchArray | null {
    const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
    const global = new RegExp(regex.source, flags);
    const matches = [...texto.matchAll(global)];
    return matches.length ? matches[matches.length - 1] : null;
  }

  private ultimaCaptura(texto: string, regex: RegExp): string | null {
    return this.ultimoMatch(texto, regex)?.[1]?.trim() ?? null;
  }
}
