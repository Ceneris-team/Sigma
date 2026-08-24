'use client';

/**
 * Autocompletado de Dosimetría a partir del PDF "Resumen de Spartan 730".
 *
 * Con conexión lo resuelve el backend; sin conexión, el parser de abajo corre
 * en el navegador. Ver `pdf-local.ts` para el porqué y para la plomería común.
 *
 * Espejo de `backend/src/modules/monitoreo/dosimetria-pdf.service.ts`: las
 * regex son las mismas y el "Gráfico histórico" se compone igual (página 1
 * recortada por secciones + última página, apiladas), pero con canvas en vez
 * de poppler + sharp.
 */

import {
  apilarComoPng,
  contexto,
  extraerPdfConRespaldoLocal,
  nuevoCanvas,
  rasterizar,
  recortarBlancos,
  recortarFranja,
  textoComoPdfParse,
  ultimaCaptura,
  ultimoMatch,
  yDeLaPalabra,
  type DocumentoPdf,
  type PaginaPdf,
} from './pdf-local';

export { precargarExtractorPdf } from './pdf-local';

export interface ExtraccionPdfDosimetria {
  modeloDosimetro: string | null;
  numeroSerieDosimetro: string | null;
  tasaCambio: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  precalibracionDb: string | null;
  postcalibracionDb: string | null;
  lmpCandidatos: { doce: string | null; ocho: string | null };
  lMaxCandidatos: { lento: string | null; rapido: string | null };
  lPico: string | null;
  lpAeqT: string | null;
  dosisCandidatos: { doce: string | null; ocho: string | null };
  twaCandidatos: { doce: string | null; ocho: string | null };
  twa12: string | null;
  graficoBase64: string | null;
}

export function extraerPdfDosimetria(
  archivo: File,
  hayInternet: boolean,
): Promise<ExtraccionPdfDosimetria> {
  return extraerPdfConRespaldoLocal({
    archivo,
    hayInternet,
    ruta: '/monitoreo/dosimetria/extraer-pdf',
    local: extraerLocal,
  });
}

async function extraerLocal(doc: DocumentoPdf): Promise<ExtraccionPdfDosimetria> {
  const campos = parsearTexto(await textoComoPdfParse(doc));

  let graficoBase64: string | null = null;
  try {
    graficoBase64 = await componerGrafico(doc);
  } catch {
    // Mismo criterio que el backend: el gráfico es un extra, los campos no.
  }

  return { ...campos, graficoBase64 };
}

/**
 * Mismo parser que `DosimetriaPdfService.extraer`. Siempre se toma la ÚLTIMA
 * aparición de cada campo repetible: en los PDF con "Resultados Modificados"
 * (data cortada) esa última aparición es la del bloque recalculado.
 */
function parsearTexto(texto: string): Omit<ExtraccionPdfDosimetria, 'graficoBase64'> {
  const tasaCambioValor = ultimaCaptura(texto, /Ratio de Cambio\s*([\d.]+)\s*dB/);

  const horaInicioMatch = ultimoMatch(
    texto,
    /Fecha y hora de inicio\s*\d{4}-\d{2}-\d{2}\s+(\d{2}):(\d{2}):\d{2}/,
  );
  const horaFinMatch = ultimoMatch(
    texto,
    /Stop Fecha & Hora\s*\d{4}-\d{2}-\d{2}\s+(\d{2}):(\d{2}):\d{2}/,
  );

  const nivelCriterioMatch = ultimoMatch(texto, /Nivel Criterio\s*([\d.]+)\s*dB\s*([\d.]+)\s*dB/);
  const dosisMatch = ultimoMatch(texto, /Dosis\s*([\d.]+)\s*%\s*([\d.]+)\s*%/);
  const twaMatch = ultimoMatch(texto, /TWA\(8\)\s*([\d.]+)\s*dB\s*([\d.]+)\s*dB/);

  return {
    modeloDosimetro: ultimaCaptura(texto, /^Modelo\s*(.+)$/m),
    numeroSerieDosimetro: ultimaCaptura(texto, /Numero de Serie\s*(\S+)/),
    tasaCambio: tasaCambioValor ? `${tasaCambioValor} dB` : null,
    horaInicio: horaInicioMatch ? `${horaInicioMatch[1]}:${horaInicioMatch[2]}` : null,
    horaFin: horaFinMatch ? `${horaFinMatch[1]}:${horaFinMatch[2]}` : null,
    // Pre y post calibración quedan manuales a propósito: el monitorista
    // transcribe la lectura de la foto del calibrador. Ver el servicio backend.
    precalibracionDb: null,
    postcalibracionDb: null,
    lmpCandidatos: {
      doce: nivelCriterioMatch?.[1] ?? null,
      ocho: nivelCriterioMatch?.[2] ?? null,
    },
    lMaxCandidatos: {
      lento: ultimaCaptura(texto, /^LASmax\s*([\d.]+)\s*dB/m),
      rapido: ultimaCaptura(texto, /^LAFmax\s*([\d.]+)\s*dB/m),
    },
    lPico: ultimaCaptura(texto, /^LCpk\s*([\d.]+)\s*dB/m),
    lpAeqT: ultimaCaptura(texto, /^LAeq\s*([\d.]+)\s*dB/m),
    dosisCandidatos: {
      doce: dosisMatch?.[1] ?? null,
      ocho: dosisMatch?.[2] ?? null,
    },
    twaCandidatos: {
      doce: twaMatch?.[1] ?? null,
      ocho: twaMatch?.[2] ?? null,
    },
    twa12: ultimaCaptura(texto, /TWA proyectado \(8\)\s*([\d.]+)\s*dB/),
  };
}

