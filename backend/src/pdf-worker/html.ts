import { chromium, type Browser } from 'playwright';
import { enWorkerPdf } from './contexto';
let browser: Promise<Browser> | undefined;
export async function cerrarNavegadorPdf() {
  const actual = browser;
  browser = undefined;
  await (await actual)?.close();
}
export async function renderizarHtml(html: string): Promise<Buffer> {
  if (!enWorkerPdf())
    throw new Error(
      'El renderizado HTML solo se ejecuta en el worker PDF independiente.',
    );
  if (typeof html !== 'string' || Buffer.byteLength(html) > 8 * 1024 * 1024)
    throw new Error('HTML inválido.');
  browser ??= chromium
    .launch({
      headless: true,
      executablePath: process.env.PDF_CHROMIUM_EXECUTABLE_PATH || undefined,
      chromiumSandbox: process.env.PDF_CHROMIUM_SANDBOX !== 'false',
    })
    .then((b) => {
      b.on('disconnected', () => {
        browser = undefined;
      });
      return b;
    })
    .catch((e) => {
      browser = undefined;
      throw e;
    });
  const context = await (
    await browser
  ).newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    acceptDownloads: false,
  });
  const timer = setTimeout(() => {
    void context.close();
  }, 15000);
  try {
    // Sin red, archivos locales, iframes ni recursos externos; imágenes inline autorizadas.
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 12000 });
    await page.emulateMedia({ media: 'print' });
    return await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    clearTimeout(timer);
    await context.close();
  }
}
export const escaparHtml = (s: string | number | boolean | null | undefined) =>
  (s === null || s === undefined ? '' : String(s)).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
export function documentoHtml(
  titulo: string,
  contenido: string,
  css = '',
): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src 'none'; base-uri 'none'; form-action 'none'"><title>${escaparHtml(titulo)}</title><style>@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:10pt;color:#25364a}h1{font-size:18pt}h2{font-size:13pt;break-after:avoid}table{width:100%;border-collapse:collapse;margin-bottom:12pt}th,td{border:1px solid #cbd5e1;padding:5pt;text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}tr,figure{break-inside:avoid}img{max-width:100%;max-height:180pt}p{white-space:pre-wrap}section{margin-bottom:14pt}${css}</style></head><body>${contenido}</body></html>`;
}
