import { BadRequestException, Injectable } from '@nestjs/common';
// pdf-parse no trae tipos propios utilizables con `import * as`; se usa require.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require('pdf-parse');

/**
 * Una fila de "C. Resultados de evaluación" tal como se puede deducir del PDF.
 * Todo es `string | null`: el campo que el reporte no traiga se devuelve en
 * `null` y la UI lo deja vacío en vez de inventar un valor.
 */
export interface ExtraccionPdfSonometria {
  /** Archivo de data del sonómetro (p. ej. `LxT_Data.969.s`). */
  codigoData: string | null;
  /** "Descripcion del trabajo": el punto concreto que se evaluó. */
  zonaEvaluacion: string | null;
  /** Duración de la medición, en minutos. */
  tiempoEvaluacion: string | null;
  /** LASmax */
  lmax: string | null;
  /** LASmin */
  lmin: string | null;
  /** LCSpeak */
  lpico: string | null;
  /** LAeq */
  leq: string | null;
}

/**
 * Extrae los datos de un "Reporte de medicion" de sonómetro Larson Davis LxT,
 * que es el que usan los monitoristas de Cerro Verde para sonometría de ruido.
 *
 * Dos particularidades del texto que devuelve `pdf-parse` y que condicionan las
 * expresiones regulares de abajo:
 *
 *  1. Los nombres de métrica llevan subíndice, así que salen partidos en varias
 *     líneas: `LAS\nmax\n88,8 dB`. Por eso todos los patrones usan `\s*` entre
 *     las partes del nombre en vez de un espacio literal.
 *  2. Los decimales vienen con coma (`87,7`), que hay que normalizar a punto
 *     para que los `<input type="number">` de la ficha los acepten.
 *
 * Un canal sin medición aparece como `--- dB`; esos casos quedan en `null`.
 */
@Injectable()
export class SonometriaPdfService {
  async extraer(buffer: Buffer): Promise<ExtraccionPdfSonometria> {
    let texto: string;
    try {
      const data = await pdfParse(buffer);
      texto = data.text as string;
    } catch {
      throw new BadRequestException(
        'No se pudo leer el PDF. Verifica que el archivo no esté dañado.',
      );
    }

    return {
      codigoData: this.primeraCaptura(
        texto,
        /Nombre de Archivo de Medidor\s*(\S+?)\s*Nombre de Archivo de Ordenador/,
      ),
      // "Descripcion del trabajo" es el punto evaluado ("Chancado Secundario -
      // Túnel de CV026 - Final de Túnel CV026"). No se usa "Localización",
      // que es el área general y se repite en todos los puntos de la jornada.
      zonaEvaluacion: this.primeraCaptura(texto, /Descripcion del trabajo\s*(.+)/),
      tiempoEvaluacion: this.duracionEnMinutos(texto),
      lmax: this.nivelDb(texto, /LAS\s*max\s*([\d.,]+)\s*dB/),
      lmin: this.nivelDb(texto, /LAS\s*min\s*([\d.,]+)\s*dB/),
      lpico: this.nivelDb(texto, /LCS\s*peak\s*([\d.,]+)\s*dB/),
      // `LA\s*eq` no colisiona con `LCeq` ni con `LAIeq`: en ambos el carácter
      // que sigue a "LA"/"LC" impide que el patrón avance hasta "eq".
      leq: this.nivelDb(texto, /LA\s*eq\s*([\d.,]+)\s*dB/),
    };
  }

  /**
   * Primera aparición (no la última, como en dosimetría): el reporte del LxT
   * repite las métricas más abajo en la tabla "Cualquier Dato", y el bloque
   * que manda es el de "Resultados / Métricas generales", que va primero.
   */
  private primeraCaptura(texto: string, regex: RegExp): string | null {
    const valor = texto.match(regex)?.[1]?.trim();
    return valor ? valor : null;
  }

  /** Nivel en dB con el decimal normalizado a punto. */
  private nivelDb(texto: string, regex: RegExp): string | null {
    const bruto = this.primeraCaptura(texto, regex);
    if (!bruto) return null;
    const normalizado = bruto.replace(',', '.');
    return Number.isNaN(Number(normalizado)) ? null : normalizado;
  }

  /**
   * `Duración0:05:00,0` → `"5"`. Se ancla en el primer `Duración` seguido de
   * una hora: los otros dos del reporte ("Superaciones", "Overloads") son
   * encabezados de tabla y no traen un valor pegado.
   */
  private duracionEnMinutos(texto: string): string | null {
    const m = texto.match(/Duración\s*(\d+):(\d{2}):(\d{2})/);
    if (!m) return null;
    const minutos = Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60;
    if (!minutos) return null;
    // Entero cuando cae justo (lo habitual: mediciones de 5, 10, 15 min).
    return Number.isInteger(minutos) ? String(minutos) : minutos.toFixed(2);
  }
}
