import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import sharp from 'sharp';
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
   *  PDF y los resuelve el monitorista desde la UI (no se adivina). */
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
    try {
      const data = await pdfParse(buffer);
      texto = data.text as string;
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
      graficoBase64 = await this.extraerGraficoUltimaPagina(buffer);
    } catch (e) {
      this.logger.warn(`No se pudo extraer el gráfico del PDF: ${(e as Error).message}`);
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

  /**
   * El gráfico "Historia de Tiempo" viaja como imagen rasterizada embebida
   * (XObject) en la última página del PDF, no como texto. Se toma la imagen
   * de mayor área en esa página y se reconstruye un PNG válido a partir de
   * su stream FlateDecode (que ya es exactamente el contenido de un IDAT de
   * PNG con predictor), delegando el des-filtrado a libpng vía `sharp` en
   * vez de reimplementar los predictores PNG a mano.
   */
  private async extraerGraficoUltimaPagina(buffer: Buffer): Promise<string | null> {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const paginaCount = doc.getPageCount();
    if (paginaCount === 0) return null;
    const pagina = doc.getPage(paginaCount - 1);
    const resources = pagina.node.Resources();
    const xobjDictRaw = resources?.lookup(PDFName.of('XObject'));
    if (!(xobjDictRaw instanceof PDFDict)) return null;
    const xobjDict = xobjDictRaw;

    let mejor: { obj: PDFRawStream; dict: PDFDict; width: number; height: number; area: number } | null = null;
    for (const key of xobjDict.keys()) {
      const obj = xobjDict.lookup(key);
      if (!(obj instanceof PDFRawStream)) continue;
      const dict = obj.dict;
      const filtro = dict.get(PDFName.of('Filter'))?.toString();
      const colorSpace = dict.get(PDFName.of('ColorSpace'))?.toString();
      if (filtro !== '/FlateDecode' || colorSpace !== '/DeviceRGB') continue;
      const widthObj = dict.get(PDFName.of('Width'));
      const heightObj = dict.get(PDFName.of('Height'));
      if (!(widthObj instanceof PDFNumber) || !(heightObj instanceof PDFNumber)) continue;
      const width = widthObj.asNumber();
      const height = heightObj.asNumber();
      if (!width || !height) continue;
      const area = width * height;
      if (!mejor || area > mejor.area) mejor = { obj, dict, width, height, area };
    }
    if (!mejor) return null;

    const rgbPng = this.construirPng(mejor.width, mejor.height, 2, Buffer.from(mejor.obj.contents));

    let imagen = sharp(rgbPng);
    const smaskRef = mejor.dict.get(PDFName.of('SMask'));
    if (smaskRef) {
      const smaskObj = doc.context.lookup(smaskRef);
      if (smaskObj instanceof PDFRawStream) {
        const alphaPng = this.construirPng(mejor.width, mejor.height, 0, Buffer.from(smaskObj.contents));
        imagen = sharp(rgbPng).joinChannel(alphaPng);
      }
    }

    const pngBuffer = await imagen.png().toBuffer();
    return `data:image/png;base64,${pngBuffer.toString('base64')}`;
  }

  /** Envuelve un stream FlateDecode de un XObject de imagen (RGB de 8 bits o gris de 8 bits) en un PNG mínimo válido. */
  private construirPng(width: number, height: number, colorType: 0 | 2, zlibIdat: Buffer): Buffer {
    const firma = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;
    ihdr[9] = colorType;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    return Buffer.concat([
      firma,
      this.chunkPng('IHDR', ihdr),
      this.chunkPng('IDAT', zlibIdat),
      this.chunkPng('IEND', Buffer.alloc(0)),
    ]);
  }

  private chunkPng(tipo: string, datos: Buffer): Buffer {
    const tipoBuf = Buffer.from(tipo, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(datos.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(this.crc32(Buffer.concat([tipoBuf, datos])), 0);
    return Buffer.concat([lenBuf, tipoBuf, datos, crcBuf]);
  }

  private crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }
}

const CRC_TABLE = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();
