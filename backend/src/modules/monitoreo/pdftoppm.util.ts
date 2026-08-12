import { Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const logger = new Logger('PdftoppmUtil');

/**
 * En producción (Linux, `poppler-utils` instalado vía apt) `pdftoppm` ya está
 * en el PATH del proceso, así que basta el nombre del comando. En este
 * entorno de desarrollo Windows, winget instala el paquete y agrega su
 * carpeta al PATH de usuario, pero esa variable no llega a procesos que ya
 * estaban abiertos antes de la instalación (no hay forma de "recargar" el
 * PATH de un proceso vivo en Windows) — por eso, si el nombre plano falla, se
 * reintenta apuntando directo a la instalación de winget conocida.
 */
function resolverRutaPdftoppm(): string {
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

function ejecutarPdftoppm(pdfPath: string, outPrefix: string, pagina: number, dpi: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const comando = resolverRutaPdftoppm();
    const proc = spawn(comando, ['-png', '-f', String(pagina), '-l', String(pagina), '-r', String(dpi), pdfPath, outPrefix]);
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

/**
 * Rasteriza una página de un PDF a PNG con `pdftoppm` (poppler-utils). Nunca
 * lanza: si `pdftoppm` no está instalado o falla por cualquier motivo, solo
 * lo registra en el log y devuelve `null` — quien llama decide el fallback
 * (dejar el campo/imagen manual, como ya se hacía antes de tener esto).
 *
 * Requiere `poppler-utils` en el servidor (Linux) o el paquete winget
 * `oschwartz10612.Poppler` (Windows, solo para desarrollo local).
 */
export async function rasterizarPaginaPdf(buffer: Buffer, pagina: number, dpi = 150): Promise<Buffer | null> {
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), 'pdf-render-'));
    const pdfPath = join(dir, 'input.pdf');
    await writeFile(pdfPath, buffer);
    const outPrefix = join(dir, 'pagina');
    await ejecutarPdftoppm(pdfPath, outPrefix, pagina, dpi);

    // El sufijo exacto ("-2.png" vs "-02.png") varía entre versiones de
    // poppler según cómo padeen el número de página — se busca por prefijo
    // en vez de asumir un nombre fijo.
    const archivos = await readdir(dir);
    const png = archivos.find((f) => f.startsWith('pagina') && f.endsWith('.png'));
    if (!png) {
      logger.warn(`pdftoppm no generó ningún PNG para la página ${pagina}.`);
      return null;
    }
    return await readFile(join(dir, png));
  } catch (e) {
    logger.warn(
      `No se pudo rasterizar la página ${pagina} con pdftoppm (¿poppler-utils instalado en el servidor?): ${(e as Error).message}`,
    );
    return null;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
