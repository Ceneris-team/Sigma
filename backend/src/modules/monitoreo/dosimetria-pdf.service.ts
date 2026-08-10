import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { rasterizarPaginaPdf } from './pdftoppm.util';
import { extraerPosicionesTexto, yDePrimeraPalabra } from './pdftotext-bbox.util';
// pdf-parse no trae tipos propios utilizables con `import * as`; se usa require.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require('pdf-parse');

export interface ExtraccionPdfDosimetria {
  modeloDosimetro: string | null;
  numeroSerieDosimetro: string | null;
  tasaCambio: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  precalibracionDb: string | null;
  postcalibracionDb: string | null;
  lmpCandidatos: { doce: string | null; ocho: string | null };
  /** Resultados de evaluación. Los "candidatos" tienen dos valores posibles en el
   *  PDF; el propio formulario elige el que corresponde según la jornada laboral
   *  o el más alto (L máx), sin pedirle al monitorista que elija a mano. */
  lMaxCandidatos: { lento: string | null; rapido: string | null };
  lPico: string | null;
  lpAeqT: string | null;
  dosisCandidatos: { doce: string | null; ocho: string | null };
  twaCandidatos: { doce: string | null; ocho: string | null };
  twa12: string | null;
  graficoBase64: string | null;
}

/**
 * Extrae datos de los reportes "Resumen de Spartan 730" (Larson Davis) que
 * usan los monitoristas de Cerro Verde para dosimetría. El mismo parser sirve
 * para el PDF normal y para el PDF "data cortada" (con sección "Resultados
 * Modificados" cuando se excluyen tramos de la medición): siempre se toma la
 * ÚLTIMA aparición de cada campo repetible, que corresponde a los valores
 * recalculados cuando existen.
 */
@Injectable()
export class DosimetriaPdfService {
  private readonly logger = new Logger(DosimetriaPdfService.name);

