import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import type { PuntoExposicion } from './equipo-data.parser';

export function generarGraficaExposicionSvg(
  puntos: PuntoExposicion[],
  limite: number | null,
  archivoId: string,
  unidad: string = 'dB(A)',
): string | null {
  if (puntos.length < 2) return null;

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
  ${puntos.map((p) => `<circle cx="${toX(p.minuto).toFixed(1)}" cy="${toY(p.nivel).toFixed(1)}" r="2.5" fill="#06b6d4"/>`).join('')}
  <text x="${w / 2}" y="${h - 8}" text-anchor="middle" fill="#64748b" font-size="10">Tiempo (min)</text>
</svg>`;

  const dir = join(process.cwd(), 'uploads', 'monitoreo-graficas');
  mkdirSync(dir, { recursive: true });
  const filename = `${archivoId}.svg`;
  writeFileSync(join(dir, filename), svg, 'utf-8');
  return `/uploads/monitoreo-graficas/${filename}`;
}
