import { UnprocessableEntityException } from '@nestjs/common';
import parsePdf from 'pdf-parse/lib/pdf-parse.js';
import { PDFJS } from 'pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js';
import type { ReglaExtraccionPdf } from '../../db/schema/plantillas-extraccion-pdf';
import { validarDatosFicha } from '../agentes/datos-ficha-esquema';
import type { CampoFormulario, FormularioEsquema } from '../agentes/formulario-esquema';

export const MAX_BYTES_PDF_EQUIPO = 5 * 1024 * 1024;
const MAX_PAGINAS = 50;
const MAX_TEXTO = 500_000;
// La extracción solo necesita el texto de la página.
PDFJS.isEvalSupported = false;

type TextoPdf = { str: string; transform: number[]; width: number };

async function leerPagina(pagina: {
  getTextContent(opciones: { normalizeWhitespace: boolean }): Promise<{ items: TextoPdf[] }>;
}): Promise<string> {
  const { items } = await pagina.getTextContent({ normalizeWhitespace: true });
  let anterior: TextoPdf | undefined;
  const fragmentos: string[] = [];
  for (const item of items) {
    if (!item.str) continue;
    if (anterior) {
      const mismaLinea = Math.abs(item.transform[5] - anterior.transform[5]) <= 1;
      const espacio = item.transform[4] - anterior.transform[4] - anterior.width;
      if (!mismaLinea) fragmentos.push('\n');
      else if (espacio > 1 && !/\s$/u.test(anterior.str) && !/^\s/u.test(item.str)) fragmentos.push(' ');
    }
    fragmentos.push(item.str);
    anterior = item;
  }
  return fragmentos.join('');
}

export async function leerTextoPdf(buffer: Buffer): Promise<string> {
  if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
    throw new UnprocessableEntityException('Selecciona un archivo PDF válido.');
  }
  let pdf: { text: string; numpages: number };
  try {
    pdf = await parsePdf(new Uint8Array(buffer), { max: MAX_PAGINAS, pagerender: leerPagina });
  } catch {
    throw new UnprocessableEntityException('No se pudo leer el PDF. Comprueba que no esté dañado o protegido.');
  }
  if (pdf.numpages > MAX_PAGINAS || pdf.text.length > MAX_TEXTO) {
    throw new UnprocessableEntityException(`El PDF supera el límite de extracción de ${MAX_PAGINAS} páginas o de texto.`);
  }
  if (!pdf.text.trim()) {
    throw new UnprocessableEntityException('El PDF no contiene texto extraíble. Usa el reporte original exportado por el equipo.');
  }
  return pdf.text;
}

export function normalizarIdentificador(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

type Identidad = { marca: string; modelo: string; identificadores: string[] };

export function detectarPlantilla<T extends Identidad>(texto: string, plantillas: T[]): T {
  const documento = ` ${normalizarIdentificador(texto)} `;
  const coincidencias = plantillas.filter((p) =>
    (p.identificadores.length ? p.identificadores : [p.marca, p.modelo])
      .every((id) => {
        const marcador = normalizarIdentificador(id);
        return marcador && documento.includes(` ${marcador} `);
      }),
  );
  if (coincidencias.length !== 1) {
    throw new UnprocessableEntityException(coincidencias.length
      ? 'El PDF coincide con varias plantillas. Un administrador debe ajustar sus identificadores.'
      : 'No se identificó el equipo. Comprueba el PDF y que exista una plantilla activa para este agente.');
  }
  return coincidencias[0];
}

function valorTrasRotulo(linea: string, rotulo: string): string | null {
  if (!linea.toLowerCase().startsWith(rotulo.toLowerCase())) return null;
  const resto = linea.slice(rotulo.length);
  if (resto && !/[:=]$/u.test(rotulo) && !/^[\s:=]/u.test(resto)) return null;
  return resto.replace(/^\s*[:=]?\s*/u, '').trim();
}

function normalizarValor(campo: CampoFormulario, texto: string, separador: '.' | ','): unknown {
  switch (campo.tipo) {
    case 'numero': {
      const unidad = campo.unidad?.trim();
      const sinUnidad = unidad && texto.toLowerCase().endsWith(unidad.toLowerCase())
        ? texto.slice(0, -unidad.length).trim()
        : texto;
      const numero = sinUnidad.replace(/^−/, '-');
      const patron = separador === '.' ? /^[+-]?\d+(?:\.\d+)?$/ : /^[+-]?\d+(?:,\d+)?$/;
      return patron.test(numero) ? Number(numero.replace(',', '.')) : texto;
    }
    case 'hora':
      return /^\d\d:\d\d:00$/.test(texto) ? texto.slice(0, 5) : texto;
    case 'lista':
      return campo.opciones?.find((opcion) => opcion.toLowerCase() === texto.toLowerCase()) ?? texto;
    case 'si_no':
      return normalizarIdentificador(texto);
    default:
      return texto;
  }
}

export function aplicarReglasPdf(
  texto: string,
  reglas: ReglaExtraccionPdf[],
  separador: '.' | ',',
  formulario: FormularioEsquema,
) {
  const lineas = texto.split(/\r?\n/u).map((linea) => linea.trim());
  const campos = new Map(formulario.secciones.flatMap((s) => s.campos).map((campo) => [campo.clave, campo]));
  const advertencias: { campo: string; mensaje: string }[] = [];
  const valores = new Map<string, unknown>();
  for (const regla of reglas) {
    const campo = campos.get(regla.campo);
    if (!campo) {
      advertencias.push({ campo: regla.campo, mensaje: 'El campo no existe en esta versión de la ficha.' });
      continue;
    }
    const coincidencias = new Set<string>();
    for (const [i, linea] of lineas.entries()) {
      const valor = valorTrasRotulo(linea, regla.rotulo);
      if (valor === null) continue;
      const candidato = regla.lineaSiguiente && !valor ? lineas[i + 1] : valor;
      if (candidato) coincidencias.add(candidato);
    }
    if (coincidencias.size !== 1) {
      advertencias.push({ campo: campo.clave, mensaje: coincidencias.size
        ? 'El rótulo tiene varios valores distintos en el PDF.'
        : 'No se encontró un valor junto al rótulo.' });
      continue;
    }
    valores.set(campo.clave, normalizarValor(campo, [...coincidencias][0], separador));
  }
  const revision = validarDatosFicha(formulario, Object.fromEntries(valores), 'borrador');
  return { valores: revision.datos, advertencias: advertencias.concat(
    revision.errores.map(({ clave, mensaje }) => ({ campo: clave, mensaje })),
  ) };
}
