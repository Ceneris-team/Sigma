'use client';

/**
 * Autocompletado de Vibración Cuerpo Completo a partir del "HVM Informe
 * Sumario" (Larson Davis HVM200).
 *
 * Con conexión lo resuelve el backend; sin conexión, el parser de abajo corre
 * en el navegador. Ver `pdf-local.ts` para el porqué y para la plomería común.
 *
 * Espejo de `backend/src/modules/monitoreo/vibracion-plantilla-pdf.service.ts`. Igual
 * que allá, el gráfico "Historia del tiempo" de la página 2 no es una imagen
 * embebida sino trazo vectorial, así que se rasteriza la página completa y se
 * le recortan los márgenes — no se intenta reinterpretar el trazo.
 *
 * El bloque "Ponderación" (Wd/Wd/Wk) no se extrae: es un valor fijo de la norma
 * ISO 2631-1 que el formulario ya trae por defecto.
 */

import {
  apilarComoPng,
  extraerPdfConRespaldoLocal,
  rasterizar,
  recortarBlancos,
  textoComoPdfParse,
  ultimaCaptura,
  ultimoMatch,
  type DocumentoPdf,
} from './pdf-local';

export { precargarExtractorPdf } from './pdf-local';

export interface ExtraccionPdfVibracionPlantilla {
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
  /** Coeficiente de frecuencia (los "Factores k" del reporte). */
  coefEjeX: string | null;
  coefEjeY: string | null;
  coefEjeZ: string | null;
  /** PNG en base64 (`data:image/png;base64,...`) del gráfico "Historia del
   *  tiempo" de la página 2, o `null` si no se pudo rasterizar. */
  graficoBase64: string | null;
}

export function extraerPdfVibracionPlantilla(
  archivo: File,
  hayInternet: boolean,
): Promise<ExtraccionPdfVibracionPlantilla> {
  return extraerPdfConRespaldoLocal({
    archivo,
    hayInternet,
    ruta: '/monitoreo/vibracion-plantilla/extraer-pdf',
    local: extraerLocal,
  });
}

async function extraerLocal(doc: DocumentoPdf): Promise<ExtraccionPdfVibracionPlantilla> {
  const campos = parsearTexto(await textoComoPdfParse(doc));

  let graficoBase64: string | null = null;
  try {
    graficoBase64 = await extraerGraficoPagina2(doc);
  } catch {
    // Igual que el backend: si el gráfico falla, el texto ya extraído vale.
  }

  return { ...campos, graficoBase64 };
}

/** Mismo parser que `VibracionPlantillaPdfService.extraer`. */
function parsearTexto(texto: string): Omit<ExtraccionPdfVibracionPlantilla, 'graficoBase64'> {
  const horaInicioMatch = ultimoMatch(
    texto,
    /Tiempo de inicio\d{4}-\w+\.-\d{2}\s+(\d{2}):(\d{2}):\d{2}/,
  );
  const duracionMatch = ultimoMatch(
    texto,
    /Tiempo de ejecucion \(hh:mm:ss\)(\d{2}):(\d{2}):(\d{2})/,
  );

  // Los tres valores por eje vienen concatenados sin separador, cada uno con el
  // formato fijo "d.dddd" (1 dígito, punto, 4 decimales) que usa este reporte
  // para aRMS y los factores k. A veces el valor queda en la misma línea que la
  // etiqueta y a veces en la siguiente (por eso el `\r?\n?` opcional).
  const NUM = '(\\d\\.\\d{4})';
  const aRMS = ultimoMatch(texto, new RegExp(`aRMS\\r?\\n?${NUM}${NUM}${NUM}${NUM}m/s²`));
  const factoresK = ultimoMatch(texto, new RegExp(`Factores k${NUM}${NUM}${NUM}`));

  // AEQ(8) NO es la fila "A(8)" del propio PDF: la relación verificada contra
  // los Excel emitidos es **AEQ(8) = AEQ (aRMS) × Factor k**, por eje. Ver la
  // nota larga del servicio backend.
  const aeq = [aRMS?.[1], aRMS?.[2], aRMS?.[3]];
  const k = [factoresK?.[1], factoresK?.[2], factoresK?.[3]];
  const aeq8 = aeq.map((a, i) => multiplicar(a, k[i]));

  return {
    numeroSerie: ultimaCaptura(texto, /Número de Serie\s*(\S+)/),
    vibrometroModelo: ultimaCaptura(texto, /^Modelo(\S+)$/m),
    horaInicio: horaInicioMatch ? `${horaInicioMatch[1]}:${horaInicioMatch[2]}` : null,
    horaFin:
      horaInicioMatch && duracionMatch
        ? sumarDuracion(
            horaInicioMatch[1],
            horaInicioMatch[2],
            duracionMatch[1],
            duracionMatch[2],
            duracionMatch[3],
          )
        : null,
    aeqEjeX: aeq[0] ?? null,
    aeqEjeY: aeq[1] ?? null,
    aeqEjeZ: aeq[2] ?? null,
    // Umbrales fijos del reporte (no por eje): aparecen una sola vez, en la
    // sección "Puesta en Marcha".
    nivelAccion: ultimaCaptura(texto, /Accion Exposicion\s*([\d.]+)/),
    aeq8EjeX: aeq8[0],
    aeq8EjeY: aeq8[1],
    aeq8EjeZ: aeq8[2],
    lmp: ultimaCaptura(texto, /Limite de exposicion\s*([\d.]+)/),
    coefEjeX: k[0] ?? null,
    coefEjeY: k[1] ?? null,
    coefEjeZ: k[2] ?? null,
  };
}

/** Rasteriza la página 2 completa (150 DPI) y le recorta los márgenes en blanco. */
async function extraerGraficoPagina2(doc: DocumentoPdf): Promise<string | null> {
  if (doc.numPages < 2) return null;
  const raster = await rasterizar(await doc.getPage(2));
  return apilarComoPng([recortarBlancos(raster)]);
}

/** `0.2368 × 1.4 → "0.33152"`. Redondea a 5 decimales (precisión del reporte). */
function multiplicar(a: string | undefined, b: string | undefined): string | null {
  if (a === undefined || b === undefined) return null;
  const producto = Number(a) * Number(b);
  return Number.isFinite(producto) ? String(Math.round(producto * 1e5) / 1e5) : null;
}

/** `08:00` + `02:00:00` → `10:00`, con acarreo de día (mod 24h). */
function sumarDuracion(hh: string, mm: string, dh: string, dm: string, ds: string): string {
  const inicioMin = Number(hh) * 60 + Number(mm);
  const duracionMin = Number(dh) * 60 + Number(dm) + Number(ds) / 60;
  const finMin = Math.round(inicioMin + duracionMin) % (24 * 60);
  const finH = Math.floor(finMin / 60);
  const finM = finMin % 60;
  return `${String(finH).padStart(2, '0')}:${String(finM).padStart(2, '0')}`;
}
