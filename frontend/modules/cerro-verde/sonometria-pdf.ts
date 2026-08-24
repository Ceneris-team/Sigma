'use client';

/**
 * Autocompletado de Sonometría a partir del "Reporte de medicion" del sonómetro
 * Larson Davis LxT.
 *
 * Con conexión lo resuelve el backend; sin conexión, el parser de abajo corre
 * en el navegador. Ver `pdf-local.ts` para el porqué y para la plomería común.
 *
 * Espejo de `backend/src/modules/monitoreo/sonometria-pdf.service.ts`. Dos
 * particularidades del texto que condicionan las regex, iguales aquí y allá:
 *
 *  1. Los nombres de métrica llevan subíndice, así que salen partidos en varias
 *     líneas: `LAS\nmax\n88,8 dB`. Por eso todos los patrones usan `\s*` entre
 *     las partes del nombre en vez de un espacio literal.
 *  2. Los decimales vienen con coma (`87,7`), que hay que normalizar a punto
 *     para que los `<input type="number">` de la ficha los acepten.
 *
 * Un canal sin medición aparece como `--- dB`; esos casos quedan en `null`.
 * Este reporte no aporta ninguna imagen a la ficha, así que no hay gráfico que
 * componer.
 */

import {
  extraerPdfConRespaldoLocal,
  primeraCaptura,
  textoComoPdfParse,
  type DocumentoPdf,
} from './pdf-local';

export { precargarExtractorPdf } from './pdf-local';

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

export function extraerPdfSonometria(
  archivo: File,
  hayInternet: boolean,
): Promise<ExtraccionPdfSonometria> {
  return extraerPdfConRespaldoLocal({
    archivo,
    hayInternet,
    ruta: '/monitoreo/sonometria/extraer-pdf',
    local: extraerLocal,
  });
}

async function extraerLocal(doc: DocumentoPdf): Promise<ExtraccionPdfSonometria> {
  return parsearTexto(await textoComoPdfParse(doc));
}

/**
 * Mismo parser que `SonometriaPdfService.extraer`. Se toma la PRIMERA aparición
 * (no la última, como en dosimetría): el reporte del LxT repite las métricas
 * más abajo en la tabla "Cualquier Dato", y el bloque que manda es el de
 * "Resultados / Métricas generales", que va primero.
 */
function parsearTexto(texto: string): ExtraccionPdfSonometria {
  return {
    codigoData: primeraCaptura(
      texto,
      /Nombre de Archivo de Medidor\s*(\S+?)\s*Nombre de Archivo de Ordenador/,
    ),
    // "Descripcion del trabajo" es el punto evaluado ("Chancado Secundario -
    // Túnel de CV026 - Final de Túnel CV026"). No se usa "Localización", que es
    // el área general y se repite en todos los puntos de la jornada.
    zonaEvaluacion: primeraCaptura(texto, /Descripcion del trabajo\s*(.+)/),
    tiempoEvaluacion: duracionEnMinutos(texto),
    lmax: nivelDb(texto, /LAS\s*max\s*([\d.,]+)\s*dB/),
    lmin: nivelDb(texto, /LAS\s*min\s*([\d.,]+)\s*dB/),
    lpico: nivelDb(texto, /LCS\s*peak\s*([\d.,]+)\s*dB/),
    // `LA\s*eq` no colisiona con `LCeq` ni con `LAIeq`: en ambos el carácter
    // que sigue a "LA"/"LC" impide que el patrón avance hasta "eq".
    leq: nivelDb(texto, /LA\s*eq\s*([\d.,]+)\s*dB/),
  };
}

/** Nivel en dB con el decimal normalizado a punto. */
function nivelDb(texto: string, regex: RegExp): string | null {
  const bruto = primeraCaptura(texto, regex);
  if (!bruto) return null;
  const normalizado = bruto.replace(',', '.');
  return Number.isNaN(Number(normalizado)) ? null : normalizado;
}

/**
 * `Duración0:05:00,0` → `"5"`. Se ancla en el primer `Duración` seguido de una
 * hora: los otros dos del reporte ("Superaciones", "Overloads") son encabezados
 * de tabla y no traen un valor pegado.
 */
function duracionEnMinutos(texto: string): string | null {
  const m = texto.match(/Duración\s*(\d+):(\d{2}):(\d{2})/);
  if (!m) return null;
  const minutos = Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60;
  if (!minutos) return null;
  // Entero cuando cae justo (lo habitual: mediciones de 5, 10, 15 min).
  return Number.isInteger(minutos) ? String(minutos) : minutos.toFixed(2);
}
