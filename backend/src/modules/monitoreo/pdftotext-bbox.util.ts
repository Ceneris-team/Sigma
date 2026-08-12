import { Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const logger = new Logger('PdftotextBboxUtil');

/** Una palabra ubicada en la página, en puntos (72pt = 1 pulgada), tal como la reporta `pdftotext -bbox`. */
export interface PalabraPdf {
  texto: string;
  xMin: number;
  yMin: number;
  yMax: number;
}

export interface PosicionesTextoPdf {
  anchoPt: number;
  altoPt: number;
  palabras: PalabraPdf[];
}

/** Mismo criterio de resolución de ruta que `pdftoppm.util.ts`: en este dev
 *  Windows, winget no actualiza el PATH de procesos ya abiertos. */
function resolverRutaPdftotext(): string {
  if (process.platform !== 'win32') return 'pdftotext';
  const base = join(
    process.env.LOCALAPPDATA ?? '',
    'Microsoft',
    'WinGet',
    'Packages',
    'oschwartz10612.Poppler_Microsoft.Winget.Source_8wekyb3d8bbwe',
  );
  if (!existsSync(base)) return 'pdftotext';
  const candidatos = readdirSync(base).filter((n) => n.toLowerCase().startsWith('poppler-'));
  for (const carpeta of candidatos) {
    const exe = join(base, carpeta, 'Library', 'bin', 'pdftotext.exe');
    if (existsSync(exe)) return exe;
  }
  return 'pdftotext';
}

function ejecutarPdftotext(pdfPath: string, outPath: string, pagina: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const comando = resolverRutaPdftotext();
    const proc = spawn(comando, ['-bbox', '-f', String(pagina), '-l', String(pagina), pdfPath, outPath]);
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `pdftotext salió con código ${code}`));
    });
  });
}

const REGEX_PAGINA = /<page width="([\d.]+)" height="([\d.]+)">/;
const REGEX_PALABRA = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([^<]*)<\/word>/g;

/**
 * Ubica cada palabra de la página con su posición en puntos, usando
 * `pdftotext -bbox` (poppler-utils, el mismo paquete que ya provee
 * `pdftoppm`). Se usa para recortar el raster de la página 1 de Dosimetría
 * por secciones (ver `dosimetria-pdf.service.ts`), en vez de tomarla
 * completa. Nunca lanza: si `pdftotext` no está disponible, devuelve `null`
 * y quien llama decide el fallback (tomar la página completa, como antes).
 */
export async function extraerPosicionesTexto(buffer: Buffer, pagina: number): Promise<PosicionesTextoPdf | null> {
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), 'pdf-bbox-'));
    const pdfPath = join(dir, 'input.pdf');
    const outPath = join(dir, 'out.xml');
    await writeFile(pdfPath, buffer);
    await ejecutarPdftotext(pdfPath, outPath, pagina);
    const xml = await readFile(outPath, 'utf8');

    const paginaMatch = xml.match(REGEX_PAGINA);
    if (!paginaMatch) return null;
    const anchoPt = parseFloat(paginaMatch[1]);
    const altoPt = parseFloat(paginaMatch[2]);

    const palabras: PalabraPdf[] = [];
    for (const m of xml.matchAll(REGEX_PALABRA)) {
      palabras.push({ xMin: parseFloat(m[1]), yMin: parseFloat(m[2]), yMax: parseFloat(m[3]), texto: m[4] });
    }
    return { anchoPt, altoPt, palabras };
  } catch (e) {
    logger.warn(
      `No se pudo leer posiciones de texto de la página ${pagina} con pdftotext (¿poppler-utils instalado?): ${(e as Error).message}`,
    );
    return null;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** yMin (en puntos) de la primera palabra cuyo texto coincide exactamente. */
export function yDePrimeraPalabra(pos: PosicionesTextoPdf, texto: string): number | null {
  const palabra = pos.palabras.find((p) => p.texto === texto);
  return palabra ? palabra.yMin : null;
}
