/**
 * HT-22: texto buscable de una respuesta, también si es un archivo. Un Excel o
 * un Word son ZIP comprimidos y un PDF guarda el texto en flujos: buscar la
 * marca de B en los bytes crudos no la encontraría aunque estuviera.
 */
import JSZip from 'jszip';

// pdf-parse 1.x no trae tipos.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  b: Uint8Array,
) => Promise<{ text: string }>;

export async function textoDeRespuesta(
  cuerpo: Buffer | undefined,
  tipo: string,
): Promise<string> {
  if (!cuerpo?.length) return '';
  try {
    if (cuerpo.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004') {
      const zip = await JSZip.loadAsync(cuerpo);
      const partes: string[] = [];
      for (const [nombre, f] of Object.entries(zip.files)) {
        if (f.dir || !/\.(xml|rels|txt|csv|json)$/i.test(nombre)) continue;
        partes.push(await f.async('string'));
      }
      return `[zip ${tipo}] ${partes.join('\n')}`;
    }
    if (cuerpo.subarray(0, 5).toString('latin1') === '%PDF-') {
      const { text } = await pdfParse(new Uint8Array(cuerpo));
      return `[pdf] ${text}`;
    }
  } catch (e) {
    return `[archivo ilegible ${tipo}: ${(e as Error).message}] ${cuerpo.toString('latin1')}`;
  }
  return cuerpo.toString('utf8');
}