/**
 * Arma la imagen que se guarda como "Gráfico histórico": la página 1 (tablas)
 * apilada sobre la última (gráfico "Historia de Tiempo"), que es el par que el
 * cliente arma a mano en su Excel de referencia.
 */
async function componerGrafico(doc: DocumentoPdf): Promise<string | null> {
  const primeraPagina = await doc.getPage(1);
  const primera = await recortarPrimeraPagina(primeraPagina, await rasterizar(primeraPagina));
  const ultima = doc.numPages > 1 ? await rasterizar(await doc.getPage(doc.numPages)) : null;

  return apilarComoPng(
    [primera, ultima].filter((b): b is HTMLCanvasElement => !!b).map(recortarBlancos),
  );
}

/**
 * Recorta la página 1 para que empiece en "Informacion General del Medidor"
 * (sin el logo/encabezado) y, si el PDF trae "Resultados Modificados" (data
 * cortada), salte directo de ahí a esa sección — sacando el bloque de
 * "Dosimetros virtuales"/"Medicion general" con los valores ORIGINALES que
 * quedaron reemplazados, para no mostrar dos veces la misma tabla con números
 * distintos.
 *
 * Ante cualquier título que no aparezca, devuelve la página completa: nunca
 * deja el resultado peor que el original.
 */
async function recortarPrimeraPagina(
  page: PaginaPdf,
  raster: HTMLCanvasElement,
): Promise<HTMLCanvasElement> {
  const yInfoGeneral = await yDeLaPalabra(page, 'Informacion');
  if (yInfoGeneral == null) return raster;

  const topInfoGeneral = Math.max(0, Math.round(yInfoGeneral));
  if (topInfoGeneral >= raster.height) return raster;

  const yDosimetros = await yDeLaPalabra(page, 'Dosimetros');
  const yResultados = await yDeLaPalabra(page, 'Resultados');

  const tieneResultadosModificados =
    yDosimetros != null &&
    yResultados != null &&
    yDosimetros > yInfoGeneral &&
    yResultados > yDosimetros;

  if (!tieneResultadosModificados) {
    return recortarFranja(raster, topInfoGeneral, raster.height - topInfoGeneral);
  }

  const finInfoGeneral = Math.round(yDosimetros);
  const inicioModificados = Math.round(yResultados);
  const altoA = finInfoGeneral - topInfoGeneral;
  const altoB = raster.height - inicioModificados;
  if (altoA <= 0 || altoB <= 0 || inicioModificados >= raster.height) return raster;

  const compuesto = nuevoCanvas(raster.width, altoA + altoB);
  const ctx = contexto(compuesto);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, compuesto.width, compuesto.height);
  ctx.drawImage(raster, 0, topInfoGeneral, raster.width, altoA, 0, 0, raster.width, altoA);
  ctx.drawImage(raster, 0, inicioModificados, raster.width, altoB, 0, altoA, raster.width, altoB);
  return compuesto;
}