  async extraer(buffer: Buffer): Promise<ExtraccionPdfDosimetria> {
    let texto: string;
    let numPaginas: number;
    try {
      const data = await pdfParse(buffer);
      texto = data.text as string;
      numPaginas = (data.numpages as number) || 1;
    } catch {
      throw new BadRequestException('No se pudo leer el PDF. Verifica que el archivo no esté dañado.');
    }

    const modeloDosimetro = this.ultimaCaptura(texto, /^Modelo\s*(.+)$/m);
    const numeroSerieDosimetro = this.ultimaCaptura(texto, /Numero de Serie\s*(\S+)/);

    const tasaCambioValor = this.ultimaCaptura(texto, /Ratio de Cambio\s*([\d.]+)\s*dB/);
    const tasaCambio = tasaCambioValor ? `${tasaCambioValor} dB` : null;

    const horaInicioMatch = this.ultimoMatch(
      texto,
      /Fecha y hora de inicio\s*\d{4}-\d{2}-\d{2}\s+(\d{2}):(\d{2}):\d{2}/,
    );
    const horaInicio = horaInicioMatch ? `${horaInicioMatch[1]}:${horaInicioMatch[2]}` : null;

    const horaFinMatch = this.ultimoMatch(
      texto,
      /Stop Fecha & Hora\s*\d{4}-\d{2}-\d{2}\s+(\d{2}):(\d{2}):\d{2}/,
    );
    const horaFin = horaFinMatch ? `${horaFinMatch[1]}:${horaFinMatch[2]}` : null;

    // Pre y post calibración NO se extraen del PDF por decisión del cliente: el
    // monitorista fotografía la pantalla del calibrador en cada una y transcribe la
    // lectura de esa foto, que es lo que audita Cerro Verde.
    //
    // (Sí serían derivables en parte —POST = `Nivel calibrador` + `Sensibilidad Delta`
    // reproduce los 3 Excel emitidos al segundo decimal— pero se dejan manuales a
    // propósito para que el valor de la ficha provenga siempre de la foto. PRE no está
    // en el PDF de ninguna forma.)
    const precalibracionDb = null;
    const postcalibracionDb = null;

    const nivelCriterioMatch = this.ultimoMatch(
      texto,
      /Nivel Criterio\s*([\d.]+)\s*dB\s*([\d.]+)\s*dB/,
    );
    const lmpCandidatos = {
      doce: nivelCriterioMatch?.[1] ?? null,
      ocho: nivelCriterioMatch?.[2] ?? null,
    };

    // Resultados de evaluación. Todos por "última aparición": en un PDF con
    // "Resultados Modificados" (data cortada) esa última aparición es justamente
    // la del bloque recalculado, que es el que se debe usar.
    const lMaxCandidatos = {
      lento: this.ultimaCaptura(texto, /^LASmax\s*([\d.]+)\s*dB/m),
      rapido: this.ultimaCaptura(texto, /^LAFmax\s*([\d.]+)\s*dB/m),
    };
    const lPico = this.ultimaCaptura(texto, /^LCpk\s*([\d.]+)\s*dB/m);
    const lpAeqT = this.ultimaCaptura(texto, /^LAeq\s*([\d.]+)\s*dB/m);

    const dosisMatch = this.ultimoMatch(texto, /Dosis\s*([\d.]+)\s*%\s*([\d.]+)\s*%/);
    const dosisCandidatos = {
      doce: dosisMatch?.[1] ?? null,
      ocho: dosisMatch?.[2] ?? null,
    };

    const twaMatch = this.ultimoMatch(texto, /TWA\(8\)\s*([\d.]+)\s*dB\s*([\d.]+)\s*dB/);
    const twaCandidatos = {
      doce: twaMatch?.[1] ?? null,
      ocho: twaMatch?.[2] ?? null,
    };
    // TWA(12) = fila "TWA proyectado (8)" en la columna SMCV 12h (verificado contra
    // los Excel emitidos: 84.6 / 75.7 / 91.7, que coinciden con esa fila y no con TWA(8)).
    const twa12 = this.ultimaCaptura(
      texto,
      /TWA proyectado \(8\)\s*([\d.]+)\s*dB/,
    );

    let graficoBase64: string | null = null;
    try {
      graficoBase64 = await this.extraerImagenResumen(buffer, numPaginas);
    } catch (e) {
      this.logger.warn(`No se pudo extraer la imagen resumen del PDF: ${(e as Error).message}`);
    }

    return {
      modeloDosimetro,
      numeroSerieDosimetro,
      tasaCambio,
      horaInicio,
      horaFin,
      precalibracionDb,
      postcalibracionDb,
      lmpCandidatos,
      lMaxCandidatos,
      lPico,
      lpAeqT,
      dosisCandidatos,
      twaCandidatos,
      twa12,
      graficoBase64,
    };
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

  /** DPI usado para rasterizar con `pdftoppm`; `pdftotext -bbox` reporta posiciones en
   *  puntos (72pt = 1"), así que las coordenadas se escalan por `DPI_RASTERIZADO / 72`. */
  private readonly DPI_RASTERIZADO = 150;

  /**
   * Arma la imagen que se guarda como "Gráfico histórico": la página 1 del
   * PDF (tablas "Informacion General del Medidor" / "Dosimetros virtuales" /
   * "Medicion general" / Pre-Post calibración) apilada sobre la última página
   * (gráfico "Historia de Tiempo") — el mismo par que el cliente arma a mano
   * en su Excel de referencia. Reemplaza el enfoque anterior (que solo sacaba
   * el XObject de imagen del gráfico, sin las tablas).
   *
   * Cada página se rasteriza completa con `pdftoppm` (ver `pdftoppm.util.ts`)
   * y se recorta el margen en blanco con `sharp().trim()` antes de apilar, así
   * el resultado no arrastra media hoja carta vacía por bloque. La página 1 además
   * pasa por `recortarPrimeraPagina` (ver abajo) para sacar el logo/encabezado y,
   * cuando aplica, el bloque de valores originales que "Resultados Modificados" reemplaza.
   */
  private async extraerImagenResumen(buffer: Buffer, numPaginas: number): Promise<string | null> {
    const [primeraCruda, ultima] = await Promise.all([
      rasterizarPaginaPdf(buffer, 1, this.DPI_RASTERIZADO),
      numPaginas > 1 ? rasterizarPaginaPdf(buffer, numPaginas, this.DPI_RASTERIZADO) : Promise.resolve(null),
    ]);
    const primera = primeraCruda ? await this.recortarPrimeraPagina(buffer, primeraCruda) : null;
    const bloques = [primera, ultima].filter((b): b is Buffer => !!b);
    if (bloques.length === 0) return null;

    const recortados = await Promise.all(bloques.map((b) => sharp(b).trim().toBuffer()));
    if (recortados.length === 1) {
      const unico = await sharp(recortados[0]).png().toBuffer();
      return `data:image/png;base64,${unico.toString('base64')}`;
    }

    const metas = await Promise.all(recortados.map((b) => sharp(b).metadata()));
    const anchoFinal = Math.max(...metas.map((m) => m.width ?? 0));

    // Si algún bloque quedó más angosto que el otro tras el recorte (la caja
    // de tablas y la caja del gráfico no miden exactamente lo mismo), se
    // agranda al ancho del más ancho para que el apilado no quede descentrado.
    const ajustados = await Promise.all(
      recortados.map((b, i) => ((metas[i].width ?? 0) < anchoFinal ? sharp(b).resize({ width: anchoFinal }).toBuffer() : b)),
    );
    const alturas = await Promise.all(
      ajustados.map((b) => sharp(b).metadata().then((m) => m.height ?? 0)),
    );
    const altoTotal = alturas.reduce((suma, h) => suma + h, 0);

    const compuesto = await sharp({
      create: { width: anchoFinal, height: altoTotal, channels: 3, background: '#ffffff' },
    })
      .composite(
        ajustados.map((input, i) => ({
          input,
          left: 0,
          top: alturas.slice(0, i).reduce((suma, h) => suma + h, 0),
        })),
      )
      .png()
      .toBuffer();

    return `data:image/png;base64,${compuesto.toString('base64')}`;
  }

  /**
   * Recorta el raster de la página 1 para que coincida con lo que el cliente
   * arma a mano en su Excel de referencia: arranca en "Informacion General del
   * Medidor" (sin el logo/encabezado de arriba) y, si el PDF tiene "Resultados
   * Modificados" (data cortada), salta directo de ahí a esa sección — sacando
   * el bloque de "Dosimetros virtuales"/"Medicion general" con los valores
   * ORIGINALES que quedaron reemplazados, para no mostrar dos veces la misma
   * tabla con números distintos.
   *
   * Usa `pdftotext -bbox` para ubicar esos títulos en puntos y los escala a
   * píxeles con el DPI de rasterizado. Nunca lanza ni deja el resultado en un
   * estado peor que el original: ante cualquier posición no encontrada o
   * cualquier falla, devuelve `paginaRaster` tal cual (la página completa).
   */
  private async recortarPrimeraPagina(bufferPdf: Buffer, paginaRaster: Buffer): Promise<Buffer> {
    try {
      const posiciones = await extraerPosicionesTexto(bufferPdf, 1);
      if (!posiciones) return paginaRaster;

      const yInfoGeneral = yDePrimeraPalabra(posiciones, 'Informacion');
      if (yInfoGeneral == null) return paginaRaster;

      const meta = await sharp(paginaRaster).metadata();
      const anchoPx = meta.width ?? 0;
      const altoPx = meta.height ?? 0;
      if (!anchoPx || !altoPx) return paginaRaster;

      const escala = this.DPI_RASTERIZADO / 72;
      const topInfoGeneral = Math.max(0, Math.round(yInfoGeneral * escala));
      if (topInfoGeneral >= altoPx) return paginaRaster;

      const yDosimetrosOriginal = yDePrimeraPalabra(posiciones, 'Dosimetros');
      const yResultadosModificados = yDePrimeraPalabra(posiciones, 'Resultados');

      const tieneResultadosModificados =
        yDosimetrosOriginal != null &&
        yResultadosModificados != null &&
        yDosimetrosOriginal > yInfoGeneral &&
        yResultadosModificados > yDosimetrosOriginal;

      if (!tieneResultadosModificados) {
        return await sharp(paginaRaster)
          .extract({ left: 0, top: topInfoGeneral, width: anchoPx, height: altoPx - topInfoGeneral })
          .toBuffer();
      }

      const finInfoGeneral = Math.round((yDosimetrosOriginal as number) * escala);
      const inicioModificados = Math.round((yResultadosModificados as number) * escala);
      const altoBloqueA = finInfoGeneral - topInfoGeneral;
      const altoBloqueB = altoPx - inicioModificados;
      if (altoBloqueA <= 0 || altoBloqueB <= 0 || inicioModificados >= altoPx) {
        return paginaRaster;
      }

      const [bloqueA, bloqueB] = await Promise.all([
        sharp(paginaRaster).extract({ left: 0, top: topInfoGeneral, width: anchoPx, height: altoBloqueA }).toBuffer(),
        sharp(paginaRaster).extract({ left: 0, top: inicioModificados, width: anchoPx, height: altoBloqueB }).toBuffer(),
      ]);

      return await sharp({
        create: { width: anchoPx, height: altoBloqueA + altoBloqueB, channels: 3, background: '#ffffff' },
      })
        .composite([
          { input: bloqueA, left: 0, top: 0 },
          { input: bloqueB, left: 0, top: altoBloqueA },
        ])
        .png()
        .toBuffer();
    } catch (e) {
      this.logger.warn(
        `No se pudo recortar la página 1 por secciones, se usa la página completa: ${(e as Error).message}`,
      );
      return paginaRaster;
    }
  }
}
