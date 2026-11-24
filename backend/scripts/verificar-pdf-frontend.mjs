import { readdir, readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../frontend');
const fallos = [];
async function revisar(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', '.next', '.git', 'coverage'].includes(entry.name))
      continue;
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) await revisar(path);
    else if (
      /\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name) &&
      !path.includes(resolve(root, 'scripts'))
    ) {
      const code = await readFile(path, 'utf8');
      if (
        /(?:from\s*|require\s*\()\s*['"](?:jspdf|pdfkit|html2pdf\.js)['"]|PDFDocument\.create\s*\(|new\s+jsPDF\s*\(/.test(
          code,
        )
      )
        fallos.push(path.slice(root.length + 1));
    }
  }
}
await revisar(root);
if (fallos.length) {
  console.error('Generación PDF detectada en frontend:', fallos);
  process.exitCode = 1;
} else
  console.log(
    'HT-44: frontend sin motores conocidos de generación PDF; pdf.js de lectura permitido.',
  );
