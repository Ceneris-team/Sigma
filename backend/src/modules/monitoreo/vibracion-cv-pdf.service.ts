import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';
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
  /** Coeficiente de frecuencia (los "Factores k" del reporte). Antes vivía como
   *  "serie 1"/"serie 2" en el formulario — nomenclatura confusa que se quitó
   *  (2026-08-10): el reporte solo trae un set de factores, nunca hubo dos. */
  coefEjeX: string | null;
  coefEjeY: string | null;
  coefEjeZ: string | null;
  /** PNG en base64 (`data:image/png;base64,...`) del gráfico "Historia del
   *  tiempo" de la página 2, o `null` si no se pudo rasterizar. Ver nota debajo. */
  graficoBase64: string | null;
}

/**
 * Extrae datos de los reportes "HVM Informe Sumario" (Larson Davis HVM200) que
 * usan los monitoristas de Cerro Verde para Vibración Cuerpo Completo.
 *
 * A diferencia del reporte de Dosimetría (Spartan 730), este PDF **no trae
 * ninguna imagen embebida**: el gráfico "Historia del tiempo" de la página 2 está
 * dibujado con operadores de trazo vectorial (m/l/c/re/S — hasta 861 en las
 * muestras verificadas), no como un XObject de imagen. Verificado
 * exhaustivamente: cero imágenes en todo el documento (ni por página, ni
 * recorriendo los objetos indirectos). Por eso el texto SÍ se extrae por
 * regex, pero el gráfico se **rasteriza la página completa con `pdftoppm`**
 * (poppler-utils) en `extraerGraficoPagina2()` — no se intenta reinterpretar
 * el trazo vectorial a mano.
 *
 * ⚠ Requiere `pdftoppm` en el PATH del servidor (paquete `poppler-utils` en
 * Linux; en Windows, paquete winget `oschwartz10612.Poppler`). Si no está
 * instalado, `graficoBase64` sale `null` y el resto de la extracción de texto
 * sigue funcionando igual — el monitorista puede seguir subiendo la imagen a
 * mano como hasta ahora (el cliente ya había aceptado ese fallback: "lo
 * podemos dejar así, no hay ningún problema").
 *
 * El bloque "Ponderación" (Wd/Wd/Wk) no se extrae de aquí: es un valor fijo de
 * la norma ISO 2631-1 que el formulario ya trae por defecto.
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

    const graficoBase64 = await this.extraerGraficoPagina2(buffer);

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
      coefEjeX: k[0] ?? null,
      coefEjeY: k[1] ?? null,
      coefEjeZ: k[2] ?? null,
      graficoBase64,
    };
  }

  /**
   * Rasteriza la página 2 completa con `pdftoppm -png` a 150 DPI y recorta los
   * márgenes en blanco con `sharp().trim()`. Nunca lanza: si `pdftoppm` no está
   * instalado (ENOENT) o falla por cualquier motivo, solo lo registra en el log
   * y devuelve `null` — el resto de la extracción (texto) no debe verse
   * afectado por esto.
   */
  private async extraerGraficoPagina2(buffer: Buffer): Promise<string | null> {
    let dir: string | null = null;
    try {
      dir = await mkdtemp(join(tmpdir(), 'vib-pdf-'));
      const pdfPath = join(dir, 'input.pdf');
      await writeFile(pdfPath, buffer);
      const outPrefix = join(dir, 'pagina');
      await this.ejecutarPdftoppm(pdfPath, outPrefix);

      // El sufijo exacto ("-2.png" vs "-02.png") varía entre versiones de
      // poppler según cómo padeen el número de página — se busca por prefijo
      // en vez de asumir un nombre fijo.
      const archivos = await readdir(dir);
      const png = archivos.find((f) => f.startsWith('pagina') && f.endsWith('.png'));
      if (!png) {
        this.logger.warn('pdftoppm no generó ningún PNG para la página 2.');
        return null;
      }
      const pngBuffer = await readFile(join(dir, png));
      const recortado = await sharp(pngBuffer).trim().png().toBuffer();
      return `data:image/png;base64,${recortado.toString('base64')}`;
    } catch (e) {
      this.logger.warn(
        `No se pudo rasterizar la página 2 con pdftoppm (¿poppler-utils instalado en el servidor?): ${(e as Error).message}`,
      );
      return null;
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /**
   * En producción (Linux, `poppler-utils` instalado vía apt) `pdftoppm` ya
   * está en el PATH del proceso, así que basta con el nombre del comando. En
   * este entorno de desarrollo Windows, winget instala el paquete y agrega su
   * carpeta al PATH de usuario, pero esa variable no llega a procesos que ya
   * estaban abiertos antes de la instalación (no hay forma de "recargar" el
   * PATH de un proceso vivo en Windows) — por eso, si el nombre plano falla,
   * se reintenta apuntando directo a la instalación de winget conocida.
   */
  private resolverRutaPdftoppm(): string {
    if (process.platform !== 'win32') return 'pdftoppm';
    const base = join(
      process.env.LOCALAPPDATA ?? '',
      'Microsoft',
      'WinGet',
      'Packages',
      'oschwartz10612.Poppler_Microsoft.Winget.Source_8wekyb3d8bbwe',
    );
    if (!existsSync(base)) return 'pdftoppm';
    const candidatos = readdirSync(base).filter((n) => n.toLowerCase().startsWith('poppler-'));
    for (const carpeta of candidatos) {
      const exe = join(base, carpeta, 'Library', 'bin', 'pdftoppm.exe');
      if (existsSync(exe)) return exe;
    }
    return 'pdftoppm';
  }

  private ejecutarPdftoppm(pdfPath: string, outPrefix: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const comando = this.resolverRutaPdftoppm();
      const proc = spawn(comando, ['-png', '-f', '2', '-l', '2', '-r', '150', pdfPath, outPrefix]);
      let stderr = '';
      proc.stderr.on('data', (d) => {
        stderr += d.toString();
      });
      proc.on('error', reject); // p.ej. ENOENT si pdftoppm no está en el PATH
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `pdftoppm salió con código ${code}`));
      });
    });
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
