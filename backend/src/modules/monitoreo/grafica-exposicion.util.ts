import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import type { PuntoExposicion } from './equipo-data.parser';

export interface ResumenExposicion {
  min: number | null;
  max: number | null;
  pico: number | null;
  twa: number | null;
}

export function generarGraficaExposicionSvg(
  puntos: PuntoExposicion[],
  limite: number | null,
  archivoId: string,
  unidad: string = 'dB(A)',
  resumen?: ResumenExposicion,
): string | null {
  if (puntos.length < 2) {
    // Algunos exports de equipo (p. ej. dosímetros SIGMA) solo traen un
    // resumen (Mín/Máx/Pico/TWA) sin serie minuto a minuto. En ese caso se
    // genera un gráfico de barras con esos valores en vez de no generar nada.
    return resumen ? generarGraficaResumenSvg(resumen, limite, archivoId, unidad) : null;
  }

  const w = 640;
  const h = 220;
  const pad = { l: 48, r: 16, t: 16, b: 32 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;

  const niveles = puntos.map((p) => p.nivel);
  let yMin = Math.min(...niveles);
  let yMax = Math.max(...niveles);
  if (limite !== null) {
    yMin = Math.min(yMin, limite - 5);
    yMax = Math.max(yMax, limite + 5);
  }
  yMin = Math.floor(yMin - 2);
  yMax = Math.ceil(yMax + 2);
  if (yMax <= yMin) yMax = yMin + 10;

  const xMax = Math.max(...puntos.map((p) => p.minuto), 1);

  const toX = (m: number) => pad.l + (m / xMax) * plotW;
  const toY = (n: number) => pad.t + plotH - ((n - yMin) / (yMax - yMin)) * plotH;

  const poly = puntos.map((p) => `${toX(p.minuto).toFixed(1)},${toY(p.nivel).toFixed(1)}`).join(' ');

  let limiteLine = '';
  if (limite !== null) {
    const yL = toY(limite).toFixed(1);
    limiteLine = `<line x1="${pad.l}" y1="${yL}" x2="${w - pad.r}" y2="${yL}" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="6 4"/>
      <text x="${w - pad.r - 4}" y="${Number(yL) - 4}" text-anchor="end" fill="#ef4444" font-size="10">Límite ${limite}</text>`;
  }

  // Datos reales (minuto:nivel) embebidos para que otros consumidores (p. ej.
  // el render del PDF) puedan reconstruir un eje con valores numéricos
  // exactos, en vez de re-derivar la escala a partir de coordenadas de
  // pixeles ya proyectadas en el polyline.
  const datosReales = puntos.map((p) => `${p.minuto}:${p.nivel}`).join(',');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <desc id="datos-reales" data-unidad="${unidad}" data-limite="${limite ?? ''}">${datosReales}</desc>
  <rect width="100%" height="100%" fill="#0e1c2f"/>
  <text x="${pad.l}" y="12" fill="#94a3b8" font-size="11">Niveles de exposición (${unidad})</text>
  ${limiteLine}
  <polyline fill="none" stroke="#22d3ee" stroke-width="2" points="${poly}"/>
  ${puntos.length <= 60 ? puntos.map((p) => `<circle cx="${toX(p.minuto).toFixed(1)}" cy="${toY(p.nivel).toFixed(1)}" r="2.5" fill="#06b6d4"/>`).join('') : ''}
  <text x="${w / 2}" y="${h - 8}" text-anchor="middle" fill="#64748b" font-size="10">Tiempo (min)</text>
</svg>`;

  const dir = join(process.cwd(), 'uploads', 'monitoreo-graficas');
  mkdirSync(dir, { recursive: true });
  const filename = `${archivoId}.svg`;
  writeFileSync(join(dir, filename), svg, 'utf-8');
  return `/uploads/monitoreo-graficas/${filename}`;
}

/**
 * Gráfico de barras (Mín/Máx/Pico/TWA) para archivos de equipo que solo
 * traen un resumen, sin serie minuto a minuto (p. ej. exports de dosímetro
 * SIGMA con Dose/Leq/TWA/Lmax/Lmin pero sin tabla de tiempo).
 */
function generarGraficaResumenSvg(
  resumen: ResumenExposicion,
  limite: number | null,
  archivoId: string,
  unidad: string,
): string | null {
  const barras = [
    { label: 'Mín', valor: resumen.min },
    { label: 'Máx', valor: resumen.max },
    { label: 'Pico', valor: resumen.pico },
    { label: 'TWA', valor: resumen.twa },
  ].filter((b): b is { label: string; valor: number } => b.valor !== null);

  if (barras.length === 0) return null;

  const w = 640;
  const h = 220;
  const pad = { l: 48, r: 16, t: 16, b: 32 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;

  const valores = barras.map((b) => b.valor);
  let yMin = Math.min(0, ...valores);
  let yMax = Math.max(...valores);
  if (limite !== null) yMax = Math.max(yMax, limite + 5);
  yMax = Math.ceil(yMax + 2);
  if (yMax <= yMin) yMax = yMin + 10;

  const toY = (n: number) => pad.t + plotH - ((n - yMin) / (yMax - yMin)) * plotH;
  const barW = (plotW / barras.length) * 0.5;
  const slot = plotW / barras.length;

  let limiteLine = '';
  if (limite !== null) {
    const yL = toY(limite).toFixed(1);
    limiteLine = `<line x1="${pad.l}" y1="${yL}" x2="${w - pad.r}" y2="${yL}" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="6 4"/>
      <text x="${w - pad.r - 4}" y="${Number(yL) - 4}" text-anchor="end" fill="#ef4444" font-size="10">Límite ${limite}</text>`;
  }

  const barrasSvg = barras
    .map((b, i) => {
      const x = pad.l + i * slot + (slot - barW) / 2;
      const yTop = toY(b.valor);
      const yBase = toY(Math.max(yMin, 0));
      const altura = yBase - yTop;
      return `<rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${altura.toFixed(1)}" fill="#22d3ee" rx="2"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(yTop - 4).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="10">${b.valor}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${h - pad.b + 12}" text-anchor="middle" fill="#94a3b8" font-size="10">${b.label}</text>`;
    })
    .join('');

  // Datos reales embebidos como pares etiqueta:valor para que el PDF pueda
  // redibujar el mismo resumen con valores numéricos exactos.
  const datosReales = barras.map((b) => `${b.label}:${b.valor}`).join(',');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <desc id="resumen-real" data-unidad="${unidad}" data-limite="${limite ?? ''}">${datosReales}</desc>
  <rect width="100%" height="100%" fill="#0e1c2f"/>
  <text x="${pad.l}" y="12" fill="#94a3b8" font-size="11">Resumen de exposición (${unidad})</text>
  ${limiteLine}
  ${barrasSvg}
</svg>`;

  const dir = join(process.cwd(), 'uploads', 'monitoreo-graficas');
  mkdirSync(dir, { recursive: true });
  const filename = `${archivoId}.svg`;
  writeFileSync(join(dir, filename), svg, 'utf-8');
  return `/uploads/monitoreo-graficas/${filename}`;
}
